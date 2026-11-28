import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  categories,
  courseOfferings,
  courses,
  departments,
  policySets,
  prereqGroups,
  prereqItems,
  programs,
  schemeCourses,
  schemes,
} from '../../src/db/schema.ts';
import type {
  EngineCourse,
  EnginePolicy,
  EngineScheme,
  GradeScaleEntry,
  Offerings,
  RuleRef,
  Season,
} from '../../shared/types.ts';

export async function listProgramsWithPublishedSchemes() {
  try {
    const allPrograms = await db.select().from(programs).orderBy(asc(programs.code));
    const publishedSchemes = await db
      .select()
      .from(schemes)
      .where(eq(schemes.status, 'PUBLISHED'))
      .orderBy(desc(schemes.intakeYear), desc(schemes.version));

    return allPrograms.map((p) => ({
      ...p,
      schemes: publishedSchemes.filter((s) => s.programId === p.id),
    }));
  } catch (error) {
    console.error('Database query failed in listProgramsWithPublishedSchemes:', error);
    throw new Error('Failed to load programs and schemes.', { cause: error });
  }
}

export async function loadPolicySetById(policySetId: string): Promise<EnginePolicy | null> {
  try {
    const rows = await db
      .select()
      .from(policySets)
      .where(eq(policySets.id, policySetId))
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      id: row.id,
      name: row.name,
      version: row.version,
      gradeScale: row.gradeScale as GradeScaleEntry[],
      passGrade: row.passGrade,
      minCredits: row.minCreditsPerTerm,
      maxCredits: row.maxCreditsPerTerm,
      maxSummerCredits: row.maxSummerCredits,
      repeatPolicy: row.repeatPolicy,
      probationBelow: Number(row.probationBelowCgpa),
      dismissAfterProbations: row.dismissAfterProbations,
      maxSemesters: row.maxSemesters,
      refs: row.sources as Record<string, RuleRef>,
    };
  } catch (error) {
    console.error('Database query failed in loadPolicySetById:', error);
    throw new Error('Failed to load policy set.', { cause: error });
  }
}

export async function loadEngineSchemeById(schemeId: string): Promise<{
  scheme: EngineScheme;
  policy: EnginePolicy;
  rawScheme: typeof schemes.$inferSelect;
  program: typeof programs.$inferSelect;
} | null> {
  try {
    const schemeRows = await db
      .select()
      .from(schemes)
      .where(eq(schemes.id, schemeId))
      .limit(1);
    if (schemeRows.length === 0) return null;
    const rawScheme = schemeRows[0];

    const [progRows, policy, catRows, scRows] = await Promise.all([
      db.select().from(programs).where(eq(programs.id, rawScheme.programId)).limit(1),
      loadPolicySetById(rawScheme.policySetId),
      db
        .select()
        .from(categories)
        .where(eq(categories.schemeId, schemeId))
        .orderBy(asc(categories.sortOrder)),
      db
        .select({
          schemeCourse: schemeCourses,
          course: courses,
        })
        .from(schemeCourses)
        .innerJoin(courses, eq(schemeCourses.courseId, courses.id))
        .where(eq(schemeCourses.schemeId, schemeId)),
    ]);

    if (progRows.length === 0 || !policy) return null;
    const program = progRows[0];

    const scIds = scRows.map((r) => r.schemeCourse.id);
    const groupRows =
      scIds.length > 0
        ? await db.select().from(prereqGroups).where(inArray(prereqGroups.schemeCourseId, scIds))
        : [];
    const groupIds = groupRows.map((g) => g.id);
    const itemRows =
      groupIds.length > 0
        ? await db.select().from(prereqItems).where(inArray(prereqItems.groupId, groupIds))
        : [];

    const itemsByGroup = new Map<string, string[]>();
    for (const item of itemRows) {
      if (!itemsByGroup.has(item.groupId)) itemsByGroup.set(item.groupId, []);
      itemsByGroup.get(item.groupId)!.push(item.requiredCourseCode);
    }

    const groupsBySc = new Map<string, { prereqs: string[][]; coreqs: string[][] }>();
    for (const g of groupRows) {
      if (!groupsBySc.has(g.schemeCourseId)) {
        groupsBySc.set(g.schemeCourseId, { prereqs: [], coreqs: [] });
      }
      const codes = (itemsByGroup.get(g.id) ?? []).sort();
      if (codes.length > 0) {
        if (g.type === 'PREREQ') {
          groupsBySc.get(g.schemeCourseId)!.prereqs.push(codes);
        } else {
          groupsBySc.get(g.schemeCourseId)!.coreqs.push(codes);
        }
      }
    }

    const catById = new Map(catRows.map((c) => [c.id, c]));
    const coursesRecord: Record<string, EngineCourse> = {};
    const courseCodesByCat = new Map<string, string[]>();

    for (const row of scRows) {
      const cat = catById.get(row.schemeCourse.categoryId);
      const reqs = groupsBySc.get(row.schemeCourse.id) ?? { prereqs: [], coreqs: [] };
      const code = row.course.code;

      coursesRecord[code] = {
        code,
        title: row.course.title,
        theoryCredits: row.course.theoryCredits,
        labCredits: row.course.labCredits,
        credits: row.course.credits,
        prereqs: reqs.prereqs,
        coreqs: reqs.coreqs,
        categoryKey: cat?.key ?? 'GENERAL',
        condition: cat?.condition ?? 'NONE',
        recommendedSemester: row.schemeCourse.recommendedSemester,
      };

      if (cat) {
        if (!courseCodesByCat.has(cat.id)) courseCodesByCat.set(cat.id, []);
        courseCodesByCat.get(cat.id)!.push(code);
      }
    }

    const engineScheme: EngineScheme = {
      id: rawScheme.id,
      code: rawScheme.code,
      programCode: program.code,
      version: rawScheme.version,
      courses: coursesRecord,
      categories: catRows.map((cat) => ({
        key: cat.key,
        name: cat.name,
        rule: cat.rule,
        choose: cat.chooseCount,
        condition: cat.condition,
        courses: (courseCodesByCat.get(cat.id) ?? []).sort(),
      })),
      source: {
        doc: rawScheme.sourceDoc,
        url: rawScheme.sourceUrl ?? undefined,
        lastVerified: rawScheme.lastVerified.toISOString().slice(0, 10),
        verified: true,
      },
      totalCredits: rawScheme.totalCredits,
      notes: (rawScheme.notes as string[]) ?? [],
    };

    return {
      scheme: engineScheme,
      policy,
      rawScheme,
      program,
    };
  } catch (error) {
    console.error('Database query failed in loadEngineSchemeById:', error);
    throw new Error('Failed to load degree scheme.', { cause: error });
  }
}

export async function loadDepartmentOfferings(): Promise<Offerings> {
  try {
    const rows = await db
      .select({
        offering: courseOfferings,
        courseCode: courses.code,
      })
      .from(courseOfferings)
      .innerJoin(courses, eq(courseOfferings.courseId, courses.id));

    const map: Offerings = {};
    for (const r of rows) {
      if (!map[r.courseCode]) {
        map[r.courseCode] = {
          seasons: [],
          verified: r.offering.verified,
          source: r.offering.source,
        };
      }
      map[r.courseCode].seasons.push(r.offering.season as Season);
      map[r.courseCode].verified = map[r.courseCode].verified && r.offering.verified;
    }
    return map;
  } catch (error) {
    console.error('Database query failed in loadDepartmentOfferings:', error);
    throw new Error('Failed to load course offerings.', { cause: error });
  }
}

export async function getCsDepartment() {
  const rows = await db.select().from(departments).where(eq(departments.code, 'CS')).limit(1);
  return rows[0] ?? null;
}
