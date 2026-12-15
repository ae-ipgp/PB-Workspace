import { courseTitle } from '../core/model.js';
import { html } from '../core/html.js';
import { formatDate, formatTime, daysUntil } from '../core/dates.js';
import { actionable, needsSubmission, linkLabel } from '../core/model.js';
import { t, locale } from '../i18n/index.js';
import { store } from '../store.js';
import { icon } from './icons.js';

/** The chosen campus, or a prompt to choose one. */
export const campusName = () => store.data.profile.campus || t('settings.campusUnset');
// Records just ticked off: their cards play a short celebration when redrawn.
const fresh = new Set();
export const markFresh = id => { fresh.add(id); setTimeout(() => fresh.delete(id), 1400); };
export const isFresh = id => fresh.has(id);

export const courseOf = id => store.data.courses.find(c => c.id === id)
  || { id: id || '?', name: t('course.unknown'), color: '#657c9c', lecturer: '' };
export const courseName = course => courseTitle(course, t('course.electiveShort'));
export const courseTag = id => html`<span class="code-tag" style="--c:${courseOf(id).color}">${id}</span>`;
export const date = (key, options) => formatDate(key, locale(), options);
export const time = value => formatTime(value, locale());

export function relativeDay(days) {
  if (days === null) return '';
  if (days === 0) return t('day.today');
  if (days === 1) return t('day.tomorrow');
  return days > 1 ? t('day.left', { n: days }) : t('day.late', { n: -days });
}

export function pageHead(title, subtitle, actions) {
  const name = store.data.profile.displayName;
  return html`<div class="page-head"><div>
      <p class="eyebrow">${name ? `${name} • ` : ''}${campusName()}</p>
      <h1>${title}</h1>${subtitle ? html`<p class="subtitle">${subtitle}</p>` : ''}</div>
    ${actions ? html`<div class="head-actions">${actions}</div>` : ''}</div>`;
}

export const empty = (title, text, action, iconName = 'check') =>
  html`<div class="empty">${icon(iconName)}<strong>${title}</strong>${text ? html`<span>${text}</span>` : ''}${action || ''}</div>`;

export const linkChips = links => (links || []).map(link => html`
  <a class="chip info" href="${link.url}" target="_blank" rel="noopener noreferrer" title="${link.url}">${icon('link')}<span>${linkLabel(link)}</span></a>`);

export function dueChip(task) {
  if (!task.due) return html`<span class="chip">${t('day.none')}</span>`;
  const days = daysUntil(task.due);
  const tone = !actionable(task) ? 'ok' : days < 0 ? 'bad' : days <= 7 ? 'warn' : '';
  return html`<span class="chip ${tone}">${date(task.due)}${task.dueTime ? ` · ${time(task.dueTime)}` : ''}</span>`;
}

export function taskCard(task) {
  const course = courseOf(task.course);
  const days = task.due ? daysUntil(task.due) : null;
  const done = !actionable(task);
  const steps = task.checklist;
  return html`<article class="task ${done ? 'done' : ''} ${isFresh(task.id) ? 'fresh' : ''}" style="--c:${course.color}">
    <button type="button" class="check" data-action="toggle-complete" data-id="${task.id}" aria-pressed="${String(task.completed)}"
      aria-label="${t(task.completed ? 'task.unmarkDone' : 'task.markDone')}: ${task.title}" title="${t(task.completed ? 'task.unmarkDone' : 'task.markDone')}">${task.completed ? icon('check') : ''}</button>
    <div class="task-main">
      <button type="button" class="task-title" data-action="edit-task" data-id="${task.id}">${task.title}</button>
      <div class="task-meta">${courseTag(task.course)}<span>${task.number || 'PB'}</span><span>· ${t(`type.${task.type}`)}</span>${task.group ? html`<span>· ${task.group}</span>` : ''}</div>
    </div>
    <div class="task-side">${dueChip(task)}
      <span class="muted">${done ? t('task.done') : relativeDay(days)}</span>
      ${needsSubmission(task) ? html`<button type="button" class="btn sm toggle-submit ${task.submitted ? 'on' : ''}" data-action="toggle-submitted" data-id="${task.id}" aria-pressed="${String(task.submitted)}">
        ${icon(task.submitted ? 'check' : 'upload')}${t(task.submitted ? 'task.submitted' : 'task.markSubmitted')}</button>` : ''}
    </div>
    <div class="task-extra">${steps.length ? html`<span class="chip">${icon('list')}${steps.filter(s => s.done).length}/${steps.length}</span>` : ''}${linkChips(task.links)}${task.notes ? html`<span class="muted">${task.notes}</span>` : ''}</div>
  </article>`;
}

export function dateBlock(key, exam = false) {
  return html`<span class="date-block ${exam ? 'exam' : ''}"><b>${key ? date(key, { day: 'numeric' }) : '–'}</b><span>${key ? date(key, { month: 'short' }) : ''}</span></span>`;
}
