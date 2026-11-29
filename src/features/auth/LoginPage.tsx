import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import {
  Button,
  Disclaimer,
  ErrorBanner,
  PathwiseLogo,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';
import campusPanorama from '../../assets/images/islamabad_campus_panorama_1795911833193.jpg';

export function LoginPage() {
  const { refetchMe, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // First-run admin bootstrap state
  const [needsAdminBootstrap, setNeedsAdminBootstrap] = useState(false);
  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [adminName, setAdminName] = useState('Department Admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  useEffect(() => {
    api
      .get<{ data: { needsBootstrap: boolean } }>('/auth/admin-bootstrap-status')
      .then((res) => setNeedsAdminBootstrap(res.data.data.needsBootstrap))
      .catch(() => setNeedsAdminBootstrap(false));
  }, []);

  const routeAfterAuth = (role: string, needsOnboarding: boolean) => {
    if (role === 'ADMIN') {
      navigate('/admin/schemes');
    } else if (needsOnboarding) {
      navigate('/onboarding');
    } else {
      navigate('/dashboard');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFieldErrors({});
    try {
      const res = await api.post<{
        data: { user: { role: string }; needsOnboarding: boolean };
      }>('/auth/login', { email, password });
      await refetchMe();
      routeAfterAuth(res.data.data.user.role, res.data.data.needsOnboarding);
    } catch (err) {
      const parsed = extractApiError(err);
      setErrorMsg(parsed.message);
      setFieldErrors(parsed.fields ?? {});
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const data = await signInWithGoogle();
      if (data) {
        routeAfterAuth(data.user.role, data.needsOnboarding);
      }
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoStudent = async (student: 'ayesha' | 'bilal') => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.post('/auth/demo-student', { student });
      await refetchMe();
      navigate('/dashboard');
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFieldErrors({});
    try {
      await api.post('/auth/admin-bootstrap', {
        fullName: adminName,
        email: adminEmail,
        password: adminPassword,
      });
      await refetchMe();
      navigate('/admin/schemes');
    } catch (err) {
      const parsed = extractApiError(err);
      setErrorMsg(parsed.message);
      setFieldErrors(parsed.fields ?? {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center px-4 py-10">
      <div className="mb-6">
        <Link to="/">
          <PathwiseLogo />
        </Link>
      </div>

      <div className="w-full max-w-[440px] bg-white border border-[#E4E7EC] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.05)] overflow-hidden">
        <div className="relative h-36 sm:h-40 w-full bg-[#101828]">
          <img
            src={campusPanorama}
            alt="COMSATS University Islamabad Park Road Campus"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101828]/85 via-[#101828]/30 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 px-6 sm:px-8 pb-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/80">
              COMSATS UNIVERSITY ISLAMABAD
            </div>
            <div className="text-[16px] font-semibold text-white mt-0.5">
              Islamabad Campus · Student &amp; Demo Portal
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8">
        {!showAdminSetup ? (
          <>
            <div className="mb-6">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#667085]">
                SIGN IN
              </div>
              <h1 className="text-[22px] font-semibold text-[#101828] mt-1">
                Welcome back
              </h1>
              <p className="text-[13px] text-[#667085] mt-1">
                Sign in to view your degree audit, roadmap, and simulations.
              </p>
            </div>

            {errorMsg && (
              <div className="mb-4">
                <ErrorBanner message={errorMsg} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@student.edu"
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                />
                {fieldErrors.email && (
                  <p className="text-[12px] text-[#B42318] mt-1">{fieldErrors.email}</p>
                )}
              </div>

              <div>
                <label htmlFor="login-password" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                />
                {fieldErrors.password && (
                  <p className="text-[12px] text-[#B42318] mt-1">{fieldErrors.password}</p>
                )}
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E4E7EC]" />
              <span className="text-[12px] text-[#667085]">or</span>
              <div className="h-px flex-1 bg-[#E4E7EC]" />
            </div>

            <Button
              variant="secondary"
              className="w-full"
              onClick={handleGoogleSignIn}
              disabled={submitting}
            >
              Continue with Google
            </Button>

            {/* Quick demo student access */}
            <div className="mt-6 pt-5 border-t border-[#E4E7EC]">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085] mb-2.5">
                INSTANT DEMO ACCOUNTS (STUDENT)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDemoStudent('ayesha')}
                  disabled={submitting}
                >
                  Ayesha · BSCS FA24
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDemoStudent('bilal')}
                  disabled={submitting}
                >
                  Bilal · BSAI FA26
                </Button>
              </div>
            </div>

            {needsAdminBootstrap && (
              <div className="mt-4 pt-4 border-t border-[#E4E7EC]">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setShowAdminSetup(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 text-[13px] font-medium text-[#0F766E] hover:underline cursor-pointer"
                >
                  <Shield className="w-4 h-4" aria-hidden="true" />
                  <span>First-run setup: Claim Department Admin account</span>
                </button>
              </div>
            )}

            <p className="text-center text-[13px] text-[#667085] mt-6">
              New to Pathwise?{' '}
              <Link to="/register" className="font-semibold text-[#0F766E] hover:underline">
                Create an account
              </Link>
            </p>
          </>
        ) : (
          <>
            <div className="mb-6">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#0F766E]">
                ONE-TIME SETUP
              </div>
              <h1 className="text-[20px] font-semibold text-[#101828] mt-1">
                Claim Admin Account
              </h1>
              <p className="text-[13px] text-[#667085] mt-1">
                Create the department rule administrator account. This setup locks permanently once
                claimed.
              </p>
            </div>

            {errorMsg && (
              <div className="mb-4">
                <ErrorBanner message={errorMsg} />
              </div>
            )}

            <form onSubmit={handleAdminBootstrap} className="space-y-4">
              <div>
                <label htmlFor="adm-name" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Admin full name
                </label>
                <input
                  id="adm-name"
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
                />
              </div>
              <div>
                <label htmlFor="adm-email" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Admin email
                </label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@pathwise.edu"
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
                />
                {fieldErrors.email && (
                  <p className="text-[12px] text-[#B42318] mt-1">{fieldErrors.email}</p>
                )}
              </div>
              <div>
                <label htmlFor="adm-pass" className="block text-[13px] font-medium text-[#344054] mb-1.5">
                  Admin password (min 8 chars)
                </label>
                <input
                  id="adm-pass"
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
                />
                {fieldErrors.password && (
                  <p className="text-[12px] text-[#B42318] mt-1">{fieldErrors.password}</p>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setShowAdminSetup(false)}
                >
                  Back
                </Button>
                <Button type="submit" className="flex-1" disabled={submitting}>
                  {submitting ? 'Creating...' : 'Create Admin'}
                </Button>
              </div>
            </form>
          </>
        )}
        </div>
      </div>

      <div className="w-full max-w-[440px]">
        <Disclaimer />
      </div>
    </div>
  );
}
