// File contents live in IndexedDB. File *records* live in store.data.documents so they can sync.
const DB_NAME = 'pb-workspace-documents-v2';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
let opening = null;

function database() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('metadata', { keyPath: 'id' });
      request.result.createObjectStore('files', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Cannot open document storage'));
    request.onblocked = () => reject(new Error('Database in use in another tab'));
  }).catch(error => { opening = null; throw error; });
  return opening;
}

async function run(storeName, mode, action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error || new Error('Document storage error'));
    tx.onabort = () => reject(tx.error || new Error('Storage quota exceeded'));
  });
}

export const putBlob = (id, blob) => run('files', 'readwrite', s => s.put({ id, blob }));
export const getBlob = async id => (await run('files', 'readonly', s => s.get(id)))?.blob || null;
export const deleteBlob = id => run('files', 'readwrite', s => s.delete(id));
export const localIds = async () => new Set(await run('files', 'readonly', s => s.getAllKeys()));
/** Records written by versions before 4.0; read once for migration. */
export const legacyRecords = () => run('metadata', 'readonly', s => s.getAll());

export function readableSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
