import type {
  EngineAttempt,
  EnginePolicy,
  EngineScheme,
  GpaResult,
  Reason,
  RuleRef,
  TermGpaResult,
} from '../shared/types.ts';
import { compareTerms, formatTermKey } from './terms.ts';

function roundHalfUpHundredths(numeratorHundredths: number, denominator: number): number {
  if (denominator <= 0) return 0;
  // Integer half-up rounding to 2 decimal places (returns hundredths integer)
  const scaled = Math.floor((numeratorHundredths * 2 + denominator) / (2 * denominator));
  return scaled / 100;
}

export function getGradePointsHundredths(
  grade: string | undefined,
  policy: EnginePolicy
): number | null {
  if (!grade) return null;
  const normalized = grade.trim().toUpperCase();
  const entry = policy.gradeScale.find((g) => g.grade.toUpperCase() === normalized);
  if (!entry) return null;
  return Math.round(entry.points * 100);
}

export function isPassingGrade(grade: string | undefined, policy: EnginePolicy): boolean {
  const pts = getGradePointsHundredths(grade, policy);
  const passPts = getGradePointsHundredths(policy.passGrade, policy);
  if (pts === null || passPts === null) return false;
  return pts >= passPts;
}

export function computeGpa(
  attempts: readonly EngineAttempt[],
  scheme: EngineScheme,
  policy: EnginePolicy
): GpaResult {
  const gradeScaleRef: RuleRef = policy.refs.gradeScale ?? {
    doc: 'UG Regulations 2006',
    clause: 'cl. 17(b)',
    verified: true,
  };
  const repeatRef: RuleRef = policy.refs.repeatPolicy ?? {
    doc: 'UG Regulations 2006',
    clause: 'Repeat policy (unverified)',
    verified: false,
  };
  const probationRef: RuleRef = policy.refs.probation ?? {
    doc: 'UG Regulations 2006',
    clause: 'cl. 18(b)',
    verified: true,
  };
  const dismissalRef: RuleRef = policy.refs.dismissal ?? {
    doc: 'UG Regulations 2006',
    clause: 'cl. 18(c)',
    verified: true,
  };

  // Group graded attempts (PASSED or FAILED) by chronological term
  const termMap = new Map<string, { term: EngineAttempt['term']; items: EngineAttempt[] }>();
  for (const attempt of attempts) {
    if (attempt.status !== 'PASSED' && attempt.status !== 'FAILED') continue;
    const key = formatTermKey(attempt.term);
    if (!termMap.has(key)) {
      termMap.set(key, { term: attempt.term, items: [] });
    }
    termMap.get(key)!.items.push(attempt);
  }

  const orderedTerms = Array.from(termMap.values()).sort((a, b) =>
    compareTerms(a.term, b.term)
  );

  // Track effective grade per course for CGPA (one attempt per course by repeatPolicy)
  const effectiveByCourse = new Map<
    string,
    { credits: number; pointsHundredths: number; passed: boolean }
  >();
  let hasRepeat = false;

  const termResults: TermGpaResult[] = [];
  let consecutiveProbations = 0;
  let currentStanding: 'GOOD' | 'PROBATION' | 'DISMISSAL_RISK' = 'GOOD';
  const warnings: Reason[] = [];

  for (const group of orderedTerms) {
    let termNumerator = 0;
    let termCredits = 0;

    for (const attempt of group.items) {
      const course = scheme.courses[attempt.courseCode];
      const credits = course ? course.credits : 0;
      if (credits <= 0) continue; // Exclude 0-credit courses (e.g. HUM101)

      const pts =
        attempt.status === 'FAILED'
          ? 0
          : getGradePointsHundredths(attempt.grade, policy);
      if (pts === null) continue;

      termNumerator += pts * credits;
      termCredits += credits;

      const existing = effectiveByCourse.get(attempt.courseCode);
      const passed = attempt.status === 'PASSED' && isPassingGrade(attempt.grade, policy);
      if (!existing) {
        effectiveByCourse.set(attempt.courseCode, {
          credits,
          pointsHundredths: pts,
          passed,
        });
      } else {
        hasRepeat = true;
        if (policy.repeatPolicy === 'BEST_GRADE') {
          if (pts >= existing.pointsHundredths) {
            effectiveByCourse.set(attempt.courseCode, {
              credits,
              pointsHundredths: pts,
              passed: passed || existing.passed,
            });
          }
        } else {
          // LATEST_GRADE
          effectiveByCourse.set(attempt.courseCode, {
            credits,
            pointsHundredths: pts,
            passed,
          });
        }
      }
    }

    if (termCredits === 0) continue;

    const sgpa = roundHalfUpHundredths(termNumerator, termCredits);

    let cumNumerator = 0;
    let cumCredits = 0;
    for (const entry of effectiveByCourse.values()) {
      cumNumerator += entry.pointsHundredths * entry.credits;
      cumCredits += entry.credits;
    }

    const cgpa = roundHalfUpHundredths(cumNumerator, cumCredits);

    // Standing evaluated at end of regular terms (FALL / SPRING)
    let standing: 'GOOD' | 'PROBATION' | 'DISMISSAL_RISK' = 'GOOD';
    if (group.term.season !== 'SUMMER') {
      if (cgpa < policy.probationBelow) {
        consecutiveProbations += 1;
        if (consecutiveProbations >= policy.dismissAfterProbations) {
          standing = 'DISMISSAL_RISK';
        } else {
          standing = 'PROBATION';
        }
      } else {
        consecutiveProbations = 0;
        standing = 'GOOD';
      }
      currentStanding = standing;
    } else {
      standing = currentStanding;
    }

    termResults.push({
      term: group.term,
      termKey: formatTermKey(group.term),
      sgpa,
      cgpa,
      termCredits,
      cumulativeCredits: cumCredits,
      standing,
      consecutiveProbations,
    });
  }

  let totalNumerator = 0;
  let totalGradedCredits = 0;
  let passedCredits = 0;
  for (const entry of effectiveByCourse.values()) {
    totalNumerator += entry.pointsHundredths * entry.credits;
    totalGradedCredits += entry.credits;
    if (entry.passed) {
      passedCredits += entry.credits;
    }
  }

  const finalCgpa = roundHalfUpHundredths(totalNumerator, totalGradedCredits);

  if (currentStanding === 'DISMISSAL_RISK') {
    warnings.push({
      code: 'CREDIT_LIMIT',
      message: `Dismissal risk warning: CGPA below ${policy.probationBelow.toFixed(2)} for ${consecutiveProbations} successive regular semesters.`,
      rule: dismissalRef,
    });
  } else if (currentStanding === 'PROBATION') {
    warnings.push({
      code: 'CREDIT_LIMIT',
      message: `Academic probation warning: CGPA (${finalCgpa.toFixed(2)}) is below ${policy.probationBelow.toFixed(2)}.`,
      rule: probationRef,
    });
  }

  const rulesUsed: RuleRef[] = [gradeScaleRef, probationRef];
  if (hasRepeat) {
    rulesUsed.push(repeatRef);
  }
  if (currentStanding === 'DISMISSAL_RISK') {
    rulesUsed.push(dismissalRef);
  }

  return {
    terms: termResults,
    cgpa: finalCgpa,
    totalGradedCredits,
    passedCredits,
    currentStanding,
    warnings,
    rulesUsed,
  };
}
