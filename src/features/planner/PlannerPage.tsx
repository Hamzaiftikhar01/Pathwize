import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarRange,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  PlannedTerm,
  PlanResult,
  PlanStrategy,
  PlanViolation,
  Season,
} from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  CourseNode,
  EmptyState,
  ErrorBanner,
  Modal,
  ReasonList,
  RuleChip,
  SkeletonCard,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError, formatTerm } from '../../lib/api.ts';

interface GeneratedPlanResponse extends PlanResult {
  courseMeta: Record<string, { title: string; credits: number; prereqs: string[][] }>;
}

interface SavedPlanRecord {
  id: string;
  name: string;
  strategy: PlanStrategy;
  schemeId: string;
  createdAt: string;
  items: { courseCode: string; season: Season; year: number; locked: boolean }[];
}

const STRATEGIES: { key: Exclude<PlanStrategy, 'MANUAL'>; label: string; cap: string }[] = [
  { key: 'FASTEST', label: 'Fastest', cap: '21 CH' },
  { key: 'BALANCED', label: 'Balanced', cap: '18 CH' },
  { key: 'LOWEST_RISK', label: 'Lowest risk', cap: '15 CH' },
];

export function PlannerPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [strategy, setStrategy] = useState<Exclude<PlanStrategy, 'MANUAL'>>('BALANCED');
  const [includeSummer, setIncludeSummer] = useState(false);
  const [editableTerms, setEditableTerms] = useState<PlannedTerm[]>([]);
  const [violations, setViolations] = useState<PlanViolation[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [planName, setPlanName] = useState('Balanced Graduation Plan');

  const genQuery = useQuery<GeneratedPlanResponse>({
    queryKey: ['plan-generate', strategy, includeSummer],
    queryFn: async () => {
      const res = await api.post<{ data: GeneratedPlanResponse }>('/plans/generate', {
        strategy,
        includeSummer,
      });
      return res.data.data;
    },
  });

  const savedPlansQuery = useQuery<SavedPlanRecord[]>({
    queryKey: ['plans-saved'],
    queryFn: async () => {
      const res = await api.get<{ data: SavedPlanRecord[] }>('/plans');
      return res.data.data;
    },
  });

  useEffect(() => {
    if (genQuery.data) {
      setEditableTerms(genQuery.data.terms);
      setViolations(genQuery.data.violations);
      setActivePlanId(null);
    }
  }, [genQuery.data]);

  const flattenItems = (terms: PlannedTerm[]) =>
    terms.flatMap((t) =>
      t.courses.map((code) => ({
        courseCode: code,
        season: t.term.season,
        year: t.term.year,
        locked: false,
      }))
    );

  const savePlanMutation = useMutation({
    mutationFn: async () => {
      const items = flattenItems(editableTerms);
      if (activePlanId) {
        const res = await api.patch<{ data: { plan: SavedPlanRecord; violations: PlanViolation[] } }>(
          `/plans/${activePlanId}`,
          { name: planName, strategy: 'MANUAL', items }
        );
        return res.data.data;
      }
      const res = await api.post<{ data: { plan: SavedPlanRecord; violations: PlanViolation[] } }>(
        '/plans',
        { name: planName, strategy, items }
      );
      return res.data.data;
    },
    onSuccess: (data) => {
      setActivePlanId(data.plan.id);
      setViolations(data.violations);
      setSaveModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['plans-saved'] });
      pushToast(
        data.violations.length === 0
          ? `Saved "${data.plan.name}" with 0 violations.`
          : `Saved "${data.plan.name}" with ${data.violations.length} rule violation(s).`,
        data.violations.length === 0 ? 'success' : 'info'
      );
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const patchValidationMutation = useMutation({
    mutationFn: async (nextTerms: PlannedTerm[]) => {
      if (!activePlanId) return null;
      const res = await api.patch<{ data: { violations: PlanViolation[] } }>(
        `/plans/${activePlanId}`,
        { items: flattenItems(nextTerms) }
      );
      return res.data.data.violations;
    },
    onSuccess: (v) => {
      if (v) setViolations(v);
    },
  });

  const deletePlanMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/plans/${id}`);
    },
    onSuccess: () => {
      setActivePlanId(null);
      void queryClient.invalidateQueries({ queryKey: ['plans-saved'] });
      pushToast('Saved plan deleted.', 'info');
    },
  });

  const courseMeta = genQuery.data?.courseMeta ?? {};

  const moveCourse = (courseCode: string, fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= editableTerms.length || fromIdx === toIdx) return;
    const next = editableTerms.map((t, i) => {
      let nextCourses = [...t.courses];
      if (i === fromIdx) {
        nextCourses = nextCourses.filter((c) => c !== courseCode);
      }
      if (i === toIdx && !nextCourses.includes(courseCode)) {
        nextCourses.push(courseCode);
      }
      const totalCredits = nextCourses.reduce(
        (sum, c) => sum + (courseMeta[c]?.credits ?? 0),
        0
      );
      return {
        ...t,
        courses: nextCourses,
        totalCredits,
        overLimit: totalCredits > t.creditCap,
      };
    });
    setEditableTerms(next);
    if (activePlanId) {
      patchValidationMutation.mutate(next);
    }
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    courseCode: string,
    fromIdx: number
  ) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ courseCode, fromIdx }));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, toIdx: number) => {
    e.preventDefault();
    try {
      const payload = JSON.parse(e.dataTransfer.getData('text/plain')) as {
        courseCode: string;
        fromIdx: number;
      };
      moveCourse(payload.courseCode, payload.fromIdx, toIdx);
    } catch {
      // ignore invalid drag data
    }
  };

  const loadSavedPlan = async (saved: SavedPlanRecord) => {
    try {
      const res = await api.get<{
        data: { plan: SavedPlanRecord; violations: PlanViolation[] };
      }>(`/plans/${saved.id}`);
      const loaded = res.data.data;
      const byTerm = new Map<string, PlannedTerm>();
      for (const item of loaded.plan.items) {
        const key = `${item.season}-${item.year}`;
        if (!byTerm.has(key)) {
          byTerm.set(key, {
            term: { season: item.season, year: item.year },
            termKey: key,
            courses: [],
            totalCredits: 0,
            creditCap: item.season === 'SUMMER' ? 9 : 18,
            overLimit: false,
          });
        }
        const t = byTerm.get(key)!;
        t.courses.push(item.courseCode);
        t.totalCredits += courseMeta[item.courseCode]?.credits ?? 0;
        t.overLimit = t.totalCredits > t.creditCap;
      }
      setEditableTerms(Array.from(byTerm.values()));
      setViolations(loaded.violations);
      setActivePlanId(loaded.plan.id);
      setPlanName(loaded.plan.name);
      pushToast(`Loaded "${loaded.plan.name}".`, 'info');
    } catch (err) {
      pushToast(extractApiError(err).message, 'error');
    }
  };

  const graduationTerm =
    editableTerms.length > 0
      ? editableTerms[editableTerms.length - 1].term
      : genQuery.data?.graduationTerm ?? null;

  return (
    <AppShell
      eyebrow="ROADMAP"
      title="Semester Planner"
      actions={
        <Button size="sm" onClick={() => setSaveModalOpen(true)} disabled={editableTerms.length === 0}>
          <Save className="w-4 h-4" aria-hidden="true" />
          <span>{activePlanId ? 'Update saved plan' : 'Save plan'}</span>
        </Button>
      }
    >
      {genQuery.error && (
        <div className="mb-6">
          <ErrorBanner
            message={extractApiError(genQuery.error).message}
            onRetry={() => void genQuery.refetch()}
          />
        </div>
      )}

      {/* Controls Bar */}
      <Card className="mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#F2F4F7] rounded-xl">
              {STRATEGIES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStrategy(s.key)}
                  className={`px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    strategy === s.key
                      ? 'bg-white text-[#101828] shadow-sm'
                      : 'text-[#667085] hover:text-[#101828]'
                  }`}
                >
                  {s.label}{' '}
                  <span className="font-mono text-[11px] text-[#667085]">({s.cap})</span>
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#344054] cursor-pointer">
              <input
                type="checkbox"
                checked={includeSummer}
                onChange={(e) => setIncludeSummer(e.target.checked)}
                className="w-4 h-4 rounded accent-[#0F766E]"
              />
              <span>Include Summer terms (9 CH cap)</span>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#667085]">
                EST. GRADUATION
              </div>
              <div className="text-[16px] font-bold text-[#0F766E]">
                {formatTerm(graduationTerm)}
              </div>
            </div>
          </div>
        </div>

        {/* Rule citations */}
        {genQuery.data && genQuery.data.rulesUsed.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#E4E7EC] flex flex-wrap items-center gap-2">
            {genQuery.data.rulesUsed.map((r, i) => (
              <RuleChip key={`${r.doc}-${i}`} rule={r} />
            ))}
          </div>
        )}
      </Card>

      {/* Violations Panel */}
      {violations.length > 0 && (
        <Card
          className="mb-6 border-[#FECDCA]"
          title={`Plan Rule Violations (${violations.length})`}
          subtitle="Resolve these prerequisite, offering, or credit cap conflicts"
        >
          <ReasonList reasons={violations.map((v) => v.reason)} />
        </Card>
      )}

      {/* Horizontal Term Columns */}
      {genQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
        </div>
      ) : editableTerms.length === 0 ? (
        <EmptyState
          title="No remaining terms to schedule"
          description="All required courses for your degree are already completed or in progress."
        />
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {editableTerms.map((term, colIdx) => {
            const termViolations = violations.filter((v) => v.termKey === term.termKey);
            const hasError = term.overLimit || termViolations.length > 0;

            return (
              <div
                key={term.termKey}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, colIdx)}
                className={`w-[280px] shrink-0 bg-white rounded-2xl border p-4 flex flex-col shadow-[0_1px_2px_rgba(16,24,40,0.05)] ${
                  hasError ? 'border-[#FDA29B]' : 'border-[#E4E7EC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#E4E7EC]">
                  <div>
                    <div className="text-[14px] font-semibold text-[#101828]">
                      {formatTerm(term.term)}
                    </div>
                    <div className="text-[11px] font-mono text-[#667085]">
                      Cap {term.creditCap} CH
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[13px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                      term.overLimit
                        ? 'bg-[#FEF3F2] text-[#B42318]'
                        : 'bg-[#E6F4F1] text-[#0F766E]'
                    }`}
                  >
                    {term.totalCredits} CH
                  </span>
                </div>

                <div className="space-y-2.5 flex-1">
                  {term.courses.map((code) => {
                    const meta = courseMeta[code];
                    const hasCourseViolation = termViolations.some((v) => v.courseCode === code);
                    return (
                      <div key={code} className="group">
                        <CourseNode
                          code={code}
                          title={meta?.title ?? code}
                          credits={meta?.credits ?? 0}
                          status={hasCourseViolation ? 'blocked' : 'default'}
                          draggable
                          onDragStart={(e) => handleDragStart(e, code, colIdx)}
                          badge={
                            <div className="flex items-center gap-0.5">
                              {colIdx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => moveCourse(code, colIdx, colIdx - 1)}
                                  aria-label={`Move ${code} to previous term`}
                                  className="p-1 rounded text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828] cursor-pointer"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {colIdx < editableTerms.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => moveCourse(code, colIdx, colIdx + 1)}
                                  aria-label={`Move ${code} to next term`}
                                  className="p-1 rounded text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828] cursor-pointer"
                                >
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assumed electives + Saved Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
        <Card
          title="Assumptions & Elective Picks"
          subtitle="Deterministic fills and unverified offering assumptions used by this roadmap"
        >
          {genQuery.data && Object.keys(genQuery.data.assumedPicks).length > 0 && (
            <div className="mb-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085] mb-2">
                ASSUMED ELECTIVE PICKS
              </div>
              <div className="space-y-2">
                {Object.entries(genQuery.data.assumedPicks).map(([catKey, codes]) => (
                  <div
                    key={catKey}
                    className="text-[13px] p-3 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]"
                  >
                    <span className="font-semibold text-[#101828]">{catKey}: </span>
                    <span className="font-mono text-[#475467]">{codes.join(', ')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(genQuery.data?.assumptions.length ?? 0) > 0 && (
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#B54708] mb-2">
                UNVERIFIED OFFERING ASSUMPTIONS ({genQuery.data!.assumptions.length})
              </div>
              <p className="text-[13px] text-[#475467]">
                Courses without verified department timetables are assumed offered in Fall & Spring.
                Examples: {genQuery.data!.assumptions.slice(0, 3).join('; ')}.
              </p>
            </div>
          )}
        </Card>

        <Card
          title="Saved Plans"
          subtitle="Saved roadmaps retain their frozen scheme and policy versions"
        >
          {(savedPlansQuery.data?.length ?? 0) === 0 ? (
            <div className="text-[13px] text-[#667085] py-4 flex items-center gap-2">
              <CalendarRange className="w-4 h-4" />
              <span>No saved plans yet. Drag courses or click Save plan to store a snapshot.</span>
            </div>
          ) : (
            <ul className="space-y-2">
              {savedPlansQuery.data!.map((p) => (
                <li
                  key={p.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    activePlanId === p.id
                      ? 'border-[#0F766E] bg-[#E6F4F1]/40'
                      : 'border-[#E4E7EC]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void loadSavedPlan(p)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-[14px] font-semibold text-[#101828] truncate">
                      {p.name}
                    </div>
                    <div className="text-[12px] text-[#667085] font-mono">
                      {p.strategy} · {p.items.length} courses
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePlanMutation.mutate(p.id)}
                    aria-label={`Delete saved plan ${p.name}`}
                    className="p-2 rounded-lg text-[#667085] hover:bg-[#FEF3F2] hover:text-[#B42318] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Save Plan Modal */}
      <Modal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title={activePlanId ? 'Update Saved Plan' : 'Save Semester Plan'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            savePlanMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="plan-name" className="block text-[13px] font-medium text-[#344054] mb-1.5">
              Plan name
            </label>
            <input
              id="plan-name"
              type="text"
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
            />
          </div>
          <div className="flex items-start gap-2 text-[12px] text-[#667085] bg-[#F9FAFB] p-3 rounded-xl border border-[#E4E7EC]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#0F766E]" />
            <span>
              Saving validates every course against prerequisites, seasonal offerings, and credit
              limits on the server.
            </span>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSaveModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savePlanMutation.isPending}>
              {savePlanMutation.isPending ? 'Saving...' : 'Save plan'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
