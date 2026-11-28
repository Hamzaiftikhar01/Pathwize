import type {
  BlockedCourseImpact,
  EngineAttempt,
  EnginePolicy,
  EngineScheme,
  Offerings,
  PlanStrategy,
  SimulationAction,
  SimulationResult,
  StudentContext,
  Term,
} from '../shared/types.ts';
import { computeGpa, isPassingGrade } from './gpa.ts';
import { buildGraph, descendants, shortestDependencyChain } from './graph.ts';
import { buildPlan, getCourseOffering } from './planner.ts';
import { computeRequiredSet } from './requiredSet.ts';
import { nextTerm, regularTermsBetween } from './terms.ts';

export interface SimulateInput {
  scheme: EngineScheme;
  policy: EnginePolicy;
  attempts: readonly EngineAttempt[];
  context: StudentContext;
  offerings: Offerings;
}

export function simulate(
  input: SimulateInput,
  actions: readonly SimulationAction[],
  strategy: Exclude<PlanStrategy, 'MANUAL'> = 'BALANCED',
  includeSummer = false
): SimulationResult {
  const { scheme, policy, attempts, context, offerings } = input;
  const graph = buildGraph(scheme);

  // Clone attempts deeply so input is NEVER mutated
  const scenarioAttempts: EngineAttempt[] = attempts.map((a) => ({
    id: a.id,
    courseCode: a.courseCode,
    term: { season: a.term.season, year: a.term.year },
    status: a.status,
    grade: a.grade,
  }));

  const barredInNextTerm = new Set<string>();

  for (const act of actions) {
    const targetTerm = act.term
      ? { season: act.term.season, year: act.term.year }
      : { season: context.currentTerm.season, year: context.currentTerm.year };

    // Find an existing IN_PROGRESS attempt for this course
    const inProgIdx = scenarioAttempts.findIndex(
      (a) => a.courseCode === act.courseCode && a.status === 'IN_PROGRESS'
    );

    if (act.action === 'FAIL') {
      if (inProgIdx >= 0) {
        scenarioAttempts[inProgIdx] = {
          ...scenarioAttempts[inProgIdx],
          status: 'FAILED',
          grade: 'F',
        };
      } else {
        scenarioAttempts.push({
          courseCode: act.courseCode,
          term: targetTerm,
          status: 'FAILED',
          grade: 'F',
        });
      }
    } else if (act.action === 'WITHDRAW' || act.action === 'DROP') {
      if (inProgIdx >= 0) {
        scenarioAttempts[inProgIdx] = {
          ...scenarioAttempts[inProgIdx],
          status: 'WITHDRAWN',
          grade: undefined,
        };
      } else {
        scenarioAttempts.push({
          courseCode: act.courseCode,
          term: targetTerm,
          status: 'WITHDRAWN',
          grade: undefined,
        });
      }
    } else if (act.action === 'POSTPONE') {
      if (inProgIdx >= 0) {
        scenarioAttempts.splice(inProgIdx, 1);
      }
      barredInNextTerm.add(act.courseCode);
    }
  }

  const baselinePlan = buildPlan({
    scheme,
    policy,
    attempts,
    context,
    offerings,
    strategy,
    includeSummer,
  });

  const scenarioPlan = buildPlan({
    scheme,
    policy,
    attempts: scenarioAttempts,
    context,
    offerings,
    strategy,
    includeSummer,
    barredInNextTerm,
  });

  // Term lookup maps
  const baselineTermMap = new Map<string, Term>();
  for (const t of baselinePlan.terms) {
    for (const c of t.courses) baselineTermMap.set(c, t.term);
  }
  const scenarioTermMap = new Map<string, Term>();
  for (const t of scenarioPlan.terms) {
    for (const c of t.courses) scenarioTermMap.set(c, t.term);
  }

  // Passed courses in original record
  const alreadyPassed = new Set<string>();
  for (const a of attempts) {
    if (a.status === 'PASSED' && isPassingGrade(a.grade, policy)) {
      alreadyPassed.add(a.courseCode);
    }
  }

  const { required } = computeRequiredSet(scheme, attempts, context);
  const requiredSet = new Set<string>(required);

  // Blocked courses = descendants of acted-on courses that are in required set and not already passed
  const blockedMap = new Map<string, { root: string; chain: string[] }>();
  for (const act of actions) {
    const desc = descendants(graph, act.courseCode);
    for (const d of desc) {
      if (!requiredSet.has(d) || alreadyPassed.has(d)) continue;
      if (!blockedMap.has(d)) {
        const chain = shortestDependencyChain(graph, act.courseCode, d);
        blockedMap.set(d, { root: act.courseCode, chain });
      }
    }
  }

  const blocked: BlockedCourseImpact[] = [];
  for (const [code, info] of Array.from(blockedMap.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const course = scheme.courses[code];
    if (!course) continue;
    const bTerm = baselineTermMap.get(code) ?? null;
    const sTerm = scenarioTermMap.get(code) ?? null;
    const shift = bTerm && sTerm ? regularTermsBetween(bTerm, sTerm) : 0;

    // Build readable dependency chain from target back to acted course:
    // e.g. ["CSC241", "CSC498", "CSC499"] -> "CSC499 waits for CSC498, which waits for CSC241"
    const reversed = [...info.chain].reverse();
    let chainSentence: string;
    if (reversed.length === 2) {
      chainSentence = `${reversed[0]} needs ${reversed[1]}`;
    } else {
      const [first, second, ...rest] = reversed;
      const tail = rest.map((r) => `, which waits for ${r}`).join('');
      chainSentence = `${first} waits for ${second}${tail}`;
    }

    blocked.push({
      code,
      title: course.title,
      credits: course.credits,
      baselineTerm: bTerm,
      scenarioTerm: sTerm,
      shift,
      chain: info.chain,
      reason: {
        code: 'MISSING_PREREQ',
        message: chainSentence,
        rule: scheme.source,
        courses: info.chain,
      },
    });
  }

  // GPA before & after
  const gpaBefore = computeGpa(attempts, scheme, policy);
  const gpaAfter = computeGpa(scenarioAttempts, scheme, policy);
  const gpaDelta = Math.round((gpaAfter.cgpa - gpaBefore.cgpa) * 100) / 100;

  // Delay in regular semesters
  let delaySemesters = 0;
  if (baselinePlan.graduationTerm && scenarioPlan.graduationTerm) {
    delaySemesters = regularTermsBetween(
      baselinePlan.graduationTerm,
      scenarioPlan.graduationTerm
    );
  }

  // Retake term for primary action course
  let retakeTerm: Term | null = null;
  if (actions.length > 0) {
    const primary = actions[0];
    const off = getCourseOffering(primary.courseCode, offerings);
    let candidateTerm = nextTerm(context.currentTerm, includeSummer);
    if (primary.action === 'POSTPONE') {
      candidateTerm = nextTerm(candidateTerm, includeSummer);
    }
    for (let i = 0; i < 6; i++) {
      if (off.seasons.includes(candidateTerm.season)) {
        retakeTerm = candidateTerm;
        break;
      }
      candidateTerm = nextTerm(candidateTerm, includeSummer);
    }
  }

  const assumptions = Array.from(
    new Set([...baselinePlan.assumptions, ...scenarioPlan.assumptions])
  ).sort();

  const rulesUsed = [
    scheme.source,
    ...gpaAfter.rulesUsed.filter((r) => r.doc !== scheme.source.doc),
  ];

  return {
    actions: actions.map((a) => ({ ...a })),
    strategy,
    includeSummer,
    baseline: {
      graduation: baselinePlan.graduationTerm,
      totalTerms: baselinePlan.terms.length,
      feasible: baselinePlan.feasible,
    },
    scenario: {
      graduation: scenarioPlan.graduationTerm,
      totalTerms: scenarioPlan.terms.length,
      feasible: scenarioPlan.feasible,
    },
    delaySemesters,
    gpa: {
      before: gpaBefore.cgpa,
      after: gpaAfter.cgpa,
      delta: gpaDelta,
      standingBefore: gpaBefore.currentStanding,
      standingAfter: gpaAfter.currentStanding,
    },
    retakeTerm,
    blocked,
    assumptions,
    rulesUsed,
  };
}
