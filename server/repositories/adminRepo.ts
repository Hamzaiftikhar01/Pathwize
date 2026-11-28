import crypto from 'node:crypto';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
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
  CourseCondition,
  GradeScaleEntry,
  RepeatPolicy,
  RuleRef,
  SchemeJsonInput,
  Season,
} from '../../shared/types.ts';

// NOTE: Admin repository NEVER imports or accesses student tables (attempts, plans, simulations, studentProfiles).

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export async function writeAdminAuditLog(
  adminId: string,
  action: string,
  entity: string,
  entityId: string,
  diff: unknown
) {
  await db.insert(adminAuditLogs).values({
    id: genId('log'),
    adminId,
    action,
    entity,
    entityId,
    diff: diff as Record<string, unknown>,
  });
}

export async function listAdminAuditLogs() {
  return await db
    .select()
    .from(adminAuditLogs)
    .orderBy(desc(adminAuditLogs.createdAt))
    .limit(50);
}

export async function listAllSchemes() {
  const rows = await db
    .select({
      scheme: schemes,
      programCode: programs.code,
      programName: programs.name,
      policyName: policySets.name,
      policyVersion: policySets.version,
    })
    .from(schemes)
    .innerJoin(programs, eq(schemes.programId, programs.id))
    .innerJoin(policySets, eq(schemes.policySetId, policySets.id))
    .orderBy(asc(programs.code), desc(schemes.code), desc(schemes.version));

  return rows.map((r) => ({
    ...r.scheme,
    programCode: r.programCode,
    programName: r.programName,
    policyName: r.policyName,
    policyVersion: r.policyVersion,
  }));
}

export async function importSchemeAsDraft(
  adminId: string,
  input: SchemeJsonInput,
  computedMinCredits: number,
  extraNotes: string[]
) {
  return await db.transaction(async (tx) => {
    const deptRows = await tx.select().from(departments).where(eq(departments.code, 'CS')).limit(1);
    if (deptRows.length === 0) throw new Error('CS department not seeded');
    const dept = deptRows[0];

    const progRows = await tx
      .select()
      .from(programs)
      .where(eq(programs.code, input.program.toUpperCase()))
      .limit(1);
    if (progRows.length === 0) {
      throw new Error(`Program "${input.program}" does not exist.`);
    }
    const program = progRows[0];

    const policyRows = await tx
      .select()
      .from(policySets)
      .where(eq(policySets.status, 'PUBLISHED'))
      .orderBy(desc(policySets.version))
      .limit(1);
    if (policyRows.length === 0) throw new Error('No published PolicySet available.');
    const latestPolicy = policyRows[0];

    // Determine next version number for this scheme code
    const existingVersions = await tx
      .select({ version: schemes.version })
      .from(schemes)
      .where(eq(schemes.code, input.scheme));
    const nextVersion =
      existingVersions.length > 0
        ? Math.max(...existingVersions.map((v) => v.version)) + 1
        : 1;

    // Upsert catalog courses, verifying no title/credit conflict
    const courseIdByCode = new Map<string, string>();
    for (const c of input.courses) {
      const existing = await tx
        .select()
        .from(courses)
        .where(eq(courses.code, c.code))
        .limit(1);
      if (existing.length > 0) {
        if (existing[0].credits !== c.credits) {
          throw new Error(
            `Catalog conflict on ${c.code}: existing credits=${existing[0].credits}, imported=${c.credits}.`
          );
        }
        courseIdByCode.set(c.code, existing[0].id);
      } else {
        const cid = genId('crs');
        await tx.insert(courses).values({
          id: cid,
          departmentId: dept.id,
          code: c.code,
          title: c.title,
          theoryCredits: c.theory,
          labCredits: c.lab,
          credits: c.credits,
        });
        courseIdByCode.set(c.code, cid);
      }
    }

    const schemeId = genId('sch');
    const mergedNotes = Array.from(new Set([...(input.notes ?? []), ...extraNotes]));
    const [createdScheme] = await tx
      .insert(schemes)
      .values({
        id: schemeId,
        programId: program.id,
        policySetId: latestPolicy.id,
        code: input.scheme,
        version: nextVersion,
        status: 'DRAFT',
        intakeSeason: input.intake.season,
        intakeYear: input.intake.year,
        totalCredits: computedMinCredits,
        sourceDoc: input.source.document,
        sourceUrl: input.source.url || null,
        lastVerified: new Date(input.source.lastVerified),
        notes: mergedNotes,
      })
      .returning();

    const catIdByKey = new Map<string, string>();
    for (let idx = 0; idx < input.categories.length; idx++) {
      const cat = input.categories[idx];
      const catId = genId('cat');
      await tx.insert(categories).values({
        id: catId,
        schemeId,
        key: cat.key,
        name: cat.name,
        rule: cat.rule,
        chooseCount: cat.choose,
        condition: cat.condition ?? 'NONE',
        sortOrder: idx,
      });
      catIdByKey.set(cat.key, catId);
    }

    const catKeyByCourse = new Map<string, string>();
    for (const cat of input.categories) {
      for (const code of cat.courses) {
        catKeyByCourse.set(code, cat.key);
      }
    }

    for (const c of input.courses) {
      const scId = genId('sc');
      const catId = catIdByKey.get(catKeyByCourse.get(c.code)!)!;
      await tx.insert(schemeCourses).values({
        id: scId,
        schemeId,
        courseId: courseIdByCode.get(c.code)!,
        categoryId: catId,
        recommendedSemester: c.recommendedSemester ?? null,
      });

      for (const group of c.prereqs) {
        if (group.length === 0) continue;
        const gId = genId('pg');
        await tx.insert(prereqGroups).values({ id: gId, schemeCourseId: scId, type: 'PREREQ' });
        await tx.insert(prereqItems).values(
          group.map((reqCode) => ({
            id: genId('pi'),
            groupId: gId,
            requiredCourseCode: reqCode,
            minGrade: null,
          }))
        );
      }

      for (const group of c.coreqs ?? []) {
        if (group.length === 0) continue;
        const gId = genId('pg');
        await tx.insert(prereqGroups).values({ id: gId, schemeCourseId: scId, type: 'COREQ' });
        await tx.insert(prereqItems).values(
          group.map((reqCode) => ({
            id: genId('pi'),
            groupId: gId,
            requiredCourseCode: reqCode,
            minGrade: null,
          }))
        );
      }
    }

    await tx.insert(adminAuditLogs).values({
      id: genId('log'),
      adminId,
      action: 'SCHEME_IMPORT',
      entity: 'Scheme',
      entityId: schemeId,
      diff: { code: input.scheme, version: nextVersion, program: program.code },
    });

    return createdScheme;
  });
}

export async function updateDraftScheme(
  adminId: string,
  schemeId: string,
  patch: {
    notes?: string[];
    sourceDoc?: string;
    sourceUrl?: string | null;
    categories?: {
      key: string;
      name: string;
      rule: 'ALL' | 'CHOOSE_N';
      chooseCount: number | null;
      condition: CourseCondition;
      sortOrder: number;
    }[];
    coursePrereqs?: {
      courseCode: string;
      categoryKey?: string;
      recommendedSemester?: number | null;
      prereqs: string[][];
      coreqs?: string[][];
    }[];
  }
) {
  return await db.transaction(async (tx) => {
    const rows = await tx.select().from(schemes).where(eq(schemes.id, schemeId)).limit(1);
    if (rows.length === 0) return { notFound: true as const };
    if (rows[0].status !== 'DRAFT') return { immutable: true as const };

    if (patch.notes !== undefined || patch.sourceDoc !== undefined || patch.sourceUrl !== undefined) {
      await tx
        .update(schemes)
        .set({
          ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
          ...(patch.sourceDoc !== undefined ? { sourceDoc: patch.sourceDoc } : {}),
          ...(patch.sourceUrl !== undefined ? { sourceUrl: patch.sourceUrl } : {}),
        })
        .where(eq(schemes.id, schemeId));
    }

    if (patch.categories) {
      for (const cat of patch.categories) {
        await tx
          .update(categories)
          .set({
            name: cat.name,
            rule: cat.rule,
            chooseCount: cat.chooseCount,
            condition: cat.condition,
            sortOrder: cat.sortOrder,
          })
          .where(eq(categories.key, cat.key));
      }
    }

    if (patch.coursePrereqs && patch.coursePrereqs.length > 0) {
      const catRows = await tx
        .select()
        .from(categories)
        .where(eq(categories.schemeId, schemeId));
      const catIdByKey = new Map(catRows.map((c) => [c.key, c.id]));

      const scRows = await tx
        .select({ sc: schemeCourses, code: courses.code })
        .from(schemeCourses)
        .innerJoin(courses, eq(schemeCourses.courseId, courses.id))
        .where(eq(schemeCourses.schemeId, schemeId));
      const scByCode = new Map(scRows.map((r) => [r.code, r.sc]));

      for (const item of patch.coursePrereqs) {
        const sc = scByCode.get(item.courseCode);
        if (!sc) continue;

        if (item.categoryKey || item.recommendedSemester !== undefined) {
          await tx
            .update(schemeCourses)
            .set({
              ...(item.categoryKey && catIdByKey.has(item.categoryKey)
                ? { categoryId: catIdByKey.get(item.categoryKey)! }
                : {}),
              ...(item.recommendedSemester !== undefined
                ? { recommendedSemester: item.recommendedSemester }
                : {}),
            })
            .where(eq(schemeCourses.id, sc.id));
        }

        // Replace prereqGroups for this schemeCourse
        await tx.delete(prereqGroups).where(eq(prereqGroups.schemeCourseId, sc.id));
        for (const grp of item.prereqs) {
          if (grp.length === 0) continue;
          const gId = genId('pg');
          await tx.insert(prereqGroups).values({ id: gId, schemeCourseId: sc.id, type: 'PREREQ' });
          await tx.insert(prereqItems).values(
            grp.map((code) => ({
              id: genId('pi'),
              groupId: gId,
              requiredCourseCode: code,
              minGrade: null,
            }))
          );
        }
        for (const grp of item.coreqs ?? []) {
          if (grp.length === 0) continue;
          const gId = genId('pg');
          await tx.insert(prereqGroups).values({ id: gId, schemeCourseId: sc.id, type: 'COREQ' });
          await tx.insert(prereqItems).values(
            grp.map((code) => ({
              id: genId('pi'),
              groupId: gId,
              requiredCourseCode: code,
              minGrade: null,
            }))
          );
        }
      }
    }

    await tx.insert(adminAuditLogs).values({
      id: genId('log'),
      adminId,
      action: 'SCHEME_UPDATE',
      entity: 'Scheme',
      entityId: schemeId,
      diff: patch,
    });

    const [updated] = await tx.select().from(schemes).where(eq(schemes.id, schemeId)).limit(1);
    return { scheme: updated };
  });
}

export async function publishScheme(adminId: string, schemeId: string) {
  const [updated] = await db
    .update(schemes)
    .set({ status: 'PUBLISHED', publishedAt: new Date() })
    .where(eq(schemes.id, schemeId))
    .returning();

  if (updated) {
    await writeAdminAuditLog(adminId, 'SCHEME_PUBLISH', 'Scheme', schemeId, {
      code: updated.code,
      version: updated.version,
    });
  }
  return updated ?? null;
}

export async function cloneSchemeAsNewVersion(adminId: string, sourceSchemeId: string) {
  return await db.transaction(async (tx) => {
    const srcRows = await tx
      .select()
      .from(schemes)
      .where(eq(schemes.id, sourceSchemeId))
      .limit(1);
    if (srcRows.length === 0) return null;
    const src = srcRows[0];

    const siblings = await tx
      .select({ version: schemes.version })
      .from(schemes)
      .where(eq(schemes.code, src.code));
    const nextVersion = Math.max(...siblings.map((s) => s.version)) + 1;

    const newSchemeId = genId('sch');
    const [newScheme] = await tx
      .insert(schemes)
      .values({
        id: newSchemeId,
        programId: src.programId,
        policySetId: src.policySetId,
        code: src.code,
        version: nextVersion,
        status: 'DRAFT',
        intakeSeason: src.intakeSeason,
        intakeYear: src.intakeYear,
        totalCredits: src.totalCredits,
        sourceDoc: src.sourceDoc,
        sourceUrl: src.sourceUrl,
        lastVerified: new Date(),
        notes: src.notes,
        publishedAt: null,
      })
      .returning();

    const srcCats = await tx
      .select()
      .from(categories)
      .where(eq(categories.schemeId, sourceSchemeId));
    const catIdMap = new Map<string, string>();
    for (const c of srcCats) {
      const newCatId = genId('cat');
      await tx.insert(categories).values({
        id: newCatId,
        schemeId: newSchemeId,
        key: c.key,
        name: c.name,
        rule: c.rule,
        chooseCount: c.chooseCount,
        condition: c.condition,
        sortOrder: c.sortOrder,
      });
      catIdMap.set(c.id, newCatId);
    }

    const srcSc = await tx
      .select()
      .from(schemeCourses)
      .where(eq(schemeCourses.schemeId, sourceSchemeId));
    const scIds = srcSc.map((s) => s.id);
    const srcGroups =
      scIds.length > 0
        ? await tx.select().from(prereqGroups).where(inArray(prereqGroups.schemeCourseId, scIds))
        : [];
    const groupIds = srcGroups.map((g) => g.id);
    const srcItems =
      groupIds.length > 0
        ? await tx.select().from(prereqItems).where(inArray(prereqItems.groupId, groupIds))
        : [];

    for (const sc of srcSc) {
      const newScId = genId('sc');
      await tx.insert(schemeCourses).values({
        id: newScId,
        schemeId: newSchemeId,
        courseId: sc.courseId,
        categoryId: catIdMap.get(sc.categoryId)!,
        recommendedSemester: sc.recommendedSemester,
      });

      const myGroups = srcGroups.filter((g) => g.schemeCourseId === sc.id);
      for (const g of myGroups) {
        const newGId = genId('pg');
        await tx.insert(prereqGroups).values({
          id: newGId,
          schemeCourseId: newScId,
          type: g.type,
        });
        const myItems = srcItems.filter((it) => it.groupId === g.id);
        if (myItems.length > 0) {
          await tx.insert(prereqItems).values(
            myItems.map((it) => ({
              id: genId('pi'),
              groupId: newGId,
              requiredCourseCode: it.requiredCourseCode,
              minGrade: it.minGrade,
            }))
          );
        }
      }
    }

    await tx.insert(adminAuditLogs).values({
      id: genId('log'),
      adminId,
      action: 'SCHEME_NEW_VERSION',
      entity: 'Scheme',
      entityId: newSchemeId,
      diff: { fromSchemeId: sourceSchemeId, code: src.code, version: nextVersion },
    });

    return newScheme;
  });
}

export async function listCourses() {
  return await db.select().from(courses).orderBy(asc(courses.code));
}

export async function createCourse(
  adminId: string,
  data: { code: string; title: string; theoryCredits: number; labCredits: number }
) {
  const deptRows = await db.select().from(departments).where(eq(departments.code, 'CS')).limit(1);
  const dept = deptRows[0];
  const [created] = await db
    .insert(courses)
    .values({
      id: genId('crs'),
      departmentId: dept.id,
      code: data.code,
      title: data.title,
      theoryCredits: data.theoryCredits,
      labCredits: data.labCredits,
      credits: data.theoryCredits + data.labCredits,
    })
    .returning();

  await writeAdminAuditLog(adminId, 'COURSE_CREATE', 'Course', created.id, data);
  return created;
}

export async function updateCourse(
  adminId: string,
  courseId: string,
  data: { title?: string; theoryCredits?: number; labCredits?: number }
) {
  const existing = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (existing.length === 0) return null;
  const theory = data.theoryCredits ?? existing[0].theoryCredits;
  const lab = data.labCredits ?? existing[0].labCredits;

  const [updated] = await db
    .update(courses)
    .set({
      title: data.title ?? existing[0].title,
      theoryCredits: theory,
      labCredits: lab,
      credits: theory + lab,
    })
    .where(eq(courses.id, courseId))
    .returning();

  await writeAdminAuditLog(adminId, 'COURSE_UPDATE', 'Course', courseId, data);
  return updated;
}

export async function listOfferingsWithCourses() {
  const allCourses = await db.select().from(courses).orderBy(asc(courses.code));
  const allOfferings = await db.select().from(courseOfferings);

  return allCourses.map((c) => {
    const rows = allOfferings.filter((o) => o.courseId === c.id);
    const hasRows = rows.length > 0;
    return {
      courseId: c.id,
      code: c.code,
      title: c.title,
      credits: c.credits,
      seasons: hasRows ? rows.map((r) => r.season as Season) : (['FALL', 'SPRING'] as Season[]),
      verified: hasRows ? rows.every((r) => r.verified) : false,
      assumed: !hasRows,
      source: rows[0]?.source ?? null,
    };
  });
}

export async function upsertCourseOffering(
  adminId: string,
  data: { courseId: string; seasons: Season[]; verified: boolean; source?: string | null }
) {
  return await db.transaction(async (tx) => {
    const deptRows = await tx.select().from(departments).where(eq(departments.code, 'CS')).limit(1);
    const dept = deptRows[0];

    await tx.delete(courseOfferings).where(eq(courseOfferings.courseId, data.courseId));

    const uniqueSeasons = Array.from(new Set(data.seasons));
    if (uniqueSeasons.length > 0) {
      await tx.insert(courseOfferings).values(
        uniqueSeasons.map((season) => ({
          id: genId('off'),
          departmentId: dept.id,
          courseId: data.courseId,
          season,
          verified: data.verified,
          source: data.source ?? null,
        }))
      );
    }

    await tx.insert(adminAuditLogs).values({
      id: genId('log'),
      adminId,
      action: 'OFFERING_UPDATE',
      entity: 'CourseOffering',
      entityId: data.courseId,
      diff: data,
    });

    return {
      courseId: data.courseId,
      seasons: uniqueSeasons,
      verified: data.verified,
      source: data.source ?? null,
    };
  });
}

export async function listPolicySets() {
  return await db
    .select()
    .from(policySets)
    .orderBy(asc(policySets.name), desc(policySets.version));
}

export async function createPolicySetVersion(
  adminId: string,
  data: {
    name: string;
    passGrade: string;
    minCreditsPerTerm: number;
    maxCreditsPerTerm: number;
    maxSummerCredits: number | null;
    repeatPolicy: RepeatPolicy;
    probationBelowCgpa: number;
    dismissAfterProbations: number;
    maxSemesters: number;
    gradeScale: GradeScaleEntry[];
    sources: Record<string, RuleRef>;
    publish?: boolean;
  }
) {
  const existing = await db
    .select({ version: policySets.version })
    .from(policySets)
    .where(eq(policySets.name, data.name));
  const nextVersion =
    existing.length > 0 ? Math.max(...existing.map((e) => e.version)) + 1 : 1;

  const [created] = await db
    .insert(policySets)
    .values({
      id: genId('pol'),
      name: data.name,
      version: nextVersion,
      status: data.publish ? 'PUBLISHED' : 'DRAFT',
      gradeScale: data.gradeScale,
      passGrade: data.passGrade,
      minCreditsPerTerm: data.minCreditsPerTerm,
      maxCreditsPerTerm: data.maxCreditsPerTerm,
      maxSummerCredits: data.maxSummerCredits,
      repeatPolicy: data.repeatPolicy,
      probationBelowCgpa: data.probationBelowCgpa.toFixed(2),
      dismissAfterProbations: data.dismissAfterProbations,
      maxSemesters: data.maxSemesters,
      sources: data.sources,
      publishedAt: data.publish ? new Date() : null,
    })
    .returning();

  await writeAdminAuditLog(adminId, 'POLICY_CREATE', 'PolicySet', created.id, {
    name: data.name,
    version: nextVersion,
    status: created.status,
  });

  return created;
}
