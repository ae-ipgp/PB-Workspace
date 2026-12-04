// Checks on the project itself: translations, the offline file list and committed settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ms from '../js/i18n/ms.js';
import en from '../js/i18n/en.js';
import { CONFIG, PROGRAMMES, GRADE_SCALE } from '../js/config.js';
import { isPublicSupabaseKey, isSupabaseUrl, isGoogleClientId } from '../js/core/keys.js';
import { TASK_TYPES, DOC_CATEGORIES, COURSE_COLORS } from '../js/core/model.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const filesIn = dir => readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
const sources = filesIn('js').filter(f => !f.startsWith('js/i18n/')).map(f => [f, readFileSync(join(root, f), 'utf8')]);

test('Malay and English have the same keys and placeholders', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ms).sort());
  const vars = text => [...new Set(text.match(/\{\w+\}/g) || [])].sort().join();
  for (const key of Object.keys(ms)) {
    if (!key.endsWith('.one')) assert.equal(vars(en[key]), vars(ms[key]), key);
  }
});

test('every translation key used in the code exists', () => {
  const namespaces = new Set(Object.keys(ms).map(k => k.split('.')[0]));
  const missing = [];
  for (const [file, text] of sources) {
    for (const [, key] of text.matchAll(/['"]([a-z]+\.[A-Za-z]+)['"]/g)) {
      if (namespaces.has(key.split('.')[0]) && !(key in ms)) missing.push(`${file}: ${key}`);
    }
  }
  const generated = [
    ...TASK_TYPES.map(v => `type.${v}`), ...DOC_CATEGORIES.map(v => `docs.${v}`), ...COURSE_COLORS.map((_, i) => `color.${i}`),
    ...Object.values(PROGRAMMES).flatMap(p => p.classes.map(b => `standing.${b.key}`)),
    ...GRADE_SCALE.map(g => `remark.${g.remark}`), 'term.1', 'term.2', 'term.3',
    ...['all', 'open', 'overdue', 'completed', 'submitted'].map(v => `filter.${v}`),
    ...['overdue', 'week', 'later', 'undated', 'finished'].map(v => `group.${v}`),
    ...['todo', 'ready', 'finished'].map(v => `board.${v}`), 'view.list', 'view.board',
    ...['dashboard', 'tasks', 'calendar', 'exams', 'courses', 'results', 'documents', 'semesters', 'settings'].map(v => `nav.${v}`)
  ];
  missing.push(...generated.filter(key => !(key in ms)));
  assert.deepEqual(missing, []);
});

test('every button action has a handler', () => {
  const all = sources.map(([, text]) => text).join('\n');
  const used = new Set([...all.matchAll(/data-action="([a-z-]+)"/g)].map(m => m[1]));
  const unhandled = [...used].filter(name => !new RegExp(`(^|[\\s{,])('${name}'|${name.includes('-') ? `'${name}'` : name})\\s*[:,(]`, 'm').test(all));
  assert.deepEqual(unhandled, []);
});

test('offline list contains every app file and only files that exist', () => {
  const worker = readFileSync(join(root, 'service-worker.js'), 'utf8');
  const listed = [...worker.matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);
  for (const file of [...filesIn('js'), ...filesIn('css'), ...filesIn('icons')]) assert.ok(listed.includes(file), `not cached: ${file}`);
  for (const file of listed) assert.ok(existsSync(join(root, file)), `listed but missing: ${file}`);
});

test('committed settings are empty or public values only', () => {
  assert.ok(CONFIG.supabaseUrl === '' || isSupabaseUrl(CONFIG.supabaseUrl));
  assert.ok(CONFIG.supabaseKey === '' || isPublicSupabaseKey(CONFIG.supabaseKey), 'never commit a secret key');
  assert.ok(CONFIG.googleClientId === '' || isGoogleClientId(CONFIG.googleClientId));
});
