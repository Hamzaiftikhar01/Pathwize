import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['STUDENT', 'ADMIN']);
export const seasonEnum = pgEnum('season', ['FALL', 'SPRING', 'SUMMER']);
export const versionStatusEnum = pgEnum('version_status', ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const categoryRuleEnum = pgEnum('category_rule', ['ALL', 'CHOOSE_N']);
export const conditionEnum = pgEnum('condition', [
  'NONE',
  'PRE_MEDICAL_ONLY',
  'ETHICS_TRACK_ONLY',
  'ISLAMIC_TRACK_ONLY',
]);
export const reqTypeEnum = pgEnum('req_type', ['PREREQ', 'COREQ']);
export const attemptStatusEnum = pgEnum('attempt_status', [
  'PASSED',
  'FAILED',
  'WITHDRAWN',
  'IN_PROGRESS',
]);
export const repeatPolicyEnum = pgEnum('repeat_policy', ['BEST_GRADE', 'LATEST_GRADE']);
export const studiesTrackEnum = pgEnum('studies_track', ['ISLAMIC_STUDIES', 'ETHICS']);

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull().default(''),
  role: roleEnum('role').notNull().default('STUDENT'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const departments = pgTable('departments', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
});

export const programs = pgTable('programs', {
  id: text('id').primaryKey(),
  departmentId: text('department_id')
    .notNull()
    .references(() => departments.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
});

export const courses = pgTable('courses', {
  id: text('id').primaryKey(),
  departmentId: text('department_id')
    .notNull()
    .references(() => departments.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  theoryCredits: integer('theory_credits').notNull(),
  labCredits: integer('lab_credits').notNull(),
  credits: integer('credits').notNull(),
});

export const policySets = pgTable(
  'policy_sets',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    version: integer('version').notNull(),
    status: versionStatusEnum('status').notNull().default('DRAFT'),
    gradeScale: jsonb('grade_scale').notNull(),
    passGrade: text('pass_grade').notNull(),
    minCreditsPerTerm: integer('min_credits_per_term').notNull(),
    maxCreditsPerTerm: integer('max_credits_per_term').notNull(),
    maxSummerCredits: integer('max_summer_credits'),
    repeatPolicy: repeatPolicyEnum('repeat_policy').notNull(),
    probationBelowCgpa: numeric('probation_below_cgpa', { precision: 3, scale: 2 }).notNull(),
    dismissAfterProbations: integer('dismiss_after_probations').notNull(),
    maxSemesters: integer('max_semesters').notNull(),
    sources: jsonb('sources').notNull(),
    publishedAt: timestamp('published_at'),
  },
  (table) => [uniqueIndex('policy_sets_name_version_idx').on(table.name, table.version)]
);

export const schemes = pgTable(
  'schemes',
  {
    id: text('id').primaryKey(),
    programId: text('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    policySetId: text('policy_set_id')
      .notNull()
      .references(() => policySets.id),
    code: text('code').notNull(),
    version: integer('version').notNull(),
    status: versionStatusEnum('status').notNull().default('DRAFT'),
    intakeSeason: seasonEnum('intake_season').notNull(),
    intakeYear: integer('intake_year').notNull(),
    totalCredits: integer('total_credits').notNull(),
    sourceDoc: text('source_doc').notNull(),
    sourceUrl: text('source_url'),
    lastVerified: timestamp('last_verified').notNull(),
    notes: jsonb('notes').notNull(),
    publishedAt: timestamp('published_at'),
  },
  (table) => [
    uniqueIndex('schemes_code_version_idx').on(table.code, table.version),
    index('schemes_program_status_idx').on(table.programId, table.status),
  ]
);

export const studentProfiles = pgTable('student_profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  fullName: text('full_name').notNull(),
  schemeId: text('scheme_id')
    .notNull()
    .references(() => schemes.id),
  intakeSeason: seasonEnum('intake_season').notNull(),
  intakeYear: integer('intake_year').notNull(),
  preMedical: boolean('pre_medical').notNull().default(false),
  studiesTrack: studiesTrackEnum('studies_track').notNull().default('ISLAMIC_STUDIES'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const categories = pgTable(
  'categories',
  {
    id: text('id').primaryKey(),
    schemeId: text('scheme_id')
      .notNull()
      .references(() => schemes.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    name: text('name').notNull(),
    rule: categoryRuleEnum('rule').notNull(),
    chooseCount: integer('choose_count'),
    condition: conditionEnum('condition').notNull().default('NONE'),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [uniqueIndex('categories_scheme_key_idx').on(table.schemeId, table.key)]
);

export const schemeCourses = pgTable(
  'scheme_courses',
  {
    id: text('id').primaryKey(),
    schemeId: text('scheme_id')
      .notNull()
      .references(() => schemes.id, { onDelete: 'cascade' }),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    recommendedSemester: integer('recommended_semester'),
  },
  (table) => [
    uniqueIndex('scheme_courses_scheme_course_idx').on(table.schemeId, table.courseId),
    index('scheme_courses_category_idx').on(table.categoryId),
  ]
);

export const prereqGroups = pgTable('prereq_groups', {
  id: text('id').primaryKey(),
  schemeCourseId: text('scheme_course_id')
    .notNull()
    .references(() => schemeCourses.id, { onDelete: 'cascade' }),
  type: reqTypeEnum('type').notNull().default('PREREQ'),
});

export const prereqItems = pgTable('prereq_items', {
  id: text('id').primaryKey(),
  groupId: text('group_id')
    .notNull()
    .references(() => prereqGroups.id, { onDelete: 'cascade' }),
  requiredCourseCode: text('required_course_code').notNull(),
  minGrade: text('min_grade'),
});

export const courseOfferings = pgTable(
  'course_offerings',
  {
    id: text('id').primaryKey(),
    departmentId: text('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'cascade' }),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    season: seasonEnum('season').notNull(),
    verified: boolean('verified').notNull().default(false),
    source: text('source'),
  },
  (table) => [uniqueIndex('course_offerings_course_season_idx').on(table.courseId, table.season)]
);

export const attempts = pgTable(
  'attempts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseCode: text('course_code').notNull(),
    season: seasonEnum('season').notNull(),
    year: integer('year').notNull(),
    status: attemptStatusEnum('status').notNull(),
    grade: text('grade'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('attempts_user_course_term_idx').on(
      table.userId,
      table.courseCode,
      table.season,
      table.year
    ),
    index('attempts_user_idx').on(table.userId),
  ]
);

export const plans = pgTable(
  'plans',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    schemeId: text('scheme_id').notNull(),
    policySetId: text('policy_set_id').notNull(),
    name: text('name').notNull(),
    strategy: text('strategy').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('plans_user_idx').on(table.userId)]
);

export const planItems = pgTable(
  'plan_items',
  {
    id: text('id').primaryKey(),
    planId: text('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    courseCode: text('course_code').notNull(),
    season: seasonEnum('season').notNull(),
    year: integer('year').notNull(),
    locked: boolean('locked').notNull().default(false),
  },
  (table) => [uniqueIndex('plan_items_plan_course_idx').on(table.planId, table.courseCode)]
);

export const simulations = pgTable(
  'simulations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    schemeId: text('scheme_id').notNull(),
    policySetId: text('policy_set_id').notNull(),
    actions: jsonb('actions').notNull(),
    result: jsonb('result').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    appliedAt: timestamp('applied_at'),
  },
  (table) => [index('simulations_user_idx').on(table.userId)]
);

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: text('id').primaryKey(),
  adminId: text('admin_id').notNull(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  diff: jsonb('diff').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(studentProfiles, {
    fields: [users.id],
    references: [studentProfiles.userId],
  }),
  attempts: many(attempts),
  plans: many(plans),
  simulations: many(simulations),
}));

export const studentProfilesRelations = relations(studentProfiles, ({ one }) => ({
  user: one(users, {
    fields: [studentProfiles.userId],
    references: [users.id],
  }),
  scheme: one(schemes, {
    fields: [studentProfiles.schemeId],
    references: [schemes.id],
  }),
}));

export const departmentsRelations = relations(departments, ({ many }) => ({
  programs: many(programs),
  courses: many(courses),
  offerings: many(courseOfferings),
}));

export const programsRelations = relations(programs, ({ one, many }) => ({
  department: one(departments, {
    fields: [programs.departmentId],
    references: [departments.id],
  }),
  schemes: many(schemes),
}));

export const schemesRelations = relations(schemes, ({ one, many }) => ({
  program: one(programs, {
    fields: [schemes.programId],
    references: [programs.id],
  }),
  policySet: one(policySets, {
    fields: [schemes.policySetId],
    references: [policySets.id],
  }),
  categories: many(categories),
  courses: many(schemeCourses),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  scheme: one(schemes, {
    fields: [categories.schemeId],
    references: [schemes.id],
  }),
  courses: many(schemeCourses),
}));

export const schemeCoursesRelations = relations(schemeCourses, ({ one, many }) => ({
  scheme: one(schemes, {
    fields: [schemeCourses.schemeId],
    references: [schemes.id],
  }),
  course: one(courses, {
    fields: [schemeCourses.courseId],
    references: [courses.id],
  }),
  category: one(categories, {
    fields: [schemeCourses.categoryId],
    references: [categories.id],
  }),
  prereqGroups: many(prereqGroups),
}));

export const prereqGroupsRelations = relations(prereqGroups, ({ one, many }) => ({
  schemeCourse: one(schemeCourses, {
    fields: [prereqGroups.schemeCourseId],
    references: [schemeCourses.id],
  }),
  items: many(prereqItems),
}));

export const prereqItemsRelations = relations(prereqItems, ({ one }) => ({
  group: one(prereqGroups, {
    fields: [prereqItems.groupId],
    references: [prereqGroups.id],
  }),
}));

export const plansRelations = relations(plans, ({ one, many }) => ({
  user: one(users, {
    fields: [plans.userId],
    references: [users.id],
  }),
  items: many(planItems),
}));

export const planItemsRelations = relations(planItems, ({ one }) => ({
  plan: one(plans, {
    fields: [planItems.planId],
    references: [plans.id],
  }),
}));
