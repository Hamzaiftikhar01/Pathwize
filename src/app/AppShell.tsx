import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  CalendarRange,
  ClipboardCheck,
  FileJson,
  GitBranch,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Scale,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { Disclaimer, PathwiseLogo } from '../components/ui/index.tsx';
import { useAuth } from '../lib/authContext.tsx';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STUDENT_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/record', label: 'Academic record', shortLabel: 'Record', icon: GraduationCap },
  { to: '/audit', label: 'Degree audit', shortLabel: 'Audit', icon: ClipboardCheck },
  { to: '/planner', label: 'Planner', shortLabel: 'Plan', icon: CalendarRange },
  { to: '/simulate', label: 'What-if', shortLabel: 'What-if', icon: GitBranch },
  { to: '/profile', label: 'Profile', shortLabel: 'Profile', icon: User },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin/schemes', label: 'Schemes', shortLabel: 'Schemes', icon: FileJson },
  { to: '/admin/courses', label: 'Courses', shortLabel: 'Courses', icon: BookMarked },
  { to: '/admin/offerings', label: 'Offerings', shortLabel: 'Offerings', icon: SlidersHorizontal },
  { to: '/admin/policies', label: 'Policies', shortLabel: 'Policies', icon: Scale },
];

export function AppShell({
  eyebrow,
  title,
  actions,
  children,
}: {
  eyebrow: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { me, logout } = useAuth();
  const navigate = useNavigate();

  const isAdmin = me?.user.role === 'ADMIN';
  const navItems = isAdmin ? ADMIN_NAV : STUDENT_NAV;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101828] flex">
      {/* Desktop Sidebar 248px */}
      <aside className="hidden md:flex md:flex-col md:w-[248px] md:fixed md:inset-y-0 bg-white border-r border-[#E4E7EC] z-30">
        <div className="h-16 px-5 flex items-center border-b border-[#E4E7EC]">
          <PathwiseLogo />
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
          <div className="px-3 pb-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#667085]">
            {isAdmin ? 'Rule Administration' : 'Student Academics'}
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[14px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#E6F4F1] text-[#0F766E]'
                      : 'text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E4E7EC]">
          <div className="mb-3 px-1">
            <div className="text-[13px] font-semibold text-[#101828] truncate">
              {me?.profile?.fullName || me?.user.fullName || me?.user.email}
            </div>
            <div className="text-[12px] text-[#667085] truncate">
              {isAdmin
                ? 'Department Admin'
                : me?.profile
                  ? `${me.profile.programCode} · ${me.profile.schemeCode}`
                  : me?.user.email}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] text-[13px] font-medium text-[#475467] hover:bg-[#F2F4F7] hover:text-[#101828] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 md:pl-[248px] flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Top bar 64px */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#E4E7EC] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden">
              <PathwiseLogo compact />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#667085] leading-none">
                {eyebrow}
              </div>
              <h1 className="text-[18px] sm:text-[20px] font-semibold text-[#101828] truncate leading-tight mt-0.5">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {actions}
            {!isAdmin && me?.profile && (
              <div className="hidden sm:flex items-center gap-2 text-[12px] text-[#667085] font-mono border-l border-[#E4E7EC] pl-3 whitespace-nowrap">
                <span className="font-semibold text-[#101828]">{me.profile.programCode}</span>
                <span aria-hidden="true">·</span>
                <span>{me.profile.schemeCode}</span>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="md:hidden p-2 rounded-lg text-[#475467] hover:bg-[#F2F4F7]"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Centered max 1200px viewport */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-8 py-6">
          {children}
          <Disclaimer />
        </main>
      </div>

      {/* Mobile bottom tab bar (< 768px, compact height <= 64px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white border-t border-[#E4E7EC] flex items-center justify-around px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center min-w-[44px] min-h-[44px] px-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#0F766E]' : 'text-[#667085]'
                }`
              }
            >
              <Icon className="w-4 h-4 mb-0.5" aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
