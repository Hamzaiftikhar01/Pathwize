import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import type { AuditCourseEntry, AuditCourseStatus, AuditResult } from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  Drawer,
  ErrorBanner,
  GradeBadge,
  ReasonList,
  RuleChip,
  SkeletonCard,
  StatTile,
  StatusPill,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';

const STATUS_FILTERS: { key: 'ALL' | AuditCourseStatus; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'IN_PROGRESS', label: 'In progress' },
  { key: 'ELIGIBLE', label: 'Eligible' },
  { key: 'BLOCKED', label: 'Blocked' },
  { key: 'OPTIONAL', label: 'Optional' },
];

export function AuditPage() {
  const [statusFilter, setStatusFilter] = useState<'ALL' | AuditCourseStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [selectedCourse, setSelectedCourse] = useState<AuditCourseEntry | null>(null);

  const auditQuery = useQuery<AuditResult>({
    queryKey: ['audit'],
    queryFn: async () => {
      const res = await api.get<{ data: AuditResult }>('/audit');
      return res.data.data;
    },
  });

  const audit = auditQuery.data;

  const filteredCategories = useMemo(() => {
    if (!audit) return [];
    const q = search.trim().toLowerCase();

    return audit.categories
      .filter((cat) => categoryFilter === 'ALL' || cat.key === categoryFilter)
      .map((cat) => ({
        ...cat,
        courses: cat.courses.filter((c) => {
          if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
          if (q && !c.code.toLowerCase().includes(q) && !c.title.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        }),
      }))
      .filter((cat) => cat.courses.length > 0);
  }, [audit, statusFilter, categoryFilter, search]);

  const completedCats =
    audit?.categories.filter((c) => c.applicable && c.complete).length ?? 0;
  const totalApplicableCats = audit?.categories.filter((c) => c.applicable).length ?? 0;

  return (
    <AppShell eyebrow="SCHEME OF STUDIES" title="Degree Audit">
      {auditQuery.error && (
        <div className="mb-6">
          <ErrorBanner
            message={extractApiError(auditQuery.error).message}
            onRetry={() => void auditQuery.refetch()}
          />
        </div>
      )}

      {auditQuery.isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <SkeletonCard key={i} rows={1} />
            ))}
          </div>
          <SkeletonCard rows={8} />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile label="PASSED CH" value={audit?.creditsPassed ?? 0} tone="good" />
            <StatTile label="IN PROGRESS CH" value={audit?.creditsInProgress ?? 0} />
            <StatTile label="REMAINING CH" value={audit?.creditsRemaining ?? 0} tone="accent" />
            <StatTile
              label="CATEGORIES DONE"
              value={`${completedCats} / ${totalApplicableCats}`}
            />
          </div>

          {/* Audit Warnings */}
          {(audit?.warnings.length ?? 0) > 0 && (
            <div className="space-y-2.5">
              {audit!.warnings.map((w, i) => (
                <div
                  key={`${w.code}-${i}`}
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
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
                    />
                    <span>{w.message}</span>
                  </div>
                  <RuleChip rule={w.rule} />
                </div>
              ))}
            </div>
          )}

          {/* Filters */}
          <Card>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F4F7] rounded-xl">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      statusFilter === f.key
                        ? 'bg-white text-[#101828] shadow-sm'
                        : 'text-[#667085] hover:text-[#101828]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[13px] bg-white"
                >
                  <option value="ALL">All categories</option>
                  {(audit?.categories ?? []).map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search courses"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search code or title..."
                    className="h-10 pl-9 pr-3 rounded-[10px] border border-[#D0D5DD] text-[13px] w-56"
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Portal-style Grouped SoS Table */}
          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E4E7EC] font-mono text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                    <th className="py-3.5 pl-6 pr-2 w-10 font-medium">#</th>
                    <th className="py-3.5 px-3 font-medium">Code</th>
                    <th className="py-3.5 px-3 font-medium">Course Title</th>
                    <th className="py-3.5 px-3 font-medium text-right">Credits</th>
                    <th className="py-3.5 px-3 font-medium">Prerequisite</th>
                    <th className="py-3.5 px-3 font-medium text-right">Grade</th>
                    <th className="py-3.5 pl-3 pr-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="text-[14px]">
                  {filteredCategories.map((cat) => (
                    <React.Fragment key={cat.key}>
                      <tr className="bg-[#F7F8FA] border-y border-[#E4E7EC]">
                        <td colSpan={7} className="py-3 px-6">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#101828] text-[14px]">
                              {cat.name}
                            </span>
                            <span className="font-mono text-[12px] text-[#667085] tabular-nums">
                              {cat.applicable
                                ? `${cat.passedCount} / ${cat.requiredCount} courses · ${cat.passedCredits} / ${cat.requiredCredits} CH`
                                : 'Not applicable to your track'}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {cat.courses.map((course, idx) => {
                        const prereqText =
                          course.prereqs.length === 0
                            ? 'None'
                            : course.prereqs
                                .map((grp) => (grp.length > 1 ? `(${grp.join(' or ')})` : grp[0]))
                                .join(', ');

                        return (
                          <tr
                            key={course.code}
                            className="border-b border-[#E4E7EC] hover:bg-[#F9FAFB] transition-colors"
                          >
                            <td className="py-3.5 pl-6 pr-2 font-mono text-[12px] text-[#667085] tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-3.5 px-3">
                              <button
                                type="button"
                                onClick={() => setSelectedCourse(course)}
                                className="font-mono text-[13px] font-semibold text-[#0F766E] hover:underline cursor-pointer text-left"
                              >
                                {course.code}
                              </button>
                            </td>
                            <td className="py-3.5 px-3">
                              <button
                                type="button"
                                onClick={() => setSelectedCourse(course)}
                                className="text-left text-[#101828] hover:text-[#0F766E] cursor-pointer"
                              >
                                {course.title}
                              </button>
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono text-[13px] text-[#475467] tabular-nums">
                              {course.credits} ({course.theoryCredits},{course.labCredits})
                            </td>
                            <td className="py-3.5 px-3 font-mono text-[12px] text-[#667085]">
                              {prereqText}
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <GradeBadge grade={course.grade} />
                            </td>
                            <td className="py-3.5 pl-3 pr-6 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedCourse(course)}
                                className="cursor-pointer"
                                aria-label={`Inspect ${course.code} status`}
                              >
                                <StatusPill status={course.status} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Course Detail Drawer */}
      <Drawer
        open={selectedCourse !== null}
        onClose={() => setSelectedCourse(null)}
        title={selectedCourse ? `${selectedCourse.code} · ${selectedCourse.title}` : ''}
        subtitle={
          selectedCourse
            ? `${selectedCourse.credits} Credit Hours (${selectedCourse.theoryCredits} theory + ${selectedCourse.labCredits} lab)`
            : undefined
        }
      >
        {selectedCourse && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <StatusPill status={selectedCourse.status} />
              {selectedCourse.grade && (
                <div className="text-[13px] text-[#667085]">
                  Effective grade: <GradeBadge grade={selectedCourse.grade} />
                </div>
              )}
            </div>

            {selectedCourse.reasons.length > 0 ? (
              <div>
                <h4 className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085] mb-2.5">
                  WHY THIS STATUS APPLIES
                </h4>
                <ReasonList reasons={selectedCourse.reasons} />
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[13px] text-[#067647]">
                {selectedCourse.status === 'COMPLETED'
                  ? 'You have satisfied this course requirement.'
                  : selectedCourse.status === 'IN_PROGRESS'
                    ? 'Currently enrolled this semester.'
                    : 'All prerequisites are satisfied. You are eligible to register for this course.'}
              </div>
            )}

            <div>
              <h4 className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085] mb-2.5">
                WHAT UNLOCKS IF YOU PASS THIS ({selectedCourse.unlocks.length})
              </h4>
              {selectedCourse.unlocks.length === 0 ? (
                <p className="text-[13px] text-[#667085]">
                  No downstream courses directly depend on {selectedCourse.code}.
                </p>
              ) : (
                <ul className="space-y-2">
                  {selectedCourse.unlocks.map((code) => {
                    const target = audit?.courses[code];
                    return (
                      <li
                        key={code}
                        className="p-3 rounded-xl border border-[#E4E7EC] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[13px] font-semibold text-[#101828]">
                            {code}
                          </div>
                          <div className="text-[12px] text-[#667085] truncate">
                            {target?.title ?? code}
                          </div>
                        </div>
                        {target && <StatusPill status={target.status} />}
                      </li>
                    );
                  })}
                </ul>
              )}
              {selectedCourse.chainHeight > 0 && (
                <p className="text-[12px] text-[#667085] mt-2">
                  Prerequisite chain depth after {selectedCourse.code}:{' '}
                  <span className="font-mono font-semibold text-[#101828]">
                    {selectedCourse.chainHeight} semester{selectedCourse.chainHeight > 1 ? 's' : ''}
                  </span>
                  .
                </p>
              )}
            </div>

            {selectedCourse.status !== 'COMPLETED' &&
              selectedCourse.status !== 'NOT_APPLICABLE' && (
                <div className="pt-2 border-t border-[#E4E7EC]">
                  <Link to={`/simulate?course=${selectedCourse.code}`}>
                    <Button variant="secondary" className="w-full">
                      <span>Simulate failing or dropping {selectedCourse.code}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </Link>
                </div>
              )}
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
