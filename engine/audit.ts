import type {
  AuditCategoryProgress,
  AuditCourseEntry,
  AuditCourseStatus,
  AuditResult,
  EngineAttempt,
  EnginePolicy,
  EngineScheme,
  RiskWarning,
  RuleRef,
  StudentContext,
} from '../shared/types.ts';
import { computeGpa, isPassingGrade } from './gpa.ts';
import { buildGraph, computeChainHeights } from './graph.ts';
import { checkEligibility, isConditionApplicable } from './prereq.ts';
import { compareTerms, formatTermKey } from './terms.ts';

export function runAudit(
  scheme: EngineScheme,
  policy: EnginePolicy,
  attempts: readonly EngineAttempt[],
  context: StudentContext
): AuditResult {
  const graph = buildGraph(scheme);
  const heights = computeChainHeights(graph);

  const passedSet = new Set<string>();
  const inProgressSet = new Set<string>();
  const failedBottlenecks = new Set<string>();
  const attemptsByCourse = new Map<string, EngineAttempt[]>();

  const sortedAttempts = [...attempts].sort((a, b) => compareTerms(a.term, b.term));

  for (const a of sortedAttempts) {
    if (!attemptsByCourse.has(a.courseCode)) {
      attemptsByCourse.set(a.courseCode, []);
    }
    attemptsByCourse.get(a.courseCode)!.push(a);

    if (a.status === 'PASSED' && isPassingGrade(a.grade, policy)) {
      passedSet.add(a.courseCode);
    } else if (a.status === 'IN_PROGRESS') {
      inProgressSet.add(a.courseCode);
    }
  }

  for (const a of sortedAttempts) {
    if (a.status === 'FAILED' && !passedSet.has(a.courseCode)) {
      const h = heights.get(a.courseCode) ?? 0;
      if (h >= 2) {
        failedBottlenecks.add(a.courseCode);
      }
    }
  }

  // Track which CHOOSE_N categories are already satisfied (full)
  const fullChooseCategories = new Set<string>();
  const chooseCategoryByCourse = new Map<string, { key: string; name: string; full: boolean }>();

  for (const cat of scheme.categories) {
    if (cat.rule === 'CHOOSE_N' && cat.choose !== null) {
      const takenCount = cat.courses.filter(
        (code) => passedSet.has(code) || inProgressSet.has(code)
      ).length;
      const isFull = takenCount >= cat.choose;
      if (isFull) {
        fullChooseCategories.add(cat.key);
      }
      for (const code of cat.courses) {
        chooseCategoryByCourse.set(code, { key: cat.key, name: cat.name, full: isFull });
      }
    }
  }

  const courseEntries: Record<string, AuditCourseEntry> = {};
  const warnings: RiskWarning[] = [];

  for (const code of Object.keys(scheme.courses).sort()) {
    const course = scheme.courses[code];
    const courseAttempts = attemptsByCourse.get(code) ?? [];
    const unlocks = graph.successors.get(code) ?? [];
    const height = heights.get(code) ?? 0;

    // Effective grade display (best or latest passed/failed)
    let displayGrade: string | undefined;
    const graded = courseAttempts.filter(
      (a) => (a.status === 'PASSED' || a.status === 'FAILED') && a.grade
    );
    if (graded.length > 0) {
      if (policy.repeatPolicy === 'LATEST_GRADE') {
        displayGrade = graded[graded.length - 1].grade;
      } else {
        let best = graded[0];
        let bestPts = -1;
        for (const g of graded) {
          const entry = policy.gradeScale.find(
            (s) => s.grade.toUpperCase() === (g.grade ?? '').toUpperCase()
          );
          const pts = entry ? entry.points : 0;
          if (pts >= bestPts) {
            bestPts = pts;
            best = g;
          }
        }
        displayGrade = best.grade;
      }
    }

    let status: AuditCourseStatus;
    let reasons = checkEligibility(course, passedSet, scheme, context).reasons;

    if (!isConditionApplicable(course.condition, context)) {
      status = 'NOT_APPLICABLE';
    } else if (passedSet.has(code)) {
      status = 'COMPLETED';
      reasons = [];
    } else if (inProgressSet.has(code)) {
      status = 'IN_PROGRESS';
      reasons = [];
    } else if (fullChooseCategories.has(course.categoryKey)) {
      status = 'OPTIONAL';
      reasons = [
        {
          code: 'CATEGORY_FULL',
          message: `Category requirement is already satisfied; ${code} is optional.`,
          rule: scheme.source,
          courses: [code],
        },
      ];
    } else {
      const elig = checkEligibility(course, passedSet, scheme, context);
      status = elig.eligible ? 'ELIGIBLE' : 'BLOCKED';
      reasons = elig.reasons;
    }

    courseEntries[code] = {
      code: course.code,
      title: course.title,
      theoryCredits: course.theoryCredits,
      labCredits: course.labCredits,
      credits: course.credits,
      categoryKey: course.categoryKey,
      prereqs: course.prereqs,
      coreqs: course.coreqs,
      recommendedSemester: course.recommendedSemester,
      status,
      grade: displayGrade,
      attemptsCount: courseAttempts.length,
      reasons,
      unlocks,
      chainHeight: height,
    };
  }

  // Category progress + credit totals
  const categories: AuditCategoryProgress[] = [];
  let creditsPassed = 0;
  let creditsInProgress = 0;
  let creditsRequired = 0;

  for (const cat of scheme.categories) {
    const applicable = isConditionApplicable(cat.condition, context);
    const entries = cat.courses
      .map((code) => courseEntries[code])
      .filter((e): e is AuditCourseEntry => e !== undefined);

    const passedEntries = entries.filter((e) => e.status === 'COMPLETED');
    const inProgressEntries = entries.filter((e) => e.status === 'IN_PROGRESS');

    let requiredCount = 0;
    let passedCount = 0;
    let inProgressCount = 0;
    let catPassedCredits = 0;
    let catInProgressCredits = 0;
    let catRequiredCredits = 0;

    if (applicable) {
      if (cat.rule === 'ALL') {
        requiredCount = entries.length;
        passedCount = passedEntries.length;
        inProgressCount = inProgressEntries.length;
        catPassedCredits = passedEntries.reduce((s, e) => s + e.credits, 0);
        catInProgressCredits = inProgressEntries.reduce((s, e) => s + e.credits, 0);
        catRequiredCredits = entries.reduce((s, e) => s + e.credits, 0);
      } else {
        const n = cat.choose ?? 0;
        requiredCount = n;
        passedCount = Math.min(passedEntries.length, n);
        inProgressCount = Math.min(inProgressEntries.length, Math.max(0, n - passedCount));
        const countedPassed = passedEntries.slice(0, n);
        const countedInProg = inProgressEntries.slice(0, Math.max(0, n - countedPassed.length));
        catPassedCredits = countedPassed.reduce((s, e) => s + e.credits, 0);
        catInProgressCredits = countedInProg.reduce((s, e) => s + e.credits, 0);

        const remainingSlots = Math.max(0, n - countedPassed.length - countedInProg.length);
        const unpickedCredits = entries
          .filter((e) => e.status !== 'COMPLETED' && e.status !== 'IN_PROGRESS')
          .map((e) => e.credits)
          .sort((a, b) => a - b)
          .slice(0, remainingSlots)
          .reduce((s, c) => s + c, 0);

        catRequiredCredits = catPassedCredits + catInProgressCredits + unpickedCredits;
      }

      creditsPassed += catPassedCredits;
      creditsInProgress += catInProgressCredits;
      creditsRequired += catRequiredCredits;
    }

    categories.push({
      key: cat.key,
      name: cat.name,
      rule: cat.rule,
      condition: cat.condition,
      applicable,
      passedCount,
      inProgressCount,
      requiredCount,
      passedCredits: catPassedCredits,
      requiredCredits: catRequiredCredits,
      complete: applicable ? passedCount >= requiredCount : true,
      courses: entries,
    });
  }

  // DEAD_END warnings: required ALL course needs a prerequisite whose options are ALL in a full CHOOSE_N category
  for (const cat of scheme.categories) {
    if (!isConditionApplicable(cat.condition, context) || cat.rule !== 'ALL') continue;
    for (const code of cat.courses) {
      const entry = courseEntries[code];
      if (!entry || entry.status === 'COMPLETED' || entry.status === 'IN_PROGRESS') continue;

      for (const group of entry.prereqs) {
        if (group.length === 0) continue;
        const satisfiedOrTaking = group.some((r) => passedSet.has(r) || inProgressSet.has(r));
        if (satisfiedOrTaking) continue;

        const allLockedOut = group.every((r) => {
          const info = chooseCategoryByCourse.get(r);
          return info !== undefined && info.full && !passedSet.has(r) && !inProgressSet.has(r);
        });

        if (allLockedOut) {
          const catName = chooseCategoryByCourse.get(group[0])?.name ?? 'elective category';
          warnings.push({
            code: 'DEAD_END',
            severity: 'BAD',
            message: `Dead-end risk on ${code}: requires ${group.join(' or ')}, but your ${catName} picks are already full without it. You must take ${group[0]} as an extra course.`,
            rule: scheme.source,
            courses: [code, ...group],
          });
        }
      }
    }
  }

  // Over-limit term warnings
  const creditsByTerm = new Map<string, number>();
  for (const a of sortedAttempts) {
    if (a.status === 'WITHDRAWN') continue;
    const ch = scheme.courses[a.courseCode]?.credits ?? 0;
    const key = formatTermKey(a.term);
    creditsByTerm.set(key, (creditsByTerm.get(key) ?? 0) + ch);
  }
  const creditLimitRef: RuleRef = policy.refs.creditLimits ?? {
    doc: 'UG Regulations 2006',
    clause: 'cl. 14(f)',
    verified: true,
  };
  for (const [termKey, totalCh] of creditsByTerm.entries()) {
    if (totalCh > policy.maxCredits) {
      warnings.push({
        code: 'OVER_CREDIT_LIMIT',
        severity: 'WARN',
        message: `${termKey} has ${totalCh} CH registered, exceeding the ${policy.maxCredits} CH regular semester maximum.`,
        rule: creditLimitRef,
      });
    }
  }

  // Bottleneck failed warnings
  for (const code of Array.from(failedBottlenecks).sort()) {
    warnings.push({
      code: 'BOTTLENECK_FAILED',
      severity: 'BAD',
      message: `Bottleneck course ${code} has a failed attempt and sits on a ${heights.get(code) ?? 0}-semester prerequisite chain. Prioritize retaking it.`,
      rule: scheme.source,
      courses: [code],
    });
  }

  // CGPA proximity to probation warning
  const gpa = computeGpa(attempts, scheme, policy);
  if (gpa.totalGradedCredits > 0 && gpa.cgpa >= policy.probationBelow && gpa.cgpa < policy.probationBelow + 0.25) {
    warnings.push({
      code: 'CGPA_NEAR_PROBATION',
      severity: 'WARN',
      message: `Current CGPA (${gpa.cgpa.toFixed(2)}) is close to the ${policy.probationBelow.toFixed(2)} probation threshold.`,
      rule: policy.refs.probation ?? {
        doc: 'UG Regulations 2006',
        clause: 'cl. 18(b)',
        verified: true,
      },
    });
  }

  return {
    courses: courseEntries,
    categories,
    creditsPassed,
    creditsInProgress,
    creditsRequired,
    creditsRemaining: Math.max(0, creditsRequired - creditsPassed),
    warnings,
    rulesUsed: [scheme.source, creditLimitRef],
  };
}
