import * as Notifications from 'expo-notifications';

import { NUDGE_INTERVAL_SECONDS } from '../core/nudge';
import { REMINDER_CHANNEL_ID } from './reminders';

const NUDGE_KIND = 'nudge';

function isNudge(request: Notifications.NotificationRequest): boolean {
  const data = request.content.data as { kind?: string } | undefined;
  return data?.kind === NUDGE_KIND;
}

/**
 * Keeps one repeating "nothing to do" notification scheduled while wanted, and removes it otherwise.
 * Scheduled with the OS, so it keeps firing when the app is closed.
 */
export async function syncNudge(wanted: boolean): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existing = scheduled.filter(isNudge);

  if (!wanted) {
    for (const request of existing) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier);
    }
    return;
  }

  if (existing.length === 0) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'MEMORA',
        body: 'You have no tasks right now. Tell me something to remember.',
        data: { kind: NUDGE_KIND },
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: NUDGE_INTERVAL_SECONDS,
        repeats: true,
        channelId: REMINDER_CHANNEL_ID,
      },
    });
  }
}
