// Local state: academic data and device preferences.
import { normalizeData, emptyData } from './core/model.js';
import { setIntake } from './core/results.js';

export const DATA_KEY = 'pb-workspace-ipg-v1';
const PREF_KEY = 'pb-workspace-ipg-preferences-v2';
const PRE_UPGRADE_KEY = 'pb-ws-pre-v4';

export function readJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const store = {
  data: null,
  prefs: { language: 'ms', theme: 'light', reminders: false, leadDays: 3, taskView: 'list' },
  storageOk: true
};
const listeners = new Set();
export const onChange = listener => listeners.add(listener);

function persist() {
  setIntake(store.data.profile.intake);
  store.storageOk = writeJSON(DATA_KEY, store.data);
}

export function loadStore() {
  Object.assign(store.prefs, readJSON(PREF_KEY, {}));
  let saved = null;
  try { saved = localStorage.getItem(DATA_KEY); } catch { store.storageOk = false; }
  let parsed = null;
  if (saved) {
    try { parsed = JSON.parse(saved); } catch { parsed = null; }
    // Keep one untouched copy of whatever was there before this version first rewrites it.
    try {
      if ((!parsed || parsed.version < 5) && !localStorage.getItem(PRE_UPGRADE_KEY)) localStorage.setItem(PRE_UPGRADE_KEY, saved);
    } catch { /* storage full: the original stays until the next save */ }
  }
  const usable = parsed && Array.isArray(parsed.courses) && Array.isArray(parsed.tasks) && Array.isArray(parsed.exams);
  store.data = usable ? normalizeData(parsed) : emptyData();
  setIntake(store.data.profile.intake);
  if (!saved) persist();
}

/** Call after the user changes `store.data`. */
export function save() {
  persist();
  listeners.forEach(listener => listener());
}

/** Replace data that came from elsewhere (cloud, account switch) without queueing it as a local edit. */
export function replaceData(next) {
  store.data = normalizeData(next);
  persist();
}

export function savePrefs(patch) {
  Object.assign(store.prefs, patch);
  writeJSON(PREF_KEY, store.prefs);
}
