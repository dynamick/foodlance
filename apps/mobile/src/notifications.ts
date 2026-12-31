import type * as NotificationsModule from 'expo-notifications';

/*
 * Local reminders (no server, no push token): an evening nudge to look at the day and a
 * weekly weigh-in reminder. Texts stay generic on purpose: notifications show on the
 * lock screen, so they never contain kcal, weight or dish names (health data).
 */

// The native module exists only in builds made after it was added; older dev builds
// must keep working, so it is loaded defensively.
let N: typeof NotificationsModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  N = require('expo-notifications') as typeof NotificationsModule;
} catch {
  N = null;
}

export const remindersAvailable = N !== null;

const CHANNEL_ID = 'reminders';
export const EVENING_HOUR = 21;
export const WEIGH_IN_HOUR = 8;

/** Asks the system permission (after a tap on a switch). True when notifications can be shown. */
export async function ensureReminderPermission(): Promise<boolean> {
  if (!N) return false;
  const current = await N.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await N.requestPermissionsAsync()).granted;
}

export interface ReminderPlan {
  evening: boolean;
  /** JS weekday (0 = Sunday) of the weekly weigh-in, or null for no weigh-in reminder. */
  weighInWeekday: number | null;
}

/** Replaces every scheduled reminder with the given plan. */
export async function syncReminders(plan: ReminderPlan): Promise<void> {
  if (!N) return;
  await N.cancelAllScheduledNotificationsAsync();
  if (!plan.evening && plan.weighInWeekday === null) return;
  if (!(await N.getPermissionsAsync()).granted) return;

  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Promemoria',
    importance: N.AndroidImportance.DEFAULT,
  });
  if (plan.evening) {
    await N.scheduleNotificationAsync({
      content: { title: 'Com’è andata oggi?', body: 'Guarda il riepilogo della giornata.', data: { screen: 'day' } },
      trigger: { type: N.SchedulableTriggerInputTypes.DAILY, channelId: CHANNEL_ID, hour: EVENING_HOUR, minute: 0 },
    });
  }
  if (plan.weighInWeekday !== null) {
    await N.scheduleNotificationAsync({
      content: { title: 'È il giorno della pesata', body: 'Pesati prima di colazione e registra il peso.', data: { screen: 'day' } },
      trigger: {
        type: N.SchedulableTriggerInputTypes.WEEKLY,
        channelId: CHANNEL_ID,
        // expo-notifications counts weekdays from 1 = Sunday.
        weekday: plan.weighInWeekday + 1,
        hour: WEIGH_IN_HOUR,
        minute: 0,
      },
    });
  }
}

/** Calls `onOpen` when the user taps a reminder (also when it launched the app). */
export function onReminderOpened(onOpen: () => void): () => void {
  if (!N) return () => undefined;
  const opened = (r: NotificationsModule.NotificationResponse | null) => {
    if (r?.notification.request.content.data?.screen === 'day') onOpen();
  };
  try {
    opened(N.getLastNotificationResponse());
    N.clearLastNotificationResponse();
    const sub = N.addNotificationResponseReceivedListener((r) => {
      opened(r);
      N?.clearLastNotificationResponse();
    });
    return () => sub.remove();
  } catch {
    // Native module missing in an older build: reminders are simply off.
    return () => undefined;
  }
}
