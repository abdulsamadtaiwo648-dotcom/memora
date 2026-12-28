import { respondToMessage } from '../core/chat';
import { applyCapture, EMPTY_STATE } from '../core/store';
import { interpretInstruction } from '../core/interpret';
import { shouldNudge, NUDGE_INTERVAL_SECONDS } from '../core/nudge';
import type { MemoryState } from '../core/types';

const NOW = new Date(2026, 11, 30, 10, 0, 0);

function stateWith(texts: string[]): MemoryState {
  return texts.reduce((state, text) => {
    const interpretation = interpretInstruction(text, NOW);
    return applyCapture(
      state,
      {
        interpretation,
        source: 'text',
        confirmedAction: interpretation.action,
        confirmedDueAt: interpretation.dueAt,
        confirmedCategory: interpretation.category,
      },
      NOW,
    ).state;
  }, EMPTY_STATE);
}

describe('respondToMessage', () => {
  it('greets without touching data', () => {
    const reply = respondToMessage('Hi there', EMPTY_STATE, NOW);
    expect(reply.action.kind).toBe('none');
    expect(reply.text).toContain('Hello');
  });

  it('says nothing is pending when there are no tasks', () => {
    expect(respondToMessage('What do I have to do?', EMPTY_STATE, NOW).text).toBe('Nothing is pending. You are clear.');
  });

  it('lists pending tasks', () => {
    const state = stateWith(['Remind me to call Ada in 2 hours']);
    const reply = respondToMessage('what is pending', state, NOW);
    expect(reply.text).toContain('You have 1 pending');
    expect(reply.text).toContain('Call Ada');
  });

  it('asks the app to confirm a reminder', () => {
    const reply = respondToMessage('Remind me to take my pills at 8pm', EMPTY_STATE, NOW);
    expect(reply.action).toEqual({ kind: 'reminder', text: 'Remind me to take my pills at 8pm' });
  });

  it('saves plain statements as notes', () => {
    const reply = respondToMessage('Python lists are mutable', EMPTY_STATE, NOW);
    expect(reply.action).toEqual({ kind: 'note', text: 'Python lists are mutable' });
  });

  it('answers recall only from stored memories', () => {
    const state = stateWith(['My sister said the Python interview moved to Friday']);
    expect(respondToMessage('What did my sister tell me about Python?', state, NOW).text).toContain('Python interview');
    expect(respondToMessage('What did I promise the bank?', state, NOW).text).toContain('do not have anything saved');
  });

  it('marks a named pending task as done', () => {
    const state = stateWith(['Remind me to spread the clothes in five minutes']);
    const reply = respondToMessage('done with the clothes', state, NOW);
    expect(reply.action.kind).toBe('complete');
  });

  it('asks which task when several match', () => {
    const state = stateWith(['Remind me to call Ada at 4pm', 'Remind me to call Bola at 5pm']);
    const reply = respondToMessage('I finished the call', state, NOW);
    expect(reply.action.kind).toBe('none');
    expect(reply.text).toContain('Which one');
  });
});

describe('shouldNudge', () => {
  it('nudges only when enabled and nothing is pending', () => {
    expect(shouldNudge([], true)).toBe(true);
    expect(shouldNudge([], false)).toBe(false);
    const state = stateWith(['Remind me to rest in 5 minutes']);
    expect(shouldNudge(state.actions, true)).toBe(false);
  });

  it('nudges every five minutes', () => {
    expect(NUDGE_INTERVAL_SECONDS).toBe(300);
  });
});
