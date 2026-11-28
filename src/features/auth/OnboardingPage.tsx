import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import type { Season, StudiesTrack } from '../../../shared/types.ts';
import {
  Button,
  Disclaimer,
  ErrorBanner,
  PathwiseLogo,
  SkeletonCard,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';

interface ProgramOption {
  id: string;
  code: string;
  name: string;
  schemes: {
    id: string;
    code: string;
    version: number;
    intakeSeason: Season;
    intakeYear: number;
    totalCredits: number;
  }[];
}

export function OnboardingPage() {
  const { me, refetchMe } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedProgramCode, setSelectedProgramCode] = useState<string>('');
  const [schemeId, setSchemeId] = useState<string>('');
  const [intakeSeason, setIntakeSeason] = useState<Season>('FALL');
  const [intakeYear, setIntakeYear] = useState<number>(2024);
  const [preMedical, setPreMedical] = useState<boolean>(false);
  const [studiesTrack, setStudiesTrack] = useState<StudiesTrack>('ISLAMIC_STUDIES');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: programs, isLoading, error } = useQuery<ProgramOption[]>({
    queryKey: ['programs'],
    queryFn: async () => {
      const res = await api.get<{ data: ProgramOption[] }>('/programs');
      return res.data.data;
    },
  });

  const selectedProgram = useMemo(
    () => programs?.find((p) => p.code === selectedProgramCode) ?? null,
    [programs, selectedProgramCode]
  );

  const handleSelectProgram = (prog: ProgramOption) => {
    if (prog.schemes.length === 0) return;
    setSelectedProgramCode(prog.code);
    const first = prog.schemes[0];
    setSchemeId(first.id);
    setIntakeSeason(first.intakeSeason);
    setIntakeYear(first.intakeYear);
  };

  const handleComplete = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.put('/me/profile', {
        fullName: me?.user.fullName || 'Student',
        schemeId,
        intakeSeason,
        intakeYear,
        preMedical,
        studiesTrack,
      });
      await refetchMe();
      navigate('/dashboard');
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center px-4 py-10">
      <div className="mb-6">
        <PathwiseLogo />
      </div>

      <div className="w-full max-w-[600px] bg-white border border-[#E4E7EC] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.05)] p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#E4E7EC]">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#0F766E]">
              STEP {step} OF 3
            </div>
            <h1 className="text-[20px] font-semibold text-[#101828] mt-0.5">
              {step === 1
                ? 'Choose your degree program'
                : step === 2
                  ? 'Confirm your intake scheme'
                  : 'Academic background'}
            </h1>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((s) => (
              <span
                key={s}
                className={`h-2 w-8 rounded-full ${
                  s <= step ? 'bg-[#0F766E]' : 'bg-[#EAECF0]'
                }`}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="mt-4">
            <ErrorBanner message={extractApiError(error).message} />
          </div>
        )}
        {errorMsg && (
          <div className="mt-4">
            <ErrorBanner message={errorMsg} />
          </div>
        )}

        <div className="py-6">
          {isLoading ? (
            <SkeletonCard rows={3} />
          ) : step === 1 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(programs ?? []).map((prog) => {
                const disabled = prog.schemes.length === 0;
                const active = selectedProgramCode === prog.code;
                return (
                  <button
                    key={prog.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectProgram(prog)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      active
                        ? 'border-[#0F766E] bg-[#E6F4F1]/60'
                        : 'border-[#E4E7EC] bg-white hover:border-[#98A2B3]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[13px] font-bold text-[#0F766E]">
                        {prog.code}
                      </span>
                      {active && <Check className="w-4 h-4 text-[#0F766E]" />}
                    </div>
                    <div className="text-[15px] font-semibold text-[#101828] mt-1">
                      {prog.name}
                    </div>
                    <div className="text-[12px] text-[#667085] mt-1">
                      {disabled
                        ? 'Scheme not yet published'
                        : `${prog.schemes.length} published scheme${prog.schemes.length > 1 ? 's' : ''}`}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <div>
                <label htmlFor="onb-scheme" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Published Scheme of Studies ({selectedProgram?.code})
                </label>
                <select
                  id="onb-scheme"
                  value={schemeId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSchemeId(nextId);
                    const found = selectedProgram?.schemes.find((s) => s.id === nextId);
                    if (found) {
                      setIntakeSeason(found.intakeSeason);
                      setIntakeYear(found.intakeYear);
                    }
                  }}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
                >
                  {(selectedProgram?.schemes ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} (v{s.version}) · {s.totalCredits} CH
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="onb-season" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                    Intake season
                  </label>
                  <select
                    id="onb-season"
                    value={intakeSeason}
                    onChange={(e) => setIntakeSeason(e.target.value as Season)}
                    className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
                  >
                    <option value="FALL">Fall</option>
                    <option value="SPRING">Spring</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="onb-year" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                    Intake year
                  </label>
                  <input
                    id="onb-year"
                    type="number"
                    min={2018}
                    max={2032}
                    value={intakeYear}
                    onChange={(e) => setIntakeYear(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] tabular-nums"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <div className="text-[14px] font-medium text-[#101828] mb-2">
                  Did you enter from a Pre-Medical (F.Sc Pre-Med) background?
                </div>
                <p className="text-[12px] text-[#667085] mb-3">
                  Pre-Medical students must complete non-credit deficiency math courses (MTH091,
                  MTH092).
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { value: false, label: 'No (Pre-Eng / ICS / A-Level Math)' },
                    { value: true, label: 'Yes (Pre-Medical background)' },
                  ].map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setPreMedical(opt.value)}
                      className={`p-3 rounded-xl border text-[13px] font-medium text-left cursor-pointer ${
                        preMedical === opt.value
                          ? 'border-[#0F766E] bg-[#E6F4F1]/60 text-[#0F766E]'
                          : 'border-[#E4E7EC] text-[#344054]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[14px] font-medium text-[#101828] mb-2">
                  Compulsory studies track
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { value: 'ISLAMIC_STUDIES' as StudiesTrack, label: 'Islamic Studies (HUM112)' },
                    { value: 'ETHICS' as StudiesTrack, label: 'Ethics (HUM116)' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStudiesTrack(opt.value)}
                      className={`p-3 rounded-xl border text-[13px] font-medium text-left cursor-pointer ${
                        studiesTrack === opt.value
                          ? 'border-[#0F766E] bg-[#E6F4F1]/60 text-[#0F766E]'
                          : 'border-[#E4E7EC] text-[#344054]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#E4E7EC]">
          {step > 1 ? (
            <Button variant="secondary" onClick={() => setStep((s) => (s - 1) as 1 | 2)}>
              Back
            </Button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <Button
              disabled={step === 1 ? !selectedProgramCode : !schemeId}
              onClick={() => setStep((s) => (s + 1) as 2 | 3)}
            >
              Continue
            </Button>
          ) : (
            <Button onClick={handleComplete} disabled={saving}>
              {saving ? 'Saving profile...' : 'Finish setup'}
            </Button>
          )}
        </div>
      </div>

      <div className="w-full max-w-[600px]">
        <Disclaimer />
      </div>
    </div>
  );
}
