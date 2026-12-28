import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Card, Field, Notice, Screen, SectionLabel, Title } from '../components/ui';
import { useMemoryStore } from '../state/MemoryProvider';
import { space } from '../theme/tokens';

export default function AccountScreen() {
  const { cloud } = useMemoryStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger' | 'success'; text: string } | null>(null);

  async function run(action: (address: string, secret: string) => Promise<string | null>, success: string) {
    if (email.trim().length === 0 || password.length < 6) {
      setMessage({ tone: 'danger', text: 'Enter an email and a password of at least 6 characters.' });
      return;
    }
    setBusy(true);
    const problem = await action(email, password);
    setBusy(false);
    if (problem) {
      setMessage({ tone: 'danger', text: problem });
    } else {
      setPassword('');
      setMessage({ tone: 'success', text: success });
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Title>Cloud account</Title>
      <Body muted>Sign in to keep your memories in your Supabase database and sync them. Without an account, everything stays on this phone.</Body>

      {!cloud.configured ? (
        <Notice tone="warning">This build has no cloud settings, so sync is off. Everything still works on this phone.</Notice>
      ) : cloud.signedIn ? (
        <Card accent>
          <SectionLabel>Signed in</SectionLabel>
          <Body>{cloud.email ?? 'Your account'}</Body>
          <Body muted>{cloud.syncing ? 'Syncing…' : 'Changes sync automatically.'}</Body>
          {cloud.error ? <Notice tone="danger">{cloud.error}</Notice> : null}
          <Button label="Sign out" variant="secondary" onPress={() => void cloud.signOut()} style={styles.spaced} />
        </Card>
      ) : (
        <Card>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="you@example.com"
          />
          <View style={styles.spaced}>
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="password"
              placeholder="At least 6 characters"
            />
          </View>
          <Button
            label="Sign in"
            disabled={busy}
            onPress={() => void run(cloud.signIn, 'Signed in. Your memories will sync.')}
            style={styles.spaced}
          />
          <Button
            label="Create account"
            variant="secondary"
            disabled={busy}
            onPress={() => void run(cloud.signUp, 'Account created.')}
            style={styles.spaced}
          />
        </Card>
      )}

      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      <Button label="Back" variant="secondary" onPress={() => router.back()} style={styles.spaced} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  spaced: { marginTop: space.md },
});
