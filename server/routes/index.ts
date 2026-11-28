import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  adminCourseSchema,
  adminCourseUpdateSchema,
  adminOfferingUpdateSchema,
  adminPolicyCreateSchema,
  adminSchemePatchSchema,
  changePasswordSchema,
  createAttemptSchema,
  generatePlanSchema,
  loginSchema,
  profileUpdateSchema,
  registerSchema,
  savePlanSchema,
  simulateSchema,
  updateAttemptSchema,
  updatePlanSchema,
} from '../../shared/schemas/index.ts';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { config } from '../config.ts';
import { conflict, notFound, unauthenticated, validationError } from '../errors.ts';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  csrfGuard,
  loginRateLimiter,
  optionalAuth,
  requireAuth,
  requireRole,
  setSessionCookie,
  signSessionToken,
  validateBody,
} from '../middleware/auth.ts';
import {
  listProgramsWithPublishedSchemes,
  loadEngineSchemeById,
} from '../repositories/schemeRepo.ts';
import { ensureSeeded } from '../repositories/seedRepo.ts';
import { deleteUserAccount, getStudentProfile } from '../repositories/studentRepo.ts';
import {
  adminCreateCourseService,
  adminCreatePolicyService,
  adminGetSchemeDetailService,
  adminImportSchemeService,
  adminListAuditLogsService,
  adminListCoursesService,
  adminListOfferingsService,
  adminListPoliciesService,
  adminListSchemesService,
  adminNewSchemeVersionService,
  adminPatchSchemeService,
  adminPublishSchemeService,
  adminUpdateCourseService,
  adminUpsertOfferingService,
  adminValidateSchemeService,
} from '../services/adminService.ts';
import {
  addAttemptService,
  applySimulationService,
  deleteAttemptService,
  deletePlanService,
  generatePlanService,
  getAuditService,
  getEligibilityService,
  getGpaService,
  getPlanByIdService,
  getRecordService,
  listPlansService,
  listSimulationsService,
  runSimulationService,
  savePlanService,
  saveStudentProfileService,
  updateAttemptService,
  updatePlanService,
} from '../services/studentService.ts';

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req as AuthenticatedRequest, res, next).catch(next);
  };
}

export function createApiRouter(): Router {
  const router = Router();

  // Lazily guarantee seed data exists on first API call (no eager top-level startup probe)
  router.use(
    asyncHandler(async (_req, _res, next) => {
      await ensureSeeded();
      next();
    })
  );

  // CSRF header guard on state-changing requests
  router.use(csrfGuard);

  // Health
  router.get('/health', (_req, res) => {
    res.json({ data: { ok: true } });
  });

  // --- AUTH ---
  router.post(
    '/auth/register',
    validateBody(registerSchema),
    asyncHandler(async (req, res) => {
      const { email, password, fullName } = req.body as z.infer<typeof registerSchema>;
      const normalizedEmail = email.toLowerCase();

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (existing.length > 0) {
        throw conflict('An account with this email already exists.');
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

      const [created] = await db
        .insert(users)
        .values({
          id: userId,
          email: normalizedEmail,
          passwordHash,
          fullName,
          role: 'STUDENT',
        })
        .returning();

      const token = signSessionToken(created.id, created.role);
      setSessionCookie(req, res, token);

      res.status(201).json({
        data: {
          user: {
            id: created.id,
            email: created.email,
            fullName: created.fullName,
            role: created.role,
          },
          needsOnboarding: true,
          sessionToken: token,
        },
      });
    })
  );

  router.post(
    '/auth/login',
    loginRateLimiter,
    validateBody(loginSchema),
    asyncHandler(async (req, res) => {
      const { email, password } = req.body as z.infer<typeof loginSchema>;
      const normalizedEmail = email.toLowerCase();

      const found = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (found.length === 0 || !found[0].passwordHash) {
        throw unauthenticated('Invalid email or password');
      }

      const ok = await bcrypt.compare(password, found[0].passwordHash);
      if (!ok) {
        throw unauthenticated('Invalid email or password');
      }

      const user = found[0];
      const token = signSessionToken(user.id, user.role);
      setSessionCookie(req, res, token);

      const profile = user.role === 'STUDENT' ? await getStudentProfile(user.id) : null;

      res.json({
        data: {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
          },
          needsOnboarding: user.role === 'STUDENT' && !profile,
          sessionToken: token,
        },
      });
    })
  );

  // Non-privileged demo student login (for instant preview & testing without hardcoded passwords)
  const demoSchema = z.object({
    student: z.enum(['ayesha', 'bilal']).default('ayesha'),
  });
  router.post(
    '/auth/demo-student',
    validateBody(demoSchema),
    asyncHandler(async (req, res) => {
      const { student } = req.body as z.infer<typeof demoSchema>;
      const targetEmail =
        student === 'bilal'
          ? 'bilal.ahmed@student.pathwise.edu'
          : 'ayesha.khan@student.pathwise.edu';

      const found = await db
        .select()
        .from(users)
        .where(eq(users.email, targetEmail))
        .limit(1);

      if (found.length === 0 || found[0].role !== 'STUDENT') {
        throw notFound('Demo student account not found.');
      }

      const user = found[0];
      const token = signSessionToken(user.id, user.role);
      setSessionCookie(req, res, token);

      res.json({
        data: {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
          },
          needsOnboarding: false,
          sessionToken: token,
        },
      });
    })
  );

  // First-run admin bootstrap status & one-time claim (locks permanently once any admin exists)
  router.get(
    '/auth/admin-bootstrap-status',
    asyncHandler(async (_req, res) => {
      const admins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'ADMIN'))
        .limit(1);

      res.json({
        data: {
          needsBootstrap: admins.length === 0 && !config.adminPassword,
        },
      });
    })
  );

  router.post(
    '/auth/admin-bootstrap',
    validateBody(registerSchema),
    asyncHandler(async (req, res) => {
      if (config.adminPassword) {
        throw conflict('Admin credentials are already configured via server environment.');
      }

      const existingAdmin = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'ADMIN'))
        .limit(1);

      if (existingAdmin.length > 0) {
        throw conflict('An administrator account has already been claimed.');
      }

      const { email, password, fullName } = req.body as z.infer<typeof registerSchema>;
      const normalizedEmail = email.toLowerCase();

      const existingEmail = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (existingEmail.length > 0) {
        throw conflict('An account with this email already exists.');
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const userId = `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

      const [created] = await db
        .insert(users)
        .values({
          id: userId,
          email: normalizedEmail,
          passwordHash,
          fullName,
          role: 'ADMIN',
        })
        .returning();

      const token = signSessionToken(created.id, created.role);
      setSessionCookie(req, res, token);

      res.status(201).json({
        data: {
          user: {
            id: created.id,
            email: created.email,
            fullName: created.fullName,
            role: created.role,
          },
          needsOnboarding: false,
          sessionToken: token,
        },
      });
    })
  );

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ data: { ok: true } });
  });

  async function buildMePayload(user: NonNullable<AuthenticatedRequest['user']>) {
    if (user.role === 'ADMIN') {
      return {
        data: {
          user,
          profile: null,
          needsOnboarding: false,
        },
      };
    }

    const profile = await getStudentProfile(user.id);
    if (!profile) {
      return {
        data: {
          user,
          profile: null,
          needsOnboarding: true,
        },
      };
    }

    const loaded = await loadEngineSchemeById(profile.schemeId);
    return {
      data: {
        user,
        profile: {
          ...profile,
          programCode: loaded?.program.code ?? '',
          programName: loaded?.program.name ?? '',
          schemeCode: loaded?.scheme.code ?? '',
          schemeVersion: loaded?.rawScheme.version ?? 1,
        },
        needsOnboarding: false,
      },
      meta: {
        schemeCode: loaded?.scheme.code,
        policyVersion: loaded?.policy.version,
        disclaimer: config.disclaimer,
      },
    };
  }

  // Silent session check for SPA bootstrap (returns 200 { data: null } when signed out)
  router.get(
    '/auth/session',
    optionalAuth,
    asyncHandler(async (req, res) => {
      if (!req.user) {
        res.json({ data: null });
        return;
      }
      res.json(await buildMePayload(req.user));
    })
  );

  // --- ME & PROFILE ---
  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      res.json(await buildMePayload(req.user!));
    })
  );

  router.put(
    '/me/profile',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(profileUpdateSchema),
    asyncHandler(async (req, res) => {
      const result = await saveStudentProfileService(
        req.user!.id,
        req.user!.fullName,
        req.body as z.infer<typeof profileUpdateSchema>
      );
      res.json(result);
    })
  );

  router.post(
    '/me/password',
    requireAuth,
    validateBody(changePasswordSchema),
    asyncHandler(async (req, res) => {
      const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
      if (rows.length === 0 || !rows[0].passwordHash) {
        throw validationError('Password changes are only available for email/password accounts.');
      }
      const match = await bcrypt.compare(currentPassword, rows[0].passwordHash);
      if (!match) {
        throw validationError('Current password is incorrect.', {
          currentPassword: 'Incorrect password',
        });
      }
      const nextHash = await bcrypt.hash(newPassword, 12);
      await db
        .update(users)
        .set({ passwordHash: nextHash })
        .where(eq(users.id, req.user!.id));
      res.json({ data: { updated: true } });
    })
  );

  router.delete(
    '/me',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      await deleteUserAccount(req.user!.id);
      clearSessionCookie(req, res);
      res.json({ data: { deleted: true } });
    })
  );

  // --- PROGRAMS & SCHEMES (Authenticated or public catalog) ---
  router.get(
    '/programs',
    asyncHandler(async (_req, res) => {
      const list = await listProgramsWithPublishedSchemes();
      res.json({ data: list, meta: { disclaimer: config.disclaimer } });
    })
  );

  router.get(
    '/schemes/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const loaded = await loadEngineSchemeById(String(req.params.id));
      if (!loaded) throw notFound('Scheme not found.');
      if (req.user!.role !== 'ADMIN' && loaded.rawScheme.status !== 'PUBLISHED') {
        throw notFound('Scheme not found.');
      }
      res.json({
        data: {
          scheme: loaded.scheme,
          policy: loaded.policy,
          program: loaded.program,
          status: loaded.rawScheme.status,
        },
        meta: {
          schemeCode: loaded.scheme.code,
          policyVersion: loaded.policy.version ?? 1,
          disclaimer: config.disclaimer,
        },
      });
    })
  );

  // --- STUDENT ROUTES (Strictly STUDENT role + req.user.id only) ---
  router.get(
    '/record',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await getRecordService(req.user!.id));
    })
  );

  router.post(
    '/record/attempts',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(createAttemptSchema),
    asyncHandler(async (req, res) => {
      const result = await addAttemptService(
        req.user!.id,
        req.body as z.infer<typeof createAttemptSchema>
      );
      res.status(201).json(result);
    })
  );

  router.patch(
    '/record/attempts/:id',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(updateAttemptSchema),
    asyncHandler(async (req, res) => {
      const result = await updateAttemptService(
        req.user!.id,
        String(req.params.id),
        req.body as z.infer<typeof updateAttemptSchema>
      );
      res.json(result);
    })
  );

  router.delete(
    '/record/attempts/:id',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await deleteAttemptService(req.user!.id, String(req.params.id)));
    })
  );

  router.get(
    '/gpa',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await getGpaService(req.user!.id));
    })
  );

  router.get(
    '/audit',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await getAuditService(req.user!.id));
    })
  );

  router.get(
    '/eligibility',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      const term = typeof req.query.term === 'string' ? req.query.term : undefined;
      res.json(await getEligibilityService(req.user!.id, term));
    })
  );

  router.post(
    '/plans/generate',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(generatePlanSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await generatePlanService(
          req.user!.id,
          req.body as z.infer<typeof generatePlanSchema>
        )
      );
    })
  );

  router.get(
    '/plans',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await listPlansService(req.user!.id));
    })
  );

  router.post(
    '/plans',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(savePlanSchema),
    asyncHandler(async (req, res) => {
      const result = await savePlanService(
        req.user!.id,
        req.body as z.infer<typeof savePlanSchema>
      );
      res.status(201).json(result);
    })
  );

  router.get(
    '/plans/:id',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await getPlanByIdService(req.user!.id, String(req.params.id)));
    })
  );

  router.patch(
    '/plans/:id',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(updatePlanSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await updatePlanService(
          req.user!.id,
          String(req.params.id),
          req.body as z.infer<typeof updatePlanSchema>
        )
      );
    })
  );

  router.delete(
    '/plans/:id',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await deletePlanService(req.user!.id, String(req.params.id)));
    })
  );

  router.post(
    '/simulate',
    requireAuth,
    requireRole('STUDENT'),
    validateBody(simulateSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await runSimulationService(
          req.user!.id,
          req.body as z.infer<typeof simulateSchema>
        )
      );
    })
  );

  router.get(
    '/simulations',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await listSimulationsService(req.user!.id));
    })
  );

  router.post(
    '/simulations/:id/apply',
    requireAuth,
    requireRole('STUDENT'),
    asyncHandler(async (req, res) => {
      res.json(await applySimulationService(req.user!.id, String(req.params.id)));
    })
  );

  // --- ADMIN ROUTES (Strictly ADMIN role; zero access to student records) ---
  router.get(
    '/admin/schemes',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (_req, res) => {
      res.json(await adminListSchemesService());
    })
  );

  router.post(
    '/admin/schemes/import',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      const dryRun = req.query.dryRun === 'true';
      const result = await adminImportSchemeService(req.user!.id, req.body, dryRun);
      res.status(result.data.report.valid ? (dryRun ? 200 : 201) : 422).json(result);
    })
  );

  router.get(
    '/admin/schemes/:id',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      res.json(await adminGetSchemeDetailService(String(req.params.id)));
    })
  );

  router.patch(
    '/admin/schemes/:id',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(adminSchemePatchSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await adminPatchSchemeService(
          req.user!.id,
          String(req.params.id),
          req.body as z.infer<typeof adminSchemePatchSchema>
        )
      );
    })
  );

  router.post(
    '/admin/schemes/:id/validate',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      res.json(await adminValidateSchemeService(String(req.params.id)));
    })
  );

  router.post(
    '/admin/schemes/:id/publish',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      res.json(await adminPublishSchemeService(req.user!.id, String(req.params.id)));
    })
  );

  router.post(
    '/admin/schemes/:id/new-version',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      res.status(201).json(await adminNewSchemeVersionService(req.user!.id, String(req.params.id)));
    })
  );

  router.get(
    '/admin/courses',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (_req, res) => {
      res.json(await adminListCoursesService());
    })
  );

  router.post(
    '/admin/courses',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(adminCourseSchema),
    asyncHandler(async (req, res) => {
      res
        .status(201)
        .json(
          await adminCreateCourseService(
            req.user!.id,
            req.body as z.infer<typeof adminCourseSchema>
          )
        );
    })
  );

  router.patch(
    '/admin/courses/:id',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(adminCourseUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await adminUpdateCourseService(
          req.user!.id,
          String(req.params.id),
          req.body as z.infer<typeof adminCourseUpdateSchema>
        )
      );
    })
  );

  router.get(
    '/admin/offerings',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (_req, res) => {
      res.json(await adminListOfferingsService());
    })
  );

  router.put(
    '/admin/offerings',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(adminOfferingUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await adminUpsertOfferingService(
          req.user!.id,
          req.body as z.infer<typeof adminOfferingUpdateSchema>
        )
      );
    })
  );

  router.get(
    '/admin/policies',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (_req, res) => {
      res.json(await adminListPoliciesService());
    })
  );

  router.post(
    '/admin/policies',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(adminPolicyCreateSchema),
    asyncHandler(async (req, res) => {
      res
        .status(201)
        .json(
          await adminCreatePolicyService(
            req.user!.id,
            req.body as z.infer<typeof adminPolicyCreateSchema>
          )
        );
    })
  );

  router.get(
    '/admin/audit-logs',
    requireAuth,
    requireRole('ADMIN'),
    asyncHandler(async (_req, res) => {
      res.json(await adminListAuditLogsService());
    })
  );

  // 404 inside /api/v1
  router.use((_req, _res, next) => {
    next(notFound('API endpoint not found'));
  });

  return router;
}
