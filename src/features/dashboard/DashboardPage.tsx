import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  GitBranch,
  Plus,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AuditResult, GpaResult, PlanResult } from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  CourseNode,
  EmptyState,
  ErrorBanner,
  ProgressBar,
  RuleChip,
  SkeletonCard,
  StatTile,
  StatusPill,
} from '../../components/ui/index.tsx';
import { api, extractApiError, formatTerm, formatTermKeyLabel } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';

interface PlanResponse extends PlanResult {
  courseMeta: Record<string, { title: string; credits: number; prereqs: string[][] }>;
}

export function DashboardPage() {
  const { me } = useAuth();
  const canLoadStudentData = Boolean(me && me.user.role === 'STUDENT' && !me.needsOnboarding);

  const gpaQuery = useQuery<GpaResult>({
    queryKey: ['gpa'],
    enabled: canLoadStudentData,
    queryFn: async () => {
      const res = await api.get<{ data: GpaResult }>('/gpa');
      if (!res.data?.data) throw new Error('Unable to load GPA summary.');
      return res.data.data;
    },
  });

  const auditQuery = useQuery<AuditResult>({
    queryKey: ['audit'],
    enabled: canLoadStudentData,
    queryFn: async () => {
      const res = await api.get<{ data: AuditResult }>('/audit');
      if (!res.data?.data) throw new Error('Unable to load degree audit.');
      return res.data.data;
    },
  });

  const planQuery = useQuery<PlanResponse>({
    queryKey: ['plan-preview', 'BALANCED'],
    enabled: canLoadStudentData,
    queryFn: async () => {
      const res = await api.post<{ data: PlanResponse }>('/plans/generate', {
        strategy: 'BALANCED',
        includeSummer: false,
      });
      if (!res.data?.data) throw new Error('Unable to generate roadmap preview.');
      return res.data.data;
    },
  });

  const isLoading = gpaQuery.isLoading || auditQuery.isLoading;
  const error = gpaQuery.error || auditQuery.error;

  const gpa = gpaQuery.data;
  const audit = auditQuery.data;
  const plan = planQuery.data;

  const chartData = (gpa?.terms ?? []).map((t) => ({
    name: formatTermKeyLabel(t.termKey),
    SGPA: t.sgpa,
    CGPA: t.cgpa,
  }));

  const nextTerm = plan?.terms?.[0] ?? null;
  const topSuggestions = nextTerm?.courses.slice(0, 5) ?? [];
  const allWarnings = [
    ...(audit?.warnings ?? []),
    ...(gpa?.warnings.map((w) => ({
      code: w.code,
      severity: 'BAD' as const,
      message: w.message,
      rule: w.rule,
      courses: w.courses,
    })) ?? []),
  ];

  const unverifiedRepeatRule = gpa?.rulesUsed.find((r) => !r.verified);

  return (
    <AppShell
      eyebrow="ACADEMICS"
      title="Dashboard"
      actions={
        <div className="flex items-center gap-2">
          <Link to="/simulate">
            <Button variant="secondary" size="sm">
              <GitBranch className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Run What-If</span>
            </Button>
          </Link>
          <Link to="/record">
            <Button size="sm">
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>
                Add<span className="hidden sm:inline"> Course</span>
              </span>
            </Button>
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-6">
          <ErrorBanner
            message={extractApiError(error).message}
            onRetry={() => {
              void gpaQuery.refetch();
              void auditQuery.refetch();
            }}
          />
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <SkeletonCard key={i} rows={1} />
            ))}
          </div>
          <SkeletonCard rows={5} />
        </div>
      ) : (
        <div className="space-y-6">
          {/* 4 Stat Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="CGPA"
              value={gpa && gpa.totalGradedCredits > 0 ? gpa.cgpa.toFixed(2) : '—'}
              tone={
                !gpa || gpa.totalGradedCredits === 0
                  ? 'default'
                  : gpa.cgpa >= 3.0
                    ? 'good'
                    : gpa.cgpa < 2.0
                      ? 'bad'
                      : 'default'
              }
              subtext={
                unverifiedRepeatRule ? (
                  <RuleChip rule={unverifiedRepeatRule} />
                ) : (
                  <span className="tabular-nums">
                    {gpa?.totalGradedCredits ?? 0} graded CH
                  </span>
                )
              }
            />
            <StatTile
              label="PASSED CH"
              value={audit?.creditsPassed ?? 0}
              tone="accent"
              subtext={
                <span className="tabular-nums">
                  {audit?.creditsInProgress ?? 0} CH in progress
                </span>
              }
            />
            <StatTile
              label="REMAINING CH"
              value={audit?.creditsRemaining ?? 0}
              subtext={
                <span className="tabular-nums">
                  of {audit?.creditsRequired ?? 0} CH required
                </span>
              }
            />
            <StatTile
              label="STANDING"
              value={
                gpa?.currentStanding === 'DISMISSAL_RISK'
                  ? 'At Risk'
                  : gpa?.currentStanding === 'PROBATION'
                    ? 'Probation'
                    : 'Good'
              }
              tone={
                gpa?.currentStanding === 'DISMISSAL_RISK'
                  ? 'bad'
                  : gpa?.currentStanding === 'PROBATION'
                    ? 'warn'
                    : 'good'
              }
              subtext={
                plan?.graduationTerm ? (
                  <span>Est. grad: {formatTerm(plan.graduationTerm)}</span>
                ) : (
                  <span>Reg. 2006 cl. 18(b)</span>
                )
              }
            />
          </div>

          {/* Risk alerts */}
          {allWarnings.length > 0 && (
            <Card
              title="Academic Risk Alerts"
              subtitle="Deterministic checks against your Scheme of Studies and UG Regulations"
            >
              <ul className="space-y-3">
                {allWarnings.map((w, idx) => (
                  <li
                    key={`${w.code}-${idx}`}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      w.severity === 'BAD'
                        ? 'bg-[#FEF3F2] border-[#FECDCA]'
                        : 'bg-[#FFFAEB] border-[#FEDF89]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 text-[13px] text-[#101828]">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          w.severity === 'BAD' ? 'text-[#B42318]' : 'text-[#B54708]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{w.message}</span>
                    </div>
                    <div className="shrink-0">
                      <RuleChip rule={w.rule} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Chart + Next Term Suggestions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card
              className="lg:col-span-7"
              title="CGPA & SGPA Trend"
              subtitle="Term-by-term academic progression (4.00 scale)"
              action={
                <RuleChip
                  rule={{ doc: 'UG Regulations 2006', clause: 'cl. 17(b)', verified: true }}
                />
              }
            >
              {chartData.length === 0 ? (
                <EmptyState
                  title="No graded semesters yet"
                  description="Add completed courses in your Academic Record to see SGPA and CGPA trends."
                  action={
                    <Link to="/record">
                      <Button size="sm">Enter academic record</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAECF0" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 12, fill: '#667085' }}
                        axisLine={{ stroke: '#E4E7EC' }}
                      />
                      <YAxis
                        domain={[0, 4]}
                        ticks={[0, 1, 2, 3, 4]}
                        tick={{ fontSize: 12, fill: '#667085' }}
                        axisLine={{ stroke: '#E4E7EC' }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E4E7EC',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <ReferenceLine
                        y={2.0}
                        stroke="#B54708"
                        strokeDasharray="4 4"
                        label={{
                          value: 'Probation 2.00',
                          position: 'insideTopRight',
                          fill: '#B54708',
                          fontSize: 11,
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="CGPA"
                        stroke="#0F766E"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#0F766E' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="SGPA"
                        stroke="#175CD3"
                        strokeWidth={2}
                        strokeDasharray="5 3"
                        dot={{ r: 3.5, fill: '#175CD3' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card
              className="lg:col-span-5"
              title="Next Term Suggestion"
              subtitle={
                nextTerm
                  ? `${formatTerm(nextTerm.term)} · Balanced (${nextTerm.totalCredits} CH)`
                  : 'Balanced roadmap recommendation'
              }
              action={
                <Link to="/planner">
                  <Button variant="ghost" size="sm">
                    <span>Full plan</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </Link>
              }
            >
              {planQuery.isLoading ? (
                <div className="space-y-2.5 animate-pulse">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-14 bg-[#F2F4F7] rounded-xl" />
                  ))}
                </div>
              ) : topSuggestions.length === 0 ? (
                <div className="py-6 text-center text-[13px] text-[#667085]">
                  <CalendarRange className="w-6 h-6 mx-auto mb-2 text-[#98A2B3]" />
                  All required courses are completed or in progress.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {topSuggestions.map((code) => {
                    const meta = plan?.courseMeta?.[code];
                    return (
                      <CourseNode
                        key={code}
                        code={code}
                        title={meta?.title ?? code}
                        credits={meta?.credits ?? 0}
                        status="good"
                        badge={<StatusPill status="ELIGIBLE" />}
                      />
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Category Progress */}
          <Card
            title="Degree Category Progress"
            subtitle="Applicable categories under your Scheme of Studies"
            action={
              <Link to="/audit">
                <Button variant="secondary" size="sm">
                  View Full Audit
                </Button>
              </Link>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
              {(audit?.categories ?? [])
                .filter((cat) => cat.applicable)
                .map((cat) => (
                  <div key={cat.key}>
                    <ProgressBar
                      label={cat.name}
                      current={cat.passedCount}
                      total={cat.requiredCount}
                    />
                    <div className="flex items-center justify-between text-[12px] text-[#667085] mt-1 tabular-nums">
                      <span>
                        {cat.rule === 'CHOOSE_N'
                          ? `Choose ${cat.requiredCount} courses`
                          : 'All required'}
                      </span>
                      <span>
                        {cat.passedCredits} / {cat.requiredCredits} CH
                        {cat.inProgressCount > 0 ? ` (+${cat.inProgressCount} in progress)` : ''}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
