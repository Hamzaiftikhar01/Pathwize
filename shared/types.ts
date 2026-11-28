export type Role = 'STUDENT' | 'ADMIN';
export type Season = 'FALL' | 'SPRING' | 'SUMMER';
export type VersionStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type CategoryRule = 'ALL' | 'CHOOSE_N';
export type CourseCondition =
  | 'NONE'
  | 'PRE_MEDICAL_ONLY'
  | 'ETHICS_TRACK_ONLY'
  | 'ISLAMIC_TRACK_ONLY';
export type AttemptStatus = 'PASSED' | 'FAILED' | 'WITHDRAWN' | 'IN_PROGRESS';
export type RepeatPolicy = 'BEST_GRADE' | 'LATEST_GRADE';
export type StudiesTrack = 'ISLAMIC_STUDIES' | 'ETHICS';
export type PlanStrategy = 'FASTEST' | 'BALANCED' | 'LOWEST_RISK' | 'MANUAL';
export type SimulationActionType = 'FAIL' | 'DROP' | 'WITHDRAW' | 'POSTPONE';

export interface Term {
  season: Season;
  year: number;
}

export interface RuleRef {
  doc: string;
  clause?: string;
  url?: string;
  lastVerified?: string;
  verified: boolean;
}

export type ReasonCode =
  | 'MISSING_PREREQ'
  | 'MISSING_COREQ'
  | 'NOT_OFFERED'
  | 'CREDIT_LIMIT'
  | 'ALREADY_PASSED'
  | 'NOT_APPLICABLE'
  | 'CATEGORY_FULL'
  | 'DEAD_END'
  | 'POSTPONED';

export interface Reason {
  code: ReasonCode;
  message: string;
  rule: RuleRef;
  courses?: string[];
}

export interface GradeScaleEntry {
  grade: string;
  min: number;
  points: number;
}

export interface EngineCourse {
  code: string;
  title: string;
  theoryCredits: number;
  labCredits: number;
  credits: number;
  prereqs: string[][]; // AND of OR-groups
  coreqs: string[][];
  categoryKey: string;
  condition: CourseCondition;
  recommendedSemester: number | null;
}

export interface EngineCategory {
  key: string;
  name: string;
  rule: CategoryRule;
  choose: number | null;
  condition: CourseCondition;
  courses: string[];
}

export interface EngineScheme {
  id?: string;
  code: string;
  programCode?: string;
  version?: number;
  courses: Record<string, EngineCourse>;
  categories: EngineCategory[];
  source: RuleRef;
  totalCredits?: number;
  notes?: string[];
}

export interface EnginePolicy {
  id?: string;
  name?: string;
  version?: number;
  gradeScale: GradeScaleEntry[];
  passGrade: string;
  minCredits: number;
  maxCredits: number;
  maxSummerCredits: number | null;
  repeatPolicy: RepeatPolicy;
  probationBelow: number;
  dismissAfterProbations: number;
  maxSemesters: number;
  refs: Record<string, RuleRef>;
}

export interface EngineAttempt {
  id?: string;
  courseCode: string;
  term: Term;
  status: AttemptStatus;
  grade?: string;
}

export interface StudentContext {
  intake: Term;
  currentTerm: Term;
  preMedical: boolean;
  studiesTrack: StudiesTrack;
}

export type Offerings = Record<
  string,
  {
    seasons: Season[];
    verified: boolean;
    source?: string | null;
  }
>;

export interface TermGpaResult {
  term: Term;
  termKey: string;
  sgpa: number;
  cgpa: number;
  termCredits: number;
  cumulativeCredits: number;
  standing: 'GOOD' | 'PROBATION' | 'DISMISSAL_RISK';
  consecutiveProbations: number;
}

export interface GpaResult {
  terms: TermGpaResult[];
  cgpa: number;
  totalGradedCredits: number;
  passedCredits: number;
  currentStanding: 'GOOD' | 'PROBATION' | 'DISMISSAL_RISK';
  warnings: Reason[];
  rulesUsed: RuleRef[];
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: Reason[];
}

export type AuditCourseStatus =
  | 'COMPLETED'
  | 'IN_PROGRESS'
  | 'ELIGIBLE'
  | 'BLOCKED'
  | 'NOT_APPLICABLE'
  | 'OPTIONAL';

export interface AuditCourseEntry {
  code: string;
  title: string;
  theoryCredits: number;
  labCredits: number;
  credits: number;
  categoryKey: string;
  prereqs: string[][];
  coreqs: string[][];
  recommendedSemester: number | null;
  status: AuditCourseStatus;
  grade?: string;
  attemptsCount: number;
  reasons: Reason[];
  unlocks: string[];
  chainHeight: number;
}

export interface AuditCategoryProgress {
  key: string;
  name: string;
  rule: CategoryRule;
  condition: CourseCondition;
  applicable: boolean;
  passedCount: number;
  inProgressCount: number;
  requiredCount: number;
  passedCredits: number;
  requiredCredits: number;
  complete: boolean;
  courses: AuditCourseEntry[];
}

export interface RiskWarning {
  code: string;
  severity: 'WARN' | 'BAD';
  message: string;
  rule: RuleRef;
  courses?: string[];
}

export interface AuditResult {
  courses: Record<string, AuditCourseEntry>;
  categories: AuditCategoryProgress[];
  creditsPassed: number;
  creditsInProgress: number;
  creditsRequired: number;
  creditsRemaining: number;
  warnings: RiskWarning[];
  rulesUsed: RuleRef[];
}

export interface RequiredSetResult {
  required: string[];
  assumedPicks: Record<string, string[]>;
}

export interface PlannedTerm {
  term: Term;
  termKey: string;
  courses: string[];
  totalCredits: number;
  creditCap: number;
  overLimit: boolean;
}

export interface PlanViolation {
  courseCode: string;
  termKey: string;
  reason: Reason;
}

export interface PlanResult {
  feasible: boolean;
  strategy: Exclude<PlanStrategy, 'MANUAL'>;
  includeSummer: boolean;
  terms: PlannedTerm[];
  graduationTerm: Term | null;
  unplaceable: { courseCode: string; reasons: Reason[] }[];
  assumedPicks: Record<string, string[]>;
  assumptions: string[];
  violations: PlanViolation[];
  rulesUsed: RuleRef[];
}

export interface SimulationAction {
  courseCode: string;
  action: SimulationActionType;
  term?: Term;
}

export interface BlockedCourseImpact {
  code: string;
  title: string;
  credits: number;
  baselineTerm: Term | null;
  scenarioTerm: Term | null;
  shift: number;
  reason: Reason;
  chain: string[];
}

export interface SimulationResult {
  simulationId?: string;
  actions: SimulationAction[];
  strategy: Exclude<PlanStrategy, 'MANUAL'>;
  includeSummer: boolean;
  baseline: {
    graduation: Term | null;
    totalTerms: number;
    feasible: boolean;
  };
  scenario: {
    graduation: Term | null;
    totalTerms: number;
    feasible: boolean;
  };
  delaySemesters: number;
  gpa: {
    before: number;
    after: number;
    delta: number;
    standingBefore: 'GOOD' | 'PROBATION' | 'DISMISSAL_RISK';
    standingAfter: 'GOOD' | 'PROBATION' | 'DISMISSAL_RISK';
  };
  retakeTerm: Term | null;
  blocked: BlockedCourseImpact[];
  assumptions: string[];
  rulesUsed: RuleRef[];
}

export interface SchemeJsonInput {
  program: string;
  scheme: string;
  intake: { season: Season; year: number };
  campus?: string;
  source: {
    document: string;
    url?: string;
    captured?: string;
    lastVerified: string;
  };
  summaryTable?: { total: number };
  notes?: string[];
  categories: {
    key: string;
    name: string;
    rule: CategoryRule;
    choose: number | null;
    condition?: CourseCondition;
    courses: string[];
  }[];
  courses: {
    code: string;
    title: string;
    theory: number;
    lab: number;
    credits: number;
    prereqs: string[][];
    coreqs?: string[][];
    recommendedSemester?: number | null;
  }[];
}

export interface SchemeValidationIssue {
  code: string;
  message: string;
  path?: string[];
}

export interface SchemeValidationReport {
  valid: boolean;
  errors: SchemeValidationIssue[];
  warnings: SchemeValidationIssue[];
  computedMinCredits: number;
  summaryTotalCredits: number | null;
}

export interface ApiMeta {
  schemeCode?: string;
  policyVersion?: number;
  disclaimer: string;
}

export interface ApiSuccess<T> {
  data: T;
  meta?: ApiMeta;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL';

export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
    fields?: Record<string, string>;
  };
}
