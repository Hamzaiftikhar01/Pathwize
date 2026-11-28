import {
  buildPlan,
  checkEligibility,
  compareTerms,
  computeGpa,
  formatTermKey,
  parseTermKey,
  runAudit,
  simulate,
  validatePlan,
} from '../../engine/index.ts';
import type {
  ApiMeta,
  AttemptStatus,
  EngineAttempt,
  PlanStrategy,
  Season,
  SimulationAction,
  StudentContext,
  StudiesTrack,
  Term,
} from '../../shared/types.ts';
import { config } from '../config.ts';
import { conflict, notFound, validationError } from '../errors.ts';
import {
  loadDepartmentOfferings,
  loadEngineSchemeById,
} from '../repositories/schemeRepo.ts';
import {
  applySimulationTransaction,
  createAttempt,
  createPlan,
  createSimulation,
  deleteAttempt,
  deletePlan,
  getAttemptById,
  getPlanById,
  getSimulationById,
  getStudentProfile,
  listAttempts,
  listPlans,
  listSimulations,
  toEngineAttempts,
  updateAttempt,
  updatePlan,
  upsertStudentProfile,
} from '../repositories/studentRepo.ts';

function deriveCurrentTerm(intake: Term, attempts: readonly EngineAttempt[]): Term {
  const inProgressTerms = attempts
    .filter((a) => a.status === 'IN_PROGRESS')
    .map((a) => a.term)
    .sort(compareTerms);
  if (inProgressTerms.length > 0) {
    return inProgressTerms[inProgressTerms.length - 1];
  }
  const allTerms = attempts.map((a) => a.term).sort(compareTerms);
  if (allTerms.length > 0) {
    return allTerms[allTerms.length - 1];
  }
  // Fresh student with no attempts yet: treat term right before intake as current
  return intake.season === 'FALL'
    ? { season: 'SUMMER', year: intake.year }
    : { season: 'FALL', year: intake.year - 1 };
}

async function loadStudentWorkspace(userId: string) {
  const profile = await getStudentProfile(userId);
  if (!profile) {
    throw validationError('Complete onboarding before accessing academic views.');
  }

  const loaded = await loadEngineSchemeById(profile.schemeId);
  if (!loaded) {
    throw notFound('Assigned degree scheme not found.');
  }

  const attemptRows = await listAttempts(userId);
  const engineAttempts = toEngineAttempts(attemptRows);
  const intake: Term = { season: profile.intakeSeason, year: profile.intakeYear };
  const currentTerm = deriveCurrentTerm(intake, engineAttempts);

  const context: StudentContext = {
    intake,
    currentTerm,
    preMedical: profile.preMedical,
    studiesTrack: profile.studiesTrack,
  };

  const meta: ApiMeta = {
    schemeCode: loaded.scheme.code,
    policyVersion: loaded.policy.version ?? 1,
    disclaimer: config.disclaimer,
  };

  return {
    profile,
    scheme: loaded.scheme,
    policy: loaded.policy,
    rawScheme: loaded.rawScheme,
    program: loaded.program,
    attemptRows,
    engineAttempts,
    context,
    meta,
  };
}

export async function saveStudentProfileService(
  userId: string,
  fallbackFullName: string,
  input: {
    fullName?: string;
    schemeId: string;
    intakeSeason: Season;
    intakeYear: number;
    preMedical: boolean;
    studiesTrack: StudiesTrack;
  }
) {
  const loaded = await loadEngineSchemeById(input.schemeId);
  if (!loaded) {
    throw validationError('Selected scheme does not exist.', { schemeId: 'Invalid scheme' });
  }
  if (loaded.rawScheme.status !== 'PUBLISHED') {
    throw validationError('Only PUBLISHED intake schemes can be selected.', {
      schemeId: 'Scheme is not published',
    });
  }

  const profile = await upsertStudentProfile(userId, {
    fullName: input.fullName?.trim() || fallbackFullName || 'Student',
    schemeId: input.schemeId,
    intakeSeason: input.intakeSeason,
    intakeYear: input.intakeYear,
    preMedical: input.preMedical,
    studiesTrack: input.studiesTrack,
  });

  return {
    data: {
      ...profile,
      programCode: loaded.program.code,
      programName: loaded.program.name,
      schemeCode: loaded.scheme.code,
    },
    meta: {
      schemeCode: loaded.scheme.code,
      policyVersion: loaded.policy.version ?? 1,
      disclaimer: config.disclaimer,
    },
  };
}

export async function getRecordService(userId: string) {
  const ws = await loadStudentWorkspace(userId);
  const gpa = computeGpa(ws.engineAttempts, ws.scheme, ws.policy);
  const sgpaByTerm = new Map(gpa.terms.map((t) => [t.termKey, t]));

  // Count attempts per course chronologically so UI displays "Attempt 2" for repeats
  const chronological = [...ws.attemptRows].sort((a, b) =>
    compareTerms({ season: a.season, year: a.year }, { season: b.season, year: b.year })
  );
  const attemptOrdinalById = new Map<string, number>();
  const counterByCourse = new Map<string, number>();
  for (const row of chronological) {
    const nextNum = (counterByCourse.get(row.courseCode) ?? 0) + 1;
    counterByCourse.set(row.courseCode, nextNum);
    attemptOrdinalById.set(row.id, nextNum);
  }

  const termBuckets = new Map<
    string,
    {
      term: Term;
      termKey: string;
      sgpa: number | null;
      cgpa: number | null;
      standing: string | null;
      totalCredits: number;
      attempts: {
        id: string;
        courseCode: string;
        title: string;
        credits: number;
        season: Season;
        year: number;
        status: AttemptStatus;
        grade: string | null;
        attemptNumber: number;
      }[];
    }
  >();

  for (const row of chronological) {
    const term: Term = { season: row.season, year: row.year };
    const key = formatTermKey(term);
    const course = ws.scheme.courses[row.courseCode];
    const credits = course?.credits ?? 0;

    if (!termBuckets.has(key)) {
      const termGpa = sgpaByTerm.get(key);
      termBuckets.set(key, {
        term,
        termKey: key,
        sgpa: termGpa ? termGpa.sgpa : null,
        cgpa: termGpa ? termGpa.cgpa : null,
        standing: termGpa ? termGpa.standing : null,
        totalCredits: 0,
        attempts: [],
      });
    }

    const bucket = termBuckets.get(key)!;
    if (row.status !== 'WITHDRAWN') {
      bucket.totalCredits += credits;
    }
    bucket.attempts.push({
      id: row.id,
      courseCode: row.courseCode,
      title: course?.title ?? row.courseCode,
      credits,
      season: row.season,
      year: row.year,
      status: row.status,
      grade: row.grade,
      attemptNumber: attemptOrdinalById.get(row.id) ?? 1,
    });
  }

  const groupedTerms = Array.from(termBuckets.values()).sort((a, b) =>
    compareTerms(b.term, a.term)
  );

  return {
    data: {
      terms: groupedTerms,
      totalAttempts: ws.attemptRows.length,
      currentTerm: ws.context.currentTerm,
      validGrades: ws.policy.gradeScale.map((g) => g.grade),
    },
    meta: ws.meta,
  };
}

export async function addAttemptService(
  userId: string,
  input: {
    courseCode: string;
    season: Season;
    year: number;
    status: AttemptStatus;
    grade?: string | null;
  }
) {
  const ws = await loadStudentWorkspace(userId);
  const course = ws.scheme.courses[input.courseCode];
  if (!course) {
    throw validationError(`Course ${input.courseCode} does not belong to your scheme (${ws.scheme.code}).`, {
      courseCode: 'Course not found in scheme',
    });
  }

  let normalizedGrade: string | null = null;
  if (input.status === 'PASSED' || input.status === 'FAILED') {
    if (!input.grade) {
      throw validationError('Grade is required for PASSED or FAILED attempts.', {
        grade: 'Grade is required',
      });
    }
    normalizedGrade = input.grade.trim().toUpperCase();
    const validGrades = new Set(ws.policy.gradeScale.map((g) => g.grade.toUpperCase()));
    if (!validGrades.has(normalizedGrade)) {
      throw validationError(`Invalid grade "${normalizedGrade}".`, {
        grade: `Allowed grades: ${Array.from(validGrades).join(', ')}`,
      });
    }
    if (input.status === 'FAILED' && normalizedGrade !== 'F') {
      throw validationError('Failed attempts must have grade F.', { grade: 'Must be F' });
    }
    if (input.status === 'PASSED' && normalizedGrade === 'F') {
      throw validationError('Passed attempts cannot have grade F.', { grade: 'Cannot be F' });
    }
  }

  try {
    const created = await createAttempt(userId, {
      courseCode: input.courseCode,
      season: input.season,
      year: input.year,
      status: input.status,
      grade: normalizedGrade,
    });
    return { data: created, meta: ws.meta };
  } catch (err: unknown) {
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw conflict(
        `An attempt for ${input.courseCode} in ${input.season} ${input.year} already exists.`
      );
    }
    throw err;
  }
}

export async function updateAttemptService(
  userId: string,
  attemptId: string,
  input: {
    season?: Season;
    year?: number;
    status?: AttemptStatus;
    grade?: string | null;
  }
) {
  const ws = await loadStudentWorkspace(userId);
  const existing = await getAttemptById(userId, attemptId);
  if (!existing) {
    throw notFound('Attempt not found.');
  }

  const nextStatus = input.status ?? existing.status;
  let nextGrade = input.grade !== undefined ? input.grade : existing.grade;

  if (nextStatus === 'PASSED' || nextStatus === 'FAILED') {
    if (!nextGrade) {
      throw validationError('Grade is required for PASSED or FAILED attempts.', {
        grade: 'Grade is required',
      });
    }
    nextGrade = nextGrade.trim().toUpperCase();
    const validGrades = new Set(ws.policy.gradeScale.map((g) => g.grade.toUpperCase()));
    if (!validGrades.has(nextGrade)) {
      throw validationError(`Invalid grade "${nextGrade}".`, { grade: 'Invalid grade' });
    }
  } else {
    nextGrade = null;
  }

  const updated = await updateAttempt(userId, attemptId, {
    ...(input.season ? { season: input.season } : {}),
    ...(input.year ? { year: input.year } : {}),
    status: nextStatus,
    grade: nextGrade,
  });

  if (!updated) throw notFound('Attempt not found.');
  return { data: updated, meta: ws.meta };
}

export async function deleteAttemptService(userId: string, attemptId: string) {
  const ws = await loadStudentWorkspace(userId);
  const ok = await deleteAttempt(userId, attemptId);
  if (!ok) throw notFound('Attempt not found.');
  return { data: { deleted: true, id: attemptId }, meta: ws.meta };
}

export async function getGpaService(userId: string) {
  const ws = await loadStudentWorkspace(userId);
  const result = computeGpa(ws.engineAttempts, ws.scheme, ws.policy);
  return { data: result, meta: ws.meta };
}

export async function getAuditService(userId: string) {
  const ws = await loadStudentWorkspace(userId);
  const result = runAudit(ws.scheme, ws.policy, ws.engineAttempts, ws.context);
  return { data: result, meta: ws.meta };
}

export async function getEligibilityService(userId: string, termParam?: string) {
  const ws = await loadStudentWorkspace(userId);
  const offerings = await loadDepartmentOfferings();
  const targetTerm = termParam ? parseTermKey(termParam) : null;

  const passedSet = new Set<string>();
  for (const a of ws.engineAttempts) {
    if (a.status === 'PASSED' || a.status === 'IN_PROGRESS') {
      passedSet.add(a.courseCode);
    }
  }

  const items = Object.values(ws.scheme.courses)
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((course) => {
      const elig = checkEligibility(course, passedSet, ws.scheme, ws.context);
      const reasons = [...elig.reasons];
      let eligible = elig.eligible;

      if (targetTerm) {
        const off = offerings[course.code];
        const seasons = off && off.seasons.length > 0 ? off.seasons : (['FALL', 'SPRING'] as Season[]);
        if (!seasons.includes(targetTerm.season)) {
          eligible = false;
          reasons.push({
            code: 'NOT_OFFERED',
            message: `${course.code} is not offered in ${targetTerm.season}.`,
            rule: { doc: off?.source ?? 'Department Offerings', verified: off?.verified ?? false },
            courses: [course.code],
          });
        }
      }

      return {
        code: course.code,
        title: course.title,
        credits: course.credits,
        eligible,
        reasons,
      };
    });

  return {
    data: {
      term: targetTerm,
      eligible: items.filter((i) => i.eligible),
      ineligible: items.filter((i) => !i.eligible),
    },
    meta: ws.meta,
  };
}

export async function generatePlanService(
  userId: string,
  input: { strategy: Exclude<PlanStrategy, 'MANUAL'>; includeSummer: boolean }
) {
  const ws = await loadStudentWorkspace(userId);
  const offerings = await loadDepartmentOfferings();
  const plan = buildPlan({
    scheme: ws.scheme,
    policy: ws.policy,
    attempts: ws.engineAttempts,
    context: ws.context,
    offerings,
    strategy: input.strategy,
    includeSummer: input.includeSummer,
  });

  return {
    data: {
      ...plan,
      courseMeta: Object.fromEntries(
        Object.values(ws.scheme.courses).map((c) => [
          c.code,
          { title: c.title, credits: c.credits, prereqs: c.prereqs },
        ])
      ),
    },
    meta: ws.meta,
  };
}

export async function listPlansService(userId: string) {
  const ws = await loadStudentWorkspace(userId);
  const userPlans = await listPlans(userId);
  return { data: userPlans, meta: ws.meta };
}

export async function savePlanService(
  userId: string,
  input: {
    name: string;
    strategy: PlanStrategy;
    items: { courseCode: string; season: Season; year: number; locked: boolean }[];
  }
) {
  const ws = await loadStudentWorkspace(userId);
  const offerings = await loadDepartmentOfferings();

  for (const item of input.items) {
    if (!ws.scheme.courses[item.courseCode]) {
      throw validationError(`Unknown course "${item.courseCode}" for scheme ${ws.scheme.code}.`);
    }
  }

  const saved = await createPlan(userId, {
    schemeId: ws.rawScheme.id,
    policySetId: ws.rawScheme.policySetId,
    name: input.name,
    strategy: input.strategy,
    items: input.items,
  });

  // Group items by term and validate
  const grouped = groupPlanItemsByTerm(input.items);
  const violations = validatePlan({
    terms: grouped,
    scheme: ws.scheme,
    policy: ws.policy,
    attempts: ws.engineAttempts,
    context: ws.context,
    offerings,
    strategy: input.strategy,
  });

  return { data: { plan: saved, violations }, meta: ws.meta };
}

export async function getPlanByIdService(userId: string, planId: string) {
  const ws = await loadStudentWorkspace(userId);
  const plan = await getPlanById(userId, planId);
  if (!plan) throw notFound('Plan not found.');
  const offerings = await loadDepartmentOfferings();

  // Use the frozen scheme & policy stored on the plan!
  const frozen = await loadEngineSchemeById(plan.schemeId);
  const scheme = frozen?.scheme ?? ws.scheme;
  const policy = frozen?.policy ?? ws.policy;

  const grouped = groupPlanItemsByTerm(plan.items);
  const violations = validatePlan({
    terms: grouped,
    scheme,
    policy,
    attempts: ws.engineAttempts,
    context: ws.context,
    offerings,
    strategy: plan.strategy as PlanStrategy,
  });

  return {
    data: { plan, violations },
    meta: {
      schemeCode: scheme.code,
      policyVersion: policy.version ?? 1,
      disclaimer: config.disclaimer,
    },
  };
}

export async function updatePlanService(
  userId: string,
  planId: string,
  input: {
    name?: string;
    strategy?: PlanStrategy;
    items: { courseCode: string; season: Season; year: number; locked: boolean }[];
  }
) {
  const ws = await loadStudentWorkspace(userId);
  const updated = await updatePlan(userId, planId, input);
  if (!updated) throw notFound('Plan not found.');

  const offerings = await loadDepartmentOfferings();
  const frozen = await loadEngineSchemeById(updated.schemeId);
  const scheme = frozen?.scheme ?? ws.scheme;
  const policy = frozen?.policy ?? ws.policy;

  const grouped = groupPlanItemsByTerm(updated.items);
  const violations = validatePlan({
    terms: grouped,
    scheme,
    policy,
    attempts: ws.engineAttempts,
    context: ws.context,
    offerings,
    strategy: updated.strategy as PlanStrategy,
  });

  return { data: { plan: updated, violations }, meta: ws.meta };
}

export async function deletePlanService(userId: string, planId: string) {
  const ws = await loadStudentWorkspace(userId);
  const ok = await deletePlan(userId, planId);
  if (!ok) throw notFound('Plan not found.');
  return { data: { deleted: true, id: planId }, meta: ws.meta };
}

export async function runSimulationService(
  userId: string,
  input: {
    actions: SimulationAction[];
    strategy: Exclude<PlanStrategy, 'MANUAL'>;
    includeSummer: boolean;
  }
) {
  const ws = await loadStudentWorkspace(userId);
  const offerings = await loadDepartmentOfferings();

  for (const act of input.actions) {
    if (!ws.scheme.courses[act.courseCode]) {
      throw validationError(`Course "${act.courseCode}" is not in scheme ${ws.scheme.code}.`);
    }
  }

  const engineResult = simulate(
    {
      scheme: ws.scheme,
      policy: ws.policy,
      attempts: ws.engineAttempts,
      context: ws.context,
      offerings,
    },
    input.actions,
    input.strategy,
    input.includeSummer
  );

  // Persist Simulation row ONLY — NEVER writes Attempt!
  const saved = await createSimulation(userId, {
    schemeId: ws.rawScheme.id,
    policySetId: ws.rawScheme.policySetId,
    actions: input.actions,
    result: engineResult,
  });

  return {
    data: {
      ...engineResult,
      simulationId: saved.id,
    },
    meta: ws.meta,
  };
}

export async function listSimulationsService(userId: string) {
  const ws = await loadStudentWorkspace(userId);
  const rows = await listSimulations(userId);
  return { data: rows, meta: ws.meta };
}

export async function applySimulationService(userId: string, simulationId: string) {
  const ws = await loadStudentWorkspace(userId);
  const existing = await getSimulationById(userId, simulationId);
  if (!existing) throw notFound('Simulation not found.');
  if (existing.appliedAt) {
    throw conflict('This simulation has already been applied to your record.');
  }

  const applied = await applySimulationTransaction(
    userId,
    simulationId,
    ws.context.currentTerm
  );
  if (!applied) throw notFound('Simulation not found.');

  return {
    data: {
      simulationId: applied.id,
      appliedAt: applied.appliedAt,
    },
    meta: ws.meta,
  };
}

function groupPlanItemsByTerm(
  items: { courseCode: string; season: Season; year: number }[]
): { term: Term; courses: string[] }[] {
  const map = new Map<string, { term: Term; courses: string[] }>();
  for (const item of items) {
    const term: Term = { season: item.season, year: item.year };
    const key = formatTermKey(term);
    if (!map.has(key)) map.set(key, { term, courses: [] });
    map.get(key)!.courses.push(item.courseCode);
  }
  return Array.from(map.values()).sort((a, b) => compareTerms(a.term, b.term));
}
