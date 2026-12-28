import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Body, Button, Card, Notice, Screen, SectionLabel } from '../components/ui';
import { isVoiceAvailable } from '../services/speech';
import { countScheduledNotifications, scheduleTestReminder } from '../services/reminders';
import { useMemoryStore } from '../state/MemoryProvider';
import { colors, space, type as typography } from '../theme/tokens';

const PERMISSION_TEXT = {
  granted: 'Allowed. Reminders will appear as Android notifications.',
  denied: 'Blocked. Turn notifications on for MEMORA in Android settings.',
  undetermined: 'Not asked yet.',
} as const;

export default function SettingsScreen() {
  const { reminderPermission, requestReminders, clearEverything, memories, nudgeWhenEmpty, setNudgeWhenEmpty, cloud } = useMemoryStore();
  const [busy, setBusy] = useState(false);
  const voice = isVoiceAvailable();
  const [scheduledCount, setScheduledCount] = useState<number | null>(null);
  const [testStatus, setTestStatus] = useState<string | null>(null);

  async function refreshCount() {
    setScheduledCount(await countScheduledNotifications().catch(() => null));
  }

  useEffect(() => {
    let active = true;
    countScheduledNotifications()
      .catch(() => null)
      .then((count) => {
        if (active) setScheduledCount(count);
      });
    return () => {
      active = false;
    };
  }, [memories.length, reminderPermission]);

  async function sendTest() {
    setTestStatus(null);
    try {
      await scheduleTestReminder();
      setTestStatus('Test scheduled. It should appear in about one minute. You can close the app.');
      await refreshCount();
    } catch {
      setTestStatus('Could not schedule the test. Allow notifications first.');
    }
  }

  async function allow() {
    setBusy(true);
    await requestReminders();
    setBusy(false);
  }

  function confirmClear() {
    Alert.alert(
      'Clear all memories?',
      'This deletes every captured memory and cancels every reminder on this device. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear all', style: 'destructive', onPress: () => void clearEverything() },
      ],
    );
  }

  return (
    <Screen>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>Settings and privacy</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SectionLabel>Reminders</SectionLabel>
        <Card>
          <Body>{PERMISSION_TEXT[reminderPermission]}</Body>
          {reminderPermission !== 'granted' ? (
            <Button label="Allow notifications" onPress={() => void allow()} disabled={busy} style={styles.spaced} />
          ) : null}
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Body>No tasks nudge</Body>
              <Body muted>When nothing is pending, MEMORA sends a reminder every 5 minutes to tell you so.</Body>
            </View>
            <Switch
              accessibilityLabel="Remind me every 5 minutes when I have no tasks"
              value={nudgeWhenEmpty}
              onValueChange={setNudgeWhenEmpty}
              trackColor={{ false: colors.surfaceRaised, true: colors.accent }}
              thumbColor={colors.text}
            />
          </View>
        </Card>

        <Card>
          <Body muted>Scheduled on this phone: {scheduledCount === null ? 'unknown' : scheduledCount}</Body>
          <Button label="Send a test reminder in 1 minute" variant="secondary" onPress={() => void sendTest()} style={styles.spaced} />
          {testStatus ? <Body muted>{testStatus}</Body> : null}
        </Card>

        <SectionLabel>Cloud</SectionLabel>
        <Card>
          <Body muted>{cloud.configured ? (cloud.signedIn ? `Syncing as ${cloud.email ?? 'your account'}.` : 'Sign in to sync your memories to Supabase.') : 'Cloud sync is not set up in this build.'}</Body>
          <Button label="Cloud account" variant="secondary" onPress={() => router.push('/account')} style={styles.spaced} />
        </Card>

        <SectionLabel>Voice</SectionLabel>
        <Card>
          <Body>
            {voice
              ? 'Speech recognition is available. Tap the microphone to speak, and tap again to finish.'
              : 'Speech recognition is not available in this build. Typed capture works everywhere.'}
          </Body>
        </Card>

        <SectionLabel>Privacy</SectionLabel>
        <Card>
          <Body muted>Captured text and reminders are stored only on this device in this version.</Body>
          <Body muted>MEMORA does not upload what you say or type.</Body>
          <Body muted>Search returns only memories you saved. It never invents a conversation.</Body>
          <Button label="Clear all memories" variant="danger" onPress={confirmClear} disabled={memories.length === 0} style={styles.spaced} />
        </Card>

        <SectionLabel>Safety</SectionLabel>
        <Notice tone="warning">
          MEMORA is a memory aid, not a safety system. A reminder can be late, missed or cancelled by Android. It does not replace
          direct supervision of cooking, heat, water, children, medication or any other hazard.
        </Notice>

        <Text style={styles.footer}>MEMORA 0.1.0 · Android-first</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: space.sm,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    ...typography.heading,
    color: colors.text,
  },
  content: {
    paddingBottom: space.xxl,
    gap: space.sm,
  },
  spaced: {
    marginTop: space.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.lg,
  },
  switchText: {
    flex: 1,
    gap: space.xs,
  },
  footer: {
    ...typography.caption,
    color: colors.textFaint,
    textAlign: 'center',
    marginTop: space.xl,
  },
});
