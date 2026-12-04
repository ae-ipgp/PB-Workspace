// Browser notifications for approaching deadlines. These fire only while the app is open or
// recently used; the calendar (.ics) export covers reminders when it is closed.
import { today } from '../core/dates.js';
import { unsentAlerts } from '../core/reminders.js';
import { store, readJSON, writeJSON } from '../store.js';

const SENT = 'pb-ws-notified';

export const supported = () => 'Notification' in window;
export const permission = () => (supported() ? Notification.permission : 'denied');
export const requestPermission = async () => (supported() ? Notification.requestPermission() : 'denied');

async function show(title, body, tag) {
  const options = { body, tag, icon: './icons/icon-192.png' };
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration?.showNotification) return registration.showNotification(title, options);
  return new Notification(title, options);
}

/** describe(row) -> {title, body} supplies translated wording. */
export async function checkReminders(describe) {
  if (!store.prefs.reminders || permission() !== 'granted') return;
  const todayKey = today();
  const sent = readJSON(SENT, {});
  const due = unsentAlerts(store.data, todayKey, store.prefs.leadDays, sent).slice(0, 3);
  for (const row of due) {
    const { title, body } = describe(row);
    try {
      await show(title, body, `pb-${row.kind}-${row.id}`);
      sent[`${row.kind}:${row.id}`] = todayKey;
    } catch { return; }
  }
  if (due.length) writeJSON(SENT, Object.fromEntries(Object.entries(sent).filter(([, day]) => day === todayKey)));
}
