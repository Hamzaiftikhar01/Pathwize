import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { Season, StudiesTrack } from '../../../shared/types.ts';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  ErrorBanner,
  Modal,
  useToast,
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
  }[];
}

export function ProfilePage() {
  const { me, refetchMe, logout } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(me?.profile?.fullName ?? me?.user.fullName ?? '');
  const [schemeId, setSchemeId] = useState(me?.profile?.schemeId ?? '');
  const [intakeSeason, setIntakeSeason] = useState<Season>(me?.profile?.intakeSeason ?? 'FALL');
  const [intakeYear, setIntakeYear] = useState<number>(me?.profile?.intakeYear ?? 2024);
  const [preMedical, setPreMedical] = useState<boolean>(me?.profile?.preMedical ?? false);
  const [studiesTrack, setStudiesTrack] = useState<StudiesTrack>(
    me?.profile?.studiesTrack ?? 'ISLAMIC_STUDIES'
  );

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  // Delete modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(() => {
    if (me?.profile) {
      setFullName(me.profile.fullName);
      setSchemeId(me.profile.schemeId);
      setIntakeSeason(me.profile.intakeSeason);
      setIntakeYear(me.profile.intakeYear);
      setPreMedical(me.profile.preMedical);
      setStudiesTrack(me.profile.studiesTrack);
    }
  }, [me]);

  const programsQuery = useQuery<ProgramOption[]>({
    queryKey: ['programs'],
    queryFn: async () => {
      const res = await api.get<{ data: ProgramOption[] }>('/programs');
      return res.data.data;
    },
  });

  const allSchemes = (programsQuery.data ?? []).flatMap((p) =>
    p.schemes.map((s) => ({ ...s, programCode: p.code, programName: p.name }))
  );

  const updateProfileMutation = useMutation({
    mutationFn: async () => {
      await api.put('/me/profile', {
        fullName,
        schemeId,
        intakeSeason,
        intakeYear,
        preMedical,
        studiesTrack,
      });
    },
    onSuccess: async () => {
      await refetchMe();
      pushToast('Academic profile updated.');
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const passwordMutation = useMutation({
    mutationFn: async () => {
      setPwError(null);
      await api.post('/me/password', { currentPassword, newPassword });
    },
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      pushToast('Password updated.');
    },
    onError: (err) => setPwError(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await api.delete('/me');
    },
    onSuccess: async () => {
      await logout();
      navigate('/');
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  return (
    <AppShell eyebrow="ACCOUNT" title="Profile & Degree Settings">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card
          className="lg:col-span-7"
          title="Degree Profile"
          subtitle="Changing your intake scheme or background track recalculates your degree audit immediately."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateProfileMutation.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="prof-name" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Full name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
              />
            </div>

            <div>
              <label htmlFor="prof-scheme" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                Program & published intake scheme
              </label>
              <select
                id="prof-scheme"
                value={schemeId}
                onChange={(e) => setSchemeId(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
              >
                {allSchemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.programCode} — {s.code} (v{s.version})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="prof-season" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Intake season
                </label>
                <select
                  id="prof-season"
                  value={intakeSeason}
                  onChange={(e) => setIntakeSeason(e.target.value as Season)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
                >
                  <option value="FALL">Fall</option>
                  <option value="SPRING">Spring</option>
                </select>
              </div>
              <div>
                <label htmlFor="prof-year" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Intake year
                </label>
                <input
                  id="prof-year"
                  type="number"
                  min={2018}
                  max={2035}
                  value={intakeYear}
                  onChange={(e) => setIntakeYear(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label htmlFor="prof-track" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Studies track
                </label>
                <select
                  id="prof-track"
                  value={studiesTrack}
                  onChange={(e) => setStudiesTrack(e.target.value as StudiesTrack)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] bg-white"
                >
                  <option value="ISLAMIC_STUDIES">Islamic Studies (HUM112)</option>
                  <option value="ETHICS">Ethics (HUM116)</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[#344054] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preMedical}
                    onChange={(e) => setPreMedical(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>Pre-Medical background (MTH091/092)</span>
                </label>
              </div>
            </div>

            <div className="pt-2">
              <Button type="submit" disabled={updateProfileMutation.isPending}>
                {updateProfileMutation.isPending ? 'Saving...' : 'Save profile changes'}
              </Button>
            </div>
          </form>
        </Card>

        <div className="lg:col-span-5 space-y-6">
          <Card title="Change Password" subtitle={`Signed in as ${me?.user.email}`}>
            {pwError && (
              <div className="mb-3">
                <ErrorBanner message={pwError} />
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                passwordMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label htmlFor="pw-cur" className="block text-[13px] font-medium text-[#344054] mb-1">
                  Current password
                </label>
                <input
                  id="pw-cur"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
                />
              </div>
              <div>
                <label htmlFor="pw-new" className="block text-[13px] font-medium text-[#344054] mb-1">
                  New password (min 8 characters)
                </label>
                <input
                  id="pw-new"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
                />
              </div>
              <Button variant="secondary" type="submit" disabled={passwordMutation.isPending}>
                Update password
              </Button>
            </form>
          </Card>

          <Card
            title="Delete Account"
            subtitle="Permanently removes your profile, academic record, plans, and simulations."
          >
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete my account
            </Button>
          </Card>
        </div>
      </div>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Confirm Account Deletion">
        <div className="space-y-4">
          <p className="text-[14px] text-[#344054]">
            This action cannot be undone. Type <strong className="font-mono">DELETE</strong> below
            to permanently erase your account and all academic records.
          </p>
          <input
            type="text"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="Type DELETE"
            className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] font-mono"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteConfirm !== 'DELETE' || deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              Permanently delete
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
