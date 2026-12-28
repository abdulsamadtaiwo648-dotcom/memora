import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ElementRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Notice, Screen } from '../components/ui';
import { CHAT_GREETING, respondToMessage } from '../core/chat';
import { interpretInstruction } from '../core/interpret';
import { isVoiceAvailable, startVoiceCapture, stopVoiceCapture } from '../services/speech';
import { useMemoryStore } from '../state/MemoryProvider';
import { colors, radius, space, type as typography } from '../theme/tokens';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  text: string;
}

export default function ChatScreen() {
  const { memories, actions, saveCapture, completeReminder } = useMemoryStore();
  const [messages, setMessages] = useState<Message[]>([{ id: 0, role: 'assistant', text: CHAT_GREETING }]);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const nextId = useRef(1);
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const voiceAvailable = isVoiceAvailable();

  useEffect(() => () => stopVoiceCapture(), []);

  function append(role: Message['role'], text: string) {
    const id = nextId.current++;
    setMessages((current) => [...current, { id, role, text }]);
  }

  function send(raw: string) {
    const text = raw.trim();
    if (text.length === 0) return;
    const now = new Date();
    const reply = respondToMessage(text, { memories, actions }, now);
    append('user', text);
    append('assistant', reply.text);
    setInput('');

    const action = reply.action;
    if (action.kind === 'note') {
      const interpretation = interpretInstruction(action.text, now);
      void saveCapture({
        interpretation,
        source: 'text',
        confirmedAction: '',
        confirmedDueAt: null,
        confirmedCategory: interpretation.category,
      });
    } else if (action.kind === 'reminder') {
      router.push({ pathname: '/confirm', params: { text: action.text, source: 'text' } });
    } else if (action.kind === 'complete') {
      completeReminder(action.actionId);
    }
  }

  async function toggleVoice() {
    if (listening) {
      stopVoiceCapture();
      setListening(false);
      return;
    }
    setListening(true);
    const started = await startVoiceCapture({
      onPartial: (partial) => setInput(partial),
      onFinal: (final) => {
        setListening(false);
        send(final);
      },
      onError: (reason) => {
        setListening(false);
        append('assistant', reason);
      },
      onEnd: () => setListening(false),
    });
    if (!started) setListening(false);
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>Chat with MEMORA</Text>
        <View style={styles.back} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroller}
          style={styles.flex}
          contentContainerStyle={styles.thread}
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((message) => (
            <View key={message.id} style={[styles.bubbleRow, message.role === 'user' && styles.bubbleRowUser]}>
              <View style={[styles.bubble, message.role === 'user' ? styles.bubbleUser : styles.bubbleAssistant]}>
                <Text style={message.role === 'user' ? styles.textUser : styles.textAssistant}>{message.text}</Text>
              </View>
            </View>
          ))}
          <Notice tone="info">I answer only from what you have saved on this phone. I do not invent conversations.</Notice>
        </ScrollView>

        <View style={styles.inputBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={listening ? 'Stop listening' : 'Speak'}
            disabled={!voiceAvailable}
            onPress={() => void toggleVoice()}
            style={[styles.iconButton, listening && styles.iconButtonActive, !voiceAvailable && styles.disabled]}
          >
            <Ionicons name={listening ? 'stop' : 'mic'} size={20} color={listening ? '#15110E' : colors.accentStrong} />
          </Pressable>
          <TextInput
            accessibilityLabel="Message MEMORA"
            value={input}
            onChangeText={setInput}
            placeholder="Message MEMORA"
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            multiline
            onSubmitEditing={() => send(input)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            disabled={input.trim().length === 0}
            onPress={() => send(input)}
            style={[styles.send, input.trim().length === 0 && styles.disabled]}
          >
            <Ionicons name="arrow-up" size={20} color="#15110E" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  thread: {
    paddingVertical: space.lg,
    gap: space.md,
  },
  bubbleRow: {
    flexDirection: 'row',
  },
  bubbleRowUser: {
    justifyContent: 'flex-end',
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  bubbleUser: {
    backgroundColor: colors.accent,
  },
  bubbleAssistant: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  textUser: {
    ...typography.body,
    color: '#15110E',
  },
  textAssistant: {
    ...typography.body,
    color: colors.text,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 16,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
});
