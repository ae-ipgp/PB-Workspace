import { html } from '../core/html.js';
import { today, daysUntil, addDays } from '../core/dates.js';
import { counts, actionable, sortDue, semesterComplete } from '../core/model.js';
import { agenda, workload } from '../core/reminders.js';
import { t } from '../i18n/index.js';
import { store } from '../store.js';
import { sync, project } from '../services/sync.js';
import { pageHead, empty, courseOf, courseTag, dateBlock, relativeDay, date, time, courseName } from '../ui/components.js';
import { currentSemesterName } from '../ui/terms.js';
import { icon } from '../ui/icons.js';

/** "All done" only makes sense when there were tasks to do. */
const nothingLeft = () => t(store.data.tasks.length ? 'dash.allDone' : 'dash.noTasks');

const greeting = () => {
  const hour = new Date().getHours();
  return t(hour < 12 ? 'greet.morning' : hour < 18 ? 'greet.afternoon' : 'greet.evening');
};

export const agendaTitle = row => (row.kind === 'exam' ? `${t('exam.final')} · ${courseName(courseOf(row.course))}` : row.title);

export const agendaRow = row => html`<button type="button" class="agenda-row" data-action="${row.kind === 'exam' ? 'edit-exam' : 'edit-task'}" data-id="${row.id}">
  ${dateBlock(row.date, row.kind === 'exam')}
  <span class="agenda-copy"><strong>${agendaTitle(row)}</strong><small>${courseTag(row.course)} ${row.time ? time(row.time) : ''}</small></span>
  <span class="chip ${row.days < 0 ? 'bad' : row.days <= 7 ? 'warn' : ''}">${relativeDay(row.days)}</span></button>`;

function countdown(items) {
  const exam = items.find(row => row.kind === 'exam' && row.days >= 0);
  const next = exam || items.find(row => row.days >= 0);
  if (!next) {
    return html`<div class="countdown"><span>${t('dash.noUpcoming')}</span>
      <div class="hero-actions"><button type="button" class="btn sm ghost" data-action="add-exam">${icon('plus')}${t('exam.add')}</button></div></div>`;
  }
  return html`<div class="countdown"><span>${t(next.kind === 'exam' ? 'dash.nextExam' : 'dash.nextDue')}</span>
    <b>${next.days === 0 ? t('day.today') : t('dash.days', { n: next.days })}</b>
    <span><strong>${next.kind === 'exam' ? courseName(courseOf(next.course)) : next.title}</strong></span>
    <span>${date(next.date, { weekday: 'long', day: 'numeric', month: 'long' })}${next.time ? ` · ${time(next.time)}` : ''}</span></div>`;
}

function chart() {
  const weeks = workload(store.data, today());
  const max = Math.max(1, ...weeks.map(w => w.tasks + w.exams));
  const unit = 104 / max;
  const describe = w => `${date(w.start)} – ${date(w.end)}: ${t('dash.chartTip', { tasks: w.tasks, exams: w.exams })}`;
  return html`<section class="card">
    <div class="card-head"><div><h2>${t('dash.workload')}</h2><p>${t('dash.workloadHelp')}</p></div>
      <div class="legend"><span><i class="mark completed"></i>${t('dash.deadlines')}</span><span><i class="mark exam"></i>${t('nav.exams')}</span></div></div>
    <div class="workload" aria-hidden="true">${weeks.map(w => html`<div class="week" tabindex="-1">
      <div class="week-stack">${w.tasks ? html`<i style="height:${w.tasks * unit}px"></i>` : ''}${w.exams ? html`<i class="exam" style="height:${w.exams * unit}px"></i>` : ''}${w.tasks + w.exams ? html`<b>${w.tasks + w.exams}</b>` : ''}</div>
      <small>${date(w.start)}</small><span class="tip">${describe(w)}</span></div>`)}</div>
    <table class="sr-only"><caption>${t('dash.workload')}</caption><tbody>${weeks.map(w => html`<tr><td>${describe(w)}</td></tr>`)}</tbody></table>
  </section>`;
}

function banners() {
  const notes = [];
  if (!store.storageOk) notes.push(html`<div class="banner bad">${icon('alert')}<div>${t('banner.storage')}</div></div>`);
  if (!sync.user && project().url && sync.status === 'signedOut') {
    notes.push(html`<div class="banner">${icon('cloud')}<div>${t('banner.signIn')}</div><button type="button" class="btn sm" data-action="account">${t('sync.signIn')}</button></div>`);
  }
  return notes;
}

export function render() {
  const data = store.data;
  const n = counts(data.tasks);
  const items = agenda(data, today());
  const overdue = data.tasks.filter(x => actionable(x) && x.due && daysUntil(x.due) < 0).length;
  const week = items.filter(row => row.days >= 0 && row.days <= 7).length;
  const horizon = addDays(today(), 14);
  const soon = items.filter(row => row.date <= horizon);
  const attention = (soon.length ? soon : items).slice(0, 7);
  const next = data.tasks.filter(actionable).sort(sortDue).find(x => x.due && daysUntil(x.due) >= 0);
  const name = data.profile.displayName;

  const stat = (label, value, filter, iconName, tone) => html`<button type="button" class="card stat" data-action="open-tasks" data-filter="${filter}">
    <div><span>${label}</span><strong data-count="${value}">${value}</strong></div><i style="--tone:${tone}">${icon(iconName)}</i></button>`;

  return html`${pageHead(`${greeting()}${name ? `, ${name.split(' ')[0]}` : ''}.`,
    date(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    html`<button type="button" class="btn" data-action="focus-open">${icon('timer')}${t('focus.title')}</button>
      <button type="button" class="btn primary" data-action="add-task">${icon('plus')}${t('task.add')}</button>`)}
    ${banners()}
    ${semesterComplete(data) ? html`<section class="finish-card">
      <span class="finish-art">${icon('award')}</span>
      <div><h2>${t('semester.allDoneTitle')}</h2><p>${t('semester.allDoneText', { name: data.profile.semesterName || currentSemesterName() })}</p></div>
      <button type="button" class="btn primary" data-action="archive-semester">${icon('archive')}${t('semester.finish')}</button></section>` : ''}
    <section class="hero">
      <div><p>${data.profile.semesterName || currentSemesterName()}</p>
        <h2>${n.remaining ? t('dash.remaining', { n: n.remaining }) : nothingLeft()}</h2>
        <p>${next ? t('dash.upNext', { title: next.title, date: date(next.due) }) : overdue ? t('dash.catchUp', { n: overdue }) : t('dash.noDeadlines')}</p>
        <div class="hero-actions"><button type="button" class="btn" data-action="open-tasks" data-filter="open">${t('dash.manage')}</button>
          <button type="button" class="btn ghost" data-action="export-calendar">${icon('calendar-plus')}${t('calendar.export')}</button></div></div>
      ${countdown(items)}
    </section>
    <div class="stats">
      ${stat(t('dash.open'), n.remaining, 'open', 'tasks', 'var(--primary)')}
      ${stat(t('dash.overdue'), overdue, 'overdue', 'alert', 'var(--s-pending)')}
      ${stat(t('dash.week'), week, 'open', 'clock', 'var(--s-exam)')}
      ${stat(t('task.submitted'), n.submitted, 'submitted', 'upload', 'var(--s-submitted)')}
    </div>
    <div class="dash-grid">
      <div class="stack">
        <section class="card"><div class="card-head"><div><h2>${t('dash.attention')}</h2><p>${t('dash.attentionHelp')}</p></div>
          <button type="button" class="btn ghost sm" data-action="nav" data-page="calendar">${t('nav.calendar')}</button></div>
          <div class="agenda">${attention.length ? attention.map(agendaRow) : empty(nothingLeft(), t('dash.noDeadlines'))}</div></section>
        ${chart()}
      </div>
      <div class="stack">
        <section class="card"><div class="card-head"><h2>${t('dash.progress')}</h2></div>
          <div class="progress-layout"><div class="ring" style="--pct:${n.percent}"><div><strong data-count="${n.percent}" data-suffix="%">${n.percent}%</strong><span>${t('task.completed')}</span></div></div>
            <div class="progress-list"><div>${t('task.completed')}<strong>${n.done}</strong></div><div>${t('task.submitted')}<strong>${n.submitted}</strong></div><div>${t('dash.total')}<strong>${n.total}</strong></div></div></div></section>
        <section class="card"><div class="card-head"><h2>${t('dash.courses')}</h2><button type="button" class="btn ghost sm" data-action="nav" data-page="courses">${t('common.viewAll')}</button></div>
          <div class="stack">${data.courses.length ? data.courses.map(course => {
            const tasks = data.tasks.filter(x => x.course === course.id);
            const done = tasks.filter(x => x.completed).length;
            return html`<button type="button" class="course-line" data-action="open-course-tasks" data-id="${course.id}" style="--c:${course.color}">
              <span class="spread"><b>${courseName(course)}</b><small>${done}/${tasks.length}</small></span>
              <span class="bar"><span style="width:${tasks.length ? (done / tasks.length) * 100 : 0}%"></span></span></button>`;
          }) : empty(t('course.none'), t('course.noneHelp'), html`<button type="button" class="btn sm" data-action="add-course">${t('course.add')}</button>`, 'book')}</div></section>
      </div>
    </div>`;
}
