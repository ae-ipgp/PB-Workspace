// What is coming up, what is late, and how busy the next weeks are.
import { daysBetween, weekStart, addDays } from './dates.js';
import { actionable } from './model.js';

/** Open deadlines and exams, soonest first. `days` is negative when overdue. */
export function agenda(data, todayKey) {
  const rows = [];
  for (const t of data.tasks) {
    if (!t.due || !actionable(t)) continue;
    rows.push({ kind: 'task', id: t.id, title: t.title, course: t.course, date: t.due, time: t.dueTime || '' });
  }
  for (const x of data.exams) {
    if (!x.date || x.status === 'completed') continue;
    rows.push({ kind: 'exam', id: x.id, title: '', course: x.course, date: x.date, time: x.time || '' });
  }
  return rows
    .map(row => ({ ...row, days: daysBetween(todayKey, row.date) }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '24').localeCompare(b.time || '24'));
}

/** Items that deserve an alert: within the lead window, or overdue within the last 30 days. */
export function alerts(data, todayKey, leadDays) {
  return agenda(data, todayKey).filter(row => row.days <= leadDays && row.days >= (row.kind === 'exam' ? 0 : -30));
}

/** Alerts not yet announced today; a notification fires at most once per item per day. */
export function unsentAlerts(data, todayKey, leadDays, sent = {}) {
  return alerts(data, todayKey, leadDays).filter(row => row.days >= -3 && sent[`${row.kind}:${row.id}`] !== todayKey);
}

/** Number of task deadlines and exams in each of the next `weeks` weeks (Monday start). */
export function workload(data, todayKey, weeks = 8) {
  const first = weekStart(todayKey);
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(first, i * 7);
    const end = addDays(start, 6);
    const within = date => date && date >= start && date <= end;
    return {
      start, end,
      tasks: data.tasks.filter(t => within(t.due)).length,
      exams: data.exams.filter(x => within(x.date)).length
    };
  });
}
