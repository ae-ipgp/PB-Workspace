// Add / edit dialogs. Saving calls `save()`, which redraws the page and queues cloud sync.
import { html } from '../core/html.js';
import { today } from '../core/dates.js';
import {
  newId, safeUrl, numberOrNull, normalizeTask, normalizeExam, normalizeCourse, normalizeDocument,
  setTaskFlags, MAX_TOPIC, renameCourse, deleteCourse, currentDocuments, archiveSemester, normalizeResult,
  TASK_TYPES, DOC_CATEGORIES, COURSE_COLORS, RESULT_CATEGORY
} from '../core/model.js';
import { GRADES, PROGRAMME_NAMES, nextSlot, calculatedGpa, subjectTotals } from '../core/results.js';
import { PROGRAMMES } from '../config.js';
import { t } from '../i18n/index.js';
import { store, save } from '../store.js';
import { putBlob, deleteBlob, MAX_FILE_BYTES, readableSize } from '../services/files.js';
import { clientId, queueTrash, queueUpdate } from '../services/drive.js';
import { openModal, closeModal, confirmDialog } from './modal.js';
import { semesterName, termLabel } from './terms.js';
import { toast } from './toast.js';
import { icon } from './icons.js';

/* ---------- Field helpers ---------- */
const input = (name, label, value, attrs = {}) => html`<div class="field"><label for="f-${name}">${label}</label>
  <input id="f-${name}" name="${name}" type="${attrs.type || 'text'}" value="${value ?? ''}" maxlength="${attrs.max || 200}"
    ${attrs.type === 'number' ? html`min="0" step="any" inputmode="decimal"` : ''} placeholder="${attrs.placeholder || ''}"></div>`;
const select = (name, label, options, selected) => html`<div class="field"><label for="f-${name}">${label}</label>
  <select id="f-${name}" name="${name}">${options.map(([value, text]) => html`<option value="${value}" ${value === selected ? 'selected' : ''}>${text}</option>`)}</select></div>`;
const area = (name, label, value, max, placeholder) => html`<div class="field"><label for="f-${name}">${label}</label>
  <textarea id="f-${name}" name="${name}" maxlength="${max}" placeholder="${placeholder}">${value}</textarea></div>`;
const courseOptions = () => store.data.courses.map(c => [c.id, `${c.id} — ${c.name}`]);
const removeButton = () => html`<button type="button" class="mini-btn danger" data-action="remove-row" aria-label="${t('common.remove')}">${icon('x')}</button>`;

const linkRow = (link = {}) => html`<div class="edit-row link-row" data-row>
  <input class="input" name="linkLabel" maxlength="80" value="${link.label || ''}" placeholder="${t('form.linkName')}" aria-label="${t('form.linkName')}">
  <input class="input" name="linkUrl" inputmode="url" maxlength="2000" value="${link.url || ''}" placeholder="https://…" aria-label="${t('form.linkUrl')}">
  ${removeButton()}</div>`;
const checkRow = (item = {}) => html`<div class="edit-row check-row" data-row data-id="${item.id || ''}">
  <input type="checkbox" name="checkDone" ${item.done ? 'checked' : ''} aria-label="${t('task.done')}">
  <input class="input" name="checkText" maxlength="200" value="${item.text || ''}" placeholder="${t('form.step')}" aria-label="${t('form.step')}">
  ${removeButton()}</div>`;

const linksField = (label, links) => html`<div class="field"><span class="label">${label}</span>
  <div class="rows" data-rows="link">${(links?.length ? links : [{}]).map(linkRow)}</div>
  <div><button type="button" class="btn sm ghost" data-action="add-link-row">${icon('plus')}${t('form.addLink')}</button></div></div>`;
const checklistField = items => html`<div class="field"><span class="label">${t('form.checklist')}</span>
  <div class="rows" data-rows="check">${(items || []).map(checkRow)}</div>
  <div><button type="button" class="btn sm ghost" data-action="add-check-row">${icon('plus')}${t('form.addStep')}</button></div></div>`;

export const rowActions = {
  'add-link-row': button => addRow(button, 'link', linkRow()),
  'add-check-row': button => addRow(button, 'check', checkRow()),
  'remove-row': button => {
    const form = button.closest('form');
    button.closest('[data-row]').remove();
    showGpa(form);
  },
  'add-subject-row': button => addRow(button, 'subject', subjectRow()),
  'use-courses': button => {
    const rows = button.closest('.field').querySelector('[data-rows="subject"]');
    const have = new Set([...rows.querySelectorAll('[name="subjectCode"]')].map(input => input.value.trim().toUpperCase()));
    rows.querySelectorAll('[data-row]').forEach(row => { if (![...row.querySelectorAll('input, select')].some(i => i.value)) row.remove(); });
    store.data.courses.filter(c => !have.has(c.id.toUpperCase()))
      .forEach(c => rows.insertAdjacentHTML('beforeend', subjectRow({ code: c.id, name: c.name, credit: 3 }).toString()));
  }
};
function addRow(button, kind, markup) {
  const rows = button.closest('.field').querySelector(`[data-rows="${kind}"]`);
  rows.insertAdjacentHTML('beforeend', markup.toString());
  rows.lastElementChild.querySelector('input:not([type="checkbox"])').focus();
}

function readLinks(form) {
  const links = [];
  for (const row of form.querySelectorAll('.link-row')) {
    const typed = row.querySelector('[name="linkUrl"]').value.trim();
    if (!typed) continue;
    const url = safeUrl(typed);
    if (!url) return { error: t('error.link', { url: typed }) };
    links.push({ label: row.querySelector('[name="linkLabel"]').value.trim(), url });
  }
  return { links };
}
const readChecklist = form => [...form.querySelectorAll('.check-row')]
  .map(row => ({
    id: row.dataset.id || newId('c'),
    text: row.querySelector('[name="checkText"]').value.trim(),
    done: row.querySelector('[name="checkDone"]').checked
  }))
  .filter(item => item.text);

const footer = (editing, deleteAction, id, saveLabel) => html`
  ${editing ? html`<button type="button" class="btn danger push" data-action="${deleteAction}" data-id="${id}">${icon('trash')}${t('common.delete')}</button>` : ''}
  <button type="button" class="btn" data-action="close-modal">${t('common.cancel')}</button>
  <button type="submit" class="btn primary">${saveLabel}</button>`;

function needCourse() {
  if (store.data.courses.length) return false;
  toast(t('toast.needCourse'));
  openCourseForm();
  return true;
}

/* ---------- Task ---------- */
export function openTaskForm(id, preset = {}) {
  if (needCourse()) return;
  const existing = store.data.tasks.find(x => x.id === id);
  const d = existing || normalizeTask({ title: '', number: 'T1', type: 'Penulisan', course: store.data.courses[0].id, status: 'pending', ...preset });
  openModal({
    title: t(existing ? 'task.edit' : 'task.new'),
    body: html`${input('title', t('form.taskName'), d.title, { max: 140, placeholder: t('form.taskNameHint') })}
      ${select('course', t('form.course'), courseOptions(), d.course)}
      <div class="grid-2">${input('number', t('form.taskNumber'), d.number, { max: 20, placeholder: 'T1 / T2 / T3' })}
        ${select('type', t('form.type'), TASK_TYPES.map(v => [v, t(`type.${v}`)]), d.type)}</div>
      <div class="grid-2">${input('due', t('form.due'), d.due, { type: 'date' })}${input('dueTime', t('form.dueTime'), d.dueTime, { type: 'time' })}</div>
      <div class="grid-2"><label class="check-line"><input type="checkbox" name="completed" ${d.completed ? 'checked' : ''}>${t('task.completed')}</label>
        <label class="check-line"><input type="checkbox" name="submitted" ${d.submitted ? 'checked' : ''}>${t('task.submitted')}</label></div>
      ${checklistField(d.checklist)}
      ${linksField(t('form.links'), d.links)}
      ${input('group', t('form.group'), d.group, { max: 160, placeholder: t('common.optional') })}
      ${area('notes', t('form.notes'), d.notes, 1200, t('form.notesHint'))}`,
    actions: footer(Boolean(existing), 'delete-task', d.id, t(existing ? 'common.save' : 'task.add')),
    onSubmit: form => {
      const value = name => form.elements[name].value.trim();
      if (!value('title')) return t('error.taskName');
      const { links, error } = readLinks(form);
      if (error) return error;
      const fields = {
        title: value('title'), course: value('course'), number: value('number'), type: value('type'),
        due: value('due'), dueTime: value('dueTime'), group: value('group'), notes: value('notes'),
        links, checklist: readChecklist(form)
      };
      // Look the record up again: a cloud refresh may have replaced it while the form was open.
      let target = store.data.tasks.find(x => x.id === id);
      if (!target) store.data.tasks.push(target = normalizeTask({ id: newId('t'), ...fields, status: 'pending' }));
      Object.assign(target, fields);
      setTaskFlags(target, { completed: form.elements.completed.checked, submitted: form.elements.submitted.checked });
      save();
      toast(t(existing ? 'toast.taskSaved' : 'toast.taskAdded'));
    }
  });
}

/* ---------- Exam ---------- */
const topicPicker = chosen => html`<fieldset><legend>${t('exam.topics')}</legend>
  <p class="help">${t('exam.topicsHelp')}</p>
  <div class="topic-grid">${Array.from({ length: MAX_TOPIC }, (_, i) => i + 1).map(n => html`<label class="topic">
    <input type="checkbox" name="topic" value="${n}" aria-label="${t('exam.topicList', { list: n })}" ${chosen.includes(n) ? 'checked' : ''}><span aria-hidden="true">${n}</span></label>`)}</div></fieldset>`;

export function openExamForm(id, preset = {}) {
  if (needCourse()) return;
  const existing = store.data.exams.find(x => x.id === id);
  const d = existing || normalizeExam({ course: store.data.courses[0].id, ...preset });
  openModal({
    title: t(existing ? 'exam.edit' : 'exam.new'),
    body: html`${select('course', t('form.course'), courseOptions(), d.course)}
      ${input('date', t('exam.date'), d.date, { type: 'date' })}
      <div class="field"><span class="label">${t('exam.time')}</span><div class="grid-2">
        ${input('time', t('exam.start'), d.time, { type: 'time' })}${input('endTime', t('exam.end'), d.endTime, { type: 'time' })}</div></div>
      ${input('venue', t('exam.venue'), d.venue, { max: 160, placeholder: t('exam.venueHint') })}
      ${select('status', t('exam.status'), [['pending', t('exam.upcoming')], ['completed', t('exam.done')]], d.status)}
      ${topicPicker(d.topics || [])}
      <fieldset><legend>${t('exam.prep')}</legend>
        ${linksField(t('exam.noteLinks'), d.links)}
        <p class="help">${t('exam.noteLinksHelp')}</p>
        ${area('notes', t('exam.notes'), d.notes, 2000, t('exam.notesHint'))}</fieldset>`,
    actions: footer(Boolean(existing), 'delete-exam', d.id, t('exam.save')),
    onSubmit: form => {
      const value = name => form.elements[name].value.trim();
      if (value('endTime') && (!value('time') || value('endTime') <= value('time'))) return t('error.time');
      const { links, error } = readLinks(form);
      if (error) return error;
      const fields = {
        course: value('course'), date: value('date'), time: value('time'), endTime: value('endTime'),
        venue: value('venue'), status: value('status'), notes: value('notes'), links,
        topics: [...form.querySelectorAll('[name="topic"]:checked')].map(box => Number(box.value))
      };
      let target = store.data.exams.find(x => x.id === id);
      if (!target) store.data.exams.push(target = normalizeExam({ id: newId('e'), ...fields }));
      Object.assign(target, fields);
      save();
      toast(t(existing ? 'toast.examSaved' : 'toast.examAdded'));
    }
  });
}

/** Delete with an Undo button instead of an "are you sure" box. */
export function removeItem(field, id, message) {
  const index = store.data[field].findIndex(x => x.id === id);
  if (index < 0) return;
  const [item] = store.data[field].splice(index, 1);
  closeModal();
  save();
  toast(message, {
    label: t('common.undo'),
    run: () => {
      if (store.data[field].some(x => x.id === item.id)) return;
      store.data[field].splice(index, 0, item);
      save();
    }
  });
}

/* ---------- Course ---------- */
export function openCourseForm(id) {
  const existing = store.data.courses.find(c => c.id === id);
  const d = existing || normalizeCourse({ id: '', name: '' }, store.data.courses.length);
  openModal({
    title: t(existing ? 'course.edit' : 'course.new'),
    body: html`${input('id', t('form.courseCode'), d.id, { max: 20, placeholder: 'PKUK6043' })}
      ${input('name', t('form.courseName'), d.name, { max: 200 })}
      ${input('lecturer', t('form.lecturer'), d.lecturer, { max: 160, placeholder: 'Dr. / Puan / Encik …' })}
      ${input('classroom', t('course.classroomLink'), d.classroom, { max: 500, placeholder: 'https://classroom.google.com/…' })}
      ${select('color', t('form.color'), COURSE_COLORS.map(([c], i) => [c, t(`color.${i}`)]), d.color)}
      ${existing ? html`<p class="help">${t('course.renameHelp')}</p>` : ''}`,
    actions: footer(Boolean(existing), 'delete-course', d.id, t(existing ? 'common.save' : 'course.add')),
    onSubmit: form => {
      const value = name => form.elements[name].value.trim();
      const code = value('id').toUpperCase();
      if (!code || !value('name')) return t('error.course');
      if (store.data.courses.some(c => c.id === code && c.id !== existing?.id)) return t('error.courseExists');
      const classroom = safeUrl(value('classroom'));
      if (value('classroom') && !classroom) return t('error.classroom');
      const soft = COURSE_COLORS.find(([c]) => c === value('color'))?.[1] || d.soft;
      const fields = { name: value('name'), lecturer: value('lecturer'), color: value('color'), soft, classroom };
      let target = store.data.courses.find(c => c.id === existing?.id);
      if (!target) store.data.courses.push(target = normalizeCourse({ id: code, ...fields }, store.data.courses.length));
      Object.assign(target, fields);
      if (target.id !== code) queueUpdate(renameCourse(store.data, target.id, code));
      save();
      toast(t(existing ? 'toast.courseSaved' : 'toast.courseAdded'));
    }
  });
}

export async function removeCourse(id) {
  const related = [...store.data.tasks, ...store.data.exams].filter(x => x.course === id).length;
  const files = currentDocuments(store.data).filter(d => d.course === id).length;
  const ok = await confirmDialog({
    title: t('course.deleteTitle', { id }),
    message: t('course.deleteMessage', { records: related, files }),
    confirm: t('common.delete')
  });
  if (!ok) return;
  const removed = deleteCourse(store.data, id);
  if (clientId()) queueTrash(removed);
  await Promise.all(removed.map(d => deleteBlob(d.id).catch(() => {})));
  save();
  toast(t('toast.courseDeleted'));
}

/* ---------- Examination results ---------- */
const subjectRow = (subject = {}) => html`<div class="edit-row subject-row" data-row data-id="${subject.id || ''}">
  <input class="input" name="subjectCode" maxlength="20" value="${subject.code || ''}" placeholder="${t('result.code')}" aria-label="${t('result.code')}">
  <input class="input" name="subjectName" maxlength="200" value="${subject.name || ''}" placeholder="${t('result.subject')}" aria-label="${t('result.subject')}">
  <input class="input" name="subjectCredit" data-input="result-subjects" type="number" min="0" max="30" step="any" inputmode="decimal" value="${subject.credit ?? ''}" placeholder="${t('result.credit')}" aria-label="${t('result.credit')}">
  <select class="input" name="subjectGrade" data-input="result-subjects" aria-label="${t('result.grade')}"><option value="">${t('result.grade')}</option>
    ${GRADES.map(g => html`<option value="${g}" ${subject.grade === g ? 'selected' : ''}>${g}</option>`)}</select>
  ${removeButton()}</div>`;

const readSubjects = form => [...form.querySelectorAll('.subject-row')]
  .map(row => ({
    id: row.dataset.id || newId('u'),
    code: row.querySelector('[name="subjectCode"]').value.trim().toUpperCase(),
    name: row.querySelector('[name="subjectName"]').value.trim(),
    credit: numberOrNull(row.querySelector('[name="subjectCredit"]').value, 30),
    grade: row.querySelector('[name="subjectGrade"]').value
  }))
  .filter(s => s.code || s.name || s.grade);

/** What a passing slip says; the user rewrites it if theirs differs. */
const USUAL_OUTCOME = 'Lulus, teruskan pengajian';

/** One block of the slip's totals table: this examination and cumulative. */
const slipPair = (title, first, firstValue, second, secondValue) => html`<fieldset class="slip-group"><legend>${title}</legend>
  <div class="slip-pair">${input(first, t('result.thisExam'), firstValue, { type: 'number' })}${input(second, t('result.cumulativeSlip'), secondValue, { type: 'number' })}</div></fieldset>`;

/** Live totals under the subject list. */
function showGpa(form) {
  const out = form?.querySelector('#calc-gpa');
  if (!out) return;
  const totals = subjectTotals(readSubjects(form));
  out.textContent = totals === null ? t('result.calcNone')
    : t('result.calc', { points: totals.points.toFixed(2), credits: totals.credits, gpa: totals.gpa.toFixed(2) });
}

export const resultInputs = { 'result-subjects': element => showGpa(element.closest('form')) };
const semesterOptions = programme => Array.from({ length: PROGRAMMES[programme].semesters }, (_, i) =>
  [String(i + 1), `${semesterName(programme, i + 1)} (${termLabel(programme, i + 1)})`]);

export const resultChanges = {
  // Each programme has its own list of semesters.
  'result-program': element => {
    const programme = element.value;
    const slot = nextSlot(store.data.results);
    const number = element.closest('form').elements.number;
    number.innerHTML = String(html`${semesterOptions(programme).map(([value, label]) => html`<option value="${value}">${label}</option>`)}`);
    if (slot?.program === programme) number.value = String(slot.number);
  }
};

export function openResultForm(id, { focusFiles = false } = {}) {
  const existing = store.data.results.find(r => r.id === id);
  // A new record starts at the first semester not yet recorded: PISMP once PPISMP is complete.
  const slot = nextSlot(store.data.results) || { program: 'PISMP', number: 1 };
  const d = existing || normalizeResult({ id: 'new', ...slot, subjects: [], outcome: USUAL_OUTCOME });
  const files = store.data.documents.filter(f => f.resultId === existing?.id);
  const panel = openModal({
    title: t(existing ? 'result.edit' : 'result.new'),
    wide: true,
    body: html`<div class="grid-2">
        <div class="field"><label for="f-program">${t('result.programme')}</label>
          <select id="f-program" name="program" data-change="result-program">${PROGRAMME_NAMES.map(name => html`<option value="${name}" ${d.program === name ? 'selected' : ''}>${name}</option>`)}</select></div>
        ${select('number', t('result.number'), semesterOptions(d.program), String(d.number || 1))}</div>
      <div class="field"><span class="label">${t('result.subjects')}</span>
        <div class="rows" data-rows="subject">${(d.subjects.length ? d.subjects : [{}]).map(subjectRow)}</div>
        <div class="row"><button type="button" class="btn sm ghost" data-action="add-subject-row">${icon('plus')}${t('result.addSubject')}</button>
          ${store.data.courses.length ? html`<button type="button" class="btn sm ghost" data-action="use-courses">${icon('book')}${t('result.useCourses')}</button>` : ''}</div>
        <p class="help" id="calc-gpa"></p></div>
      <fieldset><legend>${t('result.fromSlip')}</legend>
        <div class="slip-totals">
          ${slipPair(t('result.totalPoints'), 'points', d.points, 'totalPoints', d.totalPoints)}
          ${slipPair(t('result.totalCredits'), 'credits', d.credits, 'totalCredits', d.totalCredits)}
          ${slipPair(t('result.averagePoints'), 'gpa', d.gpa, 'cgpa', d.cgpa)}</div>
        <p class="help">${t('result.fromSlipHelp')}</p>
        ${input('outcome', t('result.outcome'), d.outcome, { max: 120, placeholder: t('result.outcomeHint') })}</fieldset>
      <div class="grid-2">${input('date', t('result.date'), d.date, { type: 'date' })}
        ${input('session', t('result.session'), d.session, { max: 40, placeholder: t('result.sessionHint') })}</div>
      <div class="field"><label for="f-slips">${t('result.slips')}</label><div class="dropzone">${icon('upload')}
        <input id="f-slips" name="slips" type="file" multiple accept="image/*,application/pdf">
        <span class="help">${t('result.slipsHelp', { size: readableSize(MAX_FILE_BYTES) })}</span>
        ${files.length ? html`<span class="help">${t('result.attached', { names: files.map(f => f.name).join(', ') })}</span>` : ''}</div></div>
      ${area('notes', t('form.notes'), d.notes, 2000, t('result.notesHint'))}`,
    actions: footer(Boolean(existing), 'delete-result', d.id, t(existing ? 'common.save' : 'result.add')),
    onSubmit: async form => {
      const value = name => form.elements[name].value.trim();
      const number = name => {
        const element = form.elements[name];
        return element.validity.badInput || (element.value !== '' && numberOrNull(element.value, 100000) === null) ? NaN : numberOrNull(element.value, 100000);
      };
      const subjects = readSubjects(form);
      const [gpa, cgpa, points, totalPoints, credits, totalCredits] = ['gpa', 'cgpa', 'points', 'totalPoints', 'credits', 'totalCredits'].map(number);
      if ([gpa, cgpa].some(v => Number.isNaN(v) || v > 4)) return t('error.gpa');
      const outside = (value, max) => value !== null && !(value <= max);
      if (outside(points, 240) || outside(totalPoints, 2000) || outside(credits, 60) || outside(totalCredits, 500)) return t('error.number');
      if (gpa === null && !(points !== null && credits) && calculatedGpa(subjects) === null) return t('error.resultEmpty');
      const slips = [...form.elements.slips.files];
      if (slips.length > 10) return t('error.tooMany');
      if (slips.some(f => f.size > MAX_FILE_BYTES)) return t('error.fileSize');
      if (slips.some(f => !/^image\/|^application\/pdf$/.test(f.type))) return t('error.slipType');
      const program = value('program');
      const semesterNumber = Number(value('number'));
      if (store.data.results.some(r => r.program === program && r.number === semesterNumber && r.id !== existing?.id)) {
        return t('error.semesterTaken', { n: semesterName(program, semesterNumber) });
      }

      const resultId = existing?.id || newId('r');
      const record = normalizeResult({
        id: resultId, program, number: semesterNumber, session: value('session'), outcome: value('outcome'),
        date: value('date'), subjects, gpa, cgpa, points, totalPoints, credits, totalCredits, notes: value('notes')
      });
      // Save the files first: if the device is full, nothing is half recorded.
      const added = [];
      for (const file of slips) {
        const doc = normalizeDocument({ id: newId('d'), course: '', resultId, category: RESULT_CATEGORY, name: file.name, size: file.size, mime: file.type, createdAt: new Date().toISOString() });
        await putBlob(doc.id, file);
        added.push(doc);
      }
      const index = store.data.results.findIndex(r => r.id === resultId);
      if (index < 0) store.data.results.push(record);
      else store.data.results[index] = record;
      store.data.documents.push(...added);
      save();
      toast(t('result.saved'));
    }
  });
  showGpa(panel);
  if (focusFiles) panel.querySelector('#f-slips')?.focus();
}

/* ---------- Profile, files, semester ---------- */
export function openProfileForm() {
  openModal({
    title: t('settings.profile'),
    body: html`${input('displayName', t('settings.displayName'), store.data.profile.displayName, { max: 90 })}
      ${input('semesterName', t('semester.name'), store.data.profile.semesterName, { max: 60, placeholder: t('semester.nameHint') })}`,
    actions: footer(false, '', '', t('common.save')),
    onSubmit: form => {
      store.data.profile = {
        ...store.data.profile,
        displayName: form.elements.displayName.value.trim(),
        semesterName: form.elements.semesterName.value.trim()
      };
      save();
      toast(t('toast.saved'));
    }
  });
}

export function openUploadForm(course, category = 'pb') {
  if (needCourse()) return;
  openModal({
    title: t('docs.upload'),
    body: html`${select('course', t('form.course'), courseOptions(), course || store.data.courses[0].id)}
      ${select('category', t('docs.category'), DOC_CATEGORIES.map(v => [v, t(`docs.${v}`)]), category)}
      <div class="field"><label for="f-files">${t('docs.files')}</label><div class="dropzone">${icon('upload')}
        <input id="f-files" name="files" type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.odt,.ods,.odp,.rtf">
        <span class="help">${t('docs.limit', { size: readableSize(MAX_FILE_BYTES) })}</span></div></div>
      ${area('notes', t('docs.note'), '', 240, t('docs.noteHint'))}`,
    actions: footer(false, '', '', t('docs.upload')),
    onSubmit: async form => {
      const files = [...form.elements.files.files];
      if (!files.length) return t('error.noFile');
      if (files.length > 15) return t('error.tooMany');
      if (files.some(f => f.size > MAX_FILE_BYTES)) return t('error.fileSize');
      const now = new Date().toISOString();
      const added = [];
      for (const file of files) {
        const doc = normalizeDocument({
          id: newId('d'), course: form.elements.course.value, category: form.elements.category.value,
          name: file.name, size: file.size, mime: file.type, notes: form.elements.notes.value.trim(), createdAt: now
        });
        await putBlob(doc.id, file);
        added.push(doc);
      }
      store.data.documents.push(...added);
      save();
      toast(t('toast.filesAdded', { n: added.length }));
    }
  });
}

export function openArchiveForm() {
  openModal({
    title: t('semester.archive'),
    body: html`<p>${t('semester.archiveHelp')}</p>
      ${input('name', t('semester.name'), store.data.profile.semesterName || t('semester.default', { date: today().slice(0, 7) }), { max: 60 })}
      <label class="check-line"><input type="checkbox" name="keepCourses">${t('semester.keepCourses')}</label>`,
    actions: footer(false, '', '', t('semester.archiveNow')),
    onSubmit: form => {
      const name = form.elements.name.value.trim();
      if (!name) return t('error.semesterName');
      archiveSemester(store.data, name, { keepCourses: form.elements.keepCourses.checked });
      save();
      toast(t('toast.archived'));
    }
  });
}
