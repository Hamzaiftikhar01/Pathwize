import test from 'node:test';
import assert from 'node:assert/strict';
import bscsRaw from '../../data/bscs-fa24.json';
import bsaiRaw from '../../data/bsai-fa26.json';
import regRaw from '../../data/regulations-2006.json';
import type {
  EngineAttempt,
  EnginePolicy,
  EngineScheme,
  Offerings,
  SchemeJsonInput,
  StudentContext,
} from '../../shared/types.ts';
import {
  buildGraph,
  buildPlan,
  checkEligibility,
  compareTerms,
  computeGpa,
  descendants,
  findCycle,
  nextTerm,
  regularTermsBetween,
  runAudit,
  schemeJsonToEngineScheme,
  simulate,
  validatePlan,
  validateSchemeJson,
} from '../index.ts';

const bscsScheme: EngineScheme = schemeJsonToEngineScheme(bscsRaw as SchemeJsonInput);
const bsaiScheme: EngineScheme = schemeJsonToEngineScheme(bsaiRaw as SchemeJsonInput);

const policy: EnginePolicy = {
  name: regRaw.name,
  version: regRaw.version,
  gradeScale: regRaw.gradeScale,
  passGrade: regRaw.passGrade,
  minCredits: regRaw.minCreditsPerTerm,
  maxCredits: regRaw.maxCreditsPerTerm,
  maxSummerCredits: regRaw.maxSummerCredits,
  repeatPolicy: regRaw.repeatPolicy as 'BEST_GRADE' | 'LATEST_GRADE',
  probationBelow: regRaw.probationBelowCgpa,
  dismissAfterProbations: regRaw.dismissAfterProbations,
  maxSemesters: regRaw.maxSemesters,
  refs: regRaw.sources,
};

const baseContext: StudentContext = {
  intake: { season: 'FALL', year: 2024 },
  currentTerm: { season: 'SPRING', year: 2025 },
  preMedical: false,
  studiesTrack: 'ISLAMIC_STUDIES',
};

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const key of Object.keys(obj as Record<string, unknown>)) {
      deepFreeze((obj as Record<string, unknown>)[key]);
    }
  }
  return obj;
}

test('Scheme Validator: passes BSCS FA24 and BSAI FA26 seed files and rejects A -> B -> A cycle', () => {
  const r1 = validateSchemeJson(bscsRaw);
  assert.equal(r1.valid, true, `BSCS errors: ${JSON.stringify(r1.errors)}`);
  assert.ok(
    r1.warnings.some((w) => w.code === 'POTENTIAL_DEAD_END'),
    'Expected MTH105 dead-end warning in BSCS'
  );
  assert.ok(
    r1.warnings.some((w) => w.code === 'SUMMARY_CREDIT_VARIANCE'),
    'Expected summary credit variance warning in BSCS'
  );

  const r2 = validateSchemeJson(bsaiRaw);
  assert.equal(r2.valid, true, `BSAI errors: ${JSON.stringify(r2.errors)}`);

  const cyclic: SchemeJsonInput = {
    program: 'BSCS',
    scheme: 'CYCLIC-TEST',
    intake: { season: 'FALL', year: 2026 },
    source: { document: 'Test', lastVerified: '2026-11-29' },
    categories: [
      { key: 'CORE', name: 'Core', rule: 'ALL', choose: null, condition: 'NONE', courses: ['A', 'B'] },
    ],
    courses: [
      { code: 'A', title: 'Course A', theory: 3, lab: 0, credits: 3, prereqs: [['B']] },
      { code: 'B', title: 'Course B', theory: 3, lab: 0, credits: 3, prereqs: [['A']] },
    ],
  };
  const rCyclic = validateSchemeJson(cyclic);
  assert.equal(rCyclic.valid, false);
  const cycleErr = rCyclic.errors.find((e) => e.code === 'PREREQ_CYCLE');
  assert.ok(cycleErr, 'Expected PREREQ_CYCLE error');
  assert.deepEqual(cycleErr.path, ['A', 'B', 'A']);
});

test('Terms arithmetic: Spring < Summer < Fall, nextTerm, regularTermsBetween', () => {
  assert.ok(compareTerms({ season: 'SPRING', year: 2026 }, { season: 'SUMMER', year: 2026 }) < 0);
  assert.ok(compareTerms({ season: 'SUMMER', year: 2026 }, { season: 'FALL', year: 2026 }) < 0);
  assert.deepEqual(nextTerm({ season: 'SPRING', year: 2026 }, false), { season: 'FALL', year: 2026 });
  assert.deepEqual(nextTerm({ season: 'SPRING', year: 2026 }, true), { season: 'SUMMER', year: 2026 });
  assert.deepEqual(nextTerm({ season: 'FALL', year: 2026 }, false), { season: 'SPRING', year: 2027 });
  assert.equal(
    regularTermsBetween({ season: 'SPRING', year: 2028 }, { season: 'FALL', year: 2028 }),
    1
  );
  assert.equal(
    regularTermsBetween({ season: 'FALL', year: 2027 }, { season: 'FALL', year: 2028 }),
    2
  );
});

test('T1: GPA Term 1 (3 CH A, 4 CH B+, 3 CH F) -> SGPA 2.53, CGPA 2.53', () => {
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'A' }, // 3 CH
    { courseCode: 'CSC103', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' }, // 4 CH
    { courseCode: 'CSC102', term: { season: 'FALL', year: 2024 }, status: 'FAILED', grade: 'F' }, // 3 CH
  ];
  const res = computeGpa(attempts, bscsScheme, policy);
  assert.equal(res.terms[0].sgpa, 2.53);
  assert.equal(res.cgpa, 2.53);
});

test('T2: GPA T1 + Term 2 retake of F with C under BEST_GRADE -> CGPA 3.13', () => {
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'A' },
    { courseCode: 'CSC103', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' },
    { courseCode: 'CSC102', term: { season: 'FALL', year: 2024 }, status: 'FAILED', grade: 'F' },
    { courseCode: 'CSC102', term: { season: 'SPRING', year: 2025 }, status: 'PASSED', grade: 'C' },
  ];
  const res = computeGpa(attempts, bscsScheme, policy);
  assert.equal(res.cgpa, 3.13);
});

test('T3: GPA repeat policy BEST_GRADE vs LATEST_GRADE (B then C)', () => {
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B' },
    { courseCode: 'CSC101', term: { season: 'SPRING', year: 2025 }, status: 'PASSED', grade: 'C' },
  ];
  const resBest = computeGpa(attempts, bscsScheme, { ...policy, repeatPolicy: 'BEST_GRADE' });
  const resLatest = computeGpa(attempts, bscsScheme, { ...policy, repeatPolicy: 'LATEST_GRADE' });
  assert.equal(resBest.cgpa, 3.0);
  assert.equal(resLatest.cgpa, 2.0);
});

test('T4: GPA excludes WITHDRAWN, IN_PROGRESS, and 0-credit HUM101', () => {
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'A' },
    { courseCode: 'CSC102', term: { season: 'FALL', year: 2024 }, status: 'WITHDRAWN' },
    { courseCode: 'CSC103', term: { season: 'FALL', year: 2024 }, status: 'IN_PROGRESS' },
    { courseCode: 'HUM101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'D' },
  ];
  const res = computeGpa(attempts, bscsScheme, policy);
  assert.equal(res.cgpa, 4.0);
  assert.equal(res.totalGradedCredits, 3);
});

test('T5: Two successive regular terms with CGPA < 2.00 triggers dismissal-risk warning', () => {
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'C-' }, // 1.66
    { courseCode: 'CSC102', term: { season: 'SPRING', year: 2025 }, status: 'PASSED', grade: 'C' }, // cum avg 1.83
  ];
  const res = computeGpa(attempts, bscsScheme, policy);
  assert.equal(res.terms[0].standing, 'PROBATION');
  assert.equal(res.terms[1].standing, 'DISMISSAL_RISK');
  assert.equal(res.currentStanding, 'DISMISSAL_RISK');
  assert.ok(res.warnings.some((w) => w.message.toLowerCase().includes('dismissal risk')));
});

test('T6 & T7: Graph has no cycle in BSCS FA24, descendants(CSC103) = exact 11 courses, findCycle finds [A, B, A]', () => {
  const graph = buildGraph(bscsScheme);
  assert.equal(findCycle(graph), null);
  const desc103 = descendants(graph, 'CSC103');
  assert.deepEqual(desc103, [
    'CSC211',
    'CSC241',
    'CSC301',
    'CSC303',
    'CSC336',
    'CSC337',
    'CSC412',
    'CSC495',
    'CSC496',
    'CSC498',
    'CSC499',
  ]);
  const desc241 = descendants(graph, 'CSC241');
  assert.equal(desc241.length, 8);

  const cyclicGraph = buildGraph({
    code: 'CYC',
    source: { doc: 'Test', verified: true },
    categories: [],
    courses: {
      A: {
        code: 'A',
        title: 'A',
        theoryCredits: 3,
        labCredits: 0,
        credits: 3,
        prereqs: [['B']],
        coreqs: [],
        categoryKey: 'C',
        condition: 'NONE',
        recommendedSemester: null,
      },
      B: {
        code: 'B',
        title: 'B',
        theoryCredits: 3,
        labCredits: 0,
        credits: 3,
        prereqs: [['A']],
        coreqs: [],
        categoryKey: 'C',
        condition: 'NONE',
        recommendedSemester: null,
      },
    },
  });
  assert.deepEqual(findCycle(cyclicGraph), ['A', 'B', 'A']);
});

test('T8 & T9: Prereq check for CSC498 missing CSC291 and HUM116 NOT_APPLICABLE on Islamic Studies track', () => {
  const passed = new Set(['CSC241', 'CSC270']);
  const r8 = checkEligibility(bscsScheme.courses.CSC498, passed, bscsScheme, baseContext);
  assert.equal(r8.eligible, false);
  assert.equal(r8.reasons.length, 1);
  assert.equal(r8.reasons[0].code, 'MISSING_PREREQ');
  assert.deepEqual(r8.reasons[0].courses, ['CSC291']);

  const r9 = checkEligibility(bscsScheme.courses.HUM116, passed, bscsScheme, baseContext);
  assert.equal(r9.eligible, false);
  assert.equal(r9.reasons[0].code, 'NOT_APPLICABLE');
});

test('T10 & T11: Audit detects MTH105 DEAD_END when MTH103+MTH114 taken, and marks Domain Electives 2/7 & OPTIONAL after 7', () => {
  const attemptsDeadEnd: EngineAttempt[] = [
    { courseCode: 'MTH103', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B' },
    { courseCode: 'MTH114', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' },
  ];
  const auditDeadEnd = runAudit(bscsScheme, policy, attemptsDeadEnd, baseContext);
  assert.ok(
    auditDeadEnd.warnings.some((w) => w.code === 'DEAD_END' && w.courses?.includes('MTH105')),
    'Expected DEAD_END warning on MTH105'
  );

  const twoElectives: EngineAttempt[] = [
    { courseCode: 'AIC270', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'A' },
    { courseCode: 'CSC356', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' },
  ];
  const audit2 = runAudit(bscsScheme, policy, twoElectives, baseContext);
  const deCat2 = audit2.categories.find((c) => c.key === 'DOMAIN_ELECTIVE')!;
  assert.equal(deCat2.passedCount, 2);
  assert.equal(deCat2.requiredCount, 7);

  const sevenElectives: EngineAttempt[] = [
    'AIC270',
    'CSC354',
    'CSC356',
    'CSC441',
    'CSC443',
    'CSC455',
    'CSC462',
  ].map((code) => ({
    courseCode: code,
    term: { season: 'FALL', year: 2024 },
    status: 'PASSED',
    grade: 'A',
  }));
  const audit7 = runAudit(bscsScheme, policy, sevenElectives, baseContext);
  assert.equal(audit7.courses.CSC471.status, 'OPTIONAL');
  assert.equal(audit7.courses.CSC483.status, 'OPTIONAL');
});

test('T12 & T13: Planner fresh BSCS/BSAI BALANCED passes validatePlan with <= 18 CH, and Fall-only course waits for Fall', () => {
  const freshCtx: StudentContext = {
    intake: { season: 'FALL', year: 2024 },
    currentTerm: { season: 'SUMMER', year: 2024 },
    preMedical: false,
    studiesTrack: 'ISLAMIC_STUDIES',
  };

  const bscsPlan = buildPlan({
    scheme: bscsScheme,
    policy,
    attempts: [],
    context: freshCtx,
    offerings: {},
    strategy: 'BALANCED',
  });
  assert.equal(bscsPlan.feasible, true);
  assert.equal(bscsPlan.violations.length, 0);
  for (const t of bscsPlan.terms) {
    assert.ok(t.totalCredits <= 18, `Term ${t.termKey} exceeded 18 CH (${t.totalCredits})`);
  }

  const bsaiPlan = buildPlan({
    scheme: bsaiScheme,
    policy,
    attempts: [],
    context: { ...freshCtx, intake: { season: 'FALL', year: 2026 }, currentTerm: { season: 'SUMMER', year: 2026 } },
    offerings: {},
    strategy: 'BALANCED',
  });
  assert.equal(bsaiPlan.feasible, true);
  assert.equal(bsaiPlan.violations.length, 0);

  // T13: Course CSC241 marked Fall-only; prereq CSC103 passed in Fall 2024 -> placed Fall 2025, not Spring 2025
  const offerings: Offerings = {
    CSC241: { seasons: ['FALL'], verified: true, source: 'Timetable 2025' },
  };
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC103', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' },
  ];
  const fallOnlyPlan = buildPlan({
    scheme: bscsScheme,
    policy,
    attempts,
    context: {
      intake: { season: 'FALL', year: 2024 },
      currentTerm: { season: 'FALL', year: 2024 },
      preMedical: false,
      studiesTrack: 'ISLAMIC_STUDIES',
    },
    offerings,
    strategy: 'BALANCED',
  });
  const csc241Term = fallOnlyPlan.terms.find((t) => t.courses.includes('CSC241'));
  assert.ok(csc241Term, 'CSC241 must be scheduled');
  assert.equal(csc241Term.term.season, 'FALL');
  assert.equal(csc241Term.term.year, 2025);
  assert.equal(
    validatePlan({
      terms: fallOnlyPlan.terms,
      scheme: bscsScheme,
      policy,
      attempts,
      context: {
        intake: { season: 'FALL', year: 2024 },
        currentTerm: { season: 'FALL', year: 2024 },
        preMedical: false,
        studiesTrack: 'ISLAMIC_STUDIES',
      },
      offerings,
      strategy: 'BALANCED',
    }).length,
    0
  );
});

test('T14 & T15: Consequence FAIL CSC241 blocks 8 courses, WITHDRAW leaves CGPA unchanged, input never mutated', () => {
  const attempts: EngineAttempt[] = [
    { courseCode: 'CSC101', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'A' },
    { courseCode: 'CSC102', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' },
    { courseCode: 'CSC103', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B' },
    { courseCode: 'MTH104', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'B+' },
    { courseCode: 'HUM100', term: { season: 'FALL', year: 2024 }, status: 'PASSED', grade: 'A-' },
    { courseCode: 'CSC241', term: { season: 'SPRING', year: 2025 }, status: 'IN_PROGRESS' },
    { courseCode: 'CSC211', term: { season: 'SPRING', year: 2025 }, status: 'IN_PROGRESS' },
  ];

  const frozenInput = deepFreeze({
    scheme: bscsScheme,
    policy,
    attempts,
    context: baseContext,
    offerings: {} as Offerings,
  });

  const failRes = simulate(frozenInput, [{ courseCode: 'CSC241', action: 'FAIL' }], 'BALANCED');
  assert.equal(failRes.blocked.length, 8);
  assert.ok(failRes.delaySemesters >= 0);
  assert.ok(failRes.gpa.after < failRes.gpa.before, 'FAIL should lower CGPA');

  const withdrawRes = simulate(
    frozenInput,
    [{ courseCode: 'CSC241', action: 'WITHDRAW' }],
    'BALANCED'
  );
  assert.deepEqual(
    withdrawRes.blocked.map((b) => b.code),
    failRes.blocked.map((b) => b.code)
  );
  assert.equal(withdrawRes.gpa.after, withdrawRes.gpa.before, 'WITHDRAW must not alter CGPA');
});
