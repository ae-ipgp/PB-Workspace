// Google Drive holds the file contents so documents can follow you between devices.
// Only the limited drive.file permission is requested: files this app created.
//
// Two ways to stay connected:
//   * "server": /api/google (needs GOOGLE_CLIENT_SECRET in Vercel) renews access until you disconnect.
//   * "browser": Google's one-hour access only; used when the server part is not set up.
import { CONFIG } from '../config.js';
import { isGoogleClientId } from '../core/keys.js';
import { newId, normalizeDocument, DOC_CATEGORIES, RESULT_CATEGORY } from '../core/model.js';
import { store, save, readJSON, writeJSON } from '../store.js';
import { getBlob, putBlob, deleteBlob, localIds, MAX_FILE_BYTES } from './files.js';
import { deletedInDrive } from '../core/sync-core.js';

const SETTINGS = 'pb-workspace-drive-config-v3';
export const DRIVE_QUEUE = 'pb-ws-drive-queue';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SERVER = '/api/google';
const RESULTS_FOLDER = 'Keputusan';

const config = { clientId: '', accountId: '', accountEmail: '', folderId: '', linked: false, seen: [], ...readJSON(SETTINGS, {}) };
let token = '';
let expires = 0;
let running = null;
let serverReady = false;
let renewing = null;
let lastCheck = null;
let notify = () => {};
let removedListener = () => {};

export const drive = { busy: false, error: '' };
export const onDriveStatus = listener => { notify = listener; };
export const onDriveRemoved = listener => { removedListener = listener; };
export const builtInClient = () => isGoogleClientId(CONFIG.googleClientId);
export const clientId = () => (builtInClient() ? CONFIG.googleClientId : config.clientId);
const hasToken = () => Boolean(token) && Date.now() < expires - 60000;
/** A lasting connection counts even between tokens: a new one is fetched when needed. */
export const isConnected = () => config.linked || hasToken();
export const staysConnected = () => config.linked;
export const accountEmail = () => config.accountEmail;
export const folderUrl = () => (config.folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(config.folderId)}` : '');

const persist = () => writeJSON(SETTINGS, config);

export function setClientId(value) {
  const id = String(value || '').trim();
  if (!isGoogleClientId(id)) return false;
  if (id !== config.clientId) {
    Object.assign(config, { clientId: id, accountId: '', accountEmail: '', folderId: '', seen: [] });
    forget();
  }
  persist();
  return true;
}

async function server(body) {
  const response = await fetch(SERVER, body
    ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-PB-Request': '1' }, body: JSON.stringify(body) }
    : { cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'server');
  return data;
}

/** Ask once, early, so the Connect button can open Google's window straight from the click. */
export function checkServer() {
  lastCheck ||= server().then(data => { serverReady = Boolean(data.available) && builtInClient(); })
    .catch(() => { serverReady = false; lastCheck = null; });
  return lastCheck;
}

function useToken(data) {
  token = data.access_token;
  expires = Date.now() + Number(data.expires_in || 3000) * 1000;
}

function unlink() {
  token = '';
  expires = 0;
  config.linked = false;
  persist();
}

/** Fetch a new one-hour token through the lasting connection. */
function renew() {
  renewing ||= server({ action: 'token' })
    .then(useToken)
    .catch(error => {
      if (error.message === 'reconnect') { unlink(); notify(); throw new Error('reconnect'); }
      throw error;
    })
    .finally(() => { renewing = null; });
  return renewing;
}

/** Disconnect this device (also used when signing out, so the next person gets nothing). */
export function forget() {
  const wasLinked = config.linked;
  unlink();
  if (wasLinked || serverReady) server({ action: 'disconnect' }).catch(() => {});
  notify();
}
export const disconnect = forget;

async function afterConnect() {
  const about = await json(`${API}/about?fields=user(emailAddress,permissionId,displayName)`);
  const accountId = String(about?.user?.permissionId || about?.user?.emailAddress || '');
  if (config.accountId && config.accountId !== accountId) Object.assign(config, { folderId: '', seen: [] });
  config.accountId = accountId;
  config.accountEmail = about.user.emailAddress || about.user.displayName || '';
  persist();
  drive.error = '';
  notify();
}

/** Must be called from a click, or the browser blocks Google's sign-in window. */
export function connect() {
  return new Promise((resolve, reject) => {
    if (!navigator.onLine) return reject(new Error('offline'));
    if (!clientId()) return reject(new Error('no-client-id'));
    const oauth = window.google?.accounts?.oauth2;
    if (!oauth) return reject(new Error('google-not-loaded'));
    const failed = error => reject(new Error(error?.type || 'authorization-failed'));
    const finish = () => afterConnect().then(resolve, error => { forget(); reject(error); });

    if (serverReady) {
      oauth.initCodeClient({
        client_id: clientId(),
        scope: SCOPE,
        ux_mode: 'popup',
        select_account: !config.accountEmail,
        error_callback: failed,
        callback: response => {
          if (!response.code) return reject(new Error(response.error || 'authorization-failed'));
          server({ action: 'connect', code: response.code }).then(data => {
            useToken(data);
            config.linked = true;
            persist();
            return finish();
          }, reject);
        }
      }).requestCode();
      return;
    }

    oauth.initTokenClient({
      client_id: clientId(),
      scope: SCOPE,
      error_callback: failed,
      callback: response => {
        if (!response.access_token || !String(response.scope || '').split(' ').includes(SCOPE)) {
          return reject(new Error(response.error || 'authorization-failed'));
        }
        useToken(response);
        finish();
      }
    }).requestAccessToken({ prompt: config.accountEmail ? '' : 'select_account' });
  });
}

async function request(url, { method = 'GET', headers = {}, body } = {}) {
  if (!navigator.onLine) throw new Error('Internet connection required.');
  if (!hasToken() && config.linked) await renew();
  if (!hasToken()) throw new Error('reconnect');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'www.googleapis.com') throw new Error('Unexpected Google Drive URL.');
  const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...headers }, body });
  if (!response.ok) {
    let message = response.statusText;
    try { message = (await response.json())?.error?.message || message; } catch { /* not JSON */ }
    if (response.status === 401) expires = 0;
    throw Object.assign(new Error(`Drive ${response.status}: ${message}`), { status: response.status });
  }
  return response;
}
const json = async (url, options) => (await request(url, options)).json();
const sendJSON = (url, method, body) => json(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const quote = value => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function list(q) {
  const all = [];
  let page = '';
  do {
    const params = new URLSearchParams({
      spaces: 'drive', pageSize: '1000', q,
      fields: 'nextPageToken,files(id,name,modifiedTime,mimeType,size,description,appProperties)'
    });
    if (page) params.set('pageToken', page);
    const result = await json(`${API}/files?${params}`);
    all.push(...(result.files || []));
    page = result.nextPageToken || '';
  } while (page && all.length < 15000);
  return all;
}

async function rootFolder(create) {
  const found = await list(`trashed = false and mimeType = '${FOLDER_MIME}' and appProperties has { key='pbWorkspace' and value='root-v3' }`);
  let id = found[0]?.id;
  if (!id && create) {
    id = (await sendJSON(`${API}/files?fields=id`, 'POST', { name: 'PB Workspace', mimeType: FOLDER_MIME, appProperties: { pbWorkspace: 'root-v3' } })).id;
  }
  if (id) { config.folderId = id; persist(); }
  return id || null;
}

async function courseFolder(root, code) {
  const found = await list(`trashed = false and name = '${quote(code)}' and mimeType = '${FOLDER_MIME}' and '${root}' in parents`);
  if (found.length) return found[0].id;
  return (await sendJSON(`${API}/files?fields=id`, 'POST', { name: String(code), mimeType: FOLDER_MIME, parents: [root] })).id;
}

async function upload(blob, metadata) {
  const mime = metadata.mimeType || 'application/octet-stream';
  if (blob.size <= 5 * 1024 * 1024) {
    const boundary = `pb_${newId('b')}`;
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`, JSON.stringify(metadata),
      `\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`, blob, `\r\n--${boundary}--\r\n`
    ]);
    return json(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  }
  const session = await request(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime },
    body: JSON.stringify(metadata)
  });
  const location = session.headers.get('Location');
  if (!location) throw new Error('Drive upload session missing');
  return json(location, { method: 'PUT', headers: { 'Content-Type': mime }, body: blob });
}

const findByDocId = async id => (await list(`trashed = false and appProperties has { key='pbDocId' and value='${quote(id)}' }`))[0] || null;
// Notes go in `description`: appProperties are limited to 124 bytes and used to cut them off.
const describe = doc => ({
  name: doc.name,
  description: doc.notes || '',
  appProperties: { pbDocId: doc.id, pbCourse: doc.course || '-', pbCategory: doc.category, pbResult: doc.resultId || '-' }
});

/* ---------- Queue of Drive changes waiting for a connection ---------- */
export const readQueue = () => ({ trash: [], update: [], ...readJSON(DRIVE_QUEUE, {}) });
export const writeQueue = queue => writeJSON(DRIVE_QUEUE, queue);

export function queueTrash(docs) {
  const queue = readQueue();
  for (const doc of docs) queue.trash.push({ docId: doc.id, driveId: doc.driveId || '' });
  writeQueue(queue);
}
export function queueUpdate(ids) {
  const queue = readQueue();
  queue.update = [...new Set([...queue.update, ...ids])];
  writeQueue(queue);
}

const findDoc = id => store.data.documents.find(d => d.id === id);

async function processQueue() {
  const queue = readQueue();
  for (const item of queue.trash) {
    const driveId = item.driveId || (await findByDocId(item.docId))?.id;
    if (driveId) {
      // Moved to Drive's bin rather than erased, so it can still be recovered.
      try { await sendJSON(`${API}/files/${encodeURIComponent(driveId)}`, 'PATCH', { trashed: true }); }
      catch (error) { if (error.status !== 404) throw error; }
    }
    const latest = readQueue();
    latest.trash = latest.trash.filter(x => x.docId !== item.docId);
    writeQueue(latest);
  }
  for (const id of queue.update) {
    const doc = findDoc(id);
    if (doc?.driveId) {
      try { await sendJSON(`${API}/files/${encodeURIComponent(doc.driveId)}`, 'PATCH', describe(doc)); }
      catch (error) { if (error.status !== 404) throw error; }
    }
    // A file not uploaded yet is sent with its current details, so nothing is left to update.
    const latest = readQueue();
    latest.update = latest.update.filter(x => x !== id);
    writeQueue(latest);
  }
}

async function uploadMissing() {
  let uploaded = 0;
  const here = await localIds();
  const waiting = store.data.documents.filter(d => !d.driveId && here.has(d.id)).map(d => d.id);
  if (!waiting.length) return 0;
  const root = await rootFolder(true);
  for (const id of waiting) {
    const doc = findDoc(id);
    const blob = doc && !doc.driveId ? await getBlob(id) : null;
    if (!blob || blob.size > MAX_FILE_BYTES) continue;
    const existing = await findByDocId(id);
    const driveId = existing?.id
      || (await upload(blob, { ...describe(doc), mimeType: doc.mime, parents: [await courseFolder(root, doc.course || RESULTS_FOLDER)] })).id;
    const latest = findDoc(id); // the list may have been refreshed from the cloud while uploading
    if (latest) { latest.driveId = driveId; save(); }
    else queueTrash([{ id, driveId }]);
    uploaded++;
  }
  return uploaded;
}

/** Drops records (and device copies) of files that were deleted or binned in Drive. */
async function removeDeleted() {
  const tracked = store.data.documents.filter(d => d.driveId).map(d => ({ id: d.id, driveId: d.driveId }));
  if (!tracked.length) return 0;
  const live = new Set((await list(`trashed = false and mimeType != '${FOLDER_MIME}'`)).map(f => f.id));
  const seen = new Set(config.seen);
  const gone = new Set();
  for (const { id, driveId } of tracked) {
    if (live.has(driveId)) { seen.add(driveId); continue; }
    // The list can lag behind, so ask about this one file before believing it is gone.
    let lookup;
    try { lookup = await json(`${API}/files/${encodeURIComponent(driveId)}?fields=trashed`); }
    catch (error) {
      if (error.status !== 404) throw error;
      lookup = { missing: true };
    }
    if (deletedInDrive(lookup, seen.has(driveId))) gone.add(id);
  }
  config.seen = tracked.filter(d => seen.has(d.driveId) && !gone.has(d.id)).map(d => d.driveId);
  persist();
  if (!gone.size) return 0;
  await Promise.all([...gone].map(id => deleteBlob(id).catch(() => {})));
  store.data.documents = store.data.documents.filter(d => !gone.has(d.id));
  save();
  return gone.size;
}

/**
 * Keeps this app and Drive the same: sends deletions, renames and new files, and with `pull`
 * also applies what was deleted or added on the Drive side.
 */
export function syncDocuments({ pull = false, add = false } = {}) {
  if (!isConnected() || !navigator.onLine) return Promise.resolve(0);
  if (running) return running;
  drive.busy = true;
  drive.error = '';
  notify();
  running = (async () => {
    try {
      await processQueue();
      const uploaded = await uploadMissing();
      if (pull) {
        const removed = await removeDeleted();
        // Only without an account: with one, the list already syncs, and a file still waiting to be
        // deleted by another device must not be brought back.
        if (add) await scanDrive();
        if (removed) removedListener(removed);
      }
      return uploaded;
    } catch (error) {
      drive.error = error.message;
      throw error;
    } finally {
      drive.busy = false;
      running = null;
      notify();
    }
  })();
  return running;
}

/** Download one file and keep a copy on this device. */
export async function fetchBlob(doc) {
  const blob = await (await request(`${API}/files/${encodeURIComponent(doc.driveId)}?alt=media`)).blob();
  if (blob.size > MAX_FILE_BYTES) throw new Error('File exceeds 25 MB.');
  await putBlob(doc.id, blob);
  return blob;
}

/** Add records for files that are in your PB Workspace folder but not in the list. */
export async function scanDrive() {
  const root = await rootFolder(false);
  if (!root) return 0;
  const skip = new Set(readQueue().trash.map(x => x.docId));
  let found = 0;
  let linked = 0;
  for (const folder of await list(`trashed = false and mimeType = '${FOLDER_MIME}' and '${root}' in parents`)) {
    for (const file of await list(`trashed = false and '${folder.id}' in parents`)) {
      const props = file.appProperties || {};
      const isResult = props.pbCategory === RESULT_CATEGORY;
      const course = isResult ? '' : props.pbCourse || folder.name;
      if (!props.pbDocId || !(isResult || DOC_CATEGORIES.includes(props.pbCategory)) || skip.has(props.pbDocId)) continue;
      const known = findDoc(props.pbDocId);
      if (known) { if (!known.driveId) { known.driveId = file.id; linked++; } continue; }
      if (isResult ? !store.data.results.some(r => r.id === props.pbResult) : !store.data.courses.some(c => c.id === course)) continue;
      store.data.documents.push(normalizeDocument({
        id: props.pbDocId, course, resultId: isResult ? props.pbResult : '', category: props.pbCategory, name: file.name, size: file.size,
        mime: file.mimeType, notes: file.description || props.pbNotes || '', createdAt: file.modifiedTime, driveId: file.id
      }));
      found++;
    }
  }
  if (found || linked) save();
  return found;
}
