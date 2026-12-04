// Examination results for PPISMP and PISMP: totals, trend, rankings and result slips.
import { html } from '../core/html.js';
import { summarize, gpaOf, pointsFor, isFail, nextSlot, countedCredits, intakeOf, PROGRAMME_NAMES } from '../core/results.js';
import { GRADE_SCALE, PROGRAMMES } from '../config.js';
import { t } from '../i18n/index.js';
import { store, save } from '../store.js';
import { deleteBlob } from '../services/files.js';
import { queueTrash, clientId } from '../services/drive.js';
import { importResults } from '../services/backup.js';
import { pageHead, empty, date, courseName } from '../ui/components.js';
import { openResultForm } from '../ui/forms.js';
import { semesterName, termLabel, shortName } from '../ui/terms.js';
import { openModal, confirmDialog, closeModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';
import { fileRow } from './documents.js';

export const two = value => (value === null || value === undefined ? '—' : value.toFixed(2));
export const resultName = r => semesterName(r.program, r.number);
const filesOf = id => store.data.documents.filter(d => d.resultId === id);
// Semester cards the user has opened, so a redraw does not close them again.
const opened = new Set();

const tile = (label, value, note) => html`<div class="card result-tile"><span>${label}</span><strong>${value}</strong>${note ? html`<small>${note}</small>` : ''}</div>`;

function overview(p) {
  const intake = intakeOf(p.program);
  return html`<h2 class="group-title">${p.program} · ${intake}–${intake + Math.ceil(p.total / 3)}
      ${p.complete ? html`<span class="chip ok">${icon('check')}${t('result.complete')}</span>` : ''}</h2>
    <div class="result-tiles">
      ${tile(t('result.cgpaLabel'), `${p.estimated ? '≈ ' : ''}${two(p.cgpa)}`, p.estimated ? t('result.estimate') : t('result.cumulative'))}
      ${tile(t('result.standing'), p.standing ? t(`standing.${p.standing}`) : '—', t(p.complete ? 'result.standingFinal' : 'result.standingNote'))}
      ${tile(t('result.credits'), p.credits || '—', t('result.creditsNote'))}
      ${tile(t('result.recorded'), `${p.semesters.length}/${p.total}`, t('result.recordedNote'))}
    </div>`;
}

function upNext(slot) {
  return html`<section class="card next-semester">
    <div><p class="muted">${t('result.next')}</p><h2>${semesterName(slot.program, slot.number)}</h2>
      <p class="muted">${termLabel(slot.program, slot.number)}</p></div>
    <button type="button" class="btn" data-action="add-result">${icon('plus')}${t('result.add')}</button></section>`;
}

/** Each examination's average as bars and the cumulative one as a line (one per programme) on the same 0–4 scale. The list below is the table view. */
function trend(semesters) {
  const rows = semesters.filter(s => s.gpa !== null || s.cgpa !== null);
  const x = i => ((i + 0.5) / rows.length) * 100;
  const y = value => 100 - (Math.min(4, value) / 4) * 100;
  const line = program => rows
    .map((s, i) => (s.result.program === program && s.cgpa !== null ? `${x(i)},${y(s.cgpa)}` : null))
    .filter(Boolean).join(' ');
  return html`<section class="card">
    <div class="card-head"><h2>${t('result.trend')}</h2>
      <div class="legend"><span><i class="mark completed"></i>${t('result.thisExam')}</span><span><i class="line-key"></i>${t('result.cumulativeSlip')}</span></div></div>
    <div class="trend">
      <div class="trend-axis" aria-hidden="true">${[4, 3, 2, 1, 0].map(v => html`<span style="top:${y(v)}%">${v}.0</span>`)}</div>
      <div class="trend-plot">
        ${[4, 3, 2, 1].map(v => html`<i class="grid-line" style="top:${y(v)}%"></i>`)}
        <div class="trend-bars">${rows.map(s => html`<button type="button" class="trend-col" data-action="edit-result" data-id="${s.result.id}"
            aria-label="${resultName(s.result)}: ${t('result.thisExam')} ${two(s.gpa)}, ${t('result.cumulativeSlip')} ${two(s.cgpa)}">
          <span class="trend-bar" style="height:${s.gpa === null ? 0 : 100 - y(s.gpa)}%"></span>
          <span class="tip">${resultName(s.result)}<br>${t('result.thisExam')} ${two(s.gpa)}<br>${t('result.cumulativeSlip')} ${two(s.cgpa)}</span></button>`)}</div>
        <svg class="trend-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          ${PROGRAMME_NAMES.map(name => html`<polyline points="${line(name)}" fill="none" vector-effect="non-scaling-stroke"/>`)}</svg>
        ${rows.map((s, i) => (s.cgpa === null ? '' : html`<i class="trend-dot" style="left:${x(i)}%;top:${y(s.cgpa)}%"></i>`))}
      </div>
      <div class="trend-labels">${rows.map(s => html`<span>${shortName(s.result.program, s.result.number)}</span>`)}</div>
    </div>
  </section>`;
}

function grades(list) {
  const most = Math.max(...list.map(g => g.count));
  return html`<section class="card"><div class="card-head"><h2>${t('result.grades')}</h2>
      <p>${t('result.subjectCount', { n: list.reduce((n, g) => n + g.count, 0) })}</p></div>
    <div class="grade-bars">${list.map(g => html`<div><b>${g.grade}</b><span class="bar"><span style="width:${(g.count / most) * 100}%"></span></span><small>${g.count}</small></div>`)}</div></section>`;
}

function years(list) {
  return html`<section class="card"><div class="card-head"><h2>${t('result.years')}</h2></div>
    <div class="table-wrap"><table><thead><tr><th>${t('result.year')}</th><th class="num">${t('result.semestersShort')}</th><th class="num">${t('result.credits')}</th><th class="num">${t('result.average')}</th></tr></thead>
      <tbody>${list.map(row => html`<tr><td>${row.program} · ${t('result.yearN', { n: row.year })}</td><td class="num">${row.count}</td>
        <td class="num">${row.credits || '—'}</td><td class="num"><b>${row.estimated ? '≈ ' : ''}${two(row.gpa)}</b></td></tr>`)}</tbody></table></div></section>`;
}

function ranking(list) {
  return html`<section class="card"><div class="card-head"><h2>${t('result.ranking')}</h2></div>
    <ol class="rank-list">${list.map((s, i) => html`<li><span class="rank-no ${i === 0 ? 'first' : ''}">${i + 1}</span>
      <span>${resultName(s.result)}</span>
      <b>${two(s.gpa)}</b></li>`)}</ol></section>`;
}

function scale() {
  return html`<p class="muted">${t('result.scaleNote')}</p>
    <div class="scale-grid">
      <div class="table-wrap"><table><thead><tr><th class="mid">${t('result.marksRange')}</th><th class="mid">${t('result.grade')}</th><th class="mid">${t('result.points')}</th><th>${t('result.remark')}</th></tr></thead>
        <tbody>${GRADE_SCALE.map((g, i) => html`<tr><td class="mid">${g.min}–${i ? GRADE_SCALE[i - 1].min - 1 : 100}</td><td class="mid"><b>${g.grade}</b></td>
          <td class="mid">${g.points.toFixed(2)}</td><td>${t(`remark.${g.remark}`)}</td></tr>`)}</tbody></table></div>
      <div class="class-tables">${PROGRAMME_NAMES.map(name => {
        const bands = PROGRAMMES[name].classes;
        return html`<table><thead><tr><th>${name}</th><th class="num">${t('result.cgpaLabel')}</th></tr></thead>
          <tbody>${bands.map((band, i) => html`<tr><td>${t(`standing.${band.key}`)}</td>
            <td class="num">${band.min.toFixed(2)}–${i ? (bands[i - 1].min - 0.01).toFixed(2) : '4.00'}</td></tr>`)}</tbody></table>`;
      })}</div>
    </div>`;
}

/** A subject whose course is marked elective says so too. */
function subjectName(subject) {
  const course = store.data.courses.find(c => c.id.toUpperCase() === subject.code.toUpperCase());
  return courseName({ name: subject.name, elective: course?.elective });
}

function card(s) {
  const r = s.result;
  const files = filesOf(r.id);
  const facts = [
    termLabel(r.program, r.number) || r.session,
    r.date ? t('result.dated', { date: date(r.date, { day: 'numeric', month: 'short', year: 'numeric' }) }) : '',
    countedCredits(r) ? t('result.creditHours', { n: countedCredits(r) }) : '',
    r.points !== null && r.points !== undefined ? t('result.pointsFact', { n: two(r.points) }) : ''
  ].filter(Boolean);
  const failed = r.subjects.filter(x => isFail(x.grade)).length;
  return html`<details class="card result-card" ${opened.has(r.id) ? 'open' : ''}>
    <summary data-action="toggle-result" data-id="${r.id}"><div><h3>${resultName(r)}</h3><p class="muted">${facts.join(' · ')}</p></div>
      <div class="result-average"><p>${t('result.averagePoints')}</p>
        <div class="result-figures"><div><span>${t('result.thisExam')}</span><b>${two(gpaOf(r))}</b></div><div><span>${t('result.cumulativeSlip')}</span><b>${s.estimated ? '≈ ' : ''}${two(s.cgpa)}</b></div></div></div>
      <span class="result-chevron" aria-hidden="true">${icon('right')}</span></summary>
    <div class="result-body">
    ${r.outcome || failed ? html`<div class="row">${r.outcome ? html`<span class="chip">${r.outcome}</span>` : ''}
      ${failed ? html`<span class="chip bad">${icon('alert')}${t('result.failed', { n: failed })}</span>` : ''}</div>` : ''}
    ${r.subjects.length ? html`<div class="table-wrap"><table><thead><tr><th>${t('result.subject')}</th><th class="mid">${t('result.credit')}</th><th class="mid">${t('result.grade')}</th><th class="mid">${t('result.points')}</th></tr></thead>
      <tbody>${r.subjects.map(x => html`<tr><td>${x.code ? html`<b>${x.code}</b> ` : ''}${subjectName(x)}</td><td class="mid">${x.credit ?? '—'}</td>
        <td class="mid"><b class="${isFail(x.grade) ? 'grade-fail' : ''}">${x.grade || '—'}</b></td><td class="mid">${pointsFor(x.grade) === null ? '—' : pointsFor(x.grade).toFixed(2)}</td></tr>`)}</tbody></table></div>` : ''}
    ${r.notes ? html`<p class="result-notes">${r.notes}</p>` : ''}
    ${files.length ? html`<div class="rows">${files.map(fileRow)}</div>` : html`<p class="muted">${t('result.noSlip')}</p>`}
    <div class="row"><button type="button" class="btn sm" data-action="edit-result" data-id="${r.id}">${icon('edit')}${t('common.edit')}</button>
      ${files.length ? '' : html`<button type="button" class="btn sm ghost" data-action="add-result-file" data-id="${r.id}">${icon('upload')}${t('result.addSlip')}</button>`}</div>
    </div></details>`;
}

export function render() {
  const results = store.data.results;
  const summary = summarize(results);
  const slot = nextSlot(results);
  const latestFirst = [...summary.programmes].reverse();
  const buttons = html`<button type="button" class="btn" data-action="grade-scale">${icon('award')}${t('result.scale')}</button>
    <button type="button" class="btn" data-action="import-results">${icon('upload')}${t('result.import')}</button>
    <button type="button" class="btn primary" data-action="add-result">${icon('plus')}${t('result.add')}</button>`;
  return html`${pageHead(t('nav.results'), t('result.subtitle'), buttons)}
    ${!results.length ? empty(t('result.none'), t('result.noneHelp'), html`<button type="button" class="btn sm" data-action="add-result">${t('result.add')}</button>`, 'award') : ''}
    ${latestFirst.map(overview)}
    ${results.length && slot ? upNext(slot) : ''}
    ${summary.semesters.length ? html`<div class="result-grid">
        ${summary.ranking.length ? trend(summary.semesters) : ''}
        ${summary.grades.length ? grades(summary.grades) : ''}
        ${summary.years.length ? years(summary.years) : ''}
        ${summary.ranking.length ? ranking(summary.ranking) : ''}
      </div>` : ''}
    ${latestFirst.map(p => html`<h2 class="group-title">${p.program} · ${t('result.bySemester')}</h2>
      <div class="result-list">${[...p.semesters].reverse().map(card)}</div>`)}`;
}

export async function removeResult(id) {
  const result = store.data.results.find(r => r.id === id);
  if (!result) return;
  const files = filesOf(id);
  const ok = await confirmDialog({
    title: t('result.deleteTitle', { name: resultName(result) }),
    message: t('result.deleteMessage', { n: files.length }),
    confirm: t('common.delete')
  });
  if (!ok) return;
  if (clientId()) queueTrash(files);
  await Promise.all(files.map(d => deleteBlob(d.id).catch(() => {})));
  store.data.documents = store.data.documents.filter(d => d.resultId !== id);
  store.data.results = store.data.results.filter(r => r.id !== id);
  closeModal();
  save();
  toast(t('result.deleted'));
}

/** Pick a results file and merge it in; semesters already recorded are left as they are. */
function chooseImport() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json,.json' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const outcome = await importResults(file);
      if (outcome.added) save();
      toast(t('result.imported', { added: outcome.added, files: outcome.files, skipped: outcome.skipped }));
    } catch (error) {
      const known = { invalid: 'error.resultsFile', 'too-large': 'error.backupLarge' };
      toast(known[error.message] ? t(known[error.message]) : error.message);
    }
  });
  input.click();
}

export const actions = {
  'add-result': () => openResultForm(),
  'grade-scale': () => openModal({ title: t('result.scale'), body: scale(), wide: true }),
  // Runs before the browser flips the card.
  'toggle-result': summary => {
    if (summary.parentElement.open) opened.delete(summary.dataset.id);
    else opened.add(summary.dataset.id);
  },
  'edit-result': button => openResultForm(button.dataset.id),
  'add-result-file': button => openResultForm(button.dataset.id, { focusFiles: true }),
  'delete-result': button => removeResult(button.dataset.id),
  'import-results': chooseImport
};
