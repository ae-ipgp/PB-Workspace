import { html } from '../core/html.js';
import { today, dateKey, addDays, weekStart, formatTimeRange } from '../core/dates.js';
import { sortDue, needsSubmission } from '../core/model.js';
import { t, locale } from '../i18n/index.js';
import { store } from '../store.js';
import { pageHead, empty, courseTag, courseOf, date, courseName } from '../ui/components.js';
import { icon } from '../ui/icons.js';

const state = { month: today().slice(0, 7), selected: today() };
const statusOf = x => (x.submitted ? 'submitted' : x.completed ? 'completed' : 'pending');

function cell(key) {
  const tasks = store.data.tasks.filter(x => x.due === key).sort(sortDue);
  const exams = store.data.exams.filter(x => x.date === key);
  const items = [
    ...exams.map(x => ({ status: 'exam', label: x.course })),
    ...tasks.map(x => ({ status: statusOf(x), label: x.title }))
  ];
  const classes = [
    'day', key.slice(0, 7) !== state.month && 'outside', key === today() && 'today', key === state.selected && 'selected'
  ].filter(Boolean).join(' ');
  const label = `${date(key, { day: 'numeric', month: 'long', year: 'numeric' })}${items.length ? ` · ${t('calendar.activities', { n: items.length })}` : ''}`;
  return html`<button type="button" class="${classes}" data-action="select-day" data-day="${key}" aria-label="${label}" aria-pressed="${String(key === state.selected)}">
    <span class="day-num">${Number(key.slice(8))}</span>
    ${items.slice(0, 3).map(item => html`<span class="day-item"><i class="mark ${item.status}"></i><span>${item.label}</span></span>`)}
    ${items.length > 3 ? html`<span class="day-more">+${items.length - 3}</span>` : ''}</button>`;
}

const taskChips = x => {
  const chips = [];
  if (x.completed) chips.push(html`<span class="chip info"><i class="mark completed"></i>${t('task.completed')}</span>`);
  if (x.submitted) chips.push(html`<span class="chip ok"><i class="mark submitted"></i>${t('task.submitted')}</span>`);
  if (!x.completed && !x.submitted) chips.push(html`<span class="chip bad"><i class="mark"></i>${t('calendar.notDone')}</span>`);
  else if (x.completed && !x.submitted && needsSubmission(x)) chips.push(html`<span class="chip bad"><i class="mark"></i>${t('calendar.notSubmitted')}</span>`);
  return chips;
};

function dayPanel() {
  const key = state.selected;
  const tasks = store.data.tasks.filter(x => x.due === key).sort(sortDue);
  const exams = store.data.exams.filter(x => x.date === key);
  return html`<section class="card">
    <div class="card-head"><div><h2>${date(key, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><p>${t('calendar.activities', { n: tasks.length + exams.length })}</p></div></div>
    <div class="agenda">
      ${exams.map(x => html`<button type="button" class="agenda-row" data-action="edit-exam" data-id="${x.id}"><span class="agenda-copy">
        <strong>${t('exam.final')} · ${courseName(courseOf(x.course))}</strong><small>${courseTag(x.course)} ${formatTimeRange(x.time, x.endTime, locale())}${x.venue ? ` · ${x.venue}` : ''}</small><br>
        <span class="chip warn"><i class="mark exam"></i>${t(x.status === 'completed' ? 'exam.done' : 'exam.upcoming')}</span></span></button>`)}
      ${tasks.map(x => html`<button type="button" class="agenda-row" data-action="edit-task" data-id="${x.id}"><span class="agenda-copy">
        <strong>${x.title}</strong><small>${courseTag(x.course)} ${x.number}</small><br><span class="row">${taskChips(x)}</span></span></button>`)}
      ${!tasks.length && !exams.length ? empty(t('calendar.free'), t('calendar.freeHelp')) : ''}
    </div>
    <div class="row" style="margin-top:14px">
      <button type="button" class="btn sm" data-action="add-task-on-day">${icon('plus')}${t('task.add')}</button>
      <button type="button" class="btn sm" data-action="add-exam-on-day">${icon('plus')}${t('exam.add')}</button></div>
  </section>`;
}

export function render() {
  const first = `${state.month}-01`;
  const [year, month] = state.month.split('-').map(Number);
  const last = dateKey(new Date(year, month, 0));
  const start = weekStart(first);
  const days = [];
  for (let key = start; key <= last || days.length % 7; key = addDays(key, 1)) days.push(key);
  const weekdays = days.slice(0, 7).map(key => date(key, { weekday: 'short' }));

  return html`${pageHead(t('nav.calendar'), t('calendar.subtitle'),
    html`<button type="button" class="btn" data-action="export-calendar">${icon('calendar-plus')}${t('calendar.export')}</button>
      <button type="button" class="btn primary" data-action="add-task">${icon('plus')}${t('task.add')}</button>`)}
    <div class="cal-layout">
      <section class="card cal-card">
        <div class="card-head"><h2>${date(first, { month: 'long', year: 'numeric' })}</h2><div class="row">
          <button type="button" class="icon-btn" data-action="month-prev" aria-label="${t('calendar.prev')}">${icon('left')}</button>
          <button type="button" class="btn sm" data-action="month-today">${t('day.today')}</button>
          <button type="button" class="icon-btn" data-action="month-next" aria-label="${t('calendar.next')}">${icon('right')}</button></div></div>
        <div class="cal-grid">${weekdays.map(w => html`<div class="weekday">${w}</div>`)}${days.map(cell)}</div>
        <div class="legend" style="margin-top:14px">
          <span><i class="mark"></i>${t('legend.pending')}</span><span><i class="mark completed"></i>${t('legend.completed')}</span>
          <span><i class="mark submitted"></i>${t('legend.submitted')}</span><span><i class="mark exam"></i>${t('legend.exam')}</span></div>
      </section>
      ${dayPanel()}
    </div>`;
}

function shift(step) {
  const [year, month] = state.month.split('-').map(Number);
  state.month = dateKey(new Date(year, month - 1 + step, 1)).slice(0, 7);
}

export const selectedDay = () => state.selected;
export const actions = {
  'select-day': (button, rerender) => { state.selected = button.dataset.day; state.month = state.selected.slice(0, 7); rerender(); },
  'month-prev': (_, rerender) => { shift(-1); rerender(); },
  'month-next': (_, rerender) => { shift(1); rerender(); },
  'month-today': (_, rerender) => { state.selected = today(); state.month = state.selected.slice(0, 7); rerender(); }
};
