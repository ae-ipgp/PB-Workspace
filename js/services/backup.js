// One JSON file with every record and the files stored on this device.
import { normalizeData, normalizeDocument, normalizeResult, validateImported, newId, DOC_CATEGORIES, RESULT_CATEGORY } from '../core/model.js';
import { planImport } from '../core/results.js';
import { today } from '../core/dates.js';
import { store } from '../store.js';
import { getBlob, putBlob, downloadBlob, MAX_FILE_BYTES } from './files.js';

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

function fromBase64(raw, mime) {
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

export async function exportBackup() {
  const files = [];
  for (const doc of store.data.documents) {
    const blob = await getBlob(doc.id).catch(() => null);
    if (blob) files.push({ ...doc, base64: await toBase64(blob) });
  }
  const out = { ...store.data, files, exportedAt: new Date().toISOString(), app: 'PB Workspace IPG' };
  downloadBlob(new Blob([JSON.stringify(out)], { type: 'application/json' }), `pb-workspace-backup-${today()}.json`);
}

/** Parse and check a backup before anything is replaced. */
export async function readBackup(file) {
  if (file.size > 180 * 1024 * 1024) throw new Error('too-large');
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { throw new Error('invalid'); }
  if (!validateImported(parsed)) throw new Error('invalid');
  checkFiles(parsed.files);
  return parsed;
}

function checkFiles(files) {
  for (const item of files || []) {
    const ok = item && typeof item.name === 'string' && typeof item.course === 'string'
      && (DOC_CATEGORIES.includes(item.category) || item.category === RESULT_CATEGORY) && typeof item.base64 === 'string'
      && item.base64.length <= MAX_FILE_BYTES * 1.37 + 100 && /^[a-zA-Z0-9+/]*={0,2}$/.test(item.base64);
    if (!ok) throw new Error('invalid');
  }
}

/** Adds exam results (and their slips) from a results file without touching anything else. */
export async function importResults(file) {
  if (file.size > 60 * 1024 * 1024) throw new Error('too-large');
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { throw new Error('invalid'); }
  const list = value => Array.isArray(value) && value.length <= 100;
  if (parsed?.type !== 'pb-workspace-results' || !list(parsed.results) || !list(parsed.files ?? [])
    || !parsed.results.every(r => typeof r?.id === 'string' && r.id)) throw new Error('invalid');
  checkFiles(parsed.files);

  const { add, skipped } = planImport(store.data.results, parsed.results.map(normalizeResult));
  const wanted = new Set(add.map(r => r.id));
  const documents = [];
  for (const item of parsed.files || []) {
    if (!wanted.has(item.resultId)) continue;
    const { base64, ...meta } = item;
    const blob = fromBase64(base64, meta.mime);
    if (blob.size > MAX_FILE_BYTES) continue;
    const id = newId('d');
    await putBlob(id, blob);
    documents.push(normalizeDocument({ ...meta, id, course: '', size: blob.size, driveId: '', semesterId: '', createdAt: new Date().toISOString() }));
  }
  store.data.results.push(...add);
  store.data.documents.push(...documents);
  return { added: add.length, files: documents.length, skipped };
}

/** Stores the backup's files and returns the data that should replace the current data. */
export async function restoreBackup(parsed) {
  const documents = new Map((parsed.documents || []).map(d => [String(d.id), d]));
  for (const item of parsed.files || []) {
    const { base64, ...meta } = item;
    const id = meta.id || newId('d');
    const blob = fromBase64(base64, meta.mime);
    if (blob.size > MAX_FILE_BYTES) continue;
    await putBlob(id, blob);
    documents.set(id, normalizeDocument({ ...meta, id, size: blob.size }));
  }
  return normalizeData({
    ...parsed,
    documents: [...documents.values()],
    // Older backups have no semester history; keep the current history rather than erasing it.
    semesters: parsed.semesters || store.data.semesters,
    results: parsed.results || store.data.results,
    profile: parsed.profile || store.data.profile
  });
}
