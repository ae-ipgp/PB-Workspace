// Data shapes, defaults and pure operations on academic records.
import { isDate, isTime } from './dates.js';
import { GRADES, PROGRAMME_NAMES } from './results.js';
import { PROGRAMMES } from '../config.js';

export const DATA_VERSION = 6;
export const TASK_TYPES = ['Penulisan', 'Penghasilan produk', 'Persembahan', 'Ujian', 'Lain-lain'];
export const DOC_CATEGORIES = ['pb', 'courseinfo'];
/** Result slips: attached to an exam result instead of a course. */
export const RESULT_CATEGORY = 'result';
export const COURSE_COLORS = [
  ['#4150d6', '#eceefe'], ['#0d8a7d', '#e3f6f2'], ['#a96a0c', '#fdf2de'],
  ['#7c4fc4', '#f2ebfd'], ['#c2475f', '#fdebef'], ['#1f7fa8', '#e3f3fa']
];

export const newId = prefix => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const clone = value => JSON.parse(JSON.stringify(value));

const course = (id, name, index) => ({ id, name, color: COURSE_COLORS[index][0], soft: COURSE_COLORS[index][1] });
const task = (id, courseId, number, title, type, due, status, notes = '') =>
  ({ id, course: courseId, number, title, type, due, status, group: '', notes });
const exam = (id, courseId) => ({ id, course: courseId, date: '', venue: '', notes: '', status: 'pending' });

/** Starting sample for a brand-new device. It deliberately contains no personal names. */
export function sampleData() {
  return normalizeData({
    profile: { displayName: '' },
    courses: [
      course('MPU6122', 'English Language Proficiency', 0),
      course('PKUK6013', 'Pengurusan Tingkah Laku Murid Berkeperluan Pendidikan Khas', 1),
      course('PKUK6023', 'Psikologi dan Perkembangan Kanak-kanak Berkeperluan Khas', 2),
      course('PKUK6032', 'Rancangan Pendidikan Individu', 3),
      course('EDUP6013', 'Sejarah Pendidikan di Malaysia', 4),
      course('EDUP6023', 'Teknologi untuk Pengajaran dan Pembelajaran', 5)
    ],
    tasks: [
      task('t01', 'MPU6122', 'T1', 'Grammar Test', 'Ujian', '2026-09-14', 'completed'),
      task('t02', 'MPU6122', 'T2', 'Performance (Role Play)', 'Persembahan', '2026-10-22', 'pending'),
      task('t03', 'MPU6122', 'T3', 'Written Assignment (Review)', 'Penulisan', '2026-11-05', 'pending', 'Teks belum diberikan.'),
      task('t04', 'PKUK6013', 'T1', 'Penulisan Esei', 'Penulisan', '2026-10-28', 'submitted'),
      task('t05', 'PKUK6013', 'T2', 'Penghasilan Produk (Kit Digital)', 'Penghasilan produk', '2026-10-25', 'pending', 'Lawatan ke PPKI.'),
      task('t06', 'PKUK6023', 'T1', 'Penulisan', 'Penulisan', '2026-09-27', 'submitted'),
      task('t07', 'PKUK6023', 'T2', 'Penghasilan Produk (BBM)', 'Penghasilan produk', '2026-11-01', 'pending', 'Lawatan ke PPKI.'),
      task('t08', 'PKUK6032', 'T1', 'Ujian', 'Ujian', '2026-09-14', 'completed'),
      task('t09', 'PKUK6032', 'T2', 'Penghasilan Produk (RPI)', 'Penghasilan produk', '2026-10-19', 'pending', 'Lawatan ke PPKI.'),
      task('t10', 'PKUK6032', 'T3', 'Pelaporan Temu Bual', 'Penulisan', '2026-11-19', 'pending'),
      task('t11', 'EDUP6013', 'T1', 'Ujian', 'Ujian', '2026-09-08', 'completed'),
      task('t12', 'EDUP6013', 'T2', 'Penulisan Akademik', 'Penulisan', '2026-10-07', 'submitted'),
      task('t13', 'EDUP6023', 'T1', 'Ujian', 'Ujian', '2026-09-02', 'completed'),
      task('t14', 'EDUP6023', 'T2', 'Persembahan', 'Persembahan', '2026-10-01', 'submitted'),
      task('t15', 'EDUP6023', 'T3', 'Penghasilan Produk (Google Sites)', 'Penghasilan produk', '2026-10-20', 'pending')
    ],
    exams: [exam('e01', 'PKUK6013'), exam('e02', 'PKUK6023'), exam('e03', 'EDUP6013')]
  });
}

export function emptyData(profile = {}) {
  return normalizeData({ profile, courses: [], tasks: [], exams: [] });
}

/** Only http(s) links are kept; "notebooklm.google.com/x" gains https://. Returns '' if unsafe. */
export function safeUrl(input) {
  let value = String(input || '').trim();
  if (!value || /\s/.test(value)) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    if (!/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(value)) return '';
    value = 'https://' + value;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

export function linkLabel(link) {
  if (link.label) return link.label;
  try { return new URL(link.url).hostname.replace(/^www\./, ''); } catch { return link.url; }
}

const text = (value, max) => String(value ?? '').slice(0, max);

export function numberOrNull(value, max = 1000) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

export function normalizeLinks(links) {
  if (!Array.isArray(links)) return [];
  return links
    .map(link => ({ label: text(link?.label, 80).trim(), url: safeUrl(link?.url) }))
    .filter(link => link.url)
    .slice(0, 20);
}

const normalizeChecklist = list => (Array.isArray(list) ? list : [])
  .map(item => ({ id: String(item?.id || newId('c')), text: text(item?.text, 200).trim(), done: Boolean(item?.done) }))
  .filter(item => item.text)
  .slice(0, 50);

const hex = (value, fallback) => (/^#[0-9a-f]{3,8}$/i.test(value || '') ? value : fallback);

export function normalizeCourse(c, index = 0) {
  const [color, soft] = COURSE_COLORS[index % COURSE_COLORS.length];
  return {
    ...c, lecturer: text(c.lecturer, 160), color: hex(c.color, color), soft: hex(c.soft, soft),
    classroom: safeUrl(c.classroom), elective: Boolean(c.elective)
  };
}

/** A course name as shown on screen: electives end in "(Elektif)", never twice. The stored name is unchanged. */
export function courseTitle(course, label) {
  const name = String(course?.name ?? '');
  if (!course?.elective || /\(\s*(elektif|elective)\s*\)\s*$/i.test(name)) return name;
  return `${name} (${label})`;
}

export function normalizeTask(t) {
  // An old "submitted" record meant completed AND handed in.
  const completed = typeof t.completed === 'boolean' ? t.completed : t.status === 'completed' || t.status === 'submitted';
  const submitted = typeof t.submitted === 'boolean' ? t.submitted : t.status === 'submitted';
  return {
    ...t, completed, submitted,
    status: submitted ? 'submitted' : completed ? 'completed' : 'pending',
    due: isDate(t.due) ? t.due : '',
    dueTime: isTime(t.dueTime) ? t.dueTime : '',
    group: text(t.group, 160), notes: text(t.notes, 1200), number: text(t.number, 20),
    links: normalizeLinks(t.links), checklist: normalizeChecklist(t.checklist)
  };
}

export const MAX_TOPIC = 20;

/** Topic numbers 1-20, in order and without repeats. */
export function normalizeTopics(topics) {
  if (!Array.isArray(topics)) return [];
  return [...new Set(topics.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= MAX_TOPIC))].sort((a, b) => a - b);
}

/** [1,2,3] reads "1–3"; [1,3,4] reads "1, 3, 4". Runs of three or more become a range. */
export function formatTopics(topics) {
  const runs = [];
  for (const n of normalizeTopics(topics)) {
    const run = runs.at(-1);
    if (run && n === run.at(-1) + 1) run.push(n);
    else runs.push([n]);
  }
  return runs.map(run => (run.length > 2 ? `${run[0]}–${run.at(-1)}` : run.join(', '))).join(', ');
}

export function normalizeExam(x) {
  return {
    ...x,
    date: isDate(x.date) ? x.date : '',
    time: isTime(x.time) ? x.time : '',
    endTime: isTime(x.endTime) ? x.endTime : '',
    venue: text(x.venue, 160), notes: text(x.notes, 2000),
    status: x.status === 'completed' ? 'completed' : 'pending',
    links: normalizeLinks(x.links),
    topics: normalizeTopics(x.topics)
  };
}

export function normalizeDocument(d) {
  return {
    id: String(d.id), course: String(d.course),
    category: d.resultId ? RESULT_CATEGORY : DOC_CATEGORIES.includes(d.category) ? d.category : 'pb',
    name: text(d.name, 240) || 'file', size: Number(d.size) || 0,
    mime: text(d.mime, 120) || 'application/octet-stream', notes: text(d.notes, 240),
    createdAt: d.createdAt && !Number.isNaN(Date.parse(d.createdAt)) ? d.createdAt : new Date(0).toISOString(),
    driveId: text(d.driveId, 200), semesterId: text(d.semesterId, 60), resultId: text(d.resultId, 60)
  };
}

const wholeNumber = (value, max) => {
  const n = numberOrNull(value, max);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
};

export function normalizeResult(r) {
  const program = PROGRAMME_NAMES.includes(r.program) ? r.program : PROGRAMME_NAMES[0];
  return {
    id: String(r.id), program,
    number: wholeNumber(r.number, PROGRAMMES[program].semesters),
    session: text(r.session, 40),
    date: isDate(r.date) ? r.date : '',
    subjects: (Array.isArray(r.subjects) ? r.subjects : [])
      .map(s => ({
        id: String(s?.id || newId('u')), code: text(s?.code, 20).trim(), name: text(s?.name, 200).trim(),
        credit: numberOrNull(s?.credit, 30), grade: GRADES.includes(s?.grade) ? s.grade : ''
      }))
      .filter(s => s.code || s.name || s.grade)
      .slice(0, 30),
    gpa: numberOrNull(r.gpa, 4), cgpa: numberOrNull(r.cgpa, 4), credits: numberOrNull(r.credits, 60),
    // With gpa, cgpa and credits above: the totals table printed on the result slip.
    points: numberOrNull(r.points, 240), totalPoints: numberOrNull(r.totalPoints, 2000), totalCredits: numberOrNull(r.totalCredits, 500),
    outcome: text(r.outcome, 120), notes: text(r.notes, 2000)
  };
}

const hasId = item => item && typeof item === 'object' && item.id !== undefined && item.id !== '';

export function normalizeData(value = {}) {
  const list = key => (Array.isArray(value[key]) ? value[key].filter(hasId) : []);
  return {
    version: DATA_VERSION,
    profile: {
      displayName: text(value.profile?.displayName, 90),
      semesterName: text(value.profile?.semesterName, 60)
    },
    courses: list('courses').map(normalizeCourse),
    tasks: list('tasks').map(normalizeTask),
    exams: list('exams').map(normalizeExam),
    documents: list('documents').map(normalizeDocument),
    results: list('results').map(normalizeResult),
    semesters: list('semesters').map(s => ({
      id: String(s.id), name: text(s.name, 60), archivedAt: s.archivedAt || '',
      courses: (s.courses || []).filter(hasId).map(normalizeCourse),
      tasks: (s.tasks || []).filter(hasId).map(normalizeTask),
      exams: (s.exams || []).filter(hasId).map(normalizeExam)
    }))
  };
}

export function validateImported(v) {
  if (!v || !Array.isArray(v.courses) || !Array.isArray(v.tasks) || !Array.isArray(v.exams)) return false;
  if (v.courses.length > 100 || v.tasks.length > 10000 || v.exams.length > 1000) return false;
  if (v.files !== undefined && (!Array.isArray(v.files) || v.files.length > 500)) return false;
  const str = s => typeof s === 'string';
  return v.courses.every(c => str(c?.id) && str(c.name))
    && v.tasks.every(t => str(t?.id) && str(t.title) && str(t.course))
    && v.exams.every(x => str(x?.id) && str(x.course));
}

/* ---------- Task rules ---------- */
/** A written test has nothing to hand in, so completing it is enough. */
export const needsSubmission = t => t.type !== 'Ujian';
export const actionable = t => (needsSubmission(t) ? !t.submitted : !t.completed);
export const sortDue = (a, b) =>
  (a.due || '9999').localeCompare(b.due || '9999')
  || (a.dueTime || '24').localeCompare(b.dueTime || '24')
  || String(a.title).localeCompare(String(b.title));

export function setTaskFlags(t, flags) {
  Object.assign(t, flags);
  t.status = t.submitted ? 'submitted' : t.completed ? 'completed' : 'pending';
  return t;
}

export function counts(tasks) {
  const done = tasks.filter(t => t.completed).length;
  return {
    total: tasks.length, done, pending: tasks.length - done,
    submitted: tasks.filter(t => t.submitted).length,
    remaining: tasks.filter(actionable).length,
    percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0
  };
}

/* ---------- Course and semester operations (mutate `data`) ---------- */
export const currentDocuments = data => data.documents.filter(d => !d.semesterId && !d.resultId);

/** Returns the ids of documents whose course changed, so Drive metadata can follow. */
export function renameCourse(data, oldId, newCourseId) {
  if (oldId === newCourseId) return [];
  const found = data.courses.find(c => c.id === oldId);
  if (found) found.id = newCourseId;
  for (const item of [...data.tasks, ...data.exams]) if (item.course === oldId) item.course = newCourseId;
  const moved = currentDocuments(data).filter(d => d.course === oldId);
  moved.forEach(d => { d.course = newCourseId; });
  return moved.map(d => d.id);
}

/** Returns the removed documents. */
export function deleteCourse(data, id) {
  const removed = currentDocuments(data).filter(d => d.course === id);
  data.courses = data.courses.filter(c => c.id !== id);
  data.tasks = data.tasks.filter(t => t.course !== id);
  data.exams = data.exams.filter(x => x.course !== id);
  data.documents = data.documents.filter(d => !removed.includes(d));
  return removed;
}

export function archiveSemester(data, name, { keepCourses = false, id = newId('s'), now = new Date() } = {}) {
  const semester = {
    id, name: name.trim().slice(0, 60), archivedAt: now.toISOString(),
    courses: clone(data.courses), tasks: clone(data.tasks), exams: clone(data.exams)
  };
  data.semesters.unshift(semester);
  currentDocuments(data).forEach(d => { d.semesterId = id; });
  if (!keepCourses) data.courses = [];
  data.tasks = [];
  data.exams = [];
  data.profile.semesterName = '';
  return semester;
}

/** Brings an archived semester back; only allowed while the current one has no tasks, exams or files. */
export function restoreSemester(data, id) {
  const semester = data.semesters.find(s => s.id === id);
  if (!semester || data.tasks.length || data.exams.length || currentDocuments(data).length) return false;
  data.courses = clone(semester.courses);
  data.tasks = clone(semester.tasks);
  data.exams = clone(semester.exams);
  data.documents.forEach(d => { if (d.semesterId === id) d.semesterId = ''; });
  data.profile.semesterName = semester.name;
  data.semesters = data.semesters.filter(s => s.id !== id);
  return true;
}
