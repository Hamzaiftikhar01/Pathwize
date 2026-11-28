import { schemeJsonSchema } from '../shared/schemas/index.ts';
import type {
  EngineCourse,
  EngineScheme,
  SchemeJsonInput,
  SchemeValidationIssue,
  SchemeValidationReport,
} from '../shared/types.ts';
import { buildGraph, findCycle } from './graph.ts';

export function schemeJsonToEngineScheme(input: SchemeJsonInput): EngineScheme {
  const courseCategoryMap = new Map<
    string,
    { key: string; condition: EngineCourse['condition'] }
  >();
  for (const cat of input.categories) {
    const cond = cat.condition ?? 'NONE';
    for (const code of cat.courses) {
      courseCategoryMap.set(code, { key: cat.key, condition: cond });
    }
  }

  const coursesRecord: Record<string, EngineCourse> = {};
  for (const c of input.courses) {
    const meta = courseCategoryMap.get(c.code) ?? { key: 'UNASSIGNED', condition: 'NONE' };
    coursesRecord[c.code] = {
      code: c.code,
      title: c.title,
      theoryCredits: c.theory,
      labCredits: c.lab,
      credits: c.credits,
      prereqs: c.prereqs ?? [],
      coreqs: c.coreqs ?? [],
      categoryKey: meta.key,
      condition: meta.condition,
      recommendedSemester: c.recommendedSemester ?? null,
    };
  }

  return {
    code: input.scheme,
    programCode: input.program,
    courses: coursesRecord,
    categories: input.categories.map((cat) => ({
      key: cat.key,
      name: cat.name,
      rule: cat.rule,
      choose: cat.choose,
      condition: cat.condition ?? 'NONE',
      courses: [...cat.courses],
    })),
    source: {
      doc: input.source.document,
      url: input.source.url || undefined,
      lastVerified: input.source.lastVerified,
      verified: true,
    },
    totalCredits: input.summaryTable?.total,
    notes: input.notes ?? [],
  };
}

export function validateSchemeJson(rawInput: unknown): SchemeValidationReport {
  const errors: SchemeValidationIssue[] = [];
  const warnings: SchemeValidationIssue[] = [];

  const parsed = schemeJsonSchema.safeParse(rawInput);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push({
        code: 'SCHEMA_INVALID',
        message: `${issue.path.join('.') || 'root'}: ${issue.message}`,
        path: issue.path.map(String),
      });
    }
    return {
      valid: false,
      errors,
      warnings,
      computedMinCredits: 0,
      summaryTotalCredits: null,
    };
  }

  const data = parsed.data;
  const courseMap = new Map<string, (typeof data.courses)[number]>();

  // 1. Unique course codes & credits === theory + lab
  for (const c of data.courses) {
    if (courseMap.has(c.code)) {
      errors.push({
        code: 'DUPLICATE_COURSE',
        message: `Duplicate course code "${c.code}" in courses list.`,
      });
    }
    courseMap.set(c.code, c);

    if (c.credits !== c.theory + c.lab) {
      errors.push({
        code: 'CREDIT_MISMATCH',
        message: `Course ${c.code} has credits=${c.credits}, expected theory (${c.theory}) + lab (${c.lab}) = ${c.theory + c.lab}.`,
      });
    }
  }

  // 2. Category membership & CHOOSE_N bounds
  const categoryKeySet = new Set<string>();
  const courseCategoryCount = new Map<string, number>();
  const courseCategoryRule = new Map<string, 'ALL' | 'CHOOSE_N'>();
  const courseCategoryName = new Map<string, string>();

  for (const cat of data.categories) {
    if (categoryKeySet.has(cat.key)) {
      errors.push({
        code: 'DUPLICATE_CATEGORY',
        message: `Duplicate category key "${cat.key}".`,
      });
    }
    categoryKeySet.add(cat.key);

    if (cat.rule === 'CHOOSE_N') {
      if (cat.choose === null || cat.choose <= 0) {
        errors.push({
          code: 'INVALID_CHOOSE_COUNT',
          message: `Category "${cat.name}" uses CHOOSE_N but choose count is missing or <= 0.`,
        });
      } else if (cat.choose > cat.courses.length) {
        errors.push({
          code: 'CHOOSE_EXCEEDS_COURSES',
          message: `Category "${cat.name}" requires choosing ${cat.choose} courses, but only ${cat.courses.length} are listed.`,
        });
      }
    } else if (cat.choose !== null) {
      errors.push({
        code: 'UNEXPECTED_CHOOSE_COUNT',
        message: `Category "${cat.name}" uses ALL rule and must have choose = null.`,
      });
    }

    for (const code of cat.courses) {
      if (!courseMap.has(code)) {
        errors.push({
          code: 'UNKNOWN_CATEGORY_COURSE',
          message: `Category "${cat.name}" references unknown course "${code}".`,
        });
      }
      courseCategoryCount.set(code, (courseCategoryCount.get(code) ?? 0) + 1);
      courseCategoryRule.set(code, cat.rule);
      courseCategoryName.set(code, cat.name);
    }
  }

  for (const c of data.courses) {
    const count = courseCategoryCount.get(c.code) ?? 0;
    if (count === 0) {
      errors.push({
        code: 'UNASSIGNED_COURSE',
        message: `Course "${c.code}" is not assigned to any category.`,
      });
    } else if (count > 1) {
      errors.push({
        code: 'MULTIPLE_CATEGORIES',
        message: `Course "${c.code}" appears in ${count} categories; must appear in exactly one.`,
      });
    }
  }

  // 3. Prerequisite and co-requisite code existence
  for (const c of data.courses) {
    for (const group of c.prereqs) {
      for (const reqCode of group) {
        if (!courseMap.has(reqCode)) {
          errors.push({
            code: 'UNKNOWN_PREREQ',
            message: `Course "${c.code}" lists unknown prerequisite "${reqCode}".`,
          });
        }
      }
    }
    for (const group of c.coreqs ?? []) {
      for (const reqCode of group) {
        if (!courseMap.has(reqCode)) {
          errors.push({
            code: 'UNKNOWN_COREQ',
            message: `Course "${c.code}" lists unknown co-requisite "${reqCode}".`,
          });
        }
      }
    }
  }

  // 4. Prerequisite cycle check
  const engineScheme = schemeJsonToEngineScheme(data);
  const graph = buildGraph(engineScheme);
  const cycle = findCycle(graph);
  if (cycle) {
    errors.push({
      code: 'PREREQ_CYCLE',
      message: `Prerequisite cycle detected: ${cycle.join(' → ')}.`,
      path: cycle,
    });
  }

  // 5. Dead-end warning: ALL course whose prerequisite sits only in a CHOOSE_N category
  for (const c of data.courses) {
    if (courseCategoryRule.get(c.code) !== 'ALL') continue;
    for (const group of c.prereqs) {
      if (group.length === 0) continue;
      const allInChooseN = group.every((req) => courseCategoryRule.get(req) === 'CHOOSE_N');
      if (allInChooseN) {
        const catNames = Array.from(
          new Set(group.map((req) => courseCategoryName.get(req) ?? 'elective pool'))
        ).join(', ');
        warnings.push({
          code: 'POTENTIAL_DEAD_END',
          message: `Required course ${c.code} depends on ${group.join(' or ')}, which sits inside CHOOSE_N category (${catNames}). Students who fill that category with other courses will hit a dead end.`,
          path: [c.code, ...group],
        });
      }
    }
  }

  // 6. Computed minimum credits (standard non-premed, Islamic Studies track) vs summaryTable.total
  let computedMinCredits = 0;
  for (const cat of data.categories) {
    const cond = cat.condition ?? 'NONE';
    if (cond === 'PRE_MEDICAL_ONLY' || cond === 'ETHICS_TRACK_ONLY') {
      continue;
    }
    const catCredits = cat.courses
      .map((code) => courseMap.get(code)?.credits ?? 0)
      .sort((a, b) => a - b);

    if (cat.rule === 'ALL') {
      computedMinCredits += catCredits.reduce((acc, v) => acc + v, 0);
    } else if (cat.choose !== null) {
      computedMinCredits += catCredits.slice(0, cat.choose).reduce((acc, v) => acc + v, 0);
    }
  }

  const summaryTotal = data.summaryTable?.total ?? null;
  if (summaryTotal !== null && computedMinCredits !== summaryTotal) {
    warnings.push({
      code: 'SUMMARY_CREDIT_VARIANCE',
      message: `Computed minimum credits (${computedMinCredits} CH) differs from summaryTable.total (${summaryTotal} CH) by ${computedMinCredits - summaryTotal > 0 ? '+' : ''}${computedMinCredits - summaryTotal} CH.`,
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    computedMinCredits,
    summaryTotalCredits: summaryTotal,
  };
}
