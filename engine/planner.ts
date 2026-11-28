import type {
  EngineAttempt,
  EnginePolicy,
  EngineScheme,
  Offerings,
  PlannedTerm,
  PlanResult,
  PlanStrategy,
  PlanViolation,
  Reason,
  RuleRef,
  Season,
  StudentContext,
  Term,
} from '../shared/types.ts';
import { isPassingGrade } from './gpa.ts';
import { buildGraph, computeChainHeights } from './graph.ts';
import { checkEligibility } from './prereq.ts';
import { computeRequiredSet } from './requiredSet.ts';
import { compareTerms, formatTermKey, nextTerm, regularTermsBetween } from './terms.ts';

export interface BuildPlanOptions {
  scheme: EngineScheme;
  policy: EnginePolicy;
  attempts: readonly EngineAttempt[];
  context: StudentContext;
  offerings: Offerings;
  strategy: Exclude<PlanStrategy, 'MANUAL'>;
  includeSummer?: boolean;
  lockedCourses?: ReadonlySet<string>;
  barredInNextTerm?: ReadonlySet<string>;
}

const DEFAULT_OFFERING_SEASONS: Season[] = ['FALL', 'SPRING'];

export function getCourseOffering(
  courseCode: string,
  offerings: Offerings
): { seasons: Season[]; verified: boolean; assumed: boolean; source?: string | null } {
  const entry = offerings[courseCode];
  if (!entry || entry.seasons.length === 0) {
    return {
      seasons: DEFAULT_OFFERING_SEASONS,
      verified: false,
      assumed: true,
      source: null,
    };
  }
  return {
    seasons: entry.seasons,
    verified: entry.verified,
    assumed: false,
    source: entry.source,
  };
}

export function getTermCreditCap(
  season: Season,
  strategy: Exclude<PlanStrategy, 'MANUAL'>,
  policy: EnginePolicy
): number {
  if (season === 'SUMMER') {
    return policy.maxSummerCredits ?? 9;
  }
  if (strategy === 'FASTEST') return policy.maxCredits;
  if (strategy === 'BALANCED') return Math.min(18, policy.maxCredits);
  return Math.min(15, policy.maxCredits);
}

export function buildPlan(options: BuildPlanOptions): PlanResult {
  const {
    scheme,
    policy,
    attempts,
    context,
    offerings,
    strategy,
    includeSummer = false,
    lockedCourses = new Set(),
    barredInNextTerm = new Set(),
  } = options;

  const graph = buildGraph(scheme);
  const heights = computeChainHeights(graph);
  const { required, assumedPicks } = computeRequiredSet(
    scheme,
    attempts,
    context,
    lockedCourses
  );

  // Completed before planning starts: PASSED + IN_PROGRESS (assumed passed at end of currentTerm)
  const completed = new Set<string>();
  for (const a of attempts) {
    if (a.status === 'PASSED' && isPassingGrade(a.grade, policy)) {
      completed.add(a.courseCode);
    } else if (a.status === 'IN_PROGRESS') {
      completed.add(a.courseCode);
    }
  }

  const remaining = new Set<string>(required.filter((code) => !completed.has(code)));

  // Also ensure any transitive prerequisite of a remaining required course (if not passed) is included
  // so dead-ends don't silently disappear (e.g. MTH104 if student took MTH103+MTH114 and still needs MTH105)
  let addedPrereq = true;
  while (addedPrereq) {
    addedPrereq = false;
    for (const code of Array.from(remaining)) {
      const course = scheme.courses[code];
      if (!course) continue;
      for (const group of course.prereqs) {
        if (group.length === 0) continue;
        const covered = group.some((r) => completed.has(r) || remaining.has(r));
        if (!covered) {
          remaining.add(group[0]);
          addedPrereq = true;
        }
      }
    }
  }

  const terms: PlannedTerm[] = [];
  const assumptionsSet = new Set<string>();
  const rulesUsed: RuleRef[] = [
    scheme.source,
    policy.refs.creditLimits ?? { doc: 'UG Regulations 2006', clause: 'cl. 14(f)', verified: true },
  ];
  if (includeSummer) {
    rulesUsed.push(
      policy.refs.maxSummerCredits ?? {
        doc: 'UG Regulations 2006',
        clause: 'Summer credits (unverified)',
        verified: false,
      }
    );
  }

  const firstPlanTerm = nextTerm(context.currentTerm, includeSummer);
  let cursor: Term = firstPlanTerm;
  let consecutiveEmptyTerms = 0;
  let feasible = true;
  const maxLoopTerms = 36;

  for (let step = 0; step < maxLoopTerms && remaining.size > 0; step++) {
    // Check maxSemesters bound (regular semesters elapsed from intake)
    const elapsedRegular = regularTermsBetween(context.intake, cursor) + 1;
    if (elapsedRegular > policy.maxSemesters) {
      feasible = false;
      break;
    }

    const cap = getTermCreditCap(cursor.season, strategy, policy);
    const isFirstPlanTerm = compareTerms(cursor, firstPlanTerm) === 0;

    // Gather candidates whose prerequisites are in `completed` and offered this season
    const candidates: string[] = [];
    for (const code of remaining) {
      if (isFirstPlanTerm && barredInNextTerm.has(code)) continue;
      const course = scheme.courses[code];
      if (!course) continue;

      const offering = getCourseOffering(code, offerings);
      if (!offering.seasons.includes(cursor.season)) continue;

      const prereqsSatisfied = course.prereqs.every(
        (group) => group.length === 0 || group.some((req) => completed.has(req))
      );
      if (!prereqsSatisfied) continue;

      candidates.push(code);
    }

    // Deterministic sort: chainHeight desc -> recommendedSemester asc -> credits desc -> code asc
    candidates.sort((a, b) => {
      const hDiff = (heights.get(b) ?? 0) - (heights.get(a) ?? 0);
      if (hDiff !== 0) return hDiff;

      const semA = scheme.courses[a]?.recommendedSemester ?? 999;
      const semB = scheme.courses[b]?.recommendedSemester ?? 999;
      if (semA !== semB) return semA - semB;

      const chDiff = (scheme.courses[b]?.credits ?? 0) - (scheme.courses[a]?.credits ?? 0);
      if (chDiff !== 0) return chDiff;

      return a.localeCompare(b);
    });

    const chosen: string[] = [];
    const chosenSet = new Set<string>();
    let termCredits = 0;

    for (const code of candidates) {
      if (chosenSet.has(code)) continue;
      const course = scheme.courses[code];
      if (!course) continue;

      // Resolve any unsatisfied coreqs: add as a pair or not at all
      const bundle: string[] = [code];
      let coreqPossible = true;
      for (const group of course.coreqs) {
        if (group.length === 0) continue;
        const satisfied = group.some((r) => completed.has(r) || chosenSet.has(r));
        if (!satisfied) {
          const coreqCandidate = group.find(
            (r) =>
              remaining.has(r) &&
              !chosenSet.has(r) &&
              candidates.includes(r)
          );
          if (!coreqCandidate) {
            coreqPossible = false;
            break;
          }
          if (!bundle.includes(coreqCandidate)) {
            bundle.push(coreqCandidate);
          }
        }
      }
      if (!coreqPossible) continue;

      const bundleCredits = bundle.reduce(
        (sum, c) => sum + (scheme.courses[c]?.credits ?? 0),
        0
      );

      if (termCredits + bundleCredits <= cap) {
        for (const c of bundle) {
          chosen.push(c);
          chosenSet.add(c);
          const off = getCourseOffering(c, offerings);
          if (off.assumed) {
            assumptionsSet.add(
              `Offerings for ${c} are assumed Fall + Spring (unverified)`
            );
          }
        }
        termCredits += bundleCredits;
      }
    }

    if (chosen.length > 0) {
      consecutiveEmptyTerms = 0;
      for (const c of chosen) {
        remaining.delete(c);
        completed.add(c);
      }
      terms.push({
        term: cursor,
        termKey: formatTermKey(cursor),
        courses: chosen,
        totalCredits: termCredits,
        creditCap: cap,
        overLimit: termCredits > cap,
      });
    } else {
      consecutiveEmptyTerms += 1;
      // If a full year (3 seasons when summer enabled, or 2 regular seasons) places nothing, stuck!
      const cycleThreshold = includeSummer ? 3 : 2;
      if (consecutiveEmptyTerms >= cycleThreshold) {
        feasible = false;
        break;
      }
    }

    cursor = nextTerm(cursor, includeSummer);
  }

  if (remaining.size > 0) {
    feasible = false;
  }

  const unplaceable: { courseCode: string; reasons: Reason[] }[] = [];
  for (const code of Array.from(remaining).sort()) {
    const course = scheme.courses[code];
    if (!course) continue;
    const elig = checkEligibility(course, completed, scheme, context);
    const reasons = [...elig.reasons];
    const off = getCourseOffering(code, offerings);
    if (off.seasons.length === 0) {
      reasons.push({
        code: 'NOT_OFFERED',
        message: `${code} is not offered in any semester.`,
        rule: scheme.source,
        courses: [code],
      });
    } else if (reasons.length === 0) {
      reasons.push({
        code: 'CREDIT_LIMIT',
        message: `${code} could not be scheduled within the ${policy.maxSemesters}-semester maximum duration.`,
        rule: policy.refs.maxSemesters ?? {
          doc: 'UG Regulations 2006',
          clause: 'cl. 4, Schedule A',
          verified: true,
        },
        courses: [code],
      });
    }
    unplaceable.push({ courseCode: code, reasons });
  }

  const graduationTerm =
    terms.length > 0 ? terms[terms.length - 1].term : remaining.size === 0 ? context.currentTerm : null;

  const violations = validatePlan({
    terms,
    scheme,
    policy,
    attempts,
    context,
    offerings,
    strategy,
  });

  return {
    feasible,
    strategy,
    includeSummer,
    terms,
    graduationTerm,
    unplaceable,
    assumedPicks,
    assumptions: Array.from(assumptionsSet).sort(),
    violations,
    rulesUsed,
  };
}

export interface ValidatePlanOptions {
  terms: readonly { term: Term; courses: readonly string[] }[];
  scheme: EngineScheme;
  policy: EnginePolicy;
  attempts: readonly EngineAttempt[];
  context: StudentContext;
  offerings: Offerings;
  strategy?: PlanStrategy;
}

/**
 * Independent plan validator: verifies every placed course for prerequisites,
 * co-requisites, seasonal offering availability, and credit caps.
 */
export function validatePlan(options: ValidatePlanOptions): PlanViolation[] {
  const { terms, scheme, policy, attempts, context, offerings, strategy = 'MANUAL' } = options;
  const violations: PlanViolation[] = [];

  const passedBefore = new Set<string>();
  for (const a of attempts) {
    if (a.status === 'PASSED' && isPassingGrade(a.grade, policy)) {
      passedBefore.add(a.courseCode);
    } else if (a.status === 'IN_PROGRESS') {
      passedBefore.add(a.courseCode);
    }
  }

  const orderedTerms = [...terms].sort((a, b) => compareTerms(a.term, b.term));
  const creditLimitRef: RuleRef = policy.refs.creditLimits ?? {
    doc: 'UG Regulations 2006',
    clause: 'cl. 14(f)',
    verified: true,
  };

  for (const t of orderedTerms) {
    const termKey = formatTermKey(t.term);
    const sameTermSet = new Set<string>(t.courses);
    let termCredits = 0;

    for (const code of t.courses) {
      const course = scheme.courses[code];
      if (!course) continue;
      termCredits += course.credits;

      // 1. Check offering season
      const off = getCourseOffering(code, offerings);
      if (!off.seasons.includes(t.term.season)) {
        violations.push({
          courseCode: code,
          termKey,
          reason: {
            code: 'NOT_OFFERED',
            message: `${code} is not offered in ${t.term.season} (offered: ${off.seasons.join(', ')}).`,
            rule: {
              doc: off.source ?? 'Department Offerings',
              verified: off.verified,
            },
            courses: [code],
          },
        });
      }

      // 2. Check prerequisites & co-requisites
      const elig = checkEligibility(course, passedBefore, scheme, context, sameTermSet);
      if (!elig.eligible) {
        for (const r of elig.reasons) {
          violations.push({
            courseCode: code,
            termKey,
            reason: r,
          });
        }
      }
    }

    // 3. Check term credit cap
    const maxAllowed =
      t.term.season === 'SUMMER'
        ? (policy.maxSummerCredits ?? 9)
        : strategy === 'MANUAL'
          ? policy.maxCredits
          : getTermCreditCap(t.term.season, strategy, policy);

    if (termCredits > maxAllowed) {
      const lastCourse = t.courses[t.courses.length - 1] ?? '';
      violations.push({
        courseCode: lastCourse,
        termKey,
        reason: {
          code: 'CREDIT_LIMIT',
          message: `${termKey} totals ${termCredits} CH, exceeding the ${maxAllowed} CH limit.`,
          rule:
            t.term.season === 'SUMMER'
              ? (policy.refs.maxSummerCredits ?? {
                  doc: 'UG Regulations 2006',
                  clause: 'Summer limit (unverified)',
                  verified: false,
                })
              : creditLimitRef,
        },
      });
    }

    // Advance passed set for subsequent terms
    for (const code of t.courses) {
      passedBefore.add(code);
    }
  }

  return violations;
}
