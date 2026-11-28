import type {
  CourseCondition,
  EligibilityResult,
  EngineCourse,
  EngineScheme,
  Reason,
  StudentContext,
} from '../shared/types.ts';

export function isConditionApplicable(
  condition: CourseCondition,
  context: StudentContext
): boolean {
  switch (condition) {
    case 'NONE':
      return true;
    case 'PRE_MEDICAL_ONLY':
      return context.preMedical;
    case 'ISLAMIC_TRACK_ONLY':
      return context.studiesTrack === 'ISLAMIC_STUDIES';
    case 'ETHICS_TRACK_ONLY':
      return context.studiesTrack === 'ETHICS';
  }
}

export function checkEligibility(
  course: EngineCourse,
  passedSet: ReadonlySet<string>,
  scheme: EngineScheme,
  context: StudentContext,
  sameTermSet?: ReadonlySet<string>
): EligibilityResult {
  const reasons: Reason[] = [];

  if (!isConditionApplicable(course.condition, context)) {
    const conditionText =
      course.condition === 'PRE_MEDICAL_ONLY'
        ? 'only required for Pre-Medical background students'
        : course.condition === 'ETHICS_TRACK_ONLY'
          ? 'only applicable to students on the Ethics track'
          : 'only applicable to students on the Islamic Studies track';

    reasons.push({
      code: 'NOT_APPLICABLE',
      message: `${course.code} is ${conditionText}.`,
      rule: scheme.source,
      courses: [course.code],
    });
    return { eligible: false, reasons };
  }

  if (passedSet.has(course.code)) {
    reasons.push({
      code: 'ALREADY_PASSED',
      message: `${course.code} has already been completed.`,
      rule: scheme.source,
      courses: [course.code],
    });
    return { eligible: false, reasons };
  }

  for (const group of course.prereqs) {
    if (group.length === 0) continue;
    const satisfied = group.some((req) => passedSet.has(req));
    if (!satisfied) {
      const missingList = group.join(' or ');
      reasons.push({
        code: 'MISSING_PREREQ',
        message: `${course.code} requires ${missingList} to be passed first.`,
        rule: scheme.source,
        courses: [...group],
      });
    }
  }

  for (const group of course.coreqs) {
    if (group.length === 0) continue;
    const satisfied = group.some(
      (req) => passedSet.has(req) || (sameTermSet !== undefined && sameTermSet.has(req))
    );
    if (!satisfied) {
      const missingList = group.join(' or ');
      reasons.push({
        code: 'MISSING_COREQ',
        message: `${course.code} requires co-requisite ${missingList} passed or taken in the same term.`,
        rule: scheme.source,
        courses: [...group],
      });
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}
