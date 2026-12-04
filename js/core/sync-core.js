// Pure sync logic: what changed locally, and how to combine it with the cloud copy.

export const KINDS = [
  ['course', 'courses'], ['task', 'tasks'], ['exam', 'exams'],
  ['document', 'documents'], ['semester', 'semesters'], ['result', 'results']
];
const FIELD = new Map(KINDS);

/**
 * Whether a file we hold a record of was deleted in Google Drive. `lookup` is Drive's answer
 * for that one file. "Not found" only counts if this account has shown the file before,
 * so signing in with a different Google account never wipes the list.
 */
export const deletedInDrive = (lookup, seenBefore) => Boolean(lookup.trashed || (lookup.missing && seenBefore));

export const recordKey = (kind, id) => `${kind}|${id}`;
const copy = value => JSON.parse(JSON.stringify(value));

/** JSON with sorted keys: the database does not keep key order, so plain JSON.stringify would differ. */
export function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(k => value[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function entries(data) {
  const map = new Map();
  for (const [kind, field] of KINDS) {
    for (const row of data[field] || []) map.set(recordKey(kind, row.id), { kind, id: String(row.id), payload: row });
  }
  map.set(recordKey('profile', 'self'), { kind: 'profile', id: 'self', payload: data.profile || {} });
  return map;
}

function queue(pending, versions, kind, id, payload, deleted) {
  const key = recordKey(kind, id);
  const prior = pending.get(key);
  pending.set(key, {
    kind, id, payload: deleted ? {} : copy(payload), deleted,
    expected: prior ? prior.expected : versions[key] || 0,
    blocked: prior?.blocked || false
  });
}

/** Adds every difference between `before` and `after` to the pending queue. */
export function queueChanges(pending, versions, before, after) {
  const was = entries(before);
  const now = entries(after);
  for (const [key, old] of was) {
    if (!now.has(key)) queue(pending, versions, old.kind, old.id, {}, true);
    else if (stable(old.payload) !== stable(now.get(key).payload)) queue(pending, versions, old.kind, old.id, now.get(key).payload, false);
  }
  for (const [key, value] of now) if (!was.has(key)) queue(pending, versions, value.kind, value.id, value.payload, false);
  return pending;
}

export function queueAll(pending, versions, data) {
  for (const { kind, id, payload } of entries(data).values()) queue(pending, versions, kind, id, payload, false);
  return pending;
}

/** Keep the on-screen order stable: known ids stay where they were, new ones go to the end. */
function keepOrder(previous, next) {
  const position = new Map((previous || []).map((row, i) => [String(row.id), i]));
  return next
    .map((row, i) => ({ row, rank: position.has(String(row.id)) ? position.get(String(row.id)) : position.size + i }))
    .sort((a, b) => a.rank - b.rank)
    .map(item => item.row);
}

/**
 * rows: [{entity_type, entity_id, payload, deleted, revision}]
 * Returns the merged data, the cloud revisions, and the updated pending queue.
 * A pending edit whose record changed elsewhere is marked `blocked` for the user to resolve.
 */
export function mergeRemote(rows, pending, local) {
  const versions = {};
  const remote = new Map();
  for (const row of rows) {
    const key = recordKey(row.entity_type, row.entity_id);
    versions[key] = Number(row.revision) || 0;
    remote.set(key, row);
  }

  const next = new Map();
  for (const [key, item] of pending) {
    const row = remote.get(key);
    const revision = versions[key] || 0;
    const entry = { ...item, blocked: false };
    if (revision !== item.expected && row) {
      // Already applied (for example our own save arriving back): nothing left to send.
      if (item.deleted ? row.deleted : !row.deleted && stable(row.payload) === stable(item.payload)) continue;
      if (item.kind === 'document' && !item.deleted && !row.deleted) {
        // File records can be merged safely: the cloud wins, but a known Drive id is never lost.
        const payload = { ...item.payload, ...row.payload, driveId: row.payload.driveId || item.payload.driveId || '' };
        // Versions before 4.0 copied only the first 24 characters of a note through Drive.
        const mine = item.payload.notes || '';
        if (mine.length > (row.payload.notes || '').length && mine.startsWith(row.payload.notes || '')) payload.notes = mine;
        if (stable(payload) === stable(row.payload)) continue;
        Object.assign(entry, { payload, expected: revision });
      } else {
        entry.blocked = true;
      }
    } else if (revision !== item.expected) {
      entry.blocked = true;
    }
    next.set(key, entry);
  }

  const lists = Object.fromEntries(KINDS.map(([, field]) => [field, new Map()]));
  let profile = local.profile || {};
  for (const row of rows) {
    if (row.deleted || !row.payload || typeof row.payload !== 'object') continue;
    if (row.entity_type === 'profile') profile = row.payload;
    else if (FIELD.has(row.entity_type)) lists[FIELD.get(row.entity_type)].set(String(row.entity_id), row.payload);
  }
  // Unsent local edits sit on top of the cloud copy.
  for (const item of next.values()) {
    if (item.kind === 'profile') { if (!item.deleted) profile = item.payload; continue; }
    const list = lists[FIELD.get(item.kind)];
    if (!list) continue;
    if (item.deleted) list.delete(item.id);
    else list.set(item.id, item.payload);
  }

  const data = { ...local, profile: copy(profile) };
  for (const [, field] of KINDS) data[field] = copy(keepOrder(local[field], [...lists[field].values()]));

  return { data, versions, pending: next, conflicts: [...next.values()].some(item => item.blocked) };
}

/** 'same' account, 'claim' unowned device data, or 'switch' to a different person's account. */
export function accountAction(lastUid, uid) {
  if (!lastUid) return 'claim';
  return lastUid === uid ? 'same' : 'switch';
}
