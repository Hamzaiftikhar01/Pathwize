import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CopyPlus,
  FileJson,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  EnginePolicy,
  EngineScheme,
  SchemeValidationReport,
} from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorBanner,
  Modal,
  SkeletonCard,
  StatusPill,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';

interface AdminSchemeRow {
  id: string;
  code: string;
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  intakeSeason: string;
  intakeYear: number;
  totalCredits: number;
  sourceDoc: string;
  sourceUrl: string | null;
  lastVerified: string;
  publishedAt: string | null;
  notes: string[];
  programCode: string;
  programName: string;
  policyName: string;
  policyVersion: number;
}

interface SchemeDetailResponse {
  scheme: {
    id: string;
    code: string;
    version: number;
    status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
    intakeSeason: string;
    intakeYear: number;
    totalCredits: number;
    sourceDoc: string;
    sourceUrl: string | null;
    lastVerified: string;
    notes: string[];
  };
  program: {
    id: string;
    code: string;
    name: string;
  };
  engineScheme: EngineScheme;
  policy: EnginePolicy;
}

interface AdminAuditLogRow {
  id: string;
  adminId: string;
  action: string;
  entity: string;
  entityId: string;
  diff: Record<string, unknown>;
  createdAt: string;
}

const CYCLIC_SAMPLE_JSON = JSON.stringify(
  {
    program: 'BSCS',
    scheme: 'FA26-BCS-CYCLE-TEST',
    intake: { season: 'FALL', year: 2026 },
    source: {
      document: 'Cycle Validation Test Pack',
      lastVerified: '2026-11-28',
    },
    summaryTable: { total: 6 },
    categories: [
      {
        key: 'CORE',
        name: 'Core',
        rule: 'ALL',
        choose: null,
        courses: ['CSC901', 'CSC902'],
      },
    ],
    courses: [
      {
        code: 'CSC901',
        title: 'Cyclic Test Course A',
        theory: 3,
        lab: 0,
        credits: 3,
        prereqs: [['CSC902']],
      },
      {
        code: 'CSC902',
        title: 'Cyclic Test Course B',
        theory: 3,
        lab: 0,
        credits: 3,
        prereqs: [['CSC901']],
      },
    ],
  },
  null,
  2
);

const VALID_DRAFT_SAMPLE_JSON = JSON.stringify(
  {
    program: 'BSSE',
    scheme: 'FA26-BSE-DRAFT',
    intake: { season: 'FALL', year: 2026 },
    source: {
      document: 'BSSE FA26 Draft Rule Pack',
      lastVerified: '2026-11-28',
    },
    summaryTable: { total: 10 },
    notes: ['Draft starter template for BSSE.'],
    categories: [
      {
        key: 'COMPUTING_CORE',
        name: 'Computing Core',
        rule: 'ALL',
        choose: null,
        courses: ['CSC103', 'CSC241', 'CSC291'],
      },
    ],
    courses: [
      {
        code: 'CSC103',
        title: 'Programming Fundamentals',
        theory: 3,
        lab: 1,
        credits: 4,
        prereqs: [],
        recommendedSemester: 1,
      },
      {
        code: 'CSC241',
        title: 'Object Oriented Programming',
        theory: 3,
        lab: 1,
        credits: 4,
        prereqs: [['CSC103']],
        recommendedSemester: 2,
      },
      {
        code: 'CSC291',
        title: 'Software Engineering Concepts',
        theory: 3,
        lab: 0,
        credits: 3,
        prereqs: [['CSC241']],
        recommendedSemester: 3,
      },
    ],
  },
  null,
  2
);

export function AdminSchemesPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [importOpen, setImportOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [importReport, setImportReport] = useState<SchemeValidationReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerValidation, setDrawerValidation] = useState<SchemeValidationReport | null>(null);
  const [editSourceDoc, setEditSourceDoc] = useState('');
  const [editCourseCode, setEditCourseCode] = useState('');
  const [editPrereqText, setEditPrereqText] = useState('');

  const schemesQuery = useQuery<AdminSchemeRow[]>({
    queryKey: ['admin-schemes'],
    queryFn: async () => {
      const res = await api.get<{ data: AdminSchemeRow[] }>('/admin/schemes');
      return res.data.data;
    },
  });

  const logsQuery = useQuery<AdminAuditLogRow[]>({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => {
      const res = await api.get<{ data: AdminAuditLogRow[] }>('/admin/audit-logs');
      return res.data.data;
    },
  });

  const detailQuery = useQuery<SchemeDetailResponse>({
    queryKey: ['admin-scheme-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () => {
      const res = await api.get<{ data: SchemeDetailResponse }>(`/admin/schemes/${selectedId}`);
      setEditSourceDoc(res.data.data.scheme.sourceDoc);
      return res.data.data;
    },
  });

  const importMutation = useMutation({
    mutationFn: async ({ raw, dryRun }: { raw: unknown; dryRun: boolean }) => {
      const res = await api.post<{
        data: { imported: boolean; report: SchemeValidationReport; scheme: AdminSchemeRow | null };
      }>(`/admin/schemes/import${dryRun ? '?dryRun=true' : ''}`, raw, {
        validateStatus: (status) => status < 500,
      });
      return res.data.data;
    },
    onSuccess: (data, vars) => {
      setImportReport(data.report);
      setImportError(null);
      if (data.imported && !vars.dryRun) {
        pushToast('Scheme imported as DRAFT.', 'success');
        void queryClient.invalidateQueries({ queryKey: ['admin-schemes'] });
        void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
        setImportOpen(false);
        setJsonText('');
      } else if (!data.report.valid) {
        pushToast('Validation found blocking errors. Review report below.', 'error');
      } else {
        pushToast('Dry-run passed with zero errors.', 'info');
      }
    },
    onError: (err) => {
      setImportError(extractApiError(err).message);
    },
  });

  const validateMutation = useMutation({
    mutationFn: async (schemeId: string) => {
      const res = await api.post<{ data: SchemeValidationReport }>(
        `/admin/schemes/${schemeId}/validate`
      );
      return res.data.data;
    },
    onSuccess: (report) => {
      setDrawerValidation(report);
      pushToast(
        report.valid ? 'Scheme passed all validation checks.' : 'Validation found blocking errors.',
        report.valid ? 'success' : 'error'
      );
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const publishMutation = useMutation({
    mutationFn: async (schemeId: string) => {
      const res = await api.post(`/admin/schemes/${schemeId}/publish`);
      return res.data;
    },
    onSuccess: () => {
      pushToast('Scheme published and locked as immutable.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-schemes'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-scheme-detail', selectedId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const newVersionMutation = useMutation({
    mutationFn: async (schemeId: string) => {
      const res = await api.post<{ data: { id: string; version: number } }>(
        `/admin/schemes/${schemeId}/new-version`
      );
      return res.data.data;
    },
    onSuccess: (created) => {
      pushToast(`Draft v${created.version} created from published scheme.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-schemes'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      setSelectedId(created.id);
      setDrawerValidation(null);
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const patchDraftMutation = useMutation({
    mutationFn: async ({
      schemeId,
      payload,
    }: {
      schemeId: string;
      payload: {
        sourceDoc?: string;
        coursePrereqs?: { courseCode: string; prereqs: string[][] }[];
      };
    }) => {
      const res = await api.patch(`/admin/schemes/${schemeId}`, payload);
      return res.data;
    },
    onSuccess: () => {
      pushToast('Draft scheme updated.', 'success');
      setDrawerValidation(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-schemes'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-scheme-detail', selectedId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const handleRunImport = (dryRun: boolean) => {
    setImportError(null);
    setImportReport(null);
    try {
      const parsed: unknown = JSON.parse(jsonText);
      importMutation.mutate({ raw: parsed, dryRun });
    } catch {
      setImportError('Invalid JSON syntax. Please fix formatting before validating.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonText(reader.result);
        setImportReport(null);
        setImportError(null);
      }
    };
    reader.readAsText(file);
  };

  const detailCourses = useMemo(() => {
    if (!detailQuery.data) return [];
    return Object.values(detailQuery.data.engineScheme.courses).sort((a, b) =>
      a.code.localeCompare(b.code)
    );
  }, [detailQuery.data]);

  const handleSavePrereq = () => {
    if (!selectedId || !editCourseCode) return;
    // Syntax: comma-separated AND groups, pipe-separated OR inside a group. e.g. "CSC103, MTH104|MTH105"
    const trimmed = editPrereqText.trim();
    const groups =
      trimmed.length === 0
        ? []
        : trimmed
            .split(',')
            .map((g) =>
              g
                .split('|')
                .map((c) => c.trim().toUpperCase())
                .filter(Boolean)
            )
            .filter((g) => g.length > 0);
    patchDraftMutation.mutate({
      schemeId: selectedId,
      payload: {
        coursePrereqs: [{ courseCode: editCourseCode, prereqs: groups }],
      },
    });
  };

  return (
    <AppShell
      eyebrow="Rule Administration"
      title="Schemes of study"
      actions={
        <Button
          onClick={() => {
            setImportReport(null);
            setImportError(null);
            setImportOpen(true);
          }}
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          Import JSON
        </Button>
      }
    >
      <div className="space-y-6">
        {schemesQuery.isError && (
          <ErrorBanner
            message={extractApiError(schemesQuery.error).message}
            onRetry={() => void schemesQuery.refetch()}
          />
        )}

        {schemesQuery.isLoading ? (
          <SkeletonCard rows={5} />
        ) : !schemesQuery.data || schemesQuery.data.length === 0 ? (
          <EmptyState
            title="No schemes loaded"
            description="Import a department scheme JSON file to begin managing rules."
            action={<Button onClick={() => setImportOpen(true)}>Import JSON</Button>}
          />
        ) : (
          <Card
            title="Department scheme versions"
            subtitle="Published schemes are immutable. Create a new draft version to modify rules or prerequisites."
            noPadding
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-y border-[#E4E7EC] bg-[#F9FAFB] text-[12px] font-medium text-[#475467]">
                    <th className="py-3 px-6">Program</th>
                    <th className="py-3 px-4">Scheme</th>
                    <th className="py-3 px-4">Version</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total CH</th>
                    <th className="py-3 px-4">Last verified</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC] text-[14px]">
                  {schemesQuery.data.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="py-3.5 px-6 font-medium text-[#101828] whitespace-nowrap">
                        <span className="font-mono font-semibold text-[#0F766E]">
                          {row.programCode}
                        </span>
                        <span className="text-[12px] text-[#667085] block">
                          {row.intakeSeason} {row.intakeYear}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[13px] font-semibold text-[#101828] whitespace-nowrap">
                        {row.code}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[13px] tabular-nums text-[#475467]">
                        v{row.version}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusPill status={row.status} />
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[13px] tabular-nums text-right text-[#101828]">
                        {row.totalCredits}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[12px] text-[#667085] whitespace-nowrap">
                        {row.lastVerified.slice(0, 10)}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSelectedId(row.id);
                              setDrawerValidation(null);
                              setEditCourseCode('');
                              setEditPrereqText('');
                            }}
                          >
                            {row.status === 'DRAFT' ? 'Inspect & edit' : 'Inspect'}
                          </Button>
                          {row.status === 'PUBLISHED' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={newVersionMutation.isPending}
                              onClick={() => newVersionMutation.mutate(row.id)}
                            >
                              <CopyPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              New version
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* Recent Admin Audit Log */}
        <Card
          title="Recent rule-change audit log"
          subtitle="Every import, edit, publish, and policy change is logged with admin identity and diff."
          noPadding
        >
          {logsQuery.isLoading ? (
            <div className="p-6">
              <div className="h-12 bg-[#F2F4F7] rounded-lg animate-pulse" />
            </div>
          ) : !logsQuery.data || logsQuery.data.length === 0 ? (
            <div className="px-6 py-8 text-[13px] text-[#667085]">
              No administrative changes have been logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-y border-[#E4E7EC] bg-[#F9FAFB] text-[12px] font-medium text-[#475467]">
                    <th className="py-2.5 px-6">Action</th>
                    <th className="py-2.5 px-4">Entity</th>
                    <th className="py-2.5 px-4">Target ID</th>
                    <th className="py-2.5 px-6 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC] text-[13px]">
                  {logsQuery.data.slice(0, 12).map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-6 font-mono font-semibold text-[#101828]">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-[#475467]">{log.entity}</td>
                      <td className="py-3 px-4 font-mono text-[12px] text-[#667085]">
                        {log.entityId}
                      </td>
                      <td className="py-3 px-6 text-right font-mono text-[12px] text-[#667085]">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Import JSON Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import scheme JSON"
      >
        <div className="space-y-4">
          <p className="text-[13px] text-[#475467]">
            Upload or paste a department scheme JSON file. Pathwise validates schema, prerequisite
            references, DAG acyclicity, and credit arithmetic before saving as a DRAFT.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 h-9 rounded-[10px] border border-[#D0D5DD] bg-white text-[13px] font-medium text-[#101828] hover:bg-[#F9FAFB] cursor-pointer">
              <FileJson className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
              <span>Choose .json file</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setJsonText(VALID_DRAFT_SAMPLE_JSON);
                setImportReport(null);
                setImportError(null);
              }}
            >
              Load valid sample
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setJsonText(CYCLIC_SAMPLE_JSON);
                setImportReport(null);
                setImportError(null);
              }}
            >
              Load cyclic test
            </Button>
          </div>

          <div>
            <label
              htmlFor="scheme-json-input"
              className="block text-[12px] font-medium text-[#344054] mb-1.5"
            >
              Scheme JSON payload
            </label>
            <textarea
              id="scheme-json-input"
              rows={10}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='{ "program": "BSCS", "scheme": "FA26-BCS", ... }'
              className="w-full rounded-xl border border-[#D0D5DD] p-3 font-mono text-[12px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          {importError && <ErrorBanner message={importError} />}

          {importReport && (
            <div className="space-y-3 rounded-xl border border-[#E4E7EC] p-4 bg-[#F9FAFB]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  {importReport.valid ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#067647]" />
                      <span className="text-[#067647]">Validation passed</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-[#B42318]" />
                      <span className="text-[#B42318]">
                        Validation failed ({importReport.errors.length} error
                        {importReport.errors.length === 1 ? '' : 's'})
                      </span>
                    </>
                  )}
                </div>
                <span className="font-mono text-[12px] text-[#667085] tabular-nums">
                  Min CH: {importReport.computedMinCredits}
                </span>
              </div>

              {importReport.errors.length > 0 && (
                <ul className="space-y-1.5">
                  {importReport.errors.map((err, i) => (
                    <li
                      key={`${err.code}-${i}`}
                      className="text-[12px] text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-lg px-3 py-2"
                    >
                      <span className="font-mono font-semibold mr-1.5">[{err.code}]</span>
                      {err.message}
                      {err.path && err.path.length > 0 && (
                        <div className="font-mono text-[11px] mt-1 font-semibold">
                          Path: {err.path.join(' → ')}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {importReport.warnings.length > 0 && (
                <ul className="space-y-1.5">
                  {importReport.warnings.map((w, i) => (
                    <li
                      key={`${w.code}-${i}`}
                      className="text-[12px] text-[#B54708] bg-[#FFFAEB] border border-[#FEDF89] rounded-lg px-3 py-2 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <span className="font-mono font-semibold mr-1">[{w.code}]</span>
                        {w.message}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              disabled={!jsonText.trim() || importMutation.isPending}
              onClick={() => handleRunImport(true)}
            >
              Dry-run validate
            </Button>
            <Button
              disabled={!jsonText.trim() || importMutation.isPending}
              onClick={() => handleRunImport(false)}
            >
              Validate & save draft
            </Button>
          </div>
        </div>
      </Modal>

      {/* Scheme Detail & Editor Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={
          detailQuery.data
            ? `${detailQuery.data.scheme.code} · v${detailQuery.data.scheme.version}`
            : 'Loading scheme…'
        }
        subtitle={
          detailQuery.data
            ? `${detailQuery.data.program.code} · ${detailQuery.data.scheme.intakeSeason} ${detailQuery.data.scheme.intakeYear}`
            : undefined
        }
      >
        {detailQuery.isLoading ? (
          <SkeletonCard rows={4} />
        ) : detailQuery.isError ? (
          <ErrorBanner message={extractApiError(detailQuery.error).message} />
        ) : detailQuery.data ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E4E7EC]">
              <StatusPill status={detailQuery.data.scheme.status} />
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={validateMutation.isPending}
                  onClick={() => validateMutation.mutate(detailQuery.data.scheme.id)}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Validate
                </Button>
                {detailQuery.data.scheme.status === 'DRAFT' ? (
                  <Button
                    size="sm"
                    disabled={
                      publishMutation.isPending ||
                      (drawerValidation !== null && !drawerValidation.valid)
                    }
                    onClick={() => publishMutation.mutate(detailQuery.data.scheme.id)}
                  >
                    Publish
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={newVersionMutation.isPending}
                    onClick={() => newVersionMutation.mutate(detailQuery.data.scheme.id)}
                  >
                    <CopyPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    New draft version
                  </Button>
                )}
              </div>
            </div>

            {detailQuery.data.scheme.status === 'PUBLISHED' && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC] text-[12px] text-[#475467]">
                <Lock className="w-4 h-4 text-[#667085] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Published schemes are immutable so historical student audits remain reproducible.
                  Click <strong>New draft version</strong> to edit.
                </span>
              </div>
            )}

            {drawerValidation && (
              <div
                className={`p-3.5 rounded-xl border text-[12px] space-y-2 ${
                  drawerValidation.valid
                    ? 'bg-[#ECFDF3] border-[#ABEFC6] text-[#067647]'
                    : 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
                }`}
              >
                <div className="font-semibold">
                  {drawerValidation.valid
                    ? `Valid DAG · Computed minimum: ${drawerValidation.computedMinCredits} CH`
                    : `${drawerValidation.errors.length} blocking error(s) found`}
                </div>
                {drawerValidation.errors.map((e, i) => (
                  <div key={i} className="font-mono text-[11px]">
                    [{e.code}] {e.message}
                  </div>
                ))}
                {drawerValidation.warnings.map((w, i) => (
                  <div key={i} className="text-[#B54708] bg-[#FFFAEB] rounded px-2 py-1">
                    [{w.code}] {w.message}
                  </div>
                ))}
              </div>
            )}

            {/* Metadata */}
            <div className="space-y-2">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                Source Document
              </div>
              {detailQuery.data.scheme.status === 'DRAFT' ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editSourceDoc}
                    onChange={(e) => setEditSourceDoc(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-[10px] border border-[#D0D5DD] text-[13px] text-[#101828]"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={patchDraftMutation.isPending}
                    onClick={() =>
                      patchDraftMutation.mutate({
                        schemeId: detailQuery.data.scheme.id,
                        payload: { sourceDoc: editSourceDoc },
                      })
                    }
                  >
                    Save
                  </Button>
                </div>
              ) : (
                <div className="text-[13px] text-[#101828]">
                  {detailQuery.data.scheme.sourceDoc}
                </div>
              )}
              <div className="text-[12px] text-[#667085] font-mono">
                Total credits: {detailQuery.data.scheme.totalCredits} CH · Verified{' '}
                {detailQuery.data.scheme.lastVerified.slice(0, 10)}
              </div>
            </div>

            {/* Draft Prerequisite Editor */}
            {detailQuery.data.scheme.status === 'DRAFT' && (
              <div className="p-4 rounded-xl border border-[#E4E7EC] bg-[#F9FAFB] space-y-3">
                <div className="text-[13px] font-semibold text-[#101828]">
                  Edit course prerequisites (DRAFT)
                </div>
                <select
                  value={editCourseCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    setEditCourseCode(code);
                    const course = detailQuery.data.engineScheme.courses[code];
                    if (course) {
                      setEditPrereqText(course.prereqs.map((g) => g.join('|')).join(', '));
                    }
                  }}
                  className="w-full h-9 px-3 rounded-[10px] border border-[#D0D5DD] bg-white text-[13px] font-mono"
                >
                  <option value="">Select course…</option>
                  {detailCourses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
                {editCourseCode && (
                  <>
                    <div>
                      <label className="block text-[11px] text-[#667085] mb-1">
                        CNF groups: comma = AND, pipe = OR (e.g. <code>CSC103, MTH104|MTH105</code>)
                      </label>
                      <input
                        type="text"
                        value={editPrereqText}
                        onChange={(e) => setEditPrereqText(e.target.value)}
                        placeholder="Leave empty for no prerequisites"
                        className="w-full h-9 px-3 rounded-[10px] border border-[#D0D5DD] bg-white text-[13px] font-mono"
                      />
                    </div>
                    <Button
                      size="sm"
                      disabled={patchDraftMutation.isPending}
                      onClick={handleSavePrereq}
                    >
                      Save prerequisites
                    </Button>
                  </>
                )}
              </div>
            )}

            {/* Categories summary */}
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                Categories ({detailQuery.data.engineScheme.categories.length})
              </div>
              {detailQuery.data.engineScheme.categories.map((cat) => (
                <div
                  key={cat.key}
                  className="p-3 rounded-xl border border-[#E4E7EC] bg-white space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#101828]">{cat.name}</span>
                    <span className="font-mono text-[11px] text-[#667085]">
                      {cat.rule === 'CHOOSE_N' ? `Choose ${cat.choose}` : 'All'} ·{' '}
                      {cat.courses.length} courses
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {cat.courses.map((code) => (
                      <span
                        key={code}
                        className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[#344054]"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Drawer>
    </AppShell>
  );
}
