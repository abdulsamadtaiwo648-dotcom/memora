import type { ActionItem, Category, MemoryEntry, MemoryState } from './types';

/** Rows exactly as the Supabase tables store them. */
export interface MemoryRow {
  id: string;
  user_id: string;
  text: string;
  created_at: string;
  category: Category;
  entities: string[];
  source: 'voice' | 'text';
  action_id: string | null;
}

export interface ActionRow {
  id: string;
  user_id: string;
  memory_id: string;
  title: string;
  category: Category;
  due_at: string | null;
  status: 'pending' | 'done';
  hazard: boolean;
  scheduled_for: string | null;
  notification_id: string | null;
  created_at: string;
  completed_at: string | null;
}

export function memoryToRow(memory: MemoryEntry, userId: string): MemoryRow {
  return {
    id: memory.id,
    user_id: userId,
    text: memory.text,
    created_at: memory.createdAt,
    category: memory.category,
    entities: memory.entities,
    source: memory.source,
    action_id: memory.actionId,
  };
}

export function rowToMemory(row: MemoryRow): MemoryEntry {
  return {
    id: row.id,
    text: row.text,
    createdAt: row.created_at,
    category: row.category,
    entities: row.entities,
    source: row.source,
    actionId: row.action_id,
  };
}

export function actionToRow(action: ActionItem, userId: string): ActionRow {
  return {
    id: action.id,
    user_id: userId,
    memory_id: action.memoryId,
    title: action.title,
    category: action.category,
    due_at: action.dueAt,
    status: action.status,
    hazard: action.hazard,
    scheduled_for: action.scheduledFor,
    notification_id: action.notificationId,
    created_at: action.createdAt,
    completed_at: action.completedAt,
  };
}

export function rowToAction(row: ActionRow): ActionItem {
  return {
    id: row.id,
    memoryId: row.memory_id,
    title: row.title,
    category: row.category,
    dueAt: row.due_at,
    status: row.status,
    hazard: row.hazard,
    scheduledFor: row.scheduled_for,
    notificationId: row.notification_id,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

/**
 * Combines what is on the phone with what is in the cloud.
 * Cloud copies win for items both sides have. Items only on the phone (captured offline) are kept.
 */
export function mergeStates(local: MemoryState, remote: MemoryState): MemoryState {
  const remoteMemoryIds = new Set(remote.memories.map((memory) => memory.id));
  const remoteActionIds = new Set(remote.actions.map((action) => action.id));
  return {
    memories: [...remote.memories, ...local.memories.filter((memory) => !remoteMemoryIds.has(memory.id))],
    actions: [...remote.actions, ...local.actions.filter((action) => !remoteActionIds.has(action.id))],
  };
}

export interface PushPlan<T> {
  upserts: T[];
  deleteIds: string[];
}

/** Works out which items changed since the last sync, so only those are sent. */
export function planPush<T extends { id: string }>(next: T[], previous: T[]): PushPlan<T> {
  const previousById = new Map(previous.map((item) => [item.id, JSON.stringify(item)]));
  const nextIds = new Set(next.map((item) => item.id));
  const upserts = next.filter((item) => previousById.get(item.id) !== JSON.stringify(item));
  const deleteIds = previous.filter((item) => !nextIds.has(item.id)).map((item) => item.id);
  return { upserts, deleteIds };
}
