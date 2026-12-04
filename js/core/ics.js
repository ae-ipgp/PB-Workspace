// Calendar (.ics) export, so a phone calendar can remind you even when the app is closed.
import { addDays, isTime } from './dates.js';
import { actionable } from './model.js';

export const escapeText = value => String(value ?? '')
  .replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/([;,])/g, '\\$1');

/** RFC 5545 limits lines to 75 octets; continuation lines start with a space. */
export function fold(line) {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    if (size + bytes > 74) { out += '\r\n '; size = 1; }
    out += ch;
    size += bytes;
  }
  return out;
}

const compactDate = date => date.replace(/-/g, '');
const compactTime = time => time.replace(':', '') + '00';

function plusHours(time, hours) {
  const [h, m] = time.split(':').map(Number);
  return `${String(Math.min(23, h + hours)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** events: {uid, title, date, time?, endTime?, location?, description?} */
export function buildCalendar(events, { leadDays = 1, stamp = new Date() } = {}) {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PB Workspace//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    lines.push('BEGIN:VEVENT', `UID:${event.uid}@pb-workspace`, `DTSTAMP:${dtstamp}`);
    if (isTime(event.time)) {
      const end = isTime(event.endTime) && event.endTime > event.time ? event.endTime : plusHours(event.time, 1);
      lines.push(`DTSTART:${compactDate(event.date)}T${compactTime(event.time)}`, `DTEND:${compactDate(event.date)}T${compactTime(end)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(event.date)}`, `DTEND;VALUE=DATE:${compactDate(addDays(event.date, 1))}`);
    }
    lines.push(`SUMMARY:${escapeText(event.title)}`);
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
    if (leadDays > 0) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(event.title)}`, `TRIGGER:-P${leadDays}D`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function calendarEvents(data, examTitle = 'Final exam') {
  const links = item => (item.links || []).map(l => l.url);
  const describe = item => [item.notes, ...links(item)].filter(Boolean).join('\n');
  return [
    ...data.tasks.filter(t => t.due && actionable(t)).map(t => ({
      uid: t.id, title: `${t.course} · ${t.title}`, date: t.due, time: t.dueTime, description: describe(t)
    })),
    ...data.exams.filter(x => x.date && x.status !== 'completed').map(x => ({
      uid: x.id, title: `${examTitle} · ${x.course}`, date: x.date, time: x.time, endTime: x.endTime,
      location: x.venue, description: describe(x)
    }))
  ];
}
