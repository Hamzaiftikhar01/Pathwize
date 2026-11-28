import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Save, Search } from 'lucide-react';
import type { Season } from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  SkeletonCard,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';

interface OfferingRow {
  courseId: string;
  code: string;
  title: string;
  credits: number;
  seasons: Season[];
  verified: boolean;
  assumed: boolean;
  source: string | null;
}

interface DraftEdit {
  seasons: Season[];
  verified: boolean;
  source: string;
}

const ALL_SEASONS: Season[] = ['FALL', 'SPRING', 'SUMMER'];

export function AdminOfferingsPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [onlyUnverified, setOnlyUnverified] = useState(false);
  const [edits, setEdits] = useState<Record<string, DraftEdit>>({});

  const offeringsQuery = useQuery<OfferingRow[]>({
    queryKey: ['admin-offerings'],
    queryFn: async () => {
      const res = await api.get<{ data: OfferingRow[] }>('/admin/offerings');
      return res.data.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async ({ courseId, draft }: { courseId: string; draft: DraftEdit }) => {
      const res = await api.put('/admin/offerings', {
        courseId,
        seasons: draft.seasons,
        verified: draft.verified,
        source: draft.source.trim() || null,
      });
      return res.data;
    },
    onSuccess: (_data, vars) => {
      pushToast('Offering schedule saved.', 'success');
      setEdits((prev) => {
        const next = { ...prev };
        delete next[vars.courseId];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ['admin-offerings'] });
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const getRowState = (row: OfferingRow): DraftEdit => {
    return (
      edits[row.courseId] ?? {
        seasons: row.seasons,
        verified: row.verified,
        source: row.source ?? '',
      }
    );
  };

  const toggleSeason = (row: OfferingRow, season: Season) => {
    const current = getRowState(row);
    const has = current.seasons.includes(season);
    const nextSeasons = has
      ? current.seasons.filter((s) => s !== season)
      : [...current.seasons, season];
    setEdits((prev) => ({
      ...prev,
      [row.courseId]: { ...current, seasons: nextSeasons },
    }));
  };

  const toggleVerified = (row: OfferingRow) => {
    const current = getRowState(row);
    setEdits((prev) => ({
      ...prev,
      [row.courseId]: { ...current, verified: !current.verified },
    }));
  };

  const updateSource = (row: OfferingRow, source: string) => {
    const current = getRowState(row);
    setEdits((prev) => ({
      ...prev,
      [row.courseId]: { ...current, source },
    }));
  };

  const filtered = useMemo(() => {
    if (!offeringsQuery.data) return [];
    const q = search.trim().toLowerCase();
    return offeringsQuery.data.filter((row) => {
      if (onlyUnverified && row.verified && !row.assumed) return false;
      if (!q) return true;
      return row.code.toLowerCase().includes(q) || row.title.toLowerCase().includes(q);
    });
  }, [offeringsQuery.data, search, onlyUnverified]);

  return (
    <AppShell
      eyebrow="Rule Administration"
      title="Seasonal course offerings"
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-[#FFFAEB] border border-[#FEDF89] text-[13px] text-[#B54708]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Courses without a verified offering record default to <strong>Fall & Spring (Assumed)</strong> in
            the student planner and display an amber Unverified chip until confirmed here.
          </span>
        </div>

        {offeringsQuery.isError && (
          <ErrorBanner
            message={extractApiError(offeringsQuery.error).message}
            onRetry={() => void offeringsQuery.refetch()}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter courses…"
                className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#D0D5DD] bg-white text-[14px]"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-[13px] text-[#344054] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyUnverified}
                onChange={(e) => setOnlyUnverified(e.target.checked)}
                className="rounded border-[#D0D5DD] text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span>Unverified / assumed only</span>
            </label>
          </div>
          {offeringsQuery.data && (
            <span className="font-mono text-[12px] text-[#667085] tabular-nums">
              {filtered.length} courses
            </span>
          )}
        </div>

        {offeringsQuery.isLoading ? (
          <SkeletonCard rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No courses match"
            description="Try clearing the search query or unverified filter."
          />
        ) : (
          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4E7EC] bg-[#F9FAFB] text-[12px] font-medium text-[#475467]">
                    <th className="py-3 px-6">Course</th>
                    <th className="py-3 px-3 text-center">Fall</th>
                    <th className="py-3 px-3 text-center">Spring</th>
                    <th className="py-3 px-3 text-center">Summer</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">Source note</th>
                    <th className="py-3 px-6 text-right">Save</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC] text-[13px]">
                  {filtered.map((row) => {
                    const state = getRowState(row);
                    const dirty = Boolean(edits[row.courseId]);
                    return (
                      <tr key={row.courseId} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-6">
                          <div className="font-mono font-semibold text-[#101828]">{row.code}</div>
                          <div className="text-[12px] text-[#667085] truncate max-w-[220px]">
                            {row.title}
                          </div>
                        </td>
                        {ALL_SEASONS.map((season) => (
                          <td key={season} className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${row.code} offered in ${season}`}
                              checked={state.seasons.includes(season)}
                              onChange={() => toggleSeason(row, season)}
                              className="w-4 h-4 rounded border-[#D0D5DD] accent-[#0F766E] cursor-pointer"
                            />
                          </td>
                        ))}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={state.verified}
                              onChange={() => toggleVerified(row)}
                              className="w-4 h-4 rounded border-[#D0D5DD] accent-[#0F766E]"
                            />
                            {state.verified ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF3] text-[#067647] text-[11px] font-semibold">
                                <Check className="w-3 h-3" />
                                Verified
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89] text-[11px] font-semibold">
                                {row.assumed && !dirty ? 'Assumed' : 'Unverified'}
                              </span>
                            )}
                          </label>
                        </td>
                        <td className="py-3 px-4">
                          <input
                            type="text"
                            value={state.source}
                            onChange={(e) => updateSource(row, e.target.value)}
                            placeholder="e.g. Dept Timetable FA26"
                            className="w-44 h-8 px-2.5 rounded-lg border border-[#D0D5DD] text-[12px]"
                          />
                        </td>
                        <td className="py-3 px-6 text-right">
                          <Button
                            size="sm"
                            variant={dirty ? 'primary' : 'secondary'}
                            disabled={!dirty || saveMutation.isPending}
                            onClick={() =>
                              saveMutation.mutate({ courseId: row.courseId, draft: state })
                            }
                          >
                            <Save className="w-3.5 h-3.5" aria-hidden="true" />
                            Save
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
