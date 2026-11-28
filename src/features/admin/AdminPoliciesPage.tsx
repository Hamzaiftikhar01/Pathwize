import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { GradeScaleEntry, RepeatPolicy, RuleRef } from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  RuleChip,
  SkeletonCard,
  StatusPill,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';

interface PolicySetRow {
  id: string;
  name: string;
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  gradeScale: GradeScaleEntry[];
  passGrade: string;
  minCreditsPerTerm: number;
  maxCreditsPerTerm: number;
  maxSummerCredits: number | null;
  repeatPolicy: RepeatPolicy;
  probationBelowCgpa: string;
  dismissAfterProbations: number;
  maxSemesters: number;
  sources: Record<string, RuleRef>;
  publishedAt: string | null;
}

export function AdminPoliciesPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('CUI UG Regulations 2006');
  const [passGrade, setPassGrade] = useState('D');
  const [minCreditsPerTerm, setMinCreditsPerTerm] = useState(12);
  const [maxCreditsPerTerm, setMaxCreditsPerTerm] = useState(21);
  const [maxSummerCredits, setMaxSummerCredits] = useState<string>('9');
  const [repeatPolicy, setRepeatPolicy] = useState<RepeatPolicy>('BEST_GRADE');
  const [repeatVerified, setRepeatVerified] = useState(false);
  const [summerVerified, setSummerVerified] = useState(false);
  const [probationBelowCgpa, setProbationBelowCgpa] = useState(2.0);
  const [dismissAfterProbations, setDismissAfterProbations] = useState(2);
  const [maxSemesters, setMaxSemesters] = useState(12);
  const [publishNow, setPublishNow] = useState(true);
  const [baseGradeScale, setBaseGradeScale] = useState<GradeScaleEntry[]>([]);
  const [baseSources, setBaseSources] = useState<Record<string, RuleRef>>({});

  const policiesQuery = useQuery<PolicySetRow[]>({
    queryKey: ['admin-policies'],
    queryFn: async () => {
      const res = await api.get<{ data: PolicySetRow[] }>('/admin/policies');
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const nextSources: Record<string, RuleRef> = {
        ...baseSources,
        repeatPolicy: {
          doc: baseSources.repeatPolicy?.doc ?? name,
          clause: repeatVerified ? 'Verified department policy' : 'Placeholder — verify with department',
          verified: repeatVerified,
        },
        maxSummerCredits: {
          doc: baseSources.maxSummerCredits?.doc ?? name,
          clause: summerVerified ? 'Verified summer cap' : 'Placeholder — verify with department',
          verified: summerVerified,
        },
      };
      const res = await api.post('/admin/policies', {
        name: name.trim(),
        passGrade,
        minCreditsPerTerm: Number(minCreditsPerTerm),
        maxCreditsPerTerm: Number(maxCreditsPerTerm),
        maxSummerCredits: maxSummerCredits.trim() === '' ? null : Number(maxSummerCredits),
        repeatPolicy,
        probationBelowCgpa: Number(probationBelowCgpa),
        dismissAfterProbations: Number(dismissAfterProbations),
        maxSemesters: Number(maxSemesters),
        gradeScale: baseGradeScale,
        sources: nextSources,
        publish: publishNow,
      });
      return res.data;
    },
    onSuccess: () => {
      pushToast('New policy version saved.', 'success');
      setModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-policies'] });
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const openNewVersionModal = () => {
    const latest = policiesQuery.data?.[0];
    if (latest) {
      setName(latest.name);
      setPassGrade(latest.passGrade);
      setMinCreditsPerTerm(latest.minCreditsPerTerm);
      setMaxCreditsPerTerm(latest.maxCreditsPerTerm);
      setMaxSummerCredits(latest.maxSummerCredits !== null ? String(latest.maxSummerCredits) : '');
      setRepeatPolicy(latest.repeatPolicy);
      setRepeatVerified(Boolean(latest.sources.repeatPolicy?.verified));
      setSummerVerified(Boolean(latest.sources.maxSummerCredits?.verified));
      setProbationBelowCgpa(Number(latest.probationBelowCgpa));
      setDismissAfterProbations(latest.dismissAfterProbations);
      setMaxSemesters(latest.maxSemesters);
      setBaseGradeScale(latest.gradeScale);
      setBaseSources(latest.sources);
    }
    setModalOpen(true);
  };

  return (
    <AppShell
      eyebrow="Rule Administration"
      title="Academic regulation policies"
      actions={
        <Button onClick={openNewVersionModal} disabled={!policiesQuery.data?.length}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          New policy version
        </Button>
      }
    >
      <div className="space-y-6">
        {policiesQuery.isError && (
          <ErrorBanner
            message={extractApiError(policiesQuery.error).message}
            onRetry={() => void policiesQuery.refetch()}
          />
        )}

        {policiesQuery.isLoading ? (
          <SkeletonCard rows={6} />
        ) : !policiesQuery.data || policiesQuery.data.length === 0 ? (
          <EmptyState
            title="No policy sets found"
            description="Policy sets define grade scales, credit caps, repeat rules, and probation thresholds."
          />
        ) : (
          policiesQuery.data.map((policy) => (
            <Card
              key={policy.id}
              title={`${policy.name} · v${policy.version}`}
              subtitle={
                policy.publishedAt
                  ? `Published ${new Date(policy.publishedAt).toLocaleDateString()}`
                  : 'Draft policy version'
              }
              action={<StatusPill status={policy.status} />}
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Key Regulation Rules */}
                <div className="space-y-3">
                  <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                    Regulation Parameters & Provenance
                  </div>
                  <dl className="divide-y divide-[#E4E7EC] border border-[#E4E7EC] rounded-xl text-[13px]">
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-medium text-[#101828]">Minimum passing grade</dt>
                        <dd className="font-mono text-[#0F766E] font-semibold mt-0.5">
                          {policy.passGrade}
                        </dd>
                      </div>
                      {policy.sources.passGrade && <RuleChip rule={policy.sources.passGrade} />}
                    </div>
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-medium text-[#101828]">Regular term credit load</dt>
                        <dd className="font-mono text-[#101828] mt-0.5 tabular-nums">
                          {policy.minCreditsPerTerm}–{policy.maxCreditsPerTerm} CH
                        </dd>
                      </div>
                      {policy.sources.creditLoad && <RuleChip rule={policy.sources.creditLoad} />}
                    </div>
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-medium text-[#101828]">Summer credit cap</dt>
                        <dd className="font-mono text-[#101828] mt-0.5 tabular-nums">
                          {policy.maxSummerCredits !== null ? `${policy.maxSummerCredits} CH` : 'Not set'}
                        </dd>
                      </div>
                      {policy.sources.maxSummerCredits && (
                        <RuleChip rule={policy.sources.maxSummerCredits} />
                      )}
                    </div>
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-medium text-[#101828]">Repeat course policy</dt>
                        <dd className="font-mono text-[#101828] mt-0.5">{policy.repeatPolicy}</dd>
                      </div>
                      {policy.sources.repeatPolicy && (
                        <RuleChip rule={policy.sources.repeatPolicy} />
                      )}
                    </div>
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-medium text-[#101828]">Standing & probation</dt>
                        <dd className="font-mono text-[#101828] mt-0.5 tabular-nums">
                          Probation &lt; {Number(policy.probationBelowCgpa).toFixed(2)} · Dismissal
                          after {policy.dismissAfterProbations} successive
                        </dd>
                      </div>
                      {policy.sources.probation && <RuleChip rule={policy.sources.probation} />}
                    </div>
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-medium text-[#101828]">Maximum degree duration</dt>
                        <dd className="font-mono text-[#101828] mt-0.5 tabular-nums">
                          {policy.maxSemesters} regular semesters
                        </dd>
                      </div>
                      {policy.sources.maxSemesters && (
                        <RuleChip rule={policy.sources.maxSemesters} />
                      )}
                    </div>
                  </dl>
                </div>

                {/* Grade Scale Table */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                      Grade Point Scale
                    </div>
                    {policy.sources.gradeScale && <RuleChip rule={policy.sources.gradeScale} />}
                  </div>
                  <div className="border border-[#E4E7EC] rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="bg-[#F9FAFB] border-b border-[#E4E7EC] text-[12px] text-[#475467]">
                          <th className="py-2.5 px-4">Grade</th>
                          <th className="py-2.5 px-4 text-right">Points</th>
                          <th className="py-2.5 px-4 text-right">Min marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E7EC]">
                        {policy.gradeScale.map((g) => (
                          <tr key={g.grade}>
                            <td className="py-2 px-4 font-mono font-bold text-[#101828]">
                              {g.grade}
                            </td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums text-[#0F766E] font-semibold">
                              {g.points.toFixed(2)}
                            </td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums text-[#667085]">
                              ≥ {g.min}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Create New Policy Version Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create new policy version"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13px] font-medium text-[#344054] mb-1">
              Policy set name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Min regular CH
              </label>
              <input
                type="number"
                min={0}
                max={30}
                value={minCreditsPerTerm}
                onChange={(e) => setMinCreditsPerTerm(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Max regular CH
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={maxCreditsPerTerm}
                onChange={(e) => setMaxCreditsPerTerm(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Summer credit cap
              </label>
              <input
                type="number"
                min={0}
                max={15}
                value={maxSummerCredits}
                onChange={(e) => setMaxSummerCredits(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
              <label className="inline-flex items-center gap-1.5 mt-1.5 text-[12px] text-[#475467]">
                <input
                  type="checkbox"
                  checked={summerVerified}
                  onChange={(e) => setSummerVerified(e.target.checked)}
                />
                Mark summer cap verified
              </label>
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Repeat policy
              </label>
              <select
                value={repeatPolicy}
                onChange={(e) => setRepeatPolicy(e.target.value as RepeatPolicy)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] bg-white text-[13px]"
              >
                <option value="BEST_GRADE">BEST_GRADE</option>
                <option value="LATEST_GRADE">LATEST_GRADE</option>
              </select>
              <label className="inline-flex items-center gap-1.5 mt-1.5 text-[12px] text-[#475467]">
                <input
                  type="checkbox"
                  checked={repeatVerified}
                  onChange={(e) => setRepeatVerified(e.target.checked)}
                />
                Mark repeat policy verified
              </label>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Probation CGPA
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={4}
                value={probationBelowCgpa}
                onChange={(e) => setProbationBelowCgpa(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Dismiss after
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={dismissAfterProbations}
                onChange={(e) => setDismissAfterProbations(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#344054] mb-1">
                Max semesters
              </label>
              <input
                type="number"
                min={4}
                max={20}
                value={maxSemesters}
                onChange={(e) => setMaxSemesters(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-[13px] text-[#344054]">
            <input
              type="checkbox"
              checked={publishNow}
              onChange={(e) => setPublishNow(e.target.checked)}
            />
            Publish this policy version immediately
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Save version
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
