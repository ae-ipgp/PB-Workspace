import { html } from '../core/html.js';
import { actionable, sortDue, currentDocuments } from '../core/model.js';
import { t } from '../i18n/index.js';
import { store } from '../store.js';
import { pageHead, empty, date } from '../ui/components.js';
import { icon } from '../ui/icons.js';

function card(course) {
  const tasks = store.data.tasks.filter(x => x.course === course.id);
  const done = tasks.filter(x => x.completed).length;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const next = tasks.filter(actionable).sort(sortDue).find(x => x.due);
  const files = currentDocuments(store.data).filter(d => d.course === course.id).length;
  const open = tasks.filter(actionable).length;
  const link = (action, label) => html`<button type="button" class="btn sm ghost" data-action="${action}" data-id="${course.id}">${label}</button>`;
  return html`<section class="card course-card" style="--c:${course.color}">
    <div class="spread"><span class="row"><span class="code-tag" style="--c:${course.color}">${course.id}</span>${course.elective ? html`<span class="chip info">${t('course.electiveShort')}</span>` : ''}</span>
      <span class="chip ${open ? 'warn' : 'ok'}">${open ? t('course.open', { n: open }) : t('course.clear')}</span></div>
    <div><h3>${course.name}</h3><p class="muted">${course.lecturer || t('course.noLecturer')}</p></div>
    <div><div class="spread muted"><span>${t('course.progress')}</span><span>${done}/${tasks.length} · ${percent}%</span></div><div class="bar"><span style="width:${percent}%"></span></div></div>
    <div class="mini-stats">
      <div><b>${done}/${tasks.length}</b><span>${t('task.completed')}</span></div>
      <div><b>${next ? date(next.due) : '—'}</b><span>${t('course.nextDue')}</span></div>
      <div><b>${files}</b><span>${t('course.files')}</span></div>
    </div>
    ${course.classroom ? html`<a class="btn sm" href="${course.classroom}" target="_blank" rel="noopener noreferrer">${icon('link')}Google Classroom</a>` : ''}
    <footer>${link('edit-course', t('common.edit'))}${link('open-course-tasks', t('nav.tasks'))}${link('open-course-documents', t('nav.documents'))}</footer>
  </section>`;
}

export function render() {
  const courses = store.data.courses;
  return html`${pageHead(t('nav.courses'), t('course.count', { n: courses.length }),
    html`<button type="button" class="btn primary" data-action="add-course">${icon('plus')}${t('course.add')}</button>`)}
    ${courses.length ? html`<div class="cards">${courses.map(card)}</div>`
      : empty(t('course.none'), t('course.noneHelp'), html`<button type="button" class="btn sm" data-action="add-course">${t('course.add')}</button>`, 'book')}`;
}
