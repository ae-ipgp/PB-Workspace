import { html } from '../core/html.js';
import { daysUntil, formatTimeRange, duration } from '../core/dates.js';
import { t, locale } from '../i18n/index.js';
import { store, save } from '../store.js';
import { formatTopics } from '../core/model.js';
import { pageHead, empty, courseOf, courseTag, date, linkChips, relativeDay, courseName, isFresh, markFresh } from '../ui/components.js';
import { semesterComplete } from '../core/model.js';
import { celebrateDone } from '../ui/finish.js';
import { icon } from '../ui/icons.js';

const order = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '24').localeCompare(b.time || '24');

function statusChip(exam) {
  if (exam.status === 'completed') return html`<span class="chip ok">${icon('check')}${t('exam.done')}</span>`;
  if (!exam.date) return html`<span class="chip">${t('exam.noDate')}</span>`;
  const days = daysUntil(exam.date);
  return html`<span class="chip ${days < 0 ? 'bad' : days <= 14 ? 'warn' : 'info'}">${days < 0 ? t('exam.passed') : relativeDay(days)}</span>`;
}

function lengthText(exam) {
  const length = duration(exam.time, exam.endTime);
  if (!length) return '';
  return [
    length.hours ? t('exam.hours', { n: length.hours }) : '',
    length.minutes ? t('exam.minutes', { n: length.minutes }) : ''
  ].filter(Boolean).join(' ');
}

function card(exam) {
  const course = courseOf(exam.course);
  const range = formatTimeRange(exam.time, exam.endTime, locale());
  const length = lengthText(exam);
  const topics = formatTopics(exam.topics);
  const hasNotes = exam.links.length || exam.notes;
  return html`<article class="card exam-card ${isFresh(exam.id) ? 'fresh' : ''} ${exam.status === 'completed' ? 'finished' : ''}" style="--c:${course.color}">
    <div class="exam-date">${exam.date
      ? html`<span>${date(exam.date, { weekday: 'short' })}</span><b>${date(exam.date, { day: 'numeric' })}</b><span>${date(exam.date, { month: 'short' })}</span>`
      : html`<b>–</b><span>TBA</span>`}</div>
    <div class="exam-body">
      <div><h3>${courseName(course)}</h3>${courseTag(exam.course)}</div>
      <div class="exam-facts">
        <span>${icon('calendar')}${exam.date ? date(exam.date, { day: 'numeric', month: 'long', year: 'numeric' }) : t('exam.noDate')}</span>
        <span>${icon('clock')}${range || t('exam.noTime')}${length ? ` (${length})` : ''}</span>
        ${exam.venue ? html`<span>${icon('pin')}${exam.venue}</span>` : ''}
        ${topics ? html`<span>${icon('book')}${t('exam.topicList', { list: topics })}</span>` : ''}
      </div>
      ${hasNotes ? html`<div class="exam-notes"><h4>${t('exam.prep')}</h4>
        ${exam.links.length ? html`<div class="row">${linkChips(exam.links)}</div>` : ''}
        ${exam.notes ? html`<p>${exam.notes}</p>` : ''}</div>` : ''}
    </div>
    <div class="exam-side">${statusChip(exam)}
      <button type="button" class="btn sm" data-action="edit-exam" data-id="${exam.id}">${icon('edit')}${t('common.edit')}</button>
      ${exam.date && exam.status !== 'completed' ? html`<button type="button" class="btn sm ghost" data-action="export-exam" data-id="${exam.id}">${icon('calendar-plus')}${t('exam.addToCalendar')}</button>` : ''}
      <button type="button" class="btn sm ghost" data-action="toggle-exam" data-id="${exam.id}">${t(exam.status === 'completed' ? 'exam.reopen' : 'exam.markDone')}</button>
    </div>
  </article>`;
}

export function render() {
  const upcoming = store.data.exams.filter(x => x.status !== 'completed').sort(order);
  const done = store.data.exams.filter(x => x.status === 'completed').sort(order);
  const undated = upcoming.some(x => !x.date);
  return html`${pageHead(t('nav.exams'), t('exam.subtitle', { done: done.length, total: store.data.exams.length }),
    html`<button type="button" class="btn primary" data-action="add-exam">${icon('plus')}${t('exam.add')}</button>`)}
    ${undated ? html`<div class="banner">${icon('info')}<div>${t('exam.hint')}</div></div>` : ''}
    ${!store.data.exams.length ? empty(t('exam.none'), t('exam.noneHelp'), html`<button type="button" class="btn sm" data-action="add-exam">${t('exam.add')}</button>`, 'cap') : ''}
    ${upcoming.length ? html`<h2 class="group-title">${t('exam.upcoming')} · ${upcoming.length}</h2><div class="exam-grid">${upcoming.map(card)}</div>` : ''}
    ${done.length ? html`<h2 class="group-title">${t('exam.done')} · ${done.length}</h2><div class="exam-grid">${done.map(card)}</div>` : ''}`;
}

export const actions = {
  'toggle-exam': button => {
    const exam = store.data.exams.find(x => x.id === button.dataset.id);
    if (!exam) return;
    const was = semesterComplete(store.data);
    exam.status = exam.status === 'completed' ? 'pending' : 'completed';
    if (exam.status === 'completed') { markFresh(exam.id); celebrateDone(button, was); }
    save();
    if (exam.status === 'completed') celebrateDone.after(was);
  }
};
