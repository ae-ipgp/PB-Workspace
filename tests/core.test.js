import { semesterComplete } from '../js/core/model.js';
import { followingSlot } from '../js/core/results.js';
import { CAMPUSES } from '../js/config.js';
import { emptyData } from '../js/core/model.js';
import { setIntake, intakeOf } from '../js/core/results.js';
import { sampleData } from './sample.js';
import { courseTitle } from '../js/core/model.js';
import { creditFromCode, cumulativeTotals, currentSlot } from '../js/core/results.js';
import { deletedInDrive } from '../js/core/sync-core.js';
import { normalizeCourse } from '../js/core/model.js';
import { duration } from '../js/core/dates.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../js/core/html.js';
import { daysBetween, weekStart, addDays } from '../js/core/dates.js';
import {
  normalizeData, normalizeTask, normalizeExam, safeUrl, validateImported, counts,
  renameCourse, deleteCourse, archiveSemester, restoreSemester, normalizeTopics, formatTopics } from '../js/core/model.js';
import { summarize, calculatedGpa, standing, nextSlot, termOf, ratio, planImport } from '../js/core/results.js';
import { agenda, unsentAlerts, workload } from '../js/core/reminders.js';
import { buildCalendar, calendarEvents, fold } from '../js/core/ics.js';
import { isPublicSupabaseKey } from '../js/core/keys.js';

test('html escapes values but not nested templates', () => {
  const name = '<img src=x onerror=alert(1)>"';
  const out = html`<p title="${name}">${name}${[html`<b>ok</b>`]}${false}${0}</p>`.toString();
  assert.ok(!out.includes('<img'));
  assert.ok(out.includes('&quot;'));
  assert.ok(out.endsWith('<b>ok</b>0</p>'));
});

test('date maths crosses months and weeks start on Monday', () => {
  assert.equal(daysBetween('2026-12-04', '2027-01-04'), 31);
  assert.equal(weekStart('2026-12-04'), '2026-11-30');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

test('sample data has no personal names', () => {
  assert.ok(sampleData().tasks.every(task => task.group === ''));
});

test('version 3 records keep their meaning', () => {
  const old = normalizeTask({ id: 't', title: 'x', course: 'c', status: 'submitted' });
  assert.deepEqual([old.completed, old.submitted], [true, true]);
  const exam = normalizeExam({ id: 'e', course: 'c', date: '2026-11-01', notes: 'Bab 3', status: 'pending' });
  assert.deepEqual([exam.time, exam.endTime, exam.links, exam.notes], ['', '', [], 'Bab 3']);
});

test('exam keeps time and safe note links only', () => {
  const exam = normalizeExam({
    id: 'e', course: 'c', time: '09:00', endTime: '25:99',
    links: [{ label: 'Nota', url: 'notebooklm.google.com/notebook/abc' }, { url: 'javascript:alert(1)' }]
  });
  assert.equal(exam.time, '09:00');
  assert.equal(exam.endTime, '');
  assert.deepEqual(exam.links, [{ label: 'Nota', url: 'https://notebooklm.google.com/notebook/abc' }]);
});

test('safeUrl rejects anything but web addresses', () => {
  assert.equal(safeUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'just words', '']) assert.equal(safeUrl(bad), '', bad);
});

test('colours from an imported file cannot inject CSS', () => {
  const data = normalizeData({ courses: [{ id: 'A', name: 'A', color: 'red;background:url(x)' }], tasks: [], exams: [] });
  assert.match(data.courses[0].color, /^#[0-9a-f]{6}$/i);
});

test('backup validation', () => {
  assert.ok(validateImported(sampleData()));
  assert.ok(!validateImported({ courses: [], tasks: [] }));
  assert.ok(!validateImported({ courses: [{ id: 1 }], tasks: [], exams: [] }));
});

test('a written test counts as finished once completed', () => {
  const tasks = sampleData().tasks;
  const n = counts(tasks);
  assert.equal(n.total, 15);
  assert.equal(n.remaining, 7);
});

test('renaming and deleting a course carries tasks, exams and files', () => {
  const data = sampleData();
  data.documents = [{ id: 'd1', course: 'PKUK6013', semesterId: '' }, { id: 'old', course: 'PKUK6013', semesterId: 's0' }];
  assert.deepEqual(renameCourse(data, 'PKUK6013', 'NEW1'), ['d1']);
  assert.ok(data.tasks.some(t => t.course === 'NEW1') && data.exams.some(x => x.course === 'NEW1'));
  assert.equal(data.documents[1].course, 'PKUK6013');
  assert.deepEqual(deleteCourse(data, 'NEW1').map(d => d.id), ['d1']);
  assert.ok(!data.tasks.some(t => t.course === 'NEW1'));
});

test('archiving keeps everything and can be restored', () => {
  const data = sampleData();
  data.documents = [{ id: 'd1', course: 'MPU6122', semesterId: '' }];
  const semester = archiveSemester(data, 'Sem 5', { keepCourses: true, id: 's1' });
  assert.equal(semester.tasks.length, 15);
  assert.deepEqual([data.tasks.length, data.courses.length, data.documents[0].semesterId], [0, 6, 's1']);
  assert.ok(restoreSemester(data, 's1'));
  assert.deepEqual([data.tasks.length, data.semesters.length, data.documents[0].semesterId], [15, 0, '']);
});

test('restore is refused while the current semester has work in it', () => {
  const data = sampleData();
  archiveSemester(data, 'Sem 5', { id: 's1' });
  data.tasks.push(normalizeTask({ id: 'new', title: 'n', course: 'c' }));
  assert.equal(restoreSemester(data, 's1'), false);
});

test('PNGS uses the IPG grade points, counts failures and rounds halves up', () => {
  assert.equal(calculatedGpa([{ credit: 3, grade: 'A+' }, { credit: 3, grade: 'A' }]), 3.92);
  assert.equal(calculatedGpa([{ credit: 2, grade: 'A' }, { credit: 2, grade: 'F' }]), 1.92);
  assert.equal(calculatedGpa([{ credit: 3, grade: '' }]), null);
  assert.equal(ratio(77.1, 20), 3.86);
});

test('each programme has its own PNGK, years and class', () => {
  const { results } = normalizeData({ results: [
    { id: 'p2', program: 'PPISMP', number: 2, subjects: [{ credit: 4, grade: 'B' }] },
    { id: 'p1', program: 'PPISMP', number: 1, subjects: [{ credit: 2, grade: 'A+' }] },
    { id: 'd1', program: 'PISMP', number: 1, subjects: [{ credit: 3, grade: 'A+' }] },
    { id: 'd4', program: 'PISMP', number: 4, gpa: 3.5, credits: 3 }
  ] });
  const summary = summarize(results);
  assert.deepEqual(summary.programmes.map(p => [p.program, p.cgpa, p.credits, p.standing]),
    [['PPISMP', 3.33, 6, 'kepujian'], ['PISMP', 3.75, 6, 'first']]);
  assert.deepEqual(summary.semesters.map(s => s.result.id), ['p1', 'p2', 'd1', 'd4']);
  assert.deepEqual(summary.ranking.map(s => s.result.id), ['p1', 'd1', 'd4', 'p2']);
  assert.deepEqual(summary.years.map(y => [y.program, y.year, y.count]), [['PPISMP', 1, 2], ['PISMP', 1, 1], ['PISMP', 2, 1]]);
});

test('class boundaries follow the handbook', () => {
  assert.deepEqual([3.75, 3.74, 3.0, 2.99, 2.0, 1.99].map(v => standing('PISMP', v)),
    ['first', 'secondUpper', 'secondUpper', 'secondLower', 'secondLower', 'gagal']);
  assert.deepEqual([3.75, 3.74, 3.25, 3.24, 2.0, 1.99].map(v => standing('PPISMP', v)),
    ['cemerlang', 'kepujian', 'kepujian', 'lulus', 'lulus', 'gagal']);
  assert.equal(standing('PISMP', null), '');
});

test('semesters run August-December, January-May, June-July', () => {
  assert.deepEqual(termOf('PPISMP', 1), { year: 1, term: 1, calendarYear: 2025 });
  assert.deepEqual(termOf('PPISMP', 3), { year: 1, term: 3, calendarYear: 2026 });
  assert.deepEqual(termOf('PISMP', 1), { year: 1, term: 1, calendarYear: 2026 });
  assert.deepEqual(termOf('PISMP', 12), { year: 4, term: 3, calendarYear: 2030 });
});

test('PISMP follows once all three PPISMP semesters are recorded', () => {
  const p = number => ({ program: 'PPISMP', number });
  assert.deepEqual(nextSlot([]), { program: 'PPISMP', number: 1 });
  assert.deepEqual(nextSlot([p(1), p(3)]), { program: 'PPISMP', number: 2 });
  assert.deepEqual(nextSlot([p(1), p(2), p(3)]), { program: 'PISMP', number: 1 });
  assert.deepEqual(nextSlot([{ program: 'PISMP', number: 1 }]), { program: 'PISMP', number: 2 });
  assert.equal(nextSlot(Array.from({ length: 12 }, (_, i) => ({ program: 'PISMP', number: i + 1 }))), null);
});

test('importing results never replaces a semester already recorded', () => {
  const have = [{ id: 'a', program: 'PPISMP', number: 1 }];
  const plan = planImport(have, [
    { id: 'x', program: 'PPISMP', number: 1 }, { id: 'y', program: 'PPISMP', number: 2 }, { id: 'z', program: 'PPISMP', number: 2 }
  ]);
  assert.deepEqual([plan.add.map(r => r.id), plan.skipped], [['y'], 2]);
});

test('figures from the slip win, and missing credit hours are marked as an estimate', () => {
  const { results } = normalizeData({ results: [{ id: 'a', number: 1, gpa: 3.2 }, { id: 'b', number: 2, gpa: 3.8 }] });
  const first = () => summarize(results).programmes[0];
  assert.deepEqual([first().cgpa, first().estimated], [3.5, true]);
  results[1].cgpa = 3.61;
  assert.deepEqual([first().cgpa, first().estimated], [3.61, false]);
});

test('result slips stay out of course files and semester archives', () => {
  const data = sampleData();
  data.documents = [{ id: 'slip', course: '', resultId: 'r1', semesterId: '' }];
  archiveSemester(data, 'Sem 5', { id: 's1' });
  assert.equal(data.documents[0].semesterId, '');
  assert.ok(restoreSemester(data, 's1'));
});

test('reminders list open items and fire once a day', () => {
  const data = normalizeData({
    courses: [], tasks: [
      { id: 'a', title: 'A', course: 'c', due: '2026-12-05' },
      { id: 'done', title: 'D', course: 'c', due: '2026-12-05', status: 'submitted' },
      { id: 'far', title: 'F', course: 'c', due: '2027-03-01' }
    ], exams: [{ id: 'x', course: 'c', date: '2026-12-06', time: '09:00' }]
  });
  assert.deepEqual(agenda(data, '2026-12-04').map(r => r.id), ['a', 'x', 'far']);
  assert.deepEqual(unsentAlerts(data, '2026-12-04', 3).map(r => r.id), ['a', 'x']);
  assert.deepEqual(unsentAlerts(data, '2026-12-04', 3, { 'task:a': '2026-12-04' }).map(r => r.id), ['x']);
  assert.deepEqual(workload(data, '2026-12-04', 2).map(w => [w.tasks, w.exams]), [[2, 1], [0, 0]]);
});

test('calendar export has timed exams, alarms and short lines', () => {
  const data = normalizeData({
    courses: [], tasks: [{ id: 'a', title: 'Esei, bahagian; satu', course: 'c', due: '2026-12-31' }],
    exams: [{ id: 'x', course: 'c', date: '2026-12-06', time: '09:00', endTime: '11:30', venue: 'Dewan A' }]
  });
  const ics = buildCalendar(calendarEvents(data, 'Exam'), { leadDays: 2, stamp: new Date('2026-12-01T00:00:00Z') });
  assert.ok(ics.includes('DTSTART:20261206T090000\r\nDTEND:20261206T113000'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101'));
  assert.ok(ics.includes('Esei\\, bahagian\\; satu'));
  assert.ok(ics.includes('TRIGGER:-P2D'));
  const long = fold('DESCRIPTION:' + 'é'.repeat(200));
  assert.ok(long.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75));
});

test('only public Supabase keys are accepted', () => {
  const jwt = role => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
  assert.ok(isPublicSupabaseKey('sb_publishable_abc'));
  assert.ok(isPublicSupabaseKey(jwt('anon')));
  assert.ok(!isPublicSupabaseKey(jwt('service_role')));
  assert.ok(!isPublicSupabaseKey('sb_secret_abc'));
});

test('exam topics keep numbers 1-20 and read as ranges or a list', () => {
  assert.deepEqual(normalizeTopics(['3', 1, 3, 0, 21, 2.5, 'x']), [1, 3]);
  assert.equal(formatTopics([3, 1, 2]), '1–3');
  assert.equal(formatTopics([1, 3, 4]), '1, 3, 4');
  assert.equal(formatTopics([1, 2, 5, 18, 19, 20]), '1, 2, 5, 18–20');
  assert.equal(formatTopics(undefined), '');
});

test('exam length needs a start and a later end', () => {
  assert.deepEqual(duration('08:30', '10:00'), { hours: 1, minutes: 30 });
  assert.deepEqual(duration('09:00', '11:00'), { hours: 2, minutes: 0 });
  assert.deepEqual(duration('14:00', '14:45'), { hours: 0, minutes: 45 });
  assert.equal(duration('10:00', ''), null);
  assert.equal(duration('10:00', '09:00'), null);
});

test('a course keeps only a safe Classroom link', () => {
  const link = value => normalizeCourse({ id: 'X', name: 'x', classroom: value }).classroom;
  assert.equal(link('classroom.google.com/c/abc'), 'https://classroom.google.com/c/abc');
  assert.equal(link('javascript:alert(1)'), '');
  assert.equal(link(undefined), '');
});

test('the slip totals are kept and win over the subjects', () => {
  const { results } = normalizeData({ results: [{ id: 's', number: 1, points: 30, credits: 10, totalPoints: 66, totalCredits: 20, rank: 3,
    subjects: [{ credit: 3, grade: 'A+' }] }] });
  assert.equal('rank' in results[0], false);
  const programme = summarize(results).programmes[0];
  assert.deepEqual([programme.semesters[0].gpa, programme.cgpa, programme.credits, programme.estimated], [3, 3.3, 20, false]);
});

test('course credits come from the last digit of the course code', () => {
  assert.deepEqual(['PKUK6013', 'MPU6122', 'EDUP 6023', 'ABC', ''].map(creditFromCode), [3, 2, 3, null, null]);
  assert.equal(normalizeCourse({ id: 'A', name: 'B', elective: true }).elective, true);
});

test('cumulative slip totals add the earlier semesters of the same programme', () => {
  const earlier = [{ id: 'a', program: 'PPISMP', number: 1, points: 30, credits: 10, gpa: 3, subjects: [] }];
  const now = { id: 'new', program: 'PPISMP', number: 2 };
  assert.deepEqual(cumulativeTotals(earlier, now, { points: 36, credits: 10 }), { totalPoints: 66, totalCredits: 20, cgpa: 3.3 });
  assert.equal(cumulativeTotals([], now, { points: 36, credits: 10 }).cgpa, null);
});

test('the running semester follows the calendar', () => {
  assert.deepEqual(['2025-08-01', '2026-02-01', '2026-06-15', '2026-12-04'].map(currentSlot), [
    { program: 'PPISMP', number: 1 }, { program: 'PPISMP', number: 2 }, { program: 'PPISMP', number: 3 }, { program: 'PISMP', number: 1 }]);
  assert.equal(currentSlot('2025-01-01'), null);
});

test('only a real deletion in Drive removes a file', () => {
  assert.equal(deletedInDrive({ trashed: true }, false), true);
  assert.equal(deletedInDrive({ missing: true }, true), true);
  assert.equal(deletedInDrive({ missing: true }, false), false);
  assert.equal(deletedInDrive({ trashed: false }, true), false);
});

test('elective courses end in (Elektif), once', () => {
  assert.equal(courseTitle({ name: 'Asas Pendidikan Khas', elective: true }, 'Elektif'), 'Asas Pendidikan Khas (Elektif)');
  assert.equal(courseTitle({ name: 'Asas (Elektif)', elective: true }, 'Elektif'), 'Asas (Elektif)');
  assert.equal(courseTitle({ name: 'Asas', elective: false }, 'Elektif'), 'Asas');
});

test('a new user starts empty and can have their own intake and campus', () => {
  const fresh = emptyData();
  assert.deepEqual([fresh.courses.length, fresh.tasks.length, fresh.profile.campus, fresh.profile.intake], [0, 0, '', 2025]);
  assert.equal(new Set(CAMPUSES).size, 27);
  setIntake(2027);
  assert.deepEqual([intakeOf('PPISMP'), intakeOf('PISMP'), termOf('PPISMP', 1).calendarYear], [2027, 2028, 2027]);
  assert.deepEqual(currentSlot('2027-09-01'), { program: 'PPISMP', number: 1 });
  setIntake();
});

test('the semester is complete only when every task and exam is finished', () => {
  const done = { tasks: [{ type: 'Penulisan', submitted: true, completed: true }, { type: 'Ujian', completed: true }], exams: [{ status: 'completed' }] };
  assert.equal(semesterComplete(done), true);
  assert.equal(semesterComplete({ ...done, exams: [{ status: 'pending' }] }), false);
  assert.equal(semesterComplete({ ...done, tasks: [{ type: 'Penulisan', completed: true, submitted: false }] }), false);
  assert.equal(semesterComplete({ tasks: [], exams: [] }), false);
});

test('the following semester moves on, then to the next programme', () => {
  assert.deepEqual(followingSlot({ program: 'PPISMP', number: 1 }), { program: 'PPISMP', number: 2 });
  assert.deepEqual(followingSlot({ program: 'PPISMP', number: 3 }), { program: 'PISMP', number: 1 });
  assert.equal(followingSlot({ program: 'PISMP', number: 12 }), null);
});
