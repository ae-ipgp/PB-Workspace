import { sampleData } from './sample.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { stable, queueChanges, mergeRemote, accountAction } from '../js/core/sync-core.js';
import { clone, emptyData } from '../js/core/model.js';

const row = (type, id, payload, revision = 1, deleted = false) => ({ entity_type: type, entity_id: id, payload, revision, deleted });

test('stable ignores key order', () => {
  assert.equal(stable({ a: 1, b: [{ d: 2, c: 3 }] }), stable({ b: [{ c: 3, d: 2 }], a: 1 }));
});

test('local edits, additions and deletions are queued', () => {
  const before = sampleData();
  const after = clone(before);
  after.tasks[0].title = 'Changed';
  after.exams.pop();
  after.documents.push({ id: 'd1', name: 'a.pdf', notes: '' });
  const pending = queueChanges(new Map(), { 'task|t01': 4 }, before, after);
  assert.deepEqual([...pending.keys()].sort(), ['document|d1', 'exam|e03', 'task|t01']);
  assert.equal(pending.get('task|t01').expected, 4);
  assert.equal(pending.get('exam|e03').deleted, true);
});

test('cloud data is applied and the on-screen order is kept', () => {
  const local = { ...emptyData(), courses: [{ id: 'Z' }, { id: 'A' }] };
  const merged = mergeRemote([row('course', 'A', { id: 'A', name: 'new' }), row('course', 'Z', { id: 'Z' })], new Map(), local);
  assert.deepEqual(merged.data.courses.map(c => c.id), ['Z', 'A']);
  assert.equal(merged.data.courses[1].name, 'new');
  assert.equal(merged.conflicts, false);
});

test('an edit that clashes with a newer cloud copy is blocked, not lost', () => {
  const pending = new Map([['task|a', { kind: 'task', id: 'a', payload: { id: 'a', title: 'mine' }, deleted: false, expected: 1, blocked: false }]]);
  const merged = mergeRemote([row('task', 'a', { id: 'a', title: 'theirs' }, 2)], pending, emptyData());
  assert.equal(merged.conflicts, true);
  assert.equal(merged.data.tasks[0].title, 'mine');
});

test('our own save arriving back is not a conflict', () => {
  const pending = new Map([['task|a', { kind: 'task', id: 'a', payload: { id: 'a', title: 'same' }, deleted: false, expected: 1 }]]);
  const merged = mergeRemote([row('task', 'a', { title: 'same', id: 'a' }, 2)], pending, emptyData());
  assert.equal(merged.pending.size, 0);
  assert.equal(merged.conflicts, false);
});

test('file records merge without conflicts and keep the Drive id and full note', () => {
  const full = 'a note that is much longer than twenty four characters';
  const pending = new Map([['document|d', { kind: 'document', id: 'd', payload: { id: 'd', driveId: 'DRIVE', notes: full }, deleted: false, expected: 0 }]]);
  const merged = mergeRemote([row('document', 'd', { id: 'd', driveId: '', notes: full.slice(0, 24) })], pending, emptyData());
  assert.equal(merged.conflicts, false);
  assert.deepEqual([merged.data.documents[0].driveId, merged.data.documents[0].notes], ['DRIVE', full]);
  assert.equal(merged.pending.get('document|d').expected, 1);
});

test('records deleted in the cloud disappear, unsent new ones stay', () => {
  const local = { ...emptyData(), tasks: [{ id: 'gone' }, { id: 'fresh' }] };
  const pending = new Map([['task|fresh', { kind: 'task', id: 'fresh', payload: { id: 'fresh' }, deleted: false, expected: 0 }]]);
  const merged = mergeRemote([row('task', 'gone', {}, 3, true)], pending, local);
  assert.deepEqual(merged.data.tasks.map(t => t.id), ['fresh']);
  assert.equal(merged.versions['task|gone'], 3);
});

test('a different account never inherits this device’s records', () => {
  assert.equal(accountAction('', 'u1'), 'claim');
  assert.equal(accountAction('u1', 'u1'), 'same');
  assert.equal(accountAction('u1', 'u2'), 'switch');
});
