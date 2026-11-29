import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { validateSchemeJson } from '../../engine/schemeValidator.ts';
import type { GradeScaleEntry, RepeatPolicy, RuleRef, SchemeJsonInput } from '../../shared/types.ts';
import { db } from '../../src/db/index.ts';
import {
  attempts,
  categories,
  courses,
  departments,
  policySets,
  prereqGroups,
  prereqItems,
  programs,
  schemeCourses,
  schemes,
  studentProfiles,
  users,
} from '../../src/db/schema.ts';
import { config } from '../config.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RegulationsJson {
  name: string;
  version: number;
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
}

function loadJsonFile<T>(relativePath: string): T {
  const fullPath = path.resolve(__dirname, relativePath);
  return JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as T;
}

const bscsRaw = loadJsonFile<SchemeJsonInput>('../../data/bscs-fa24.json');
const bsaiRaw = loadJsonFile<SchemeJsonInput>('../../data/bsai-fa26.json');
const regRaw = loadJsonFile<RegulationsJson>('../../data/regulations-2006.json');

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

let seedPromise: Promise<void> | null = null;

export function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

export async function runSeed(): Promise<void> {
  // Check if department CS already exists — fast idempotent check
  const existingDept = await db
    .select()
    .from(departments)
    .where(eq(departments.code, 'CS'))
    .limit(1);

  let deptId: string;
  if (existingDept.length > 0) {
    deptId = existingDept[0].id;
  } else {
    deptId = genId('dep');
    await db
      .insert(departments)
      .values({
        id: deptId,
        code: 'CS',
        name: 'Department of Computer Science',
      })
      .onConflictDoNothing();
    const recheck = await db
      .select()
      .from(departments)
      .where(eq(departments.code, 'CS'))
      .limit(1);
    deptId = recheck[0].id;
  }

  // PolicySet v1 PUBLISHED
  const existingPol = await db
    .select()
    .from(policySets)
    .where(eq(policySets.name, regRaw.name))
    .limit(1);

  let policyId: string;
  if (existingPol.length > 0) {
    policyId = existingPol[0].id;
  } else {
    policyId = genId('pol');
    await db
      .insert(policySets)
      .values({
        id: policyId,
        name: regRaw.name,
        version: regRaw.version,
        status: 'PUBLISHED',
        gradeScale: regRaw.gradeScale,
        passGrade: regRaw.passGrade,
        minCreditsPerTerm: regRaw.minCreditsPerTerm,
        maxCreditsPerTerm: regRaw.maxCreditsPerTerm,
        maxSummerCredits: regRaw.maxSummerCredits,
        repeatPolicy: regRaw.repeatPolicy as 'BEST_GRADE' | 'LATEST_GRADE',
        probationBelowCgpa: regRaw.probationBelowCgpa.toFixed(2),
        dismissAfterProbations: regRaw.dismissAfterProbations,
        maxSemesters: regRaw.maxSemesters,
        sources: regRaw.sources,
        publishedAt: new Date('2026-11-29T00:00:00Z'),
      })
      .onConflictDoNothing();
    const recheck = await db
      .select()
      .from(policySets)
      .where(eq(policySets.name, regRaw.name))
      .limit(1);
    policyId = recheck[0].id;
  }

  // Programs: BSCS, BSAI, BSSE, BSDS
  const programDefs = [
    { code: 'BSCS', name: 'BS Computer Science' },
    { code: 'BSAI', name: 'BS Artificial Intelligence' },
    { code: 'BSSE', name: 'BS Software Engineering' },
    { code: 'BSDS', name: 'BS Data Science' },
  ];

  const programIdByCode = new Map<string, string>();
  for (const p of programDefs) {
    const existing = await db.select().from(programs).where(eq(programs.code, p.code)).limit(1);
    if (existing.length > 0) {
      programIdByCode.set(p.code, existing[0].id);
    } else {
      const pid = genId('prg');
      await db
        .insert(programs)
        .values({ id: pid, departmentId: deptId, code: p.code, name: p.name })
        .onConflictDoNothing();
      const recheck = await db.select().from(programs).where(eq(programs.code, p.code)).limit(1);
      programIdByCode.set(p.code, recheck[0].id);
    }
  }

  // Seed both validated scheme JSONs
  const seedSchemes: SchemeJsonInput[] = [
    bscsRaw as SchemeJsonInput,
    bsaiRaw as SchemeJsonInput,
  ];
  const schemeIdByCode = new Map<string, string>();

  for (const raw of seedSchemes) {
    const report = validateSchemeJson(raw);
    if (!report.valid) {
      throw new Error(
        `Seed scheme "${raw.scheme}" failed validation: ${JSON.stringify(report.errors)}`
      );
    }

    const existingScheme = await db
      .select()
      .from(schemes)
      .where(eq(schemes.code, raw.scheme))
      .limit(1);

    if (existingScheme.length > 0) {
      schemeIdByCode.set(raw.scheme, existingScheme[0].id);
      continue;
    }

    // Upsert courses by code, verifying no credit/title conflict
    const courseIdByCode = new Map<string, string>();
    for (const c of raw.courses) {
      const existingCourse = await db
        .select()
        .from(courses)
        .where(eq(courses.code, c.code))
        .limit(1);

      if (existingCourse.length > 0) {
        if (existingCourse[0].credits !== c.credits || existingCourse[0].title !== c.title) {
          throw new Error(
            `Seed course conflict on ${c.code}: existing ("${existingCourse[0].title}", ${existingCourse[0].credits} CH) vs "${c.title}" (${c.credits} CH)`
          );
        }
        courseIdByCode.set(c.code, existingCourse[0].id);
      } else {
        const cid = genId('crs');
        await db.insert(courses).values({
          id: cid,
          departmentId: deptId,
          code: c.code,
          title: c.title,
          theoryCredits: c.theory,
          labCredits: c.lab,
          credits: c.credits,
        });
        courseIdByCode.set(c.code, cid);
      }
    }

    const schId = genId('sch');
    const progId = programIdByCode.get(raw.program)!;
    const notes = [
      ...(raw.notes ?? []),
      ...report.warnings
        .filter((w) => w.code === 'SUMMARY_CREDIT_VARIANCE')
        .map((w) => w.message),
    ];

    await db.insert(schemes).values({
      id: schId,
      programId: progId,
      policySetId: policyId,
      code: raw.scheme,
      version: 1,
      status: 'PUBLISHED',
      intakeSeason: raw.intake.season,
      intakeYear: raw.intake.year,
      totalCredits: report.computedMinCredits,
      sourceDoc: raw.source.document,
      sourceUrl: raw.source.url || null,
      lastVerified: new Date(raw.source.lastVerified),
      notes,
      publishedAt: new Date('2026-11-29T00:00:00Z'),
    });
    schemeIdByCode.set(raw.scheme, schId);

    const catIdByKey = new Map<string, string>();
    const catKeyByCourse = new Map<string, string>();

    for (let i = 0; i < raw.categories.length; i++) {
      const cat = raw.categories[i];
      const catId = genId('cat');
      await db.insert(categories).values({
        id: catId,
        schemeId: schId,
        key: cat.key,
        name: cat.name,
        rule: cat.rule,
        chooseCount: cat.choose,
        condition: cat.condition ?? 'NONE',
        sortOrder: i,
      });
      catIdByKey.set(cat.key, catId);
      for (const code of cat.courses) {
        catKeyByCourse.set(code, cat.key);
      }
    }

    for (const c of raw.courses) {
      const scId = genId('sc');
      const catKey = catKeyByCourse.get(c.code)!;
      await db.insert(schemeCourses).values({
        id: scId,
        schemeId: schId,
        courseId: courseIdByCode.get(c.code)!,
        categoryId: catIdByKey.get(catKey)!,
        recommendedSemester: c.recommendedSemester ?? null,
      });

      for (const group of c.prereqs) {
        if (group.length === 0) continue;
        const gId = genId('pg');
        await db.insert(prereqGroups).values({ id: gId, schemeCourseId: scId, type: 'PREREQ' });
        await db.insert(prereqItems).values(
          group.map((req) => ({
            id: genId('pi'),
            groupId: gId,
            requiredCourseCode: req,
            minGrade: null,
          }))
        );
      }
    }
  }

  // Seed env-configured admin if ADMIN_EMAIL & ADMIN_PASSWORD are provided
  if (config.adminEmail && config.adminPassword) {
    const existingAdmin = await db
      .select()
      .from(users)
      .where(eq(users.email, config.adminEmail))
      .limit(1);
    if (existingAdmin.length === 0) {
      const hash = await bcrypt.hash(config.adminPassword, 12);
      await db.insert(users).values({
        id: genId('usr'),
        email: config.adminEmail,
        passwordHash: hash,
        fullName: 'Department Administrator',
        role: 'ADMIN',
      });
    }
  }

  // Seed two demo student accounts (non-privileged STUDENT role)
  const bscsSchemeId = schemeIdByCode.get('FA24-BCS');
  const bsaiSchemeId = schemeIdByCode.get('FA26-BAI');

  if (bscsSchemeId) {
    const demoEmail1 = 'ayesha.khan@student.pathwise.edu';
    const existing1 = await db.select().from(users).where(eq(users.email, demoEmail1)).limit(1);
    if (existing1.length === 0) {
      const uid1 = genId('usr');
      const passHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
      await db.insert(users).values({
        id: uid1,
        email: demoEmail1,
        passwordHash: passHash,
        fullName: 'Ayesha Khan',
        role: 'STUDENT',
      });
      await db.insert(studentProfiles).values({
        userId: uid1,
        fullName: 'Ayesha Khan',
        schemeId: bscsSchemeId,
        intakeSeason: 'FALL',
        intakeYear: 2024,
        preMedical: false,
        studiesTrack: 'ISLAMIC_STUDIES',
      });
      const ayeshaAttempts: {
        courseCode: string;
        season: 'FALL' | 'SPRING' | 'SUMMER';
        year: number;
        status: 'PASSED' | 'FAILED' | 'WITHDRAWN' | 'IN_PROGRESS';
        grade: string | null;
      }[] = [
        // Fall 2024 (16 CH)
        { courseCode: 'CSC101', season: 'FALL', year: 2024, status: 'PASSED', grade: 'A' },
        { courseCode: 'CSC102', season: 'FALL', year: 2024, status: 'PASSED', grade: 'B+' },
        { courseCode: 'CSC103', season: 'FALL', year: 2024, status: 'PASSED', grade: 'B' },
        { courseCode: 'MTH104', season: 'FALL', year: 2024, status: 'PASSED', grade: 'B-' },
        { courseCode: 'HUM100', season: 'FALL', year: 2024, status: 'PASSED', grade: 'A-' },
        { courseCode: 'HUM101', season: 'FALL', year: 2024, status: 'PASSED', grade: 'A' },
        // Spring 2025 (17 CH) - PHY121 failed once, then retaken in Fall 2025
        { courseCode: 'EEE241', season: 'SPRING', year: 2025, status: 'PASSED', grade: 'B' },
        { courseCode: 'HUM102', season: 'SPRING', year: 2025, status: 'PASSED', grade: 'A-' },
        { courseCode: 'HUM110', season: 'SPRING', year: 2025, status: 'PASSED', grade: 'A' },
        { courseCode: 'HUM112', season: 'SPRING', year: 2025, status: 'PASSED', grade: 'B+' },
        { courseCode: 'MTH105', season: 'SPRING', year: 2025, status: 'PASSED', grade: 'C+' },
        { courseCode: 'PHY121', season: 'SPRING', year: 2025, status: 'FAILED', grade: 'F' },
        // Fall 2025 (16 CH) - Retook PHY121, plus CSC270, CSC291, MTH231, HUM113
        { courseCode: 'PHY121', season: 'FALL', year: 2025, status: 'PASSED', grade: 'B' },
        { courseCode: 'CSC270', season: 'FALL', year: 2025, status: 'PASSED', grade: 'A-' },
        { courseCode: 'CSC291', season: 'FALL', year: 2025, status: 'PASSED', grade: 'B+' },
        { courseCode: 'MTH231', season: 'FALL', year: 2025, status: 'PASSED', grade: 'B' },
        { courseCode: 'HUM113', season: 'FALL', year: 2025, status: 'PASSED', grade: 'A' },
        // Spring 2026 (Current Term - 15 CH IN_PROGRESS including CSC241 & CSC211)
        { courseCode: 'CSC241', season: 'SPRING', year: 2026, status: 'IN_PROGRESS', grade: null },
        { courseCode: 'CSC211', season: 'SPRING', year: 2026, status: 'IN_PROGRESS', grade: null },
        { courseCode: 'CSC221', season: 'SPRING', year: 2026, status: 'IN_PROGRESS', grade: null },
        { courseCode: 'MTH262', season: 'SPRING', year: 2026, status: 'IN_PROGRESS', grade: null },
      ];
      await db.insert(attempts).values(
        ayeshaAttempts.map((a) => ({ id: genId('att'), userId: uid1, ...a }))
      );
    }
  }

  if (bsaiSchemeId) {
    const demoEmail2 = 'bilal.ahmed@student.pathwise.edu';
    const existing2 = await db.select().from(users).where(eq(users.email, demoEmail2)).limit(1);
    if (existing2.length === 0) {
      const uid2 = genId('usr');
      const passHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
      await db.insert(users).values({
        id: uid2,
        email: demoEmail2,
        passwordHash: passHash,
        fullName: 'Bilal Ahmed',
        role: 'STUDENT',
      });
      await db.insert(studentProfiles).values({
        userId: uid2,
        fullName: 'Bilal Ahmed',
        schemeId: bsaiSchemeId,
        intakeSeason: 'FALL',
        intakeYear: 2026,
        preMedical: false,
        studiesTrack: 'ISLAMIC_STUDIES',
      });
      const bilalAttempts: {
        courseCode: string;
        season: 'FALL' | 'SPRING' | 'SUMMER';
        year: number;
        status: 'PASSED' | 'FAILED' | 'WITHDRAWN' | 'IN_PROGRESS';
        grade: string | null;
      }[] = [
        { courseCode: 'CSC101', season: 'FALL', year: 2026, status: 'PASSED', grade: 'A' },
        { courseCode: 'CSC102', season: 'FALL', year: 2026, status: 'PASSED', grade: 'A-' },
        { courseCode: 'CSC103', season: 'FALL', year: 2026, status: 'PASSED', grade: 'A' },
        { courseCode: 'MTH104', season: 'FALL', year: 2026, status: 'PASSED', grade: 'B+' },
        { courseCode: 'HUM100', season: 'FALL', year: 2026, status: 'PASSED', grade: 'B+' },
        { courseCode: 'CSC211', season: 'SPRING', year: 2027, status: 'IN_PROGRESS', grade: null },
        { courseCode: 'CSC241', season: 'SPRING', year: 2027, status: 'IN_PROGRESS', grade: null },
        { courseCode: 'MTH105', season: 'SPRING', year: 2027, status: 'IN_PROGRESS', grade: null },
        { courseCode: 'EEE241', season: 'SPRING', year: 2027, status: 'IN_PROGRESS', grade: null },
      ];
      await db.insert(attempts).values(
        bilalAttempts.map((a) => ({ id: genId('att'), userId: uid2, ...a }))
      );
    }
  }
}
