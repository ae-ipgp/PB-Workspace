// Semester history: archive the current semester and look back at earlier ones.
import { html } from '../core/html.js';
import { counts, currentDocuments, restoreSemester } from '../core/model.js';
import { t, locale } from '../i18n/index.js';
import { store, save } from '../store.js';
import { deleteBlob } from '../services/files.js';
import { queueTrash, clientId } from '../services/drive.js';
import { exportBackup } from '../services/backup.js';
import { pageHead, empty, date, courseName } from '../ui/components.js';
import { openModal, closeModal, confirmDialog } from '../ui/modal.js';
import { openArchiveForm, openProfileForm } from '../ui/forms.js';
import { toast } from '../ui/toast.js';
import { currentSemesterName, currentTermLabel } from '../ui/terms.js';
import { icon } from '../ui/icons.js';
import { fileRow } from './documents.js';

const archivedOn = s => (s.archivedAt ? new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(s.archivedAt)) : '');
const filesOf = id => store.data.documents.filter(d => d.semesterId === id);
const stats = (courses, tasks, exams, files) => {
  const n = counts(tasks);
  return html`<div class="mini-stats">
    <div><b>${courses.length}</b><span>${t('nav.courses')}</span></div>
    <div><b>${n.done}/${n.total}</b><span>${t('task.completed')}</span></div>
    <div><b>${files}</b><span>${t('course.files')}</span></div></div>`;
};

function card(s) {
  const button = (action, label, extra = '') => html`<button type="button" class="btn sm ${extra}" data-action="${action}" data-id="${s.id}">${label}</button>`;
  return html`<section class="card stack">
    <div><h3>${s.name}</h3><p class="muted">${t('semester.archivedOn', { date: archivedOn(s) })}</p></div>
    ${stats(s.courses, s.tasks, s.exams, filesOf(s.id).length)}
    <div class="row">${button('view-semester', t('common.view'), 'primary')}${button('restore-semester', t('semester.restore'))}${button('delete-semester', t('common.delete'), 'ghost')}</div>
  </section>`;
}

export function render() {
  const data = store.data;
  const name = data.profile.semesterName || currentSemesterName();
  return html`${pageHead(t('nav.semesters'), t('semester.subtitle'))}
    <section class="card semester-current">
      <div style="min-width:240px"><p class="eyebrow">${currentTermLabel()}</p><h2>${name}</h2>
        <p class="muted">${t('semester.currentCounts', { courses: data.courses.length, tasks: data.tasks.length, exams: data.exams.length })}</p></div>
      <div class="row"><button type="button" class="btn" data-action="edit-profile">${icon('edit')}${t('semester.rename')}</button>
        <button type="button" class="btn primary" data-action="archive-semester" ${data.tasks.length || data.exams.length || currentDocuments(data).length ? '' : 'disabled'}>${icon('archive')}${t('semester.archive')}</button></div>
    </section>
    <h2 class="group-title">${t('semester.history')}</h2>
    ${data.semesters.length ? html`<div class="cards">${data.semesters.map(card)}</div>` : empty(t('semester.none'), t('semester.noneHelp'), null, 'archive')}`;
}

function view(id) {
  const s = store.data.semesters.find(x => x.id === id);
  if (!s) return;
  const files = filesOf(id);
  openModal({
    title: s.name,
    wide: true,
    body: html`${s.courses.map(course => {
      const items = [...s.tasks.filter(x => x.course === course.id), ...s.exams.filter(x => x.course === course.id).map(x => ({ ...x, isExam: true }))];
      return html`<section><h3>${course.id} · ${courseName(course)}</h3>
        <div class="table-wrap"><table><tbody>${items.map(item => html`<tr>
          <td>${item.isExam ? t('exam.final') : item.title}</td>
          <td>${item.isExam ? (item.date ? date(item.date, { day: 'numeric', month: 'short', year: 'numeric' }) : '—') : (item.due ? date(item.due, { day: 'numeric', month: 'short', year: 'numeric' }) : '—')}</td></tr>`)}</tbody></table></div></section>`;
    })}
    ${files.length ? html`<section class="stack"><h3>${t('nav.documents')}</h3>${files.map(fileRow)}</section>` : ''}`,
    actions: html`<button type="button" class="btn primary" data-action="close-modal">${t('common.done')}</button>`
  });
}

export const actions = {
  'archive-semester': () => openArchiveForm(),
  'edit-profile': () => openProfileForm(),
  'view-semester': button => view(button.dataset.id),
  'restore-semester': button => {
    if (!restoreSemester(store.data, button.dataset.id)) return toast(t('semester.restoreBlocked', { name: store.data.profile.semesterName || currentSemesterName() }));
    save();
    toast(t('toast.restored'));
  },
  'delete-semester': async button => {
    const s = store.data.semesters.find(x => x.id === button.dataset.id);
    if (!s) return;
    const ok = await confirmDialog({ title: t('semester.deleteTitle', { name: s.name }), message: t('semester.deleteMessage'), confirm: t('common.delete') });
    if (!ok) return;
    try { await exportBackup(); } catch (error) { return toast(error.message); }
    const files = filesOf(s.id);
    if (clientId()) queueTrash(files);
    await Promise.all(files.map(d => deleteBlob(d.id).catch(() => {})));
    store.data.documents = store.data.documents.filter(d => d.semesterId !== s.id);
    store.data.semesters = store.data.semesters.filter(x => x.id !== s.id);
    closeModal();
    save();
    toast(t('toast.semesterDeleted'));
  }
};
