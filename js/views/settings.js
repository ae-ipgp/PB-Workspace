import { html } from '../core/html.js';
import { sampleData, clone } from '../core/model.js';
import { t, language } from '../i18n/index.js';
import { store, save, savePrefs } from '../store.js';
import { sync } from '../services/sync.js';
import { clientId, builtInClient, isConnected, staysConnected, accountEmail } from '../services/drive.js';
import { exportBackup, readBackup, restoreBackup } from '../services/backup.js';
import { supported, permission, requestPermission } from '../services/notify.js';
import { forceRefresh } from '../services/refresh.js';
import { pageHead } from '../ui/components.js';
import { syncLabel } from '../ui/account.js';
import { confirmDialog, closeModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';

export const APP_VERSION = '4.3';
let installPrompt = null;
let refreshing = false;

export function captureInstall(rerender) {
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; rerender(); });
}

const setting = (title, text, control) => html`<div class="setting"><div><strong>${title}</strong>${text ? html`<p>${text}</p>` : ''}</div>${control || ''}</div>`;
const choices = (action, current, options) => html`<div class="seg">${options.map(([value, label]) => html`
  <button type="button" data-action="${action}" data-value="${value}" aria-pressed="${String(current === value)}">${label}</button>`)}</div>`;
const button = (action, label, name, extra = '') => html`<button type="button" class="btn sm ${extra}" data-action="${action}">${name ? icon(name) : ''}${label}</button>`;
const group = (title, content) => html`<section class="card"><h2 style="margin-bottom:6px">${title}</h2>${content}</section>`;

function reminders() {
  const state = !supported() ? t('remind.unsupported')
    : permission() === 'denied' ? t('remind.blocked')
      : t('remind.help');
  const on = store.prefs.reminders && permission() === 'granted';
  return group(t('settings.reminders'), html`
    ${setting(t('remind.notifications'), state, supported() ? button('toggle-reminders', t(on ? 'common.turnOff' : 'common.turnOn'), 'bell', on ? '' : 'primary') : '')}
    ${setting(t('remind.lead'), t('remind.leadHelp'), html`<select class="input" id="lead-days" data-change="lead-days" style="flex:0 0 auto;width:auto" aria-label="${t('remind.lead')}">
      ${[1, 2, 3, 5, 7, 14].map(n => html`<option value="${n}" ${store.prefs.leadDays === n ? 'selected' : ''}>${t('remind.days', { n })}</option>`)}</select>`)}
    ${setting(t('calendar.export'), t('calendar.exportHelp'), button('export-calendar', t('common.download'), 'calendar-plus'))}`);
}

export function render() {
  const { profile } = store.data;
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  return html`${pageHead(t('nav.settings'), t('settings.subtitle'))}
    <div class="settings-grid">
      ${group(t('settings.general'), html`
        ${setting(t('settings.displayName'), profile.displayName || '—', button('edit-profile', t('common.edit'), 'edit'))}
        ${setting(t('settings.language'), '', choices('set-language', language(), [['ms', 'BM'], ['en', 'EN']]))}
        ${setting(t('settings.theme'), '', choices('set-theme', store.prefs.theme, [['light', t('theme.light')], ['dark', t('theme.dark')], ['auto', t('theme.auto')]]))}`)}
      ${reminders()}
      ${group(t('settings.cloud'), html`
        ${setting(t('account.title'), sync.user ? `${sync.user.email} · ${syncLabel().text}` : syncLabel().text, button('account', t(sync.user ? 'common.manage' : 'account.signIn'), 'cloud', sync.user ? '' : 'primary'))}
        ${setting('Google Drive', isConnected() ? `${accountEmail()} · ${t(staysConnected() ? 'drive.stays' : 'drive.hourly')}` : t('drive.notConnected'),
          clientId() ? button(isConnected() ? 'drive-disconnect' : 'drive-connect', t(isConnected() ? 'drive.disconnect' : 'drive.connect'), 'folder') : '')}
        ${builtInClient() ? '' : html`<details ${clientId() ? '' : 'open'}><summary>${t('account.advanced')}</summary>
          <div class="setting"><div><strong>Google OAuth Web Client ID</strong><p>${t('drive.setupHelp')}</p></div>
          <input class="input" id="client-id" value="${clientId()}" placeholder="123.apps.googleusercontent.com" aria-label="Google OAuth Web Client ID">
          ${button('save-client-id', t('common.save'), 'check')}</div></details>`}`)}
      ${group(t('settings.data'), html`
        ${setting(t('data.export'), t('data.exportHelp'), button('export-backup', t('data.export'), 'download'))}
        ${setting(t('data.import'), t('data.importHelp'), button('import-backup', t('data.import'), 'upload'))}
        ${setting(t('semester.archive'), t('semester.archiveShort'), html`<button type="button" class="btn sm" data-action="nav" data-page="semesters">${icon('archive')}${t('nav.semesters')}</button>`)}
        ${setting(t('data.reset'), t('data.resetHelp'), button('reset-data', t('data.reset'), 'trash', 'danger'))}`)}
      ${group(t('settings.app'), html`
        ${setting(t('app.install'), standalone ? t('app.installed') : t('app.installHelp'), installPrompt ? button('install-app', t('app.install'), 'download', 'primary') : '')}
        ${setting(t('app.offline'), navigator.serviceWorker?.controller ? t('app.offlineReady') : t('app.offlinePending'))}
        ${setting(t('app.shortcut'), t('app.shortcutHelp'))}
        ${setting(t('app.refresh'), t('app.refreshHelp'), button('refresh-app', t('app.refreshNow'), 'refresh'))}
        ${setting('PB Workspace', `${t('app.version')} ${APP_VERSION} · IPG Kampus Kota Bharu`)}`)}
    </div>`;
}

export const actions = {
  'refresh-app': async () => {
    if (refreshing) return;
    refreshing = true;
    closeModal();
    toast(t('app.refreshing'));
    try {
      await forceRefresh();
    } catch (error) {
      console.warn('Refresh failed:', error);
      toast(t('app.refreshFailed'));
      refreshing = false;
    }
  },
  'toggle-reminders': async (_, rerender) => {
    if (store.prefs.reminders && permission() === 'granted') savePrefs({ reminders: false });
    else {
      const result = await requestPermission();
      savePrefs({ reminders: result === 'granted' });
      toast(t(result === 'granted' ? 'remind.on' : 'remind.blocked'));
    }
    rerender();
  },
  'export-backup': async () => {
    try { await exportBackup(); toast(t('toast.exported')); } catch (error) { toast(`${t('error.export')} ${error.message}`); }
  },
  'import-backup': () => document.getElementById('import-file').click(),
  'reset-data': async () => {
    const ok = await confirmDialog({
      title: t('data.reset'),
      message: t(sync.user ? 'data.resetSynced' : 'data.resetLocal'),
      confirm: t('data.reset'),
      typeWord: 'RESET'
    });
    if (!ok) return;
    try { await exportBackup(); } catch (error) { return toast(`${t('error.export')} ${error.message}`); }
    const sample = sampleData();
    // Semester history, exam results and your name are not part of the sample, so they are kept.
    Object.assign(store.data, {
      courses: sample.courses, tasks: sample.tasks, exams: sample.exams,
      documents: clone(store.data.documents.filter(d => d.semesterId || d.resultId))
    });
    save();
    toast(t('toast.reset'));
  },
  'install-app': async (_, rerender) => {
    installPrompt?.prompt();
    await installPrompt?.userChoice;
    installPrompt = null;
    rerender();
  }
};

export const changes = {
  'lead-days': element => { savePrefs({ leadDays: Number(element.value) }); }
};

export async function importFile(file, afterImport) {
  try {
    const parsed = await readBackup(file);
    const ok = await confirmDialog({ title: t('data.import'), message: t(sync.user ? 'data.importSynced' : 'data.importLocal'), confirm: t('data.import') });
    if (!ok) return;
    await exportBackup(); // keep a way back
    Object.assign(store.data, await restoreBackup(parsed));
    save();
    afterImport();
    toast(t('toast.imported'));
  } catch (error) {
    const known = { invalid: 'error.backupInvalid', 'too-large': 'error.backupLarge' };
    toast(known[error.message] ? t(known[error.message]) : error.message);
  }
}
