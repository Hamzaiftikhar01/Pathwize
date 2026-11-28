import { z } from 'zod';

export const seasonSchema = z.enum(['FALL', 'SPRING', 'SUMMER']);
export const attemptStatusSchema = z.enum(['PASSED', 'FAILED', 'WITHDRAWN', 'IN_PROGRESS']);
export const studiesTrackSchema = z.enum(['ISLAMIC_STUDIES', 'ETHICS']);
export const planStrategySchema = z.enum(['FASTEST', 'BALANCED', 'LOWEST_RISK']);
export const simulationActionTypeSchema = z.enum(['FAIL', 'DROP', 'WITHDRAW', 'POSTPONE']);
export const conditionSchema = z.enum([
  'NONE',
  'PRE_MEDICAL_ONLY',
  'ETHICS_TRACK_ONLY',
  'ISLAMIC_TRACK_ONLY',
]);

export const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  schemeId: z.string().min(1, 'Select an intake scheme'),
  intakeSeason: seasonSchema,
  intakeYear: z.number().int().min(2015).max(2035),
  preMedical: z.boolean(),
  studiesTrack: studiesTrackSchema,
});

export const createAttemptSchema = z
  .object({
    courseCode: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
    season: seasonSchema,
    year: z.number().int().min(2015).max(2035),
    status: attemptStatusSchema,
    grade: z.string().trim().max(4).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if ((val.status === 'PASSED' || val.status === 'FAILED') && !val.grade) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['grade'],
        message: 'Grade is required for passed or failed attempts',
      });
    }
  });

export const updateAttemptSchema = z.object({
  season: seasonSchema.optional(),
  year: z.number().int().min(2015).max(2035).optional(),
  status: attemptStatusSchema.optional(),
  grade: z.string().trim().max(4).optional().nullable(),
});

export const generatePlanSchema = z.object({
  strategy: planStrategySchema.default('BALANCED'),
  includeSummer: z.boolean().default(false),
});

export const savePlanSchema = z.object({
  name: z.string().trim().min(1, 'Plan name is required').max(100),
  strategy: z.enum(['FASTEST', 'BALANCED', 'LOWEST_RISK', 'MANUAL']),
  items: z.array(
    z.object({
      courseCode: z.string().trim().min(2).max(20),
      season: seasonSchema,
      year: z.number().int().min(2015).max(2040),
      locked: z.boolean().default(false),
    })
  ),
});

export const updatePlanSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  strategy: z.enum(['FASTEST', 'BALANCED', 'LOWEST_RISK', 'MANUAL']).optional(),
  items: z.array(
    z.object({
      courseCode: z.string().trim().min(2).max(20),
      season: seasonSchema,
      year: z.number().int().min(2015).max(2040),
      locked: z.boolean().default(false),
    })
  ),
});

export const simulateSchema = z.object({
  actions: z
    .array(
      z.object({
        courseCode: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
        action: simulationActionTypeSchema,
        term: z
          .object({
            season: seasonSchema,
            year: z.number().int().min(2015).max(2040),
          })
          .optional(),
      })
    )
    .min(1, 'Select at least one course action'),
  strategy: planStrategySchema.default('BALANCED'),
  includeSummer: z.boolean().default(false),
});

export const schemeJsonSchema = z.object({
  program: z.string().trim().min(2).max(20),
  scheme: z.string().trim().min(2).max(40),
  intake: z.object({
    season: seasonSchema,
    year: z.number().int().min(2015).max(2035),
  }),
  campus: z.string().trim().optional(),
  source: z.object({
    document: z.string().trim().min(2),
    url: z.string().url().optional().or(z.literal('')),
    captured: z.string().optional(),
    lastVerified: z.string().min(4),
  }),
  summaryTable: z
    .object({
      total: z.number().int().positive(),
    })
    .optional(),
  notes: z.array(z.string()).optional().default([]),
  categories: z
    .array(
      z.object({
        key: z.string().trim().min(1),
        name: z.string().trim().min(1),
        rule: z.enum(['ALL', 'CHOOSE_N']),
        choose: z.number().int().positive().nullable(),
        condition: conditionSchema.optional().default('NONE'),
        courses: z.array(z.string().trim().min(1)),
      })
    )
    .min(1),
  courses: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(20),
        title: z.string().trim().min(2),
        theory: z.number().int().min(0).max(12),
        lab: z.number().int().min(0).max(12),
        credits: z.number().int().min(0).max(12),
        prereqs: z.array(z.array(z.string().trim().min(1))).default([]),
        coreqs: z.array(z.array(z.string().trim().min(1))).optional().default([]),
        recommendedSemester: z.number().int().min(1).max(12).nullable().optional().default(null),
      })
    )
    .min(1),
});

export const adminCourseSchema = z.object({
  code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
  title: z.string().trim().min(2).max(160),
  theoryCredits: z.number().int().min(0).max(12),
  labCredits: z.number().int().min(0).max(12),
});

export const adminCourseUpdateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  theoryCredits: z.number().int().min(0).max(12).optional(),
  labCredits: z.number().int().min(0).max(12).optional(),
});

export const adminOfferingUpdateSchema = z.object({
  courseId: z.string().min(1),
  seasons: z.array(seasonSchema),
  verified: z.boolean(),
  source: z.string().trim().max(240).optional().nullable(),
});

export const adminPolicyCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  passGrade: z.string().trim().min(1).max(4),
  minCreditsPerTerm: z.number().int().min(1).max(24),
  maxCreditsPerTerm: z.number().int().min(1).max(30),
  maxSummerCredits: z.number().int().min(0).max(18).nullable(),
  repeatPolicy: z.enum(['BEST_GRADE', 'LATEST_GRADE']),
  probationBelowCgpa: z.number().min(0).max(4),
  dismissAfterProbations: z.number().int().min(1).max(6),
  maxSemesters: z.number().int().min(4).max(20),
  gradeScale: z
    .array(
      z.object({
        grade: z.string().min(1).max(4),
        min: z.number().min(0).max(100),
        points: z.number().min(0).max(4),
      })
    )
    .min(2),
  sources: z.record(
    z.string(),
    z.object({
      doc: z.string(),
      clause: z.string().optional(),
      url: z.string().optional(),
      lastVerified: z.string().optional(),
      verified: z.boolean(),
    })
  ),
  publish: z.boolean().optional().default(false),
});

export const adminSchemePatchSchema = z.object({
  notes: z.array(z.string()).optional(),
  sourceDoc: z.string().trim().min(2).optional(),
  sourceUrl: z.string().optional().nullable(),
  categories: z
    .array(
      z.object({
        key: z.string().min(1),
        name: z.string().min(1),
        rule: z.enum(['ALL', 'CHOOSE_N']),
        chooseCount: z.number().int().positive().nullable(),
        condition: conditionSchema,
        sortOrder: z.number().int().min(0),
      })
    )
    .optional(),
  coursePrereqs: z
    .array(
      z.object({
        courseCode: z.string().min(2),
        categoryKey: z.string().min(1).optional(),
        recommendedSemester: z.number().int().min(1).max(12).nullable().optional(),
        prereqs: z.array(z.array(z.string().min(2))),
        coreqs: z.array(z.array(z.string().min(2))).optional(),
      })
    )
    .optional(),
});
