import type { ActionItem } from './types';

export const NUDGE_INTERVAL_SECONDS = 300;

/** A nudge is wanted only when the user has switched it on and nothing is pending. */
export function shouldNudge(actions: readonly ActionItem[], enabled: boolean): boolean {
  if (!enabled) return false;
  return !actions.some((action) => action.status === 'pending');
}
