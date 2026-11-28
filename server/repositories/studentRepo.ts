import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  attempts,
  planItems,
  plans,
  simulations,
  studentProfiles,
  users,
} from '../../src/db/schema.ts';
import type {
  AttemptStatus,
  EngineAttempt,
  PlanStrategy,
  Season,
  SimulationAction,
  SimulationResult,
  StudiesTrack,
} from '../../shared/types.ts';

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * Every student repository function takes userId as its required first parameter
 * and scopes all reads, updates, and deletes strictly by userId.
 */
export async function getStudentProfile(userId: string) {
  try {
    const rows = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getStudentProfile:', error);
    throw new Error('Failed to load student profile.', { cause: error });
  }
}

export async function upsertStudentProfile(
  userId: string,
  data: {
    fullName: string;
    schemeId: string;
    intakeSeason: Season;
    intakeYear: number;
    preMedical: boolean;
    studiesTrack: StudiesTrack;
  }
) {
  try {
    const [profile] = await db
      .insert(studentProfiles)
      .values({
        userId,
        fullName: data.fullName,
        schemeId: data.schemeId,
        intakeSeason: data.intakeSeason,
        intakeYear: data.intakeYear,
        preMedical: data.preMedical,
        studiesTrack: data.studiesTrack,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: studentProfiles.userId,
        set: {
          fullName: data.fullName,
          schemeId: data.schemeId,
          intakeSeason: data.intakeSeason,
          intakeYear: data.intakeYear,
          preMedical: data.preMedical,
          studiesTrack: data.studiesTrack,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db.update(users).set({ fullName: data.fullName }).where(eq(users.id, userId));
    return profile;
  } catch (error) {
    console.error('Database query failed in upsertStudentProfile:', error);
    throw new Error('Failed to save student profile.', { cause: error });
  }
}

export async function listAttempts(userId: string): Promise<
  (typeof attempts.$inferSelect)[]
> {
  try {
    return await db
      .select()
      .from(attempts)
      .where(eq(attempts.userId, userId))
      .orderBy(asc(attempts.year), asc(attempts.courseCode));
  } catch (error) {
    console.error('Database query failed in listAttempts:', error);
    throw new Error('Failed to load academic record.', { cause: error });
  }
}

export function toEngineAttempts(rows: (typeof attempts.$inferSelect)[]): EngineAttempt[] {
  return rows.map((r) => ({
    id: r.id,
    courseCode: r.courseCode,
    term: { season: r.season, year: r.year },
    status: r.status,
    grade: r.grade ?? undefined,
  }));
}

export async function getAttemptById(userId: string, attemptId: string) {
  try {
    const rows = await db
      .select()
      .from(attempts)
      .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getAttemptById:', error);
    throw new Error('Failed to load attempt.', { cause: error });
  }
}

export async function createAttempt(
  userId: string,
  data: {
    courseCode: string;
    season: Season;
    year: number;
    status: AttemptStatus;
    grade?: string | null;
  }
) {
  try {
    const [created] = await db
      .insert(attempts)
      .values({
        id: genId('att'),
        userId,
        courseCode: data.courseCode,
        season: data.season,
        year: data.year,
        status: data.status,
        grade: data.grade ?? null,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database query failed in createAttempt:', error);
    throw error;
  }
}

export async function updateAttempt(
  userId: string,
  attemptId: string,
  data: {
    season?: Season;
    year?: number;
    status?: AttemptStatus;
    grade?: string | null;
  }
) {
  try {
    const [updated] = await db
      .update(attempts)
      .set(data)
      .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId)))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database query failed in updateAttempt:', error);
    throw error;
  }
}

export async function deleteAttempt(userId: string, attemptId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(attempts)
      .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId)))
      .returning({ id: attempts.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteAttempt:', error);
    throw new Error('Failed to delete attempt.', { cause: error });
  }
}

export async function listPlans(userId: string) {
  try {
    const userPlans = await db
      .select()
      .from(plans)
      .where(eq(plans.userId, userId))
      .orderBy(desc(plans.createdAt));

    const results = [];
    for (const p of userPlans) {
      const items = await db
        .select()
        .from(planItems)
        .where(eq(planItems.planId, p.id))
        .orderBy(asc(planItems.year), asc(planItems.courseCode));
      results.push({ ...p, items });
    }
    return results;
  } catch (error) {
    console.error('Database query failed in listPlans:', error);
    throw new Error('Failed to load plans.', { cause: error });
  }
}

export async function getPlanById(userId: string, planId: string) {
  try {
    const rows = await db
      .select()
      .from(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .limit(1);
    if (rows.length === 0) return null;
    const items = await db
      .select()
      .from(planItems)
      .where(eq(planItems.planId, planId))
      .orderBy(asc(planItems.year), asc(planItems.courseCode));
    return { ...rows[0], items };
  } catch (error) {
    console.error('Database query failed in getPlanById:', error);
    throw new Error('Failed to load plan.', { cause: error });
  }
}

export async function createPlan(
  userId: string,
  data: {
    schemeId: string;
    policySetId: string;
    name: string;
    strategy: PlanStrategy;
    items: { courseCode: string; season: Season; year: number; locked: boolean }[];
  }
) {
  try {
    return await db.transaction(async (tx) => {
      const planId = genId('pln');
      const [plan] = await tx
        .insert(plans)
        .values({
          id: planId,
          userId,
          schemeId: data.schemeId,
          policySetId: data.policySetId,
          name: data.name,
          strategy: data.strategy,
        })
        .returning();

      const insertedItems =
        data.items.length > 0
          ? await tx
              .insert(planItems)
              .values(
                data.items.map((item) => ({
                  id: genId('pli'),
                  planId,
                  courseCode: item.courseCode,
                  season: item.season,
                  year: item.year,
                  locked: item.locked,
                }))
              )
              .returning()
          : [];

      return { ...plan, items: insertedItems };
    });
  } catch (error) {
    console.error('Database query failed in createPlan:', error);
    throw new Error('Failed to save plan.', { cause: error });
  }
}

export async function updatePlan(
  userId: string,
  planId: string,
  data: {
    name?: string;
    strategy?: PlanStrategy;
    items: { courseCode: string; season: Season; year: number; locked: boolean }[];
  }
) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(plans)
        .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
        .limit(1);
      if (existing.length === 0) return null;

      const [updated] = await tx
        .update(plans)
        .set({
          ...(data.name ? { name: data.name } : {}),
          ...(data.strategy ? { strategy: data.strategy } : {}),
        })
        .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
        .returning();

      await tx.delete(planItems).where(eq(planItems.planId, planId));

      const insertedItems =
        data.items.length > 0
          ? await tx
              .insert(planItems)
              .values(
                data.items.map((item) => ({
                  id: genId('pli'),
                  planId,
                  courseCode: item.courseCode,
                  season: item.season,
                  year: item.year,
                  locked: item.locked,
                }))
              )
              .returning()
          : [];

      return { ...updated, items: insertedItems };
    });
  } catch (error) {
    console.error('Database query failed in updatePlan:', error);
    throw new Error('Failed to update plan.', { cause: error });
  }
}

export async function deletePlan(userId: string, planId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning({ id: plans.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deletePlan:', error);
    throw new Error('Failed to delete plan.', { cause: error });
  }
}

export async function createSimulation(
  userId: string,
  data: {
    schemeId: string;
    policySetId: string;
    actions: SimulationAction[];
    result: SimulationResult;
  }
) {
  try {
    const [created] = await db
      .insert(simulations)
      .values({
        id: genId('sim'),
        userId,
        schemeId: data.schemeId,
        policySetId: data.policySetId,
        actions: data.actions,
        result: data.result,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database query failed in createSimulation:', error);
    throw new Error('Failed to save simulation.', { cause: error });
  }
}

export async function listSimulations(userId: string) {
  try {
    return await db
      .select()
      .from(simulations)
      .where(eq(simulations.userId, userId))
      .orderBy(desc(simulations.createdAt))
      .limit(20);
  } catch (error) {
    console.error('Database query failed in listSimulations:', error);
    throw new Error('Failed to load simulations.', { cause: error });
  }
}

export async function getSimulationById(userId: string, simulationId: string) {
  try {
    const rows = await db
      .select()
      .from(simulations)
      .where(and(eq(simulations.id, simulationId), eq(simulations.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getSimulationById:', error);
    throw new Error('Failed to load simulation.', { cause: error });
  }
}

/**
 * Commits a simulation's actions to the student's real academic record in one atomic transaction.
 */
export async function applySimulationTransaction(
  userId: string,
  simulationId: string,
  defaultTerm: { season: Season; year: number }
) {
  try {
    return await db.transaction(async (tx) => {
      const simRows = await tx
        .select()
        .from(simulations)
        .where(and(eq(simulations.id, simulationId), eq(simulations.userId, userId)))
        .limit(1);
      if (simRows.length === 0) return null;

      const sim = simRows[0];
      const actions = sim.actions as SimulationAction[];
      const userAttempts = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.userId, userId));

      for (const act of actions) {
        const targetTerm = act.term ?? defaultTerm;
        const inProg = userAttempts.find(
          (a) => a.courseCode === act.courseCode && a.status === 'IN_PROGRESS'
        );

        if (act.action === 'FAIL') {
          if (inProg) {
            await tx
              .update(attempts)
              .set({ status: 'FAILED', grade: 'F' })
              .where(and(eq(attempts.id, inProg.id), eq(attempts.userId, userId)));
          } else {
            await tx
              .insert(attempts)
              .values({
                id: genId('att'),
                userId,
                courseCode: act.courseCode,
                season: targetTerm.season,
                year: targetTerm.year,
                status: 'FAILED',
                grade: 'F',
              })
              .onConflictDoUpdate({
                target: [attempts.userId, attempts.courseCode, attempts.season, attempts.year],
                set: { status: 'FAILED', grade: 'F' },
              });
          }
        } else if (act.action === 'WITHDRAW' || act.action === 'DROP') {
          if (inProg) {
            await tx
              .update(attempts)
              .set({ status: 'WITHDRAWN', grade: null })
              .where(and(eq(attempts.id, inProg.id), eq(attempts.userId, userId)));
          } else {
            await tx
              .insert(attempts)
              .values({
                id: genId('att'),
                userId,
                courseCode: act.courseCode,
                season: targetTerm.season,
                year: targetTerm.year,
                status: 'WITHDRAWN',
                grade: null,
              })
              .onConflictDoUpdate({
                target: [attempts.userId, attempts.courseCode, attempts.season, attempts.year],
                set: { status: 'WITHDRAWN', grade: null },
              });
          }
        } else if (act.action === 'POSTPONE' && inProg) {
          await tx
            .delete(attempts)
            .where(and(eq(attempts.id, inProg.id), eq(attempts.userId, userId)));
        }
      }

      const [updatedSim] = await tx
        .update(simulations)
        .set({ appliedAt: new Date() })
        .where(and(eq(simulations.id, simulationId), eq(simulations.userId, userId)))
        .returning();

      return updatedSim;
    });
  } catch (error) {
    console.error('Database query failed in applySimulationTransaction:', error);
    throw new Error('Failed to apply simulation to academic record.', { cause: error });
  }
}

export async function deleteUserAccount(userId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteUserAccount:', error);
    throw new Error('Failed to delete account.', { cause: error });
  }
}
