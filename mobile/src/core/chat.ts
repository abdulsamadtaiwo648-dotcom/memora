import { interpretInstruction } from './interpret';
import { formatDueLabel } from './format';
import { searchMemories } from './search';
import type { MemoryState } from './types';

/** What the chat wants the app to do after replying. */
export type ChatAction =
  | { kind: 'none' }
  | { kind: 'note'; text: string }
  | { kind: 'reminder'; text: string }
  | { kind: 'complete'; actionId: string; title: string };

export interface ChatReply {
  text: string;
  action: ChatAction;
}

export const CHAT_GREETING =
  'Hello. Tell me something to remember, ask what is pending, ask what you saved, or say “done with …” when you finish a task.';

const GREETING = /^(hi|hello|hey|good (morning|afternoon|evening))\b/i;
const THANKS = /\b(thanks|thank you|thx)\b/i;
const HELP = /\b(help|what can you do)\b/i;
const COMPLETE = /^(?:i (?:have )?)?(?:done|finished|completed)\b\s*(?:with|the)?\s*(.*)$/i;
const PENDING = /\b(what (?:do|must|should|am|was) i (?:do|supposed|have to)|my (?:tasks?|reminders?|to ?do)|pending|what('s| is) next|anything to do|what do i have)\b/i;
const RECALL = /\b(what|who|when|where|remember|tell me|said|promise|learn|learned|captured?|saved?|did i)\b/i;

function cleanWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1);
}

/**
 * A conversational reply built only from stored memories and pending tasks.
 * It never invents a recollection: unknown topics are answered with "not saved".
 */
export function respondToMessage(message: string, state: MemoryState, now: Date): ChatReply {
  const text = message.trim();
  if (text.length === 0) return { text: 'Say something and I will help.', action: { kind: 'none' } };

  if (GREETING.test(text)) return { text: CHAT_GREETING, action: { kind: 'none' } };
  if (THANKS.test(text) && text.split(/\s+/).length <= 4) return { text: 'You are welcome.', action: { kind: 'none' } };
  if (HELP.test(text)) {
    return {
      text: 'I can save reminders (“Remind me to call Ada at 4pm”), keep notes, list what is pending, mark tasks done, and find things you saved. I only answer from what you have told me.',
      action: { kind: 'none' },
    };
  }

  const complete = COMPLETE.exec(text);
  if (complete) {
    const pending = state.actions.filter((action) => action.status === 'pending');
    const words = cleanWords(complete[1] ?? '');
    const matches = words.length === 0
      ? pending
      : pending.filter((action) => {
          const title = action.title.toLowerCase();
          return words.some((word) => title.includes(word));
        });
    if (matches.length === 1) {
      const [match] = matches;
      return {
        text: `Marked “${match.title}” as done.`,
        action: { kind: 'complete', actionId: match.id, title: match.title },
      };
    }
    if (matches.length > 1) {
      return {
        text: `Which one did you finish? ${matches.map((action) => `“${action.title}”`).join(', ')}.`,
        action: { kind: 'none' },
      };
    }
    return { text: 'I could not find a pending task with that name.', action: { kind: 'none' } };
  }

  if (PENDING.test(text)) {
    const pending = state.actions
      .filter((action) => action.status === 'pending')
      .sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
    if (pending.length === 0) {
      return { text: 'Nothing is pending. You are clear.', action: { kind: 'none' } };
    }
    const lines = pending.slice(0, 8).map((action) => `• ${action.title} — ${formatDueLabel(action.dueAt, now)}`);
    return { text: `You have ${pending.length} pending:\n${lines.join('\n')}`, action: { kind: 'none' } };
  }

  const interpretation = interpretInstruction(text, now);
  if (interpretation.isReminder) {
    return {
      text: 'Okay. Let me confirm the details with you before I set it.',
      action: { kind: 'reminder', text },
    };
  }

  if (RECALL.test(text) || text.endsWith('?')) {
    const outcome = searchMemories(text, state, now);
    if (outcome.hits.length > 0) {
      const lines = outcome.hits.slice(0, 3).map((hit) => `• “${hit.memory.text}”`);
      return {
        text: `I found ${outcome.hits.length} saved ${outcome.hits.length === 1 ? 'memory' : 'memories'}:\n${lines.join('\n')}`,
        action: { kind: 'none' },
      };
    }
    return {
      text: 'I do not have anything saved about that. I only answer from what you have told me.',
      action: { kind: 'none' },
    };
  }

  return { text: 'Saved as a note.', action: { kind: 'note', text } };
}
