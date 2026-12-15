// Examination results: grade points, PNGS (one semester), PNGK (cumulative) and summaries.
// PPISMP and PISMP are separate programmes, so each has its own PNGK and class.
import { GRADE_SCALE, PROGRAMMES, PASS_POINTS } from '../config.js';

export const GRADES = GRADE_SCALE.map(g => g.grade);
export const PROGRAMME_NAMES = Object.keys(PROGRAMMES);

// Whose calendar this is: set from the profile. PISMP follows PPISMP by the same gap as in the settings.
let ppismpIntake = PROGRAMMES.PPISMP.intake;
export const setIntake = year => { ppismpIntake = year || PROGRAMMES.PPISMP.intake; };
export const intakeOf = programme => ppismpIntake + PROGRAMMES[programme].intake - PROGRAMMES.PPISMP.intake;

export const pointsFor = grade => GRADE_SCALE.find(g => g.grade === grade)?.points ?? null;
export const isFail = grade => pointsFor(grade) !== null && pointsFor(grade) < PASS_POINTS;
const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);

/** Two decimals, halves rounded up as on the result slip (77.10 / 20 = 3.86). */
export function ratio(quality, credits) {
  return Math.round(Math.round(quality * 100) / credits + 1e-9) / 100;
}

/** Subjects that count towards the average: a grade and some credit hours. Failures count too. */
const counted = subjects => (subjects || []).filter(s => pointsFor(s.grade) !== null && s.credit > 0);
const qualityOfSubjects = list => sum(list, s => s.credit * pointsFor(s.grade));
export const countedCredits = result => result.credits ?? sum(counted(result.subjects), s => s.credit);

export function calculatedGpa(subjects) {
  const list = counted(subjects);
  const credits = sum(list, s => s.credit);
  return credits ? ratio(qualityOfSubjects(list), credits) : null;
}

/** The figure printed on the result slip wins over our own calculation. */
export const gpaOf = result => result.gpa ?? fromTotals(result.points, result.credits) ?? calculatedGpa(result.subjects);

const fromTotals = (points, credits) => (points != null && credits ? ratio(points, credits) : null);

/** This semester's grade points, credit hours and average, worked out from the subjects. */
export function subjectTotals(subjects) {
  const list = counted(subjects);
  return list.length
    ? { points: qualityOfSubjects(list), credits: sum(list, s => s.credit), gpa: calculatedGpa(subjects) }
    : null;
}

/**
 * The slip's totals table for one semester. `own` holds this examination's figures
 * (typed or worked out); the cumulative ones add every earlier semester of the programme
 * and stay null when any of them has no credit hours.
 */
export function cumulativeTotals(results, { id, program, number }, own) {
  const earlier = results
    .filter(r => r.program === program && r.id !== id && r.number && r.number < number)
    .sort((a, b) => a.number - b.number);
  const none = { totalPoints: null, totalCredits: null, cgpa: null };
  if (own.points == null || !own.credits || earlier.length < number - 1) return none;
  let points = 0;
  let credits = 0;
  for (const result of earlier) {
    if (result.totalPoints != null && result.totalCredits) {
      points = result.totalPoints;
      credits = result.totalCredits;
      continue;
    }
    const hours = countedCredits(result);
    const gpa = gpaOf(result);
    if (!hours || gpa === null) return none;
    points += qualityOf(result, gpa, hours);
    credits += hours;
  }
  const totalPoints = Math.round((points + own.points) * 100) / 100;
  const totalCredits = credits + own.credits;
  return { totalPoints, totalCredits, cgpa: ratio(totalPoints, totalCredits) };
}

/** The semester after `slot`: the next one of the programme, or the first of the next programme. */
export function followingSlot(slot) {
  if (!slot) return null;
  if (slot.number < PROGRAMMES[slot.program].semesters) return { program: slot.program, number: slot.number + 1 };
  const next = PROGRAMME_NAMES[PROGRAMME_NAMES.indexOf(slot.program) + 1];
  return next ? { program: next, number: 1 } : null;
}

/** A course's credit hours are the last digit of its code: PKUK6013 is 3, MPU6122 is 2. */
export function creditFromCode(code) {
  const digit = /\d{3}([1-9])\s*$/.exec(String(code || ''));
  return digit ? Number(digit[1]) : null;
}

/** The semester running on a "YYYY-MM-DD" date: PPISMP first, then PISMP. Null outside both. */
export function currentSlot(day) {
  const [year, month] = String(day).split('-').map(Number);
  const term = month >= 8 ? 1 : month <= 5 ? 2 : 3;
  const academic = term === 1 ? year : year - 1;
  for (const program of PROGRAMME_NAMES) {
    const number = (academic - intakeOf(program)) * 3 + term;
    if (number >= 1 && number <= PROGRAMMES[program].semesters) return { program, number };
  }
  return null;
}

/** Total grade points ("jumlah nilai gred") behind a semester's PNGS. */
function qualityOf(result, gpa, credits) {
  if (result.points != null) return result.points;
  const exact = qualityOfSubjects(counted(result.subjects));
  return exact && calculatedGpa(result.subjects) === gpa ? exact : gpa * credits;
}

export function standing(programme, cgpa) {
  if (cgpa === null || cgpa === undefined) return '';
  const rounded = Math.round(cgpa * 100) / 100;
  return PROGRAMMES[programme]?.classes.find(band => rounded >= band.min)?.key || '';
}

/** Which study year, term (1-3) and calendar year a semester number falls in. */
export function termOf(programme, number) {
  if (!number || !PROGRAMMES[programme]) return null;
  const year = Math.ceil(number / 3);
  const term = ((number - 1) % 3) + 1;
  return { year, term, calendarYear: intakeOf(programme) + year - 1 + (term > 1 ? 1 : 0) };
}

/** Weighted by credit hours; if any semester has none, a plain average flagged as an estimate. */
function average(rows) {
  if (!rows.length) return { value: null, estimated: false };
  if (rows.every(r => r.credits > 0)) return { value: ratio(sum(rows, r => r.quality), sum(rows, r => r.credits)), estimated: false };
  return { value: ratio(sum(rows, r => r.gpa), rows.length), estimated: rows.length > 1 };
}

const bySlot = (a, b) =>
  PROGRAMME_NAMES.indexOf(a.program) - PROGRAMME_NAMES.indexOf(b.program) || (a.number || 99) - (b.number || 99);

function programmeSummary(program, results) {
  const graded = [];
  const years = new Map();
  const semesters = results.map(result => {
    const gpa = gpaOf(result);
    const credits = countedCredits(result);
    if (gpa !== null) {
      const row = { gpa, credits, quality: qualityOf(result, gpa, credits) };
      graded.push(row);
      const year = termOf(program, result.number)?.year;
      if (year) years.set(year, [...(years.get(year) || []), row]);
    }
    const running = average(graded);
    const slip = result.cgpa ?? fromTotals(result.totalPoints, result.totalCredits);
    return {
      result, gpa, credits,
      cgpa: slip ?? running.value,
      estimated: slip === null && running.estimated
    };
  });
  const latest = [...semesters].reverse().find(s => s.cgpa !== null);
  const total = PROGRAMMES[program].semesters;

  return {
    program, semesters, total,
    cgpa: latest?.cgpa ?? null,
    estimated: latest?.estimated || false,
    credits: semesters.at(-1)?.result.totalCredits ?? sum(semesters, s => s.credits),
    standing: standing(program, latest?.cgpa ?? null),
    complete: semesters.length >= total,
    years: [...years.entries()].sort((a, b) => a[0] - b[0]).map(([year, rows]) => {
      const value = average(rows);
      return { program, year, count: rows.length, credits: sum(rows, r => r.credits), gpa: value.value, estimated: value.estimated };
    })
  };
}

export function summarize(results) {
  const ordered = [...results].sort(bySlot);
  const programmes = PROGRAMME_NAMES
    .map(name => programmeSummary(name, ordered.filter(r => r.program === name)))
    .filter(p => p.semesters.length);
  const semesters = programmes.flatMap(p => p.semesters);

  const tally = new Map();
  for (const s of semesters) for (const subject of s.result.subjects) {
    if (subject.grade) tally.set(subject.grade, (tally.get(subject.grade) || 0) + 1);
  }

  return {
    programmes, semesters,
    years: programmes.flatMap(p => p.years),
    ranking: semesters.filter(s => s.gpa !== null).sort((a, b) => b.gpa - a.gpa || bySlot(a.result, b.result)),
    grades: GRADES.filter(g => tally.has(g)).map(grade => ({ grade, count: tally.get(grade) }))
  };
}

/** The semester to record next. PISMP starts once every PPISMP semester is in. Null when all are done. */
export function nextSlot(results) {
  const started = results.some(r => r.program === 'PISMP');
  for (const program of PROGRAMME_NAMES) {
    if (program === 'PPISMP' && started) continue;
    const have = new Set(results.filter(r => r.program === program).map(r => r.number));
    for (let number = 1; number <= PROGRAMMES[program].semesters; number++) {
      if (!have.has(number)) return { program, number };
    }
  }
  return null;
}

/** Which records of an import file are new. A semester already recorded is never replaced. */
export function planImport(existing, incoming) {
  const taken = new Set(existing.map(r => `${r.program}|${r.number}`));
  const ids = new Set(existing.map(r => r.id));
  const add = [];
  let skipped = 0;
  for (const result of incoming) {
    const slot = `${result.program}|${result.number}`;
    if (!result.number || taken.has(slot) || ids.has(result.id)) { skipped++; continue; }
    taken.add(slot);
    ids.add(result.id);
    add.push(result);
  }
  return { add, skipped };
}
