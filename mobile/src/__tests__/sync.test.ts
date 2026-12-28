import { actionToRow, mergeStates, memoryToRow, planPush, rowToAction, rowToMemory } from '../core/sync';
import type { ActionItem, MemoryEntry, MemoryState } from '../core/types';

const memory = (id: string, text = 'Call Ada'): MemoryEntry => ({
  id,
  text,
  createdAt: '2026-12-30T10:00:00.000Z',
  category: 'Personal action',
  entities: [],
  source: 'text',
  actionId: null,
});

const action = (id: string, title = 'Call Ada'): ActionItem => ({
  id,
  memoryId: 'mem_1',
  title,
  category: 'Personal action',
  dueAt: null,
  status: 'pending',
  hazard: false,
  scheduledFor: null,
  notificationId: null,
  createdAt: '2026-12-30T10:00:00.000Z',
  completedAt: null,
});

describe('row mapping', () => {
  it('round-trips a memory through its row form', () => {
    const original = memory('mem_1');
    expect(rowToMemory({ ...memoryToRow(original, 'user-1') })).toEqual(original);
  });

  it('round-trips an action and keeps the owner off the app type', () => {
    const original = action('act_1');
    const row = actionToRow(original, 'user-1');
    expect(row.user_id).toBe('user-1');
    expect(rowToAction(row)).toEqual(original);
  });
});

describe('mergeStates', () => {
  it('keeps cloud copies and adds phone-only items', () => {
    const local: MemoryState = { memories: [memory('mem_1', 'old'), memory('mem_2')], actions: [] };
    const remote: MemoryState = { memories: [memory('mem_1', 'new')], actions: [action('act_1')] };
    const merged = mergeStates(local, remote);
    expect(merged.memories.map((item) => [item.id, item.text])).toEqual([
      ['mem_1', 'new'],
      ['mem_2', 'Call Ada'],
    ]);
    expect(merged.actions.map((item) => item.id)).toEqual(['act_1']);
  });
});

describe('planPush', () => {
  it('sends only changed and new items, and deletes removed ones', () => {
    const previous = [memory('mem_1'), memory('mem_2')];
    const next = [memory('mem_1', 'edited'), memory('mem_3')];
    const plan = planPush(next, previous);
    expect(plan.upserts.map((item) => item.id)).toEqual(['mem_1', 'mem_3']);
    expect(plan.deleteIds).toEqual(['mem_2']);
  });

  it('sends nothing when nothing changed', () => {
    const items = [memory('mem_1')];
    expect(planPush(items, items)).toEqual({ upserts: [], deleteIds: [] });
  });
});
