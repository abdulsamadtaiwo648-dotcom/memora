import type { SupabaseClient, User } from '@supabase/supabase-js';

import { actionToRow, memoryToRow, planPush, rowToAction, rowToMemory, type ActionRow, type MemoryRow } from '../core/sync';
import type { MemoryState } from '../core/types';

export async function signIn(client: SupabaseClient, email: string, password: string): Promise<User> {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new Error(error?.message ?? 'Could not sign in.');
  return data.user;
}

export async function signUp(client: SupabaseClient, email: string, password: string): Promise<User | null> {
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
  // Null means the project asks the user to confirm their email before signing in.
  return data.session ? data.user : null;
}

export async function signOut(client: SupabaseClient): Promise<void> {
  await client.auth.signOut();
}

export async function currentUser(client: SupabaseClient): Promise<User | null> {
  const { data } = await client.auth.getUser();
  return data.user ?? null;
}

/** Every memory and action this signed-in user owns in the cloud. */
export async function pullState(client: SupabaseClient): Promise<MemoryState> {
  const [memories, actions] = await Promise.all([
    client.from('memories').select('*').order('created_at', { ascending: true }),
    client.from('actions').select('*').order('created_at', { ascending: true }),
  ]);
  if (memories.error) throw new Error(memories.error.message);
  if (actions.error) throw new Error(actions.error.message);
  return {
    memories: (memories.data as MemoryRow[]).map(rowToMemory),
    actions: (actions.data as ActionRow[]).map(rowToAction),
  };
}

/** Sends only what changed since the last successful sync. */
export async function pushState(
  client: SupabaseClient,
  userId: string,
  next: MemoryState,
  previous: MemoryState,
): Promise<void> {
  const memoryPlan = planPush(next.memories, previous.memories);
  const actionPlan = planPush(next.actions, previous.actions);

  if (memoryPlan.upserts.length > 0) {
    const { error } = await client
      .from('memories')
      .upsert(memoryPlan.upserts.map((memory) => memoryToRow(memory, userId)), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (actionPlan.upserts.length > 0) {
    const { error } = await client
      .from('actions')
      .upsert(actionPlan.upserts.map((action) => actionToRow(action, userId)), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (memoryPlan.deleteIds.length > 0) {
    const { error } = await client.from('memories').delete().in('id', memoryPlan.deleteIds);
    if (error) throw new Error(error.message);
  }
  if (actionPlan.deleteIds.length > 0) {
    const { error } = await client.from('actions').delete().in('id', actionPlan.deleteIds);
    if (error) throw new Error(error.message);
  }
}
