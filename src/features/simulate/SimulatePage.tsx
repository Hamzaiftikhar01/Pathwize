import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  AuditResult,
  PlanStrategy,
  SimulationActionType,
  SimulationResult,
} from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  CourseNode,
  EmptyState,
  ErrorBanner,
  Modal,
  RuleChip,
  SkeletonCard,
  StatusPill,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError, formatTerm } from '../../lib/api.ts';

const ACTIONS: { key: SimulationActionType; label: string; description: string }[] = [
  { key: 'FAIL', label: 'Fail (F)', description: 'Records grade F (0.00) and requires retake' },
  { key: 'WITHDRAW', label: 'Withdraw (W)', description: 'No GPA penalty; course remains unpassed' },
  { key: 'DROP', label: 'Drop', description: 'Drops course before deadline; no GPA effect' },
  { key: 'POSTPONE', label: 'Postpone', description: 'Skips course in the upcoming term only' },
];

export function SimulatePage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const initialCourse = searchParams.get('course')?.toUpperCase() ?? '';
  const [search, setSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>(initialCourse);
  const [action, setAction] = useState<SimulationActionType>('FAIL');
  const [strategy, setStrategy] = useState<Exclude<PlanStrategy, 'MANUAL'>>('BALANCED');
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const auditQuery = useQuery<AuditResult>({
    queryKey: ['audit'],
    queryFn: async () => {
      const res = await api.get<{ data: AuditResult }>('/audit');
      return res.data.data;
    },
  });

  const candidateCourses = useMemo(() => {
    const all = Object.values(auditQuery.data?.courses ?? {}).filter(
      (c) =>
        c.status === 'IN_PROGRESS' ||
        c.status === 'ELIGIBLE' ||
        c.status === 'BLOCKED'
    );
    // Prioritize IN_PROGRESS courses at top, then chainHeight desc, then code
    all.sort((a, b) => {
      const aProg = a.status === 'IN_PROGRESS' ? 0 : 1;
      const bProg = b.status === 'IN_PROGRESS' ? 0 : 1;
      if (aProg !== bProg) return aProg - bProg;
      if (b.chainHeight !== a.chainHeight) return b.chainHeight - a.chainHeight;
      return a.code.localeCompare(b.code);
    });

    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (c) => c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)
    );
  }, [auditQuery.data, search]);

  const effectiveSelected =
    selectedCode || (candidateCourses.length > 0 ? candidateCourses[0].code : '');

  const simMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ data: SimulationResult }>('/simulate', {
        actions: [{ courseCode: effectiveSelected, action }],
        strategy,
        includeSummer: false,
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      setResult(data);
    },
    onError: (err) => {
      pushToast(extractApiError(err).message, 'error');
    },
  });

  const applyMutation = useMutation({
    mutationFn: async () => {
      if (!result?.simulationId) return;
      await api.post(`/simulations/${result.simulationId}/apply`);
    },
    onSuccess: () => {
      setConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['record'] });
      void queryClient.invalidateQueries({ queryKey: ['gpa'] });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
      void queryClient.invalidateQueries({ queryKey: ['plan-preview'] });
      pushToast('Scenario applied to your academic record.');
      setResult(null);
    },
    onError: (err) => {
      pushToast(extractApiError(err).message, 'error');
    },
  });

  return (
    <AppShell eyebrow="CONSEQUENCE ENGINE" title="What-If Simulator">
      <div className="mb-5 p-3.5 rounded-xl bg-[#EFF8FF] border border-[#B2DDFF] text-[13px] text-[#175CD3] flex items-center gap-2.5">
        <GitBranch className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>
          Simulations run on an isolated copy of your record. Your saved grades and attempts never
          change unless you explicitly click <strong>Apply to my record</strong>.
        </span>
      </div>

      {auditQuery.error && (
        <div className="mb-6">
          <ErrorBanner message={extractApiError(auditQuery.error).message} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Course Picker & Action Controls */}
        <Card
          className="lg:col-span-5"
          title="1. Choose Course & Scenario"
          subtitle="Pick any in-progress or remaining course to model its blast radius"
        >
          <div className="space-y-5">
            <div>
              <label htmlFor="sim-search" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Select course
              </label>
              <div className="relative mb-2">
                <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="sim-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by code (e.g. CSC241) or title"
                  className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#D0D5DD] text-[13px]"
                />
              </div>

              <div className="max-h-[240px] overflow-y-auto border border-[#E4E7EC] rounded-xl divide-y divide-[#E4E7EC]">
                {candidateCourses.length === 0 ? (
                  <div className="p-4 text-[13px] text-[#667085] text-center">
                    No matching courses found.
                  </div>
                ) : (
                  candidateCourses.map((c) => {
                    const isSelected = effectiveSelected === c.code;
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => setSelectedCode(c.code)}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#E6F4F1]' : 'bg-white hover:bg-[#F9FAFB]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[13px] font-semibold text-[#101828]">
                            {c.code}{' '}
                            <span className="font-normal text-[#667085]">· {c.credits} CH</span>
                          </div>
                          <div className="text-[12px] text-[#475467] truncate">{c.title}</div>
                        </div>
                        <StatusPill status={c.status} />
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <div className="text-[13px] font-medium text-[#344054] mb-2">Action</div>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Simulation action">
                {ACTIONS.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    role="radio"
                    aria-checked={action === a.key}
                    onClick={() => setAction(a.key)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      action === a.key
                        ? 'border-[#0F766E] bg-[#E6F4F1]/60'
                        : 'border-[#E4E7EC] hover:border-[#98A2B3]'
                    }`}
                  >
                    <div className="text-[13px] font-semibold text-[#101828]">{a.label}</div>
                    <div className="text-[11px] text-[#667085] mt-0.5 leading-snug">
                      {a.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="sim-strategy" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Comparison roadmap strategy
              </label>
              <select
                id="sim-strategy"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as Exclude<PlanStrategy, 'MANUAL'>)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[13px] bg-white"
              >
                <option value="BALANCED">Balanced (18 CH cap)</option>
                <option value="FASTEST">Fastest (21 CH cap)</option>
                <option value="LOWEST_RISK">Lowest Risk (15 CH cap)</option>
              </select>
            </div>

            <Button
              className="w-full"
              disabled={!effectiveSelected || simMutation.isPending}
              onClick={() => simMutation.mutate()}
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>
                {simMutation.isPending
                  ? 'Running simulation...'
                  : `Simulate ${action} ${effectiveSelected || ''}`}
              </span>
            </Button>
          </div>
        </Card>

        {/* Right: Blast Radius & Consequence Output */}
        <div className="lg:col-span-7 space-y-4">
          {simMutation.isPending ? (
            <SkeletonCard rows={6} />
          ) : !result ? (
            <EmptyState
              title="Run a what-if scenario"
              description="Select a course such as CSC241 on the left and click Simulate to inspect blocked downstream courses, graduation delay, and CGPA impact."
            />
          ) : (
            <>
              <Card
                title={`Impact of ${result.actions[0]?.action} ${result.actions[0]?.courseCode}`}
                subtitle={`Compared against your ${result.strategy.toLowerCase()} baseline roadmap`}
                action={
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full font-mono text-[13px] font-bold ${
                      result.delaySemesters > 0
                        ? 'bg-[#FEF3F2] text-[#B42318] border border-[#FECDCA]'
                        : 'bg-[#ECFDF3] text-[#067647] border border-[#ABEFC6]'
                    }`}
                  >
                    {result.delaySemesters > 0
                      ? `+${result.delaySemesters} semester${result.delaySemesters > 1 ? 's' : ''}`
                      : 'No graduation delay'}
                  </span>
                }
              >
                {/* Key comparison tiles */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]">
                    <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                      GRADUATION
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold text-[#101828]">
                      <span>{formatTerm(result.baseline.graduation)}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#667085]" />
                      <span
                        className={
                          result.delaySemesters > 0 ? 'text-[#B42318]' : 'text-[#067647]'
                        }
                      >
                        {formatTerm(result.scenario.graduation)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]">
                    <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                      CGPA IMPACT
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-[15px] font-bold text-[#101828]">
                        {result.gpa.before.toFixed(2)} → {result.gpa.after.toFixed(2)}
                      </span>
                      <span
                        className={`text-[12px] font-semibold ${
                          result.gpa.delta < 0 ? 'text-[#B42318]' : 'text-[#067647]'
                        }`}
                      >
                        ({result.gpa.delta >= 0 ? '+' : ''}
                        {result.gpa.delta.toFixed(2)})
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]">
                    <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                      EARLIEST RETAKE
                    </div>
                    <div className="mt-1.5 text-[15px] font-semibold text-[#101828]">
                      {formatTerm(result.retakeTerm)}
                    </div>
                  </div>
                </div>

                {/* Blast Radius List */}
                <div className="mb-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                      BLAST RADIUS · BLOCKED DOWNSTREAM COURSES ({result.blocked.length})
                    </h3>
                  </div>

                  {result.blocked.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[13px] text-[#067647] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>No downstream required courses are blocked by this action.</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {result.blocked.map((b) => (
                        <div
                          key={b.code}
                          className="p-3.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2]/40"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[13px] font-bold text-[#101828]">
                                  {b.code}
                                </span>
                                <span className="text-[13px] font-medium text-[#344054]">
                                  {b.title}
                                </span>
                                <span className="font-mono text-[11px] text-[#667085]">
                                  ({b.credits} CH)
                                </span>
                              </div>
                              <p className="text-[13px] text-[#475467] mt-1">
                                {b.reason.message}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              {b.shift > 0 ? (
                                <span className="font-mono text-[12px] font-bold text-[#B42318]">
                                  +{b.shift} term{b.shift > 1 ? 's' : ''}
                                </span>
                              ) : (
                                <span className="font-mono text-[12px] text-[#667085]">
                                  Blocked
                                </span>
                              )}
                              {b.baselineTerm && b.scenarioTerm && (
                                <div className="text-[11px] text-[#667085] mt-0.5">
                                  {formatTerm(b.baselineTerm)} → {formatTerm(b.scenarioTerm)}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="mt-2">
                            <RuleChip rule={b.reason.rule} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Unverified Assumptions */}
                {result.assumptions.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-[#FFFAEB] border border-[#FEDF89] mb-5">
                    <div className="flex items-center gap-2 text-[12px] font-semibold text-[#B54708] mb-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Assumptions ({result.assumptions.length})</span>
                    </div>
                    <p className="text-[12px] text-[#93370D]">
                      {result.assumptions.slice(0, 4).join(' · ')}
                      {result.assumptions.length > 4
                        ? ` (+${result.assumptions.length - 4} more unverified offerings)`
                        : ''}
                    </p>
                  </div>
                )}

                {/* Apply / Discard Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E4E7EC]">
                  <Button variant="secondary" onClick={() => setResult(null)}>
                    <RotateCcw className="w-4 h-4" />
                    <span>Discard</span>
                  </Button>
                  <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                    Apply to my record
                  </Button>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Confirm Apply Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Apply simulation to academic record?"
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#344054]">
            This will write the simulated outcome (
            <strong className="font-mono">
              {result?.actions[0]?.action} {result?.actions[0]?.courseCode}
            </strong>
            ) directly into your saved academic record inside a single database transaction.
          </p>
          <div className="p-3.5 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[13px] text-[#B42318]">
            Your dashboard CGPA, degree audit, and planner will immediately update to reflect this
            change. You can edit or delete the attempt later on the Academic Record page.
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => applyMutation.mutate()}
              disabled={applyMutation.isPending}
            >
              {applyMutation.isPending ? 'Applying...' : 'Confirm & apply'}
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
