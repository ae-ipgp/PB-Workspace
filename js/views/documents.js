import { html } from '../core/html.js';
import { currentDocuments, DOC_CATEGORIES } from '../core/model.js';
import { t, locale } from '../i18n/index.js';
import { store, save } from '../store.js';
import { getBlob, deleteBlob, localIds, readableSize, downloadBlob } from '../services/files.js';
import {
  drive, clientId, isConnected, staysConnected, accountEmail, folderUrl, connect, disconnect, syncDocuments,
  scanDrive, fetchBlob, queueTrash, setClientId, builtInClient
} from '../services/drive.js';
import { pageHead, empty, courseTag } from '../ui/components.js';
import { openUploadForm } from '../ui/forms.js';
import { confirmDialog } from '../ui/modal.js';
import { navigate } from '../ui/router.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';

const filters = { course: 'all', search: '' };
let onDevice = new Set();

/** Which file contents are on this device. Returns true if that changed since last time. */
export async function refreshLocalFiles() {
  const next = await localIds().catch(() => new Set());
  const changed = next.size !== onDevice.size || [...next].some(id => !onDevice.has(id));
  onDevice = next;
  return changed;
}

export const driveError = error => {
  const known = { offline: 'error.offline', 'no-client-id': 'error.noClientId', 'google-not-loaded': 'error.google', popup_closed: 'error.authClosed', popup_failed_to_open: 'error.popup', reconnect: 'error.reconnect', retry: 'error.driveRetry' };
  return known[error.message] ? t(known[error.message]) : error.message;
};

const waitingUpload = () => store.data.documents.filter(d => !d.driveId && onDevice.has(d.id)).length;

export function drivePanel() {
  const connected = isConnected();
  const waiting = waitingUpload();
  const status = drive.busy ? t('drive.syncing')
    : drive.error ? drive.error
      : connected ? (waiting ? t('drive.waiting', { n: waiting }) : t('drive.synced', { email: accountEmail() }))
        : waiting ? t('drive.connectToUpload', { n: waiting }) : t('drive.notConnected');
  const lasting = connected ? t(staysConnected() ? 'drive.stays' : 'drive.hourly') : '';
  return html`<section class="card" style="margin-bottom:16px">
    <div class="spread"><div class="row">${icon('cloud')}<div><h3>Google Drive</h3><p class="muted">${status} ${lasting}</p></div></div>
      <div class="row">${!clientId() ? html`<button type="button" class="btn sm" data-action="nav" data-page="settings">${t('drive.setup')}</button>`
        : connected ? html`<button type="button" class="btn sm primary" data-action="drive-sync" ${drive.busy ? 'disabled' : ''}>${t('drive.syncNow')}</button>
            <button type="button" class="btn sm" data-action="drive-scan" ${drive.busy ? 'disabled' : ''}>${t('drive.scan')}</button>
            ${folderUrl() ? html`<a class="btn sm" href="${folderUrl()}" target="_blank" rel="noopener noreferrer">${t('drive.openFolder')}</a>` : ''}
            <button type="button" class="btn sm ghost" data-action="drive-disconnect">${t('drive.disconnect')}</button>`
          : html`<button type="button" class="btn sm primary" data-action="drive-connect">${t('drive.connect')}</button>`}</div></div>
    ${!builtInClient() && clientId() === '' ? html`<p class="help">${t('drive.setupHelp')}</p>` : ''}
  </section>`;
}

export function fileRow(doc) {
  const extension = doc.name.includes('.') ? doc.name.split('.').pop().slice(0, 4) : 'file';
  const added = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(doc.createdAt));
  const where = onDevice.has(doc.id)
    ? (doc.driveId ? html`<span class="chip ok">${t('docs.both')}</span>` : html`<span class="chip warn">${t('docs.deviceOnly')}</span>`)
    : doc.driveId ? html`<span class="chip info">${t('docs.driveOnly')}</span>` : html`<span class="chip">${t('docs.elsewhere')}</span>`;
  const button = (action, label, name, extra = '') => html`<button type="button" class="mini-btn ${extra}" data-action="${action}" data-id="${doc.id}" title="${label}" aria-label="${label}: ${doc.name}">${icon(name)}</button>`;
  return html`<div class="doc-item"><span class="doc-icon" aria-hidden="true">${extension}</span>
    <div class="doc-copy"><strong>${doc.name}</strong><p>${readableSize(doc.size)} · ${added}${doc.notes ? ` · ${doc.notes}` : ''}</p>${where}</div>
    <div class="doc-actions">${button('open-document', t('docs.open'), 'eye')}${button('download-document', t('docs.download'), 'download')}${button('delete-document', t('common.delete'), 'trash', 'danger')}</div></div>`;
}

function list() {
  const query = filters.search.trim().toLowerCase();
  const documents = currentDocuments(store.data).filter(d => !query || `${d.name} ${d.notes} ${d.course}`.toLowerCase().includes(query));
  const courses = store.data.courses
    .filter(c => filters.course === 'all' || c.id === filters.course)
    .filter(c => !query || documents.some(d => d.course === c.id));
  if (!store.data.courses.length) return empty(t('course.none'), t('course.noneHelp'), html`<button type="button" class="btn sm" data-action="add-course">${t('course.add')}</button>`, 'folder');
  if (!courses.length) return empty(t('docs.noneFound'), '', null, 'search');
  return html`<div class="doc-grid">${courses.map(course => {
    const mine = documents.filter(d => d.course === course.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return html`<section class="card"><div class="spread">${courseTag(course.id)}<span class="muted">${t('docs.count', { n: mine.length })}</span></div>
      <h3 style="margin-top:8px">${course.name}</h3>
      ${DOC_CATEGORIES.map(category => {
        const files = mine.filter(d => d.category === category);
        return html`<div class="doc-section"><div class="spread"><strong>${t(`docs.${category}`)} · ${files.length}</strong>
          <button type="button" class="btn sm ghost" data-action="add-document" data-course="${course.id}" data-category="${category}">${icon('plus')}${t('common.add')}</button></div>
          ${files.length ? files.map(fileRow) : html`<p class="muted">${t('docs.empty')}</p>`}</div>`;
      })}</section>`;
  })}</div>`;
}

export function render() {
  const documents = currentDocuments(store.data);
  return html`${pageHead(t('nav.documents'), t('docs.summary', { n: documents.length }),
    html`<button type="button" class="btn primary" data-action="add-document">${icon('plus')}${t('docs.upload')}</button>`)}
    ${drivePanel()}
    <div class="toolbar">
      <label class="search-box">${icon('search')}<input id="doc-search" type="search" data-input="doc-search" value="${filters.search}" placeholder="${t('docs.search')}" aria-label="${t('docs.search')}"></label>
      <select class="input" id="doc-course" data-change="doc-course" aria-label="${t('form.course')}" style="width:auto"><option value="all">${t('common.allCourses')}</option>
        ${store.data.courses.map(c => html`<option value="${c.id}" ${filters.course === c.id ? 'selected' : ''}>${c.id}</option>`)}</select>
    </div>
    <div id="doc-results">${list()}</div>`;
}

const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain' };
const find = id => store.data.documents.find(d => d.id === id);

/** Opens (preview) or downloads, fetching from Drive first if the file is not on this device. */
export async function openDocument(id, preview) {
  const doc = find(id);
  if (!doc) return;
  // Preview type comes from the extension only, so an uploaded HTML file is never run.
  const type = MIME[doc.name.split('.').pop().toLowerCase()];
  const tab = preview && type ? window.open('about:blank', '_blank') : null;
  if (tab) { tab.opener = null; tab.document.title = 'PB Workspace'; tab.document.body.textContent = '…'; }
  try {
    let blob = await getBlob(id);
    if (!blob) {
      if (!doc.driveId) throw new Error(t('docs.elsewhereHelp'));
      if (!isConnected()) await connect();
      blob = await fetchBlob(doc);
      onDevice.add(id);
    }
    if (tab) {
      const url = URL.createObjectURL(new Blob([blob], { type }));
      tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 180000);
    } else {
      downloadBlob(blob, doc.name);
      if (preview && !type) toast(t('docs.noPreview'));
    }
  } catch (error) {
    tab?.close();
    toast(driveError(error));
  }
}

async function guarded(work) {
  try { await work(); } catch (error) { toast(driveError(error)); }
}

export const actions = {
  'add-document': button => openUploadForm(button.dataset.course || (filters.course !== 'all' ? filters.course : ''), button.dataset.category || 'pb'),
  'open-course-documents': button => { Object.assign(filters, { course: button.dataset.id, search: '' }); navigate('documents'); },
  'open-document': button => openDocument(button.dataset.id, true),
  'download-document': button => openDocument(button.dataset.id, false),
  'delete-document': async button => {
    const doc = find(button.dataset.id);
    if (!doc) return;
    const ok = await confirmDialog({ title: t('docs.deleteTitle'), message: t('docs.deleteMessage', { name: doc.name }), confirm: t('common.delete') });
    if (!ok) return;
    if (doc.driveId || clientId()) queueTrash([doc]);
    await deleteBlob(doc.id).catch(() => {});
    store.data.documents = store.data.documents.filter(d => d.id !== doc.id);
    save();
    toast(t('toast.fileDeleted'));
  },
  'drive-connect': () => guarded(async () => { await connect(); toast(t('drive.connected')); await syncDocuments(); }),
  'drive-disconnect': () => disconnect(),
  'drive-sync': () => guarded(async () => { const n = await syncDocuments(); toast(t('drive.uploaded', { n })); }),
  'drive-scan': () => guarded(async () => { const n = await scanDrive(); toast(t('drive.found', { n })); }),
  'save-client-id': button => {
    const value = button.closest('.setting').querySelector('input').value;
    toast(t(setClientId(value) ? 'toast.saved' : 'error.clientId'));
  }
};
export const inputs = {
  'doc-search': element => { filters.search = element.value; document.getElementById('doc-results').innerHTML = list().toString(); }
};
export const changes = {
  'doc-course': (element, rerender) => { filters.course = element.value; rerender(); }
};
