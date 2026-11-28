import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  Disclaimer,
  ErrorBanner,
  PathwiseLogo,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';

export function RegisterPage() {
  const { refetchMe, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFieldErrors({});
    try {
      await api.post('/auth/register', { fullName, email, password });
      await refetchMe();
      navigate('/onboarding');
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
        navigate(data.needsOnboarding ? '/onboarding' : '/dashboard');
      }
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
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

      <div className="w-full max-w-[420px] bg-white border border-[#E4E7EC] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.05)] p-6 sm:p-8">
        <div className="mb-6">
          <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#667085]">
            STUDENT REGISTRATION
          </div>
          <h1 className="text-[22px] font-semibold text-[#101828] mt-1">
            Create your account
          </h1>
          <p className="text-[13px] text-[#667085] mt-1">
            Only your name, email, and degree choices are stored. No roll number or portal password
            is ever asked.
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4">
            <ErrorBanner message={errorMsg} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-[13px] font-medium text-[#344054] mb-1.5">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Zainab Tariq"
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
            />
            {fieldErrors.fullName && (
              <p className="text-[12px] text-[#B42318] mt-1">{fieldErrors.fullName}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-[13px] font-medium text-[#344054] mb-1.5">
              Email address
            </label>
            <input
              id="reg-email"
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
            <label htmlFor="reg-password" className="block text-[13px] font-medium text-[#344054] mb-1.5">
              Password (minimum 8 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Choose a strong password"
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
            />
            {fieldErrors.password && (
              <p className="text-[12px] text-[#B42318] mt-1">{fieldErrors.password}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Creating account...' : 'Create account'}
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
          Sign up with Google
        </Button>

        <p className="text-center text-[13px] text-[#667085] mt-6">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#0F766E] hover:underline">
            Sign in
          </Link>
        </p>
      </div>

      <div className="w-full max-w-[420px]">
        <Disclaimer />
      </div>
    </div>
  );
}
