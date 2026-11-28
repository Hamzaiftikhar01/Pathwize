import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/ui/index.tsx';
import { AuthProvider, useAuth } from './lib/authContext.tsx';
import { LandingPage } from './features/public/LandingPage.tsx';
import { LoginPage } from './features/auth/LoginPage.tsx';
import { RegisterPage } from './features/auth/RegisterPage.tsx';
import { OnboardingPage } from './features/auth/OnboardingPage.tsx';
import { DashboardPage } from './features/dashboard/DashboardPage.tsx';
import { RecordPage } from './features/record/RecordPage.tsx';
import { AuditPage } from './features/audit/AuditPage.tsx';
import { PlannerPage } from './features/planner/PlannerPage.tsx';
import { SimulatePage } from './features/simulate/SimulatePage.tsx';
import { ProfilePage } from './features/profile/ProfilePage.tsx';
import { AdminSchemesPage } from './features/admin/AdminSchemesPage.tsx';
import { AdminCoursesPage } from './features/admin/AdminCoursesPage.tsx';
import { AdminOfferingsPage } from './features/admin/AdminOfferingsPage.tsx';
import { AdminPoliciesPage } from './features/admin/AdminPoliciesPage.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function FullPageLoader() {
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#0F766E] border-t-transparent animate-spin" />
        <span className="text-[13px] font-medium text-[#667085]">Loading Pathwise…</span>
      </div>
    </div>
  );
}

function StudentRoute({
  children,
  allowOnboarding = false,
}: {
  children: React.ReactNode;
  allowOnboarding?: boolean;
}) {
  const { me, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!me) return <Navigate to="/login" replace />;
  if (me.user.role === 'ADMIN') return <Navigate to="/admin/schemes" replace />;
  if (me.needsOnboarding && !allowOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }
  if (!me.needsOnboarding && allowOnboarding) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { me, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!me) return <Navigate to="/login" replace />;
  if (me.user.role !== 'ADMIN') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { me, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (me) {
    if (me.user.role === 'ADMIN') return <Navigate to="/admin/schemes" replace />;
    return <Navigate to={me.needsOnboarding ? '/onboarding' : '/dashboard'} replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />

      {/* Student */}
      <Route
        path="/onboarding"
        element={
          <StudentRoute allowOnboarding>
            <OnboardingPage />
          </StudentRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <StudentRoute>
            <DashboardPage />
          </StudentRoute>
        }
      />
      <Route
        path="/record"
        element={
          <StudentRoute>
            <RecordPage />
          </StudentRoute>
        }
      />
      <Route
        path="/audit"
        element={
          <StudentRoute>
            <AuditPage />
          </StudentRoute>
        }
      />
      <Route
        path="/planner"
        element={
          <StudentRoute>
            <PlannerPage />
          </StudentRoute>
        }
      />
      <Route
        path="/simulate"
        element={
          <StudentRoute>
            <SimulatePage />
          </StudentRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <StudentRoute>
            <ProfilePage />
          </StudentRoute>
        }
      />

      {/* Admin */}
      <Route
        path="/admin/schemes"
        element={
          <AdminRoute>
            <AdminSchemesPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/courses"
        element={
          <AdminRoute>
            <AdminCoursesPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/offerings"
        element={
          <AdminRoute>
            <AdminOfferingsPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/policies"
        element={
          <AdminRoute>
            <AdminPoliciesPage />
          </AdminRoute>
        }
      />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
