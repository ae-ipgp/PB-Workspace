// Boot, page frame and event wiring.
import { html } from './core/html.js';
import { today } from './core/dates.js';
import { actionable, normalizeDocument } from './core/model.js';
import { alerts } from './core/reminders.js';
import { buildCalendar, calendarEvents } from './core/ics.js';
import { t, setLanguage, language } from './i18n/index.js';
import { store, loadStore, onChange, save, savePrefs } from './store.js';
import { initSync, localChanged, boot as bootSync, sync } from './services/sync.js';
import { onDriveStatus, onDriveRemoved, isConnected, syncDocuments, queueUpdate, checkServer } from './services/drive.js';
import { legacyRecords, downloadBlob } from './services/files.js';
import { checkReminders } from './services/notify.js';
import { PAGES, TAB_PAGES, currentPage, navigate } from './ui/router.js';
import { icon } from './ui/icons.js';
import { openModal, closeModal, modalOpen, trapFocus } from './ui/modal.js';
import { toast } from './ui/toast.js';
import { countUp } from './ui/celebrate.js';
import { openTaskForm, openExamForm, openCourseForm, openProfileForm, openResultForm, removeCourse, removeItem, rowActions, resultInputs, resultChanges } from './ui/forms.js';
import { accountActions, syncLabel } from './ui/account.js';
import { openPalette } from './ui/palette.js';
import { renderFocus, focusActions } from './ui/focus.js';
import { courseOf, empty, date, courseName, campusName } from './ui/components.js';
import * as dashboard from './views/dashboard.js';
import * as tasks from './views/tasks.js';
import * as calendar from './views/calendar.js';
import * as exams from './views/exams.js';
import * as courses from './views/courses.js';
import * as results from './views/results.js';
import * as documents from './views/documents.js';
import * as semesters from './views/semesters.js';
import * as settings from './views/settings.js';
import { forceRefresh } from './services/refresh.js';

const VIEWS = { dashboard, tasks, calendar, exams, courses, results, documents, semesters, settings };
const MIGRATED = 'pb-ws-docs-migrated';

/* ---------- Frame ---------- */
const openCount = () => store.data.tasks.filter(actionable).length;
const alertRows = () => alerts(store.data, today(), store.prefs.leadDays);
const darkTheme = () => store.prefs.theme === 'dark' || (store.prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);

function applyPreferences() {
  setLanguage(store.prefs.language);
  document.documentElement.lang = language();
  document.documentElement.dataset.theme = darkTheme() ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = darkTheme() ? '#0a0f1f' : '#f4f5fb';
  document.querySelector('.skip-link').textContent = t('common.skip');
}

function frame(page, view) {
  const current = name => (name === page ? 'page' : 'false');
  const count = alertRows().length;
  const status = syncLabel();
  const inMore = !TAB_PAGES.includes(page);
  return html`<aside class="side">
      <div class="brand"><img class="brand-mark" src="./icons/icon.svg" alt=""><div><strong>PB Workspace</strong><small>${campusName()}</small></div></div>
      <nav class="side-nav" aria-label="${t('nav.main')}">${PAGES.map(([name, glyph]) => html`
        <button type="button" class="nav-item ${name === page ? 'active' : ''}" data-action="nav" data-page="${name}" aria-current="${current(name)}" title="${t(`nav.${name}`)}">
          ${icon(glyph)}<span>${t(`nav.${name}`)}</span>${name === 'tasks' && openCount() ? html`<span class="nav-badge">${openCount()}</span>` : ''}</button>`)}</nav>
      <div class="side-foot"><div class="side-card"><strong>${t('focus.title')}</strong>${t('focus.help')}
        <button type="button" class="btn sm" data-action="focus-open">${icon('timer')}${t('focus.start')}</button></div></div>
    </aside>
    <div class="main">
      <header class="top">
        <img class="brand-mark top-brand" src="./icons/icon.svg" alt="">
        <button type="button" class="search-trigger" data-action="search" aria-label="${t('search.title')}">${icon('search')}<span>${t('search.placeholder')}</span></button>
        <div class="top-actions">
          <button type="button" class="icon-btn" data-action="refresh-app" aria-label="${t('app.refresh')}" title="${t('app.refresh')}">${icon('refresh')}</button>
          <button type="button" id="sync-chip" class="sync-chip ${status.tone}" data-action="account" aria-label="${t('account.title')}: ${status.text}" title="${status.text}"><span class="sync-icon">${icon(status.icon)}<i></i></span><span class="sync-text">${status.text}</span></button>
          <button type="button" class="icon-btn" data-action="alerts" aria-label="${t('alerts.title')} (${count})" title="${t('alerts.title')}">${icon('bell')}${count ? html`<span class="dot">${count}</span>` : ''}</button>
          <button type="button" class="icon-btn" data-action="toggle-language" aria-label="Bahasa / Language" title="Bahasa / Language">${language() === 'ms' ? 'EN' : 'BM'}</button>
          <button type="button" class="icon-btn" data-action="toggle-theme" aria-label="${t('settings.theme')}" title="${t('settings.theme')}">${icon(darkTheme() ? 'sun' : 'moon')}</button>
        </div>
      </header>
      <main class="content" id="main" tabindex="-1">${view.render()}</main>
    </div>
    <button type="button" class="fab" data-action="quick-add" aria-label="${t('common.add')}" ${page === 'settings' ? 'hidden' : ''}>${icon('plus')}</button>
    <nav class="tabbar" aria-label="${t('nav.main')}">${PAGES.filter(([name]) => TAB_PAGES.includes(name)).map(([name, glyph]) => html`
      <button type="button" class="${name === page ? 'active' : ''}" data-action="nav" data-page="${name}" aria-current="${current(name)}">${icon(glyph)}<span>${t(`nav.${name}`)}</span></button>`)}
      <button type="button" class="${inMore ? 'active' : ''}" data-action="more">${icon('more')}<span>${t('nav.more')}</span></button></nav>`;
}

let lastPage = '';
function render() {
  const page = currentPage();
  const root = document.getElementById('app');
  // Redrawing must not steal the cursor from whatever is being typed in.
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const focus = active && {
    id: active.id, data: Object.entries(active.dataset),
    start: active.selectionStart, end: active.selectionEnd, value: active.value
  };
  root.classList.toggle('no-anim', page === lastPage);
  root.innerHTML = frame(page, VIEWS[page]).toString();
  if (focus && page === lastPage) {
    const selector = focus.id ? `#${CSS.escape(focus.id)}`
      : focus.data.map(([key, value]) => `[data-${key}="${CSS.escape(value)}"]`).join('');
    const next = selector && root.querySelector(selector);
    if (next) {
      if (next.tagName === 'INPUT' && focus.value !== undefined) next.value = focus.value;
      next.focus({ preventScroll: true });
      if (typeof focus.start === 'number') { try { next.setSelectionRange(focus.start, focus.end); } catch { /* not a text field */ } }
    }
  }
  if (page !== lastPage) {
    root.querySelectorAll('[data-count]').forEach(countUp);
    document.title = `${t(`nav.${page}`)} · PB Workspace`;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  lastPage = page;
  if (['documents', 'semesters', 'results', 'settings'].includes(page)) {
    documents.refreshLocalFiles().then(changed => { if (changed) render(); });
  }
}

function updateStatus() {
  const chip = document.getElementById('sync-chip');
  if (!chip) return;
  const status = syncLabel();
  chip.className = `sync-chip ${status.tone}`;
  chip.title = status.text;
  chip.setAttribute('aria-label', `${t('account.title')}: ${status.text}`);
  chip.querySelector('.sync-icon svg').outerHTML = icon(status.icon).toString();
  chip.querySelector('.sync-text').textContent = status.text;
}

/* ---------- Documents follow you between devices ---------- */
let driveTimer = null;
function scheduleDrive() {
  clearTimeout(driveTimer);
  if (!isConnected()) return;
  driveTimer = setTimeout(async () => {
    await documents.refreshLocalFiles();
    syncDocuments().catch(error => toast(documents.driveError(error)));
  }, 1500);
}

const DRIVE_CHECK = 60 * 1000;
let driveChecked = 0;
/** Looks for changes made in Drive itself: on opening, on coming back, and once a minute. */
async function checkDrive() {
  if (document.hidden || !isConnected() || !navigator.onLine || Date.now() - driveChecked < 10000) return;
  driveChecked = Date.now();
  await documents.refreshLocalFiles();
  // A failure shows in the Drive panel; repeating a message every minute would only annoy.
  await syncDocuments({ pull: true, add: !sync.user }).catch(error => console.warn('Drive check failed:', error));
}

/** One-time move of file records from the old on-device list into the synced data. */
async function migrateDocuments() {
  try {
    if (localStorage.getItem(MIGRATED)) return;
    const known = new Set(store.data.documents.map(d => d.id));
    const found = (await legacyRecords()).filter(d => d?.id && !known.has(d.id)).map(normalizeDocument);
    if (found.length) {
      store.data.documents.push(...found);
      // Older uploads kept only 24 characters of a note in Drive; send the full note again.
      queueUpdate(found.filter(d => d.driveId && d.notes.length > 24).map(d => d.id));
      save();
    }
    localStorage.setItem(MIGRATED, '1');
  } catch (error) {
    console.warn('File list migration will be retried:', error);
  }
}

/* ---------- Dialogs owned by the frame ---------- */
function openAlerts() {
  const rows = alertRows();
  openModal({
    title: t('alerts.title'),
    body: rows.length
      ? html`<p class="muted">${t('alerts.help', { n: store.prefs.leadDays })}</p><div class="agenda">${rows.map(dashboard.agendaRow)}</div>`
      : empty(t('alerts.none'), t('alerts.help', { n: store.prefs.leadDays }), null, 'bell'),
    actions: html`<button type="button" class="btn push" data-action="nav" data-page="settings">${t('alerts.settings')}</button>
      <button type="button" class="btn primary" data-action="close-modal">${t('common.done')}</button>`
  });
}

function openMore() {
  openModal({
    title: t('nav.more'),
    body: html`<div class="more-grid">${PAGES.filter(([name]) => !TAB_PAGES.includes(name)).map(([name, glyph]) => html`
      <button type="button" class="btn" data-action="nav" data-page="${name}">${icon(glyph)}${t(`nav.${name}`)}</button>`)}
      <button type="button" class="btn" data-action="focus-open">${icon('timer')}${t('focus.title')}</button></div>`
  });
}

function exportCalendar(events = calendarEvents(store.data, t('exam.final')), name = 'pb-workspace.ics') {
  if (!events.length) return toast(t('calendar.nothing'));
  downloadBlob(new Blob([buildCalendar(events, { leadDays: store.prefs.leadDays })], { type: 'text/calendar;charset=utf-8' }), name);
  toast(t('calendar.exported', { n: events.length }));
}

function search() {
  openPalette({
    commands: [
      { icon: 'plus', label: t('task.add'), hint: t('search.action'), run: () => openTaskForm() },
      { icon: 'plus', label: t('exam.add'), hint: t('search.action'), run: () => openExamForm() },
      { icon: 'plus', label: t('course.add'), hint: t('search.action'), run: () => openCourseForm() },
      { icon: 'award', label: t('result.add'), hint: t('search.action'), run: () => openResultForm() },
      { icon: 'upload', label: t('docs.upload'), hint: t('search.action'), run: () => actions['add-document']({ dataset: {} }) },
      { icon: 'timer', label: t('focus.title'), hint: t('search.action'), run: focusActions['focus-open'] },
      { icon: 'calendar-plus', label: t('calendar.export'), hint: t('search.action'), run: () => exportCalendar() }
    ],
    openTask: openTaskForm,
    openExam: openExamForm,
    openCourseTasks: id => tasks.actions['open-course-tasks']({ dataset: { id } }),
    openDocument: id => documents.openDocument(id, true)
  });
}

/* ---------- Events ---------- */
let refreshing = false;
async function refreshApp() {
  if (refreshing) return;
  refreshing = true;
  toast(t('app.refreshing'));
  try {
    await forceRefresh();
  } catch (error) {
    console.warn('Refresh failed:', error);
    toast(t('app.refreshFailed'));
    refreshing = false;
  }
}

function setPreference(patch) {
  savePrefs(patch);
  applyPreferences();
  render();
  renderFocus();
}

const actions = {
  ...rowActions, ...accountActions, ...focusActions,
  ...tasks.actions, ...calendar.actions, ...exams.actions, ...results.actions,
  ...documents.actions, ...semesters.actions, ...settings.actions,
  nav: button => { closeModal(); navigate(button.dataset.page); },
  'close-modal': closeModal,
  search,
  alerts: openAlerts,
  more: openMore,
  'refresh-app': refreshApp,
  'toggle-language': () => { closeModal(); setPreference({ language: language() === 'ms' ? 'en' : 'ms' }); },
  'toggle-theme': () => setPreference({ theme: darkTheme() ? 'light' : 'dark' }),
  'set-language': button => setPreference({ language: button.dataset.value }),
  'set-theme': button => setPreference({ theme: button.dataset.value }),
  'add-task': () => openTaskForm(),
  'edit-task': button => openTaskForm(button.dataset.id),
  'delete-task': button => removeItem('tasks', button.dataset.id, t('toast.taskDeleted')),
  'add-task-on-day': () => openTaskForm(undefined, { due: calendar.selectedDay() }),
  'add-exam': () => openExamForm(),
  'edit-exam': button => openExamForm(button.dataset.id),
  'delete-exam': button => removeItem('exams', button.dataset.id, t('toast.examDeleted')),
  'add-exam-on-day': () => openExamForm(undefined, { date: calendar.selectedDay() }),
  'add-course': () => openCourseForm(),
  'edit-course': button => openCourseForm(button.dataset.id),
  'delete-course': button => removeCourse(button.dataset.id),
  'edit-profile': openProfileForm,
  'export-calendar': () => exportCalendar(),
  'export-exam': button => {
    const exam = store.data.exams.find(x => x.id === button.dataset.id);
    if (!exam) return;
    const title = `${t('exam.final')} · ${courseName(courseOf(exam.course))}`;
    const events = calendarEvents({ tasks: [], exams: [exam] }, t('exam.final')).map(e => ({ ...e, title }));
    exportCalendar(events, `exam-${exam.course.replace(/[^\w-]/g, '')}.ics`);
  },
  'quick-add': () => {
    const page = currentPage();
    if (page === 'courses') return openCourseForm();
    if (page === 'exams') return openExamForm();
    if (page === 'results') return openResultForm();
    if (page === 'documents') return actions['add-document']({ dataset: {} });
    if (page === 'calendar') return openTaskForm(undefined, { due: calendar.selectedDay() });
    openTaskForm();
  }
};

const inputs = { ...tasks.inputs, ...documents.inputs, ...resultInputs };
const changes = { ...tasks.changes, ...documents.changes, ...settings.changes, ...resultChanges };

function wireEvents() {
  document.addEventListener('click', event => {
    const element = event.target.closest('[data-action]');
    if (!element || element.disabled) return;
    actions[element.dataset.action]?.(element, render);
  });
  document.addEventListener('input', event => {
    const name = event.target.dataset?.input;
    if (name) inputs[name]?.(event.target, render);
  });
  document.addEventListener('change', event => {
    const name = event.target.dataset?.change;
    if (name) changes[name]?.(event.target, render);
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); search(); }
    else if (event.key === 'Escape' && modalOpen()) closeModal();
    else trapFocus(event);
  });
  document.getElementById('import-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await settings.importFile(file, () => navigate('dashboard'));
  });
  window.addEventListener('hashchange', () => { closeModal(); render(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyPreferences(); render(); });
}

/* ---------- Start ---------- */
const describeAlert = row => ({
  title: row.kind === 'exam' ? `${t('exam.final')} · ${courseName(courseOf(row.course))}` : row.title,
  body: `${row.course} · ${date(row.date, { weekday: 'long', day: 'numeric', month: 'short' })}`
});

async function start() {
  loadStore();
  applyPreferences();
  initSync({
    status: updateStatus,
    data: () => { render(); scheduleDrive(); },
    account: () => { render(); }
  });
  onChange(() => { localChanged(); render(); scheduleDrive(); });
  onDriveRemoved(n => toast(t('drive.removed', { n })));
  onDriveStatus(() => {
    if (['documents', 'results', 'settings'].includes(currentPage())) render();
  });
  settings.captureInstall(() => { if (currentPage() === 'settings') render(); });
  wireEvents();
  render();
  renderFocus();

  const syncDrive = () => checkServer().then(checkDrive);
  window.addEventListener('online', syncDrive);
  window.addEventListener('focus', checkDrive);
  document.addEventListener('visibilitychange', checkDrive);
  setInterval(checkDrive, DRIVE_CHECK);
  await migrateDocuments();
  // The cloud library is a deferred script, which has run by the time modules execute.
  await bootSync();
  // After the account's records have loaded, so Drive is compared with the right list.
  await syncDrive();
  if (currentPage() === 'settings' || !sync.user) render();

  checkReminders(describeAlert);
  setInterval(() => checkReminders(describeAlert), 30 * 60 * 1000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./service-worker.js').catch(error => console.warn('Offline mode unavailable:', error));
  }
}

start();
