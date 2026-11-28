import { validateSchemeJson } from '../../engine/schemeValidator.ts';
import type {
  CourseCondition,
  GradeScaleEntry,
  RepeatPolicy,
  RuleRef,
  SchemeJsonInput,
  Season,
} from '../../shared/types.ts';
import { config } from '../config.ts';
import { conflict, notFound, validationError } from '../errors.ts';
import {
  cloneSchemeAsNewVersion,
  createCourse,
  createPolicySetVersion,
  importSchemeAsDraft,
  listAdminAuditLogs,
  listAllSchemes,
  listCourses,
  listOfferingsWithCourses,
  listPolicySets,
  publishScheme,
  updateCourse,
  updateDraftScheme,
  upsertCourseOffering,
} from '../repositories/adminRepo.ts';
import { loadEngineSchemeById } from '../repositories/schemeRepo.ts';

// Admin service NEVER touches student data (attempts, plans, simulations, profiles).

export async function adminListSchemesService() {
  const rows = await listAllSchemes();
  return { data: rows, meta: { disclaimer: config.disclaimer } };
}

export async function adminGetSchemeDetailService(schemeId: string) {
  const loaded = await loadEngineSchemeById(schemeId);
  if (!loaded) throw notFound('Scheme not found.');

  return {
    data: {
      scheme: loaded.rawScheme,
      program: loaded.program,
      engineScheme: loaded.scheme,
      policy: loaded.policy,
    },
    meta: { disclaimer: config.disclaimer },
  };
}

export async function adminImportSchemeService(adminId: string, rawJson: unknown, dryRun = false) {
  const report = validateSchemeJson(rawJson);
  if (!report.valid) {
    return {
      data: {
        imported: false,
        report,
        scheme: null,
      },
      meta: { disclaimer: config.disclaimer },
    };
  }

  if (dryRun) {
    return {
      data: {
        imported: false,
        report,
        scheme: null,
      },
      meta: { disclaimer: config.disclaimer },
    };
  }

  const extraNotes = report.warnings.map((w) => w.message);
  try {
    const created = await importSchemeAsDraft(
      adminId,
      rawJson as SchemeJsonInput,
      report.computedMinCredits,
      extraNotes
    );
    return {
      data: {
        imported: true,
        report,
        scheme: created,
      },
      meta: { disclaimer: config.disclaimer },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to import scheme.';
    throw validationError(msg);
  }
}

export async function adminPatchSchemeService(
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
  const result = await updateDraftScheme(adminId, schemeId, patch);
  if ('notFound' in result) throw notFound('Scheme not found.');
  if ('immutable' in result) {
    throw conflict(
      'Published schemes are immutable. Create a new DRAFT version to make edits.'
    );
  }
  return { data: result.scheme, meta: { disclaimer: config.disclaimer } };
}

export async function adminValidateSchemeService(schemeId: string) {
  const loaded = await loadEngineSchemeById(schemeId);
  if (!loaded) throw notFound('Scheme not found.');

  // Convert DB-loaded EngineScheme back to SchemeJsonInput and run the pure validator
  const asJson: SchemeJsonInput = {
    program: loaded.program.code,
    scheme: loaded.rawScheme.code,
    intake: {
      season: loaded.rawScheme.intakeSeason,
      year: loaded.rawScheme.intakeYear,
    },
    source: {
      document: loaded.rawScheme.sourceDoc,
      url: loaded.rawScheme.sourceUrl ?? undefined,
      lastVerified: loaded.rawScheme.lastVerified.toISOString().slice(0, 10),
    },
    summaryTable: { total: loaded.rawScheme.totalCredits },
    notes: (loaded.rawScheme.notes as string[]) ?? [],
    categories: loaded.scheme.categories.map((c) => ({
      key: c.key,
      name: c.name,
      rule: c.rule,
      choose: c.choose,
      condition: c.condition,
      courses: c.courses,
    })),
    courses: Object.values(loaded.scheme.courses).map((c) => ({
      code: c.code,
      title: c.title,
      theory: c.theoryCredits,
      lab: c.labCredits,
      credits: c.credits,
      prereqs: c.prereqs,
      coreqs: c.coreqs,
      recommendedSemester: c.recommendedSemester,
    })),
  };

  const report = validateSchemeJson(asJson);
  return { data: report, meta: { disclaimer: config.disclaimer } };
}

export async function adminPublishSchemeService(adminId: string, schemeId: string) {
  const loaded = await loadEngineSchemeById(schemeId);
  if (!loaded) throw notFound('Scheme not found.');
  if (loaded.rawScheme.status === 'PUBLISHED') {
    throw conflict('Scheme is already published.');
  }

  const validation = await adminValidateSchemeService(schemeId);
  if (!validation.data.valid) {
    throw validationError('Scheme cannot be published while validation errors remain.');
  }

  const published = await publishScheme(adminId, schemeId);
  return { data: published, meta: { disclaimer: config.disclaimer } };
}

export async function adminNewSchemeVersionService(adminId: string, schemeId: string) {
  const created = await cloneSchemeAsNewVersion(adminId, schemeId);
  if (!created) throw notFound('Scheme not found.');
  return { data: created, meta: { disclaimer: config.disclaimer } };
}

export async function adminListCoursesService() {
  const rows = await listCourses();
  return { data: rows, meta: { disclaimer: config.disclaimer } };
}

export async function adminCreateCourseService(
  adminId: string,
  input: { code: string; title: string; theoryCredits: number; labCredits: number }
) {
  try {
    const created = await createCourse(adminId, input);
    return { data: created, meta: { disclaimer: config.disclaimer } };
  } catch (err: unknown) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw conflict(`Course ${input.code} already exists in the department catalog.`);
    }
    throw err;
  }
}

export async function adminUpdateCourseService(
  adminId: string,
  courseId: string,
  input: { title?: string; theoryCredits?: number; labCredits?: number }
) {
  const updated = await updateCourse(adminId, courseId, input);
  if (!updated) throw notFound('Course not found.');
  return { data: updated, meta: { disclaimer: config.disclaimer } };
}

export async function adminListOfferingsService() {
  const rows = await listOfferingsWithCourses();
  return { data: rows, meta: { disclaimer: config.disclaimer } };
}

export async function adminUpsertOfferingService(
  adminId: string,
  input: { courseId: string; seasons: Season[]; verified: boolean; source?: string | null }
) {
  const updated = await upsertCourseOffering(adminId, input);
  return { data: updated, meta: { disclaimer: config.disclaimer } };
}

export async function adminListPoliciesService() {
  const rows = await listPolicySets();
  return { data: rows, meta: { disclaimer: config.disclaimer } };
}

export async function adminCreatePolicyService(
  adminId: string,
  input: {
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
  const created = await createPolicySetVersion(adminId, input);
  return { data: created, meta: { disclaimer: config.disclaimer } };
}

export async function adminListAuditLogsService() {
  const rows = await listAdminAuditLogs();
  return { data: rows, meta: { disclaimer: config.disclaimer } };
}
