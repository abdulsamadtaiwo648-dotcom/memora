import * as Notifications from 'expo-notifications';
import type { User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { applyCapture, completeAction, deleteMemory, EMPTY_STATE, recordScheduling, setActionDueAt, snoozeAction, validateCapture, type CaptureRequest } from '../core/store';
import type { ActionItem, MemoryEntry, MemoryState } from '../core/types';
import { loadState, saveState, clearState, loadSettings, saveSettings } from '../services/storage';
import { syncNudge } from '../services/nudges';
import { getSupabase } from '../services/supabase';
import { currentUser, pullState, pushState, signIn as signInToCloud, signOut as signOutOfCloud, signUp as signUpToCloud } from '../services/cloud';
import { mergeStates } from '../core/sync';
import { shouldNudge } from '../core/nudge';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  SNOOZE_MINUTES,
  cancelAllReminders,
  configureReminders,
  getReminderPermission,
  requestReminderPermission,
  syncReminders,
  type ReminderPermission,
} from '../services/reminders';

export type SaveResult =
  | { ok: true; memory: MemoryEntry; action: ActionItem | null }
  | { ok: false; reason: string };

export interface CloudStatus {
  /** False when the app was built without Supabase settings. Everything still works on the phone. */
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  syncing: boolean;
  error: string | null;
  /** Returns an error message, or null on success. */
  signIn: (email: string, password: string) => Promise<string | null>;
  /** Returns a message to show the user, or null when signed in straight away. */
  signUp: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

export interface MemoryContextValue {
  ready: boolean;
  cloud: CloudStatus;
  memories: MemoryEntry[];
  actions: ActionItem[];
  reminderPermission: ReminderPermission;
  nudgeWhenEmpty: boolean;
  setNudgeWhenEmpty: (enabled: boolean) => void;
  requestReminders: () => Promise<ReminderPermission>;
  saveCapture: (request: CaptureRequest) => Promise<SaveResult>;
  completeReminder: (actionId: string) => void;
  snoozeReminder: (actionId: string, minutes?: number) => void;
  setReminderTime: (actionId: string, dueAt: string) => void;
  deleteEntry: (memoryId: string) => void;
  clearEverything: () => Promise<void>;
}

const MemoryContext = createContext<MemoryContextValue | null>(null);

export function MemoryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MemoryState>(EMPTY_STATE);
  const stateRef = useRef<MemoryState>(EMPTY_STATE);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [ready, setReady] = useState(false);
  const [reminderPermission, setReminderPermission] = useState<ReminderPermission>('undetermined');
  const [nudgeWhenEmpty, setNudgeState] = useState(true);
  const [syncTick, setSyncTick] = useState(0);
  const syncing = useRef(false);
  const client = getSupabase();
  const [user, setUser] = useState<User | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  // What the cloud holds for this user, as last confirmed. Null when not signed in or not yet pulled.
  const lastSynced = useRef<MemoryState | null>(null);
  const pushChain = useRef<Promise<void>>(Promise.resolve());
  const syncQueued = useRef(false);
  const lastHandledResponse = useRef<string | null>(null);

  // Load saved data and prepare notification channels once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await configureReminders().catch(() => undefined);
      const [loaded, permission, settings] = await Promise.all([
        loadState(),
        getReminderPermission().catch(() => 'undetermined' as const),
        loadSettings(),
      ]);
      if (cancelled) return;
      setState(loaded);
      setNudgeState(settings.nudgeWhenEmpty);
      setReminderPermission(permission);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist every change once the saved data has loaded.
  useEffect(() => {
    if (!ready) return;
    saveState(state).catch(() => undefined);
  }, [ready, state]);

  // Keep OS notifications matched to stored actions. Serialised: a change made during a sync triggers one more pass.
  useEffect(() => {
    if (!ready) return;
    if (syncing.current) {
      syncQueued.current = true;
      return;
    }
    syncing.current = true;
    (async () => {
      try {
        const records = await syncReminders(state.actions, new Date());
        if (records.length > 0) {
          setState((current) =>
            records.reduce(
              (next, record) =>
                recordScheduling(next, record.actionId, {
                  notificationId: record.notificationId,
                  scheduledFor: record.scheduledFor,
                }),
              current,
            ),
          );
        }
      } catch {
        // Notifications unavailable (for example, permission denied). Data is kept and retried later.
      } finally {
        syncing.current = false;
        if (syncQueued.current) {
          syncQueued.current = false;
          setSyncTick((tick) => tick + 1);
        }
      }
    })();
  }, [ready, state, syncTick]);

  // Act on Done / Snooze taken from a notification.
  const handleResponse = useCallback((identifier: string, actionId: string | undefined) => {
    if (!actionId) return;
    if (identifier === ACTION_DONE) {
      setState((current) => completeAction(current, actionId, new Date()));
    } else if (identifier === ACTION_SNOOZE) {
      setState((current) => snoozeAction(current, actionId, SNOOZE_MINUTES, new Date()));
    }
  }, []);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { actionId?: string } | undefined;
      handleResponse(response.actionIdentifier, data?.actionId);
    });
    return () => subscription.remove();
  }, [handleResponse]);

  // A response that arrived while the app was closed is handled once, on the next launch.
  useEffect(() => {
    if (!ready) return;
    (async () => {
      const last = await Notifications.getLastNotificationResponseAsync();
      if (!last) return;
      const identifier = last.notification.request.identifier;
      if (lastHandledResponse.current === identifier) return;
      lastHandledResponse.current = identifier;
      const data = last.notification.request.content.data as { actionId?: string } | undefined;
      handleResponse(last.actionIdentifier, data?.actionId);
    })().catch(() => undefined);
  }, [ready, handleResponse]);

  // Restore a saved sign-in and follow sign-in changes.
  useEffect(() => {
    if (!client) return;
    let active = true;
    currentUser(client)
      .then((restored) => {
        if (active) setUser(restored);
      })
      .catch(() => undefined);
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  // On sign-in, pull the cloud copy and merge in anything captured offline. Runs before the push effect.
  useEffect(() => {
    if (!client || !user) {
      lastSynced.current = null;
      return;
    }
    lastSynced.current = null;
    let active = true;
    pullState(client)
      .then((remote) => {
        if (!active) return;
        lastSynced.current = remote;
        setCloudError(null);
        setState((current) => mergeStates(current, remote));
      })
      .catch((error: unknown) => {
        if (active) setCloudError(error instanceof Error ? error.message : 'Could not reach the cloud.');
      })
      .finally(() => {
        if (active) setCloudSyncing(false);
      });
    return () => {
      active = false;
    };
  }, [client, user]);

  // Send changes to the cloud, one push at a time, each sending only what changed since the last confirmed copy.
  useEffect(() => {
    if (!client || !user || !ready) return;
    const snapshot = state;
    const userId = user.id;
    pushChain.current = pushChain.current
      .then(async () => {
        const previous = lastSynced.current;
        if (previous === null) return;
        await pushState(client, userId, snapshot, previous);
        lastSynced.current = snapshot;
        setCloudError(null);
      })
      .catch((error: unknown) => {
        setCloudError(error instanceof Error ? error.message : 'Could not save to the cloud.');
      });
  }, [client, user, ready, state]);

  const cloudSignIn = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      if (!client) return 'Cloud sync is not set up in this build.';
      try {
        await signInToCloud(client, email.trim(), password);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : 'Could not sign in.';
      }
    },
    [client],
  );

  const cloudSignUpAction = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      if (!client) return 'Cloud sync is not set up in this build.';
      try {
        const created = await signUpToCloud(client, email.trim(), password);
        return created === null ? 'Check your email to confirm your account, then sign in.' : null;
      } catch (error) {
        return error instanceof Error ? error.message : 'Could not create the account.';
      }
    },
    [client],
  );

  // Signing out keeps the phone's copy and stops syncing. Nothing is deleted from the cloud.
  const cloudSignOutAction = useCallback(async () => {
    if (client) await signOutOfCloud(client).catch(() => undefined);
    setUser(null);
    setCloudError(null);
  }, [client]);

  // Keep the "no tasks" nudge in step with the stored tasks and the setting.
  useEffect(() => {
    if (!ready) return;
    syncNudge(shouldNudge(state.actions, nudgeWhenEmpty)).catch(() => undefined);
  }, [ready, state.actions, nudgeWhenEmpty]);

  const setNudgeWhenEmpty = useCallback((enabled: boolean) => {
    setNudgeState(enabled);
    saveSettings({ nudgeWhenEmpty: enabled }).catch(() => undefined);
  }, []);

  const requestReminders = useCallback(async () => {
    const permission = await requestReminderPermission();
    setReminderPermission(permission);
    return permission;
  }, []);

  const saveCapture = useCallback(
    async (request: CaptureRequest): Promise<SaveResult> => {
      const validation = validateCapture(request);
      if (!validation.ok) return { ok: false, reason: validation.reason };

      if (request.confirmedDueAt !== null && reminderPermission !== 'granted') {
        const permission = await requestReminderPermission().catch(() => 'undetermined' as const);
        setReminderPermission(permission);
      }

      const now = new Date();
      // Compute from the latest saved state directly, so the result never depends on when React runs an updater.
      const result = applyCapture(stateRef.current, request, now);
      stateRef.current = result.state;
      setState(result.state);
      return { ok: true, memory: result.memory, action: result.action };
    },
    [reminderPermission],
  );

  const completeReminder = useCallback((actionId: string) => {
    setState((current) => completeAction(current, actionId, new Date()));
  }, []);

  const snoozeReminder = useCallback((actionId: string, minutes: number = SNOOZE_MINUTES) => {
    setState((current) => snoozeAction(current, actionId, minutes, new Date()));
  }, []);

  const setReminderTime = useCallback((actionId: string, dueAt: string) => {
    setState((current) => setActionDueAt(current, actionId, dueAt));
  }, []);

  const deleteEntry = useCallback((memoryId: string) => {
    setState((current) => deleteMemory(current, memoryId));
  }, []);

  const clearEverything = useCallback(async () => {
    await cancelAllReminders().catch(() => undefined);
    await clearState();
    setState(EMPTY_STATE);
  }, []);

  const cloud = useMemo<CloudStatus>(
    () => ({
      configured: client !== null,
      signedIn: user !== null,
      email: user?.email ?? null,
      syncing: cloudSyncing,
      error: cloudError,
      signIn: cloudSignIn,
      signUp: cloudSignUpAction,
      signOut: cloudSignOutAction,
    }),
    [client, user, cloudSyncing, cloudError, cloudSignIn, cloudSignUpAction, cloudSignOutAction],
  );

  const value = useMemo<MemoryContextValue>(
    () => ({
      ready,
      cloud,
      memories: state.memories,
      actions: state.actions,
      reminderPermission,
      nudgeWhenEmpty,
      setNudgeWhenEmpty,
      requestReminders,
      saveCapture,
      completeReminder,
      snoozeReminder,
      setReminderTime,
      deleteEntry,
      clearEverything,
    }),
    [ready, cloud, state, reminderPermission, nudgeWhenEmpty, setNudgeWhenEmpty, requestReminders, saveCapture, completeReminder, snoozeReminder, setReminderTime, deleteEntry, clearEverything],
  );

  return <MemoryContext.Provider value={value}>{children}</MemoryContext.Provider>;
}

export function useMemoryStore(): MemoryContextValue {
  const context = useContext(MemoryContext);
  if (!context) {
    throw new Error('useMemoryStore must be used inside MemoryProvider');
  }
  return context;
}
