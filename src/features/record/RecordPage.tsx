import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AttemptStatus, AuditResult, Season } from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorBanner,
  GradeBadge,
  SkeletonCard,
  StatusPill,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError, formatTerm } from '../../lib/api.ts';

interface AttemptRow {
  id: string;
  courseCode: string;
  title: string;
  credits: number;
  season: Season;
  year: number;
  status: AttemptStatus;
  grade: string | null;
  attemptNumber: number;
}

interface TermBucket {
  term: { season: Season; year: number };
  termKey: string;
  sgpa: number | null;
  cgpa: number | null;
  standing: string | null;
  totalCredits: number;
  attempts: AttemptRow[];
}

interface RecordResponse {
  terms: TermBucket[];
  totalAttempts: number;
  currentTerm: { season: Season; year: number };
  validGrades: string[];
}

export function RecordPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [collapsedTerms, setCollapsedTerms] = useState<Record<string, boolean>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingAttempt, setEditingAttempt] = useState<AttemptRow | null>(null);

  // Form state
  const [courseSearch, setCourseSearch] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [season, setSeason] = useState<Season>('SPRING');
  const [year, setYear] = useState<number>(2026);
  const [status, setStatus] = useState<AttemptStatus>('PASSED');
  const [grade, setGrade] = useState<string>('A');
  const [formError, setFormError] = useState<string | null>(null);

  const recordQuery = useQuery<RecordResponse>({
    queryKey: ['record'],
    queryFn: async () => {
      const res = await api.get<{ data: RecordResponse }>('/record');
      return res.data.data;
    },
  });

  const auditQuery = useQuery<AuditResult>({
    queryKey: ['audit'],
    queryFn: async () => {
      const res = await api.get<{ data: AuditResult }>('/audit');
      return res.data.data;
    },
  });

  const invalidateAllAcademic = () => {
    void queryClient.invalidateQueries({ queryKey: ['record'] });
    void queryClient.invalidateQueries({ queryKey: ['gpa'] });
    void queryClient.invalidateQueries({ queryKey: ['audit'] });
    void queryClient.invalidateQueries({ queryKey: ['plan-preview'] });
  };

  const addMutation = useMutation({
    mutationFn: async () => {
      await api.post('/record/attempts', {
        courseCode,
        season,
        year,
        status,
        grade: status === 'PASSED' ? grade : status === 'FAILED' ? 'F' : null,
      });
    },
    onSuccess: () => {
      invalidateAllAcademic();
      setDrawerOpen(false);
      pushToast(`Added ${courseCode} to your academic record.`);
    },
    onError: (err) => {
      setFormError(extractApiError(err).message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingAttempt) return;
      await api.patch(`/record/attempts/${editingAttempt.id}`, {
        season,
        year,
        status,
        grade: status === 'PASSED' ? grade : status === 'FAILED' ? 'F' : null,
      });
    },
    onSuccess: () => {
      invalidateAllAcademic();
      setDrawerOpen(false);
      setEditingAttempt(null);
      pushToast(`Updated ${editingAttempt?.courseCode}.`);
    },
    onError: (err) => {
      setFormError(extractApiError(err).message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/record/attempts/${id}`);
    },
    onSuccess: () => {
      invalidateAllAcademic();
      pushToast('Attempt removed from academic record.', 'info');
    },
    onError: (err) => {
      pushToast(extractApiError(err).message, 'error');
    },
  });

  const schemeCourses = useMemo(() => {
    const list = Object.values(auditQuery.data?.courses ?? {}).sort((a, b) =>
      a.code.localeCompare(b.code)
    );
    if (!courseSearch.trim()) return list;
    const q = courseSearch.trim().toLowerCase();
    return list.filter(
      (c) => c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)
    );
  }, [auditQuery.data, courseSearch]);

  const openAddDrawer = () => {
    setEditingAttempt(null);
    setFormError(null);
    setCourseSearch('');
    setCourseCode('');
    setSeason(recordQuery.data?.currentTerm.season ?? 'FALL');
    setYear(recordQuery.data?.currentTerm.year ?? 2026);
    setStatus('PASSED');
    setGrade('B+');
    setDrawerOpen(true);
  };

  const openEditDrawer = (row: AttemptRow) => {
    setEditingAttempt(row);
    setFormError(null);
    setCourseCode(row.courseCode);
    setSeason(row.season);
    setYear(row.year);
    setStatus(row.status);
    setGrade(row.grade ?? 'B+');
    setDrawerOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!editingAttempt && !courseCode) {
      setFormError('Select a course from your scheme.');
      return;
    }
    if (editingAttempt) {
      updateMutation.mutate();
    } else {
      addMutation.mutate();
    }
  };

  const validPassGrades = (recordQuery.data?.validGrades ?? [
    'A',
    'A-',
    'B+',
    'B',
    'B-',
    'C+',
    'C',
    'C-',
    'D+',
    'D',
  ]).filter((g) => g !== 'F');

  return (
    <AppShell
      eyebrow="ACADEMICS"
      title="Academic Record"
      actions={
        <Button size="sm" onClick={openAddDrawer}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add course</span>
        </Button>
      }
    >
      {recordQuery.error && (
        <div className="mb-6">
          <ErrorBanner
            message={extractApiError(recordQuery.error).message}
            onRetry={() => void recordQuery.refetch()}
          />
        </div>
      )}

      {recordQuery.isLoading ? (
        <div className="space-y-4">
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
        </div>
      ) : (recordQuery.data?.terms.length ?? 0) === 0 ? (
        <EmptyState
          title="No courses recorded yet"
          description="Add your completed, failed, withdrawn, or in-progress courses term by term to compute your SGPA, CGPA, and prerequisite eligibility."
          action={<Button onClick={openAddDrawer}>Add first course</Button>}
        />
      ) : (
        <div className="space-y-4">
          {recordQuery.data!.terms.map((bucket) => {
            const isCollapsed = collapsedTerms[bucket.termKey] === true;
            return (
              <Card key={bucket.termKey} noPadding>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedTerms((prev) => ({
                      ...prev,
                      [bucket.termKey]: !isCollapsed,
                    }))
                  }
                  aria-expanded={!isCollapsed}
                  className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[#F9FAFB] rounded-t-2xl transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-[#667085]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#667085]" />
                    )}
                    <span className="text-[15px] font-semibold text-[#101828]">
                      {formatTerm(bucket.term)}
                    </span>
                    <span className="text-[13px] text-[#667085] font-mono tabular-nums">
                      · {bucket.totalCredits} CH
                    </span>
                    {bucket.sgpa !== null && (
                      <span className="text-[13px] text-[#0F766E] font-mono font-semibold tabular-nums">
                        · SGPA {bucket.sgpa.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {bucket.cgpa !== null && (
                      <span className="text-[12px] text-[#667085] font-mono tabular-nums">
                        CGPA {bucket.cgpa.toFixed(2)}
                      </span>
                    )}
                    {bucket.standing && <StatusPill status={bucket.standing} />}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="overflow-x-auto border-t border-[#E4E7EC]">
                    <table className="w-full text-left border-collapse min-w-[640px]">
                      <thead>
                        <tr className="bg-[#F9FAFB] border-b border-[#E4E7EC] font-mono text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                          <th className="py-3 pl-6 pr-3 font-medium">Code</th>
                          <th className="py-3 px-3 font-medium">Course Title</th>
                          <th className="py-3 px-3 font-medium text-right">CH</th>
                          <th className="py-3 px-3 font-medium">Status</th>
                          <th className="py-3 px-3 font-medium text-right">Grade</th>
                          <th className="py-3 pl-3 pr-6 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E7EC] text-[14px]">
                        {bucket.attempts.map((att) => (
                          <tr key={att.id} className="hover:bg-[#F9FAFB] transition-colors">
                            <td className="py-3.5 pl-6 pr-3 font-mono text-[13px] font-semibold text-[#101828] whitespace-nowrap">
                              {att.courseCode}
                              {att.attemptNumber > 1 && (
                                <span className="ml-2 text-[11px] font-medium text-[#B54708] bg-[#FFFAEB] px-1.5 py-0.5 rounded">
                                  Attempt {att.attemptNumber}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 text-[#344054]">{att.title}</td>
                            <td className="py-3.5 px-3 text-right font-mono text-[13px] tabular-nums text-[#475467]">
                              {att.credits}
                            </td>
                            <td className="py-3.5 px-3">
                              <StatusPill status={att.status} />
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <GradeBadge grade={att.grade} />
                            </td>
                            <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditDrawer(att)}
                                  aria-label={`Edit ${att.courseCode} ${bucket.termKey}`}
                                  className="p-2 rounded-lg text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteMutation.mutate(att.id)}
                                  aria-label={`Delete ${att.courseCode} ${bucket.termKey}`}
                                  className="p-2 rounded-lg text-[#667085] hover:bg-[#FEF3F2] hover:text-[#B42318] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Course Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingAttempt(null);
        }}
        title={editingAttempt ? `Edit ${editingAttempt.courseCode}` : 'Add Course Attempt'}
        subtitle={
          editingAttempt
            ? editingAttempt.title
            : 'Record a completed, in-progress, failed, or withdrawn course.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}

          {!editingAttempt && (
            <div>
              <label htmlFor="rec-search" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Search course in your scheme
              </label>
              <input
                id="rec-search"
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Search by code (e.g. CSC241) or title"
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] mb-2"
              />
              <select
                aria-label="Course"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
              >
                <option value="">Select a course...</option>
                {schemeCourses.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.title} ({c.credits} CH)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rec-season" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Season
              </label>
              <select
                id="rec-season"
                value={season}
                onChange={(e) => setSeason(e.target.value as Season)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
              >
                <option value="FALL">Fall</option>
                <option value="SPRING">Spring</option>
                <option value="SUMMER">Summer</option>
              </select>
            </div>
            <div>
              <label htmlFor="rec-year" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Year
              </label>
              <input
                id="rec-year"
                type="number"
                min={2018}
                max={2035}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rec-status" className="block text-[13px] font-medium text-[#344054] mb-1.5">
              Status
            </label>
            <select
              id="rec-status"
              value={status}
              onChange={(e) => {
                const next = e.target.value as AttemptStatus;
                setStatus(next);
                if (next === 'FAILED') setGrade('F');
                else if (next === 'PASSED' && grade === 'F') setGrade('B');
              }}
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
            >
              <option value="PASSED">Passed</option>
              <option value="IN_PROGRESS">In progress</option>
              <option value="FAILED">Failed</option>
              <option value="WITHDRAWN">Withdrawn</option>
            </select>
          </div>

          {status === 'PASSED' && (
            <div>
              <label htmlFor="rec-grade" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Letter grade
              </label>
              <select
                id="rec-grade"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white font-mono"
              >
                {validPassGrades.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          )}

          {status === 'FAILED' && (
            <div className="p-3 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[13px] text-[#B42318]">
              Failed attempts automatically carry grade <span className="font-mono font-bold">F</span> (0.00 points).
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={addMutation.isPending || updateMutation.isPending}
            >
              {editingAttempt ? 'Save changes' : 'Add attempt'}
            </Button>
          </div>
        </form>
      </Drawer>
    </AppShell>
  );
}
