// Academic records <-> Supabase. Each account keeps its own copy of the data on a shared device.
import { CONFIG } from '../config.js';
import { cleanUrl, isSupabaseUrl, isPublicSupabaseKey } from '../core/keys.js';
import { clone, emptyData, sampleData, normalizeData } from '../core/model.js';
import { queueChanges, queueAll, mergeRemote, accountAction, stable } from '../core/sync-core.js';
import { store, replaceData, readJSON, writeJSON } from '../store.js';
import { forget as forgetDrive, readQueue, writeQueue } from './drive.js';

const SETTINGS = 'pb-workspace-live-config-v32';
const STATE = 'pb-workspace-live-pending-v32';
const SNAPSHOT = 'pb-workspace-live-last-v32';
const STASH = 'pb-ws-account-';
const TABLE = 'pb_records';
const PAGE = 1000;
const NEW_KINDS = ['document', 'semester', 'result'];

const config = { url: '', key: '', lastUid: '', ...readJSON(SETTINGS, {}) };
let client = null;
let channel = null;
let baseline = null;
let versions = {};
let flushTimer = null;
let refreshTimer = null;
let busy = false;
let connecting = false;
let writes = 0; // bumps on each successful save, so an older fetch is not applied over it
let retryDelay = 5000;
let hooks = { status: () => {}, data: () => {}, account: () => {} };

/** status: setup | unavailable | signedOut | connecting | ready | saving | error */
export const sync = { status: 'setup', detail: '', user: null, ready: false, pending: new Map() };

export const builtInProject = () => isSupabaseUrl(CONFIG.supabaseUrl) && isPublicSupabaseKey(CONFIG.supabaseKey);
export const project = () => (builtInProject()
  ? { url: cleanUrl(CONFIG.supabaseUrl), key: CONFIG.supabaseKey }
  : { url: config.url, key: config.key });
const waiting = () => [...sync.pending.values()];
export const conflictCount = () => waiting().filter(x => x.blocked).length;
export const needsSqlUpdate = () => waiting().some(x => x.unsupported);
export const pendingCount = () => waiting().filter(x => !x.unsupported && !x.rejected).length;
export const rejectedCount = () => waiting().filter(x => x.rejected).length;

function setStatus(status, detail = '') {
  sync.status = status;
  sync.detail = detail;
  hooks.status();
}
const persistConfig = () => writeJSON(SETTINGS, config);
const persistState = () => writeJSON(STATE, { uid: config.lastUid, versions, pending: Object.fromEntries(sync.pending) });

export function initSync(callbacks) {
  hooks = { ...hooks, ...callbacks };
  const saved = readJSON(STATE, null);
  if (saved && saved.uid === config.lastUid) {
    versions = saved.versions || {};
    sync.pending = new Map(Object.entries(saved.pending || {}));
  }
  baseline = clone(store.data);
  window.addEventListener('online', () => { if (sync.ready) { scheduleRefresh(200); scheduleFlush(300); } else boot(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && sync.ready) scheduleRefresh(200); });
  setInterval(() => { if (!document.hidden && sync.ready) scheduleRefresh(100); }, 30000);
}

/** Called after every local save. Works signed out too, so nothing is lost before the first sign-in. */
export function localChanged() {
  queueChanges(sync.pending, versions, baseline, store.data);
  baseline = clone(store.data);
  persistState();
  hooks.status();
  scheduleFlush();
}

export function saveProject(url, key) {
  const next = { url: cleanUrl(url), key: String(key || '').trim() };
  if (sync.user || !isSupabaseUrl(next.url) || !isPublicSupabaseKey(next.key)) return false;
  Object.assign(config, next);
  persistConfig();
  client = null;
  boot();
  return true;
}

export async function boot() {
  const { url, key } = project();
  if (!url || !key) return setStatus('setup');
  if (client) return;
  if (!window.supabase?.createClient) return setStatus('unavailable');
  try {
    client = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session?.user && !sync.ready) setTimeout(() => connect(session.user), 0);
      if (event === 'SIGNED_OUT') drop();
    });
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (data?.session?.user) await connect(data.session.user);
    else setStatus('signedOut');
  } catch (error) {
    setStatus('error', error.message);
  }
}

const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

/**
 * Google receives a hash of a one-time value and Supabase receives the value itself,
 * so a captured Google token cannot be replayed.
 */
export async function createNonce() {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
  return { raw, hashed };
}

export async function loginWithGoogle(token, nonce) {
  if (!client) throw new Error('not-configured');
  const { data, error } = await client.auth.signInWithIdToken({ provider: 'google', token, nonce });
  if (error) throw error;
  await connect(data.user);
}

export async function login(email, password) {
  if (!client) throw new Error('not-configured');
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await connect(data.user);
}

/** Returns false when the account still has to be confirmed by email. */
export async function signUp(email, password) {
  if (!client) throw new Error('not-configured');
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session || !data.user) return false;
  await connect(data.user);
  return true;
}

function drop() {
  sync.ready = false;
  sync.user = null;
  clearTimeout(flushTimer);
  clearTimeout(refreshTimer);
  if (channel && client) client.removeChannel(channel);
  channel = null;
  forgetDrive();
  setStatus('signedOut');
}

/** `wipe` removes this account's records from the device (for shared computers). */
export async function logout({ wipe = false } = {}) {
  if (client) await client.auth.signOut();
  drop();
  if (!wipe) return;
  try { localStorage.removeItem(STASH + config.lastUid); localStorage.removeItem(SNAPSHOT); } catch { /* ignore */ }
  config.lastUid = '';
  persistConfig();
  versions = {};
  sync.pending = new Map();
  writeQueue({ trash: [], update: [] });
  replaceData(sampleData());
  baseline = clone(store.data);
  persistState();
  hooks.account();
}

function switchTo(uid) {
  const stashed = writeJSON(STASH + config.lastUid, {
    data: store.data, versions, pending: Object.fromEntries(sync.pending), drive: readQueue()
  });
  if (!stashed) throw new Error('Not enough storage to switch accounts. Export a backup first.');
  const mine = readJSON(STASH + uid, null);
  replaceData(mine?.data || emptyData());
  versions = mine?.versions || {};
  sync.pending = new Map(Object.entries(mine?.pending || {}));
  writeQueue(mine?.drive || { trash: [], update: [] });
  baseline = clone(store.data);
  forgetDrive();
}

async function connect(user) {
  if (!user || !client || busy || connecting || (sync.ready && sync.user?.id === user.id)) return;
  connecting = true;
  sync.user = user;
  setStatus('connecting');
  try {
    const action = accountAction(config.lastUid, user.id);
    if (action === 'switch') switchTo(user.id);
    if (action !== 'same') {
      config.lastUid = user.id;
      persistConfig();
      if (action === 'claim') versions = {};
      persistState();
      hooks.account();
    }
    sync.pending.forEach(item => { delete item.unsupported; delete item.rejected; });
    const rows = await fetchRows();
    // A brand-new account receives this device's workspace once.
    if (rows.length) apply(rows);
    else { queueAll(sync.pending, versions, store.data); persistState(); }
    sync.ready = true;
    if (channel) await client.removeChannel(channel);
    channel = client.channel(`pb-workspace-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${user.id}` }, () => scheduleRefresh())
      .subscribe(state => { if (state === 'SUBSCRIBED') scheduleRefresh(); });
    setStatus('ready');
    scheduleFlush(25);
  } catch (error) {
    sync.ready = false;
    setStatus('error', error.message);
  } finally {
    connecting = false;
  }
}

async function fetchRows() {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from(TABLE)
      .select('entity_type,entity_id,payload,deleted,revision')
      .eq('user_id', sync.user.id)
      .order('entity_type').order('entity_id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

function apply(rows) {
  try { if (!localStorage.getItem(SNAPSHOT)) localStorage.setItem(SNAPSHOT, JSON.stringify(store.data)); } catch { /* optional copy */ }
  const result = mergeRemote(rows, sync.pending, store.data);
  sync.pending = result.pending;
  versions = result.versions;
  const next = normalizeData(result.data);
  const changed = stable(next) !== stable(store.data);
  if (changed) replaceData(next);
  baseline = clone(store.data);
  persistState();
  if (changed) hooks.data(); // redraw only when something actually changed
}

function scheduleRefresh(delay = 250) {
  clearTimeout(refreshTimer);
  if (!sync.ready || !navigator.onLine) return;
  refreshTimer = setTimeout(refresh, delay);
}

export async function refresh() {
  if (!sync.ready || busy || !navigator.onLine) return;
  const seen = writes;
  try {
    const rows = await fetchRows();
    if (busy || seen !== writes) return scheduleRefresh(500);
    if (rows.length) apply(rows);
    setStatus('ready');
    scheduleFlush();
  } catch (error) {
    setStatus('error', error.message);
  }
}

function scheduleFlush(delay = 450) {
  clearTimeout(flushTimer);
  if (!sync.ready || !navigator.onLine || !pendingCount()) return;
  flushTimer = setTimeout(flush, delay);
}

const sendable = item => !item.blocked && !item.unsupported && !item.rejected;

async function flush() {
  if (!sync.ready || !sync.user || busy || !navigator.onLine) return;
  if (!waiting().some(sendable)) return hooks.status();
  busy = true;
  let failed = false;
  setStatus('saving');
  try {
    for (const [key, item] of [...sync.pending]) {
      if (!sendable(item)) continue;
      // The database rejects the change if the record moved on since we last read it.
      const { data, error } = await client.rpc('pb_apply_change', {
        p_kind: item.kind, p_id: item.id, p_payload: item.payload, p_deleted: item.deleted, p_expected: item.expected
      });
      if (error) {
        const message = error.message || '';
        if (message.includes('PB_CONFLICT')) item.blocked = true;
        else if (message.includes('Invalid record')) item[NEW_KINDS.includes(item.kind) ? 'unsupported' : 'rejected'] = true;
        else throw error;
        persistState();
        continue;
      }
      writes++;
      versions[key] = Number(data);
      const current = sync.pending.get(key);
      if (current === item) sync.pending.delete(key);
      else if (current) current.expected = Number(data);
      persistState();
    }
    retryDelay = 5000;
    setStatus('ready');
  } catch (error) {
    failed = true;
    setStatus('error', error.message);
  } finally {
    busy = false;
    hooks.status();
    if (waiting().some(sendable)) {
      scheduleFlush(failed ? retryDelay : 450);
      if (failed) retryDelay = Math.min(retryDelay * 2, 60000);
    }
  }
}

/** choice: 'remote' drops my conflicting edits; 'local' sends them over the cloud copy. */
export async function resolveConflicts(choice) {
  for (const [key, item] of [...sync.pending]) {
    if (!item.blocked) continue;
    if (choice === 'remote') sync.pending.delete(key);
    else Object.assign(item, { blocked: false, expected: versions[key] || 0 });
  }
  persistState();
  await refresh();
  scheduleFlush(30);
}
