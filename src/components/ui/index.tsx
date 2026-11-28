import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type { Reason, RuleRef } from '../../../shared/types.ts';

export function PathwiseLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="8" fill="#0F766E" />
        <path
          d="M7 20V9.5C7 8.67157 7.67157 8 8.5 8H14.5C16.9853 8 19 10.0147 19 12.5C19 14.9853 16.9853 17 14.5 17H10.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="20.5" cy="19.5" r="2.25" fill="#99F6E4" />
        <path
          d="M15 17L19 19"
          stroke="#99F6E4"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <span className="text-[17px] font-bold tracking-tight text-[#101828]">
          Pathwise
        </span>
      )}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`bg-white border border-[#E4E7EC] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.05)] ${
        noPadding ? '' : 'p-6'
      } ${className}`}
    >
      {(title || action) && (
        <div
          className={`flex flex-wrap items-start justify-between gap-4 ${
            noPadding ? 'px-6 pt-6 pb-4' : 'mb-5'
          }`}
        >
          <div>
            {title && (
              <h2 className="text-[16px] font-semibold text-[#101828] leading-snug">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-[13px] text-[#667085] mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatTile({
  label,
  value,
  subtext,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  subtext?: React.ReactNode;
  tone?: 'default' | 'good' | 'warn' | 'bad' | 'accent';
}) {
  const valueTone =
    tone === 'good'
      ? 'text-[#067647]'
      : tone === 'warn'
        ? 'text-[#B54708]'
        : tone === 'bad'
          ? 'text-[#B42318]'
          : tone === 'accent'
            ? 'text-[#0F766E]'
            : 'text-[#101828]';

  return (
    <div className="bg-white border border-[#E4E7EC] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.05)] p-5 flex flex-col justify-between min-w-0 overflow-hidden">
      <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085] font-medium">
        {label}
      </div>
      <div className={`text-[28px] font-bold leading-tight mt-2 tabular-nums ${valueTone}`}>
        {value}
      </div>
      {subtext && <div className="text-[12px] text-[#667085] mt-2 min-w-0 max-w-full">{subtext}</div>}
    </div>
  );
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  COMPLETED: { bg: 'bg-[#ECFDF3]', text: 'text-[#067647]', label: 'Completed' },
  PASSED: { bg: 'bg-[#ECFDF3]', text: 'text-[#067647]', label: 'Passed' },
  ELIGIBLE: { bg: 'bg-[#E6F4F1]', text: 'text-[#0F766E]', label: 'Eligible' },
  IN_PROGRESS: { bg: 'bg-[#EFF8FF]', text: 'text-[#175CD3]', label: 'In progress' },
  BLOCKED: { bg: 'bg-[#FEF3F2]', text: 'text-[#B42318]', label: 'Blocked' },
  FAILED: { bg: 'bg-[#FEF3F2]', text: 'text-[#B42318]', label: 'Failed' },
  WITHDRAWN: { bg: 'bg-[#F2F4F7]', text: 'text-[#475467]', label: 'Withdrawn' },
  OPTIONAL: { bg: 'bg-[#F2F4F7]', text: 'text-[#475467]', label: 'Optional' },
  NOT_APPLICABLE: { bg: 'bg-[#F2F4F7]', text: 'text-[#667085]', label: 'Not applicable' },
  GOOD: { bg: 'bg-[#ECFDF3]', text: 'text-[#067647]', label: 'Good standing' },
  PROBATION: { bg: 'bg-[#FFFAEB]', text: 'text-[#B54708]', label: 'Probation' },
  DISMISSAL_RISK: { bg: 'bg-[#FEF3F2]', text: 'text-[#B42318]', label: 'Dismissal risk' },
  PUBLISHED: { bg: 'bg-[#ECFDF3]', text: 'text-[#067647]', label: 'Published' },
  DRAFT: { bg: 'bg-[#FFFAEB]', text: 'text-[#B54708]', label: 'Draft' },
  ARCHIVED: { bg: 'bg-[#F2F4F7]', text: 'text-[#475467]', label: 'Archived' },
};

export function StatusPill({ status }: { status: string }) {
  const cfg = STATUS_STYLES[status] ?? {
    bg: 'bg-[#F2F4F7]',
    text: 'text-[#475467]',
    label: status,
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-semibold whitespace-nowrap ${cfg.bg} ${cfg.text}`}
    >
      {cfg.label}
    </span>
  );
}

export function GradeBadge({ grade }: { grade?: string | null }) {
  if (!grade) {
    return <span className="font-mono text-[13px] text-[#667085]">—</span>;
  }
  const g = grade.toUpperCase();
  const color = g.startsWith('A')
    ? 'text-[#067647]'
    : g.startsWith('B')
      ? 'text-[#101828]'
      : g === 'F'
        ? 'text-[#B42318]'
        : 'text-[#B54708]';

  return (
    <span className={`font-mono text-[13px] font-bold tabular-nums ${color}`}>{g}</span>
  );
}

export function RuleChip({ rule }: { rule: RuleRef }) {
  const text = rule.clause ? `${rule.doc} · ${rule.clause}` : rule.doc;
  const tooltip = [
    rule.doc,
    rule.clause,
    rule.verified ? 'Verified rule' : 'Unverified rule (placeholder)',
    rule.lastVerified ? `Last verified: ${rule.lastVerified}` : null,
  ]
    .filter(Boolean)
    .join(' — ');

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium max-w-full min-w-0 ${
        rule.verified
          ? 'bg-[#F2F4F7] text-[#344054]'
          : 'bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89]'
      }`}
    >
      <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{text}</span>
      {!rule.verified && <span className="font-semibold shrink-0">· Unverified</span>}
    </span>
  );
}

export function ReasonList({ reasons }: { reasons: Reason[] }) {
  if (reasons.length === 0) return null;
  return (
    <ul className="space-y-2.5">
      {reasons.map((r, idx) => (
        <li
          key={`${r.code}-${idx}`}
          className="flex flex-col gap-1.5 p-3 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]"
        >
          <div className="flex items-start gap-2 text-[13px] text-[#101828]">
            <AlertCircle className="w-4 h-4 text-[#B42318] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{r.message}</span>
          </div>
          <div className="pl-6">
            <RuleChip rule={r.rule} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ProgressBar({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label?: string;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 100;
  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-2 text-[13px] mb-1.5">
        {label && <span className="font-medium text-[#101828] truncate">{label}</span>}
        <span className="font-mono text-[12px] text-[#667085] tabular-nums shrink-0">
          {current} / {total}
        </span>
      </div>
      <div className="h-2 w-full bg-[#EAECF0] rounded-full overflow-hidden">
        <div
          className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function CourseNode({
  code,
  title,
  credits,
  status,
  badge,
  onClick,
  draggable,
  onDragStart,
}: {
  code: string;
  title: string;
  credits: number;
  status?: 'default' | 'blocked' | 'good' | 'warn';
  badge?: React.ReactNode;
  onClick?: () => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
}) {
  const borderColor =
    status === 'blocked'
      ? 'border-[#FDA29B] bg-[#FEF3F2]/50'
      : status === 'warn'
        ? 'border-[#FEDF89] bg-[#FFFAEB]/50'
        : status === 'good'
          ? 'border-[#ABEFC6] bg-[#ECFDF3]/40'
          : 'border-[#E4E7EC] bg-white';

  const content = (
    <div className="flex items-start justify-between gap-2 w-full text-left">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[13px] font-semibold text-[#101828]">{code}</span>
          <span className="font-mono text-[11px] text-[#667085] tabular-nums">{credits} CH</span>
        </div>
        <div className="text-[13px] text-[#475467] truncate mt-0.5">{title}</div>
      </div>
      {badge && <div className="shrink-0">{badge}</div>}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full p-3 rounded-xl border transition-colors hover:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${borderColor}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      className={`w-full p-3 rounded-xl border transition-colors ${
        draggable ? 'cursor-grab active:cursor-grabbing hover:border-[#0F766E]' : ''
      } ${borderColor}`}
    >
      {content}
    </div>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-[10px] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F766E]';
  const sizes = size === 'sm' ? 'h-9 px-3 text-[13px]' : 'h-10 px-4 text-[14px]';
  const variants = {
    primary: 'bg-[#0F766E] text-white hover:bg-[#0D5F59]',
    secondary: 'bg-white text-[#101828] border border-[#D0D5DD] hover:bg-[#F9FAFB]',
    danger: 'bg-[#B42318] text-white hover:bg-[#912018]',
    ghost: 'bg-transparent text-[#475467] hover:bg-[#F2F4F7] hover:text-[#101828]',
  };

  return (
    <button
      type={props.type ?? 'button'}
      className={`${base} ${sizes} ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-[#E4E7EC] rounded-2xl p-10 text-center">
      <h3 className="text-[16px] font-semibold text-[#101828]">{title}</h3>
      <p className="text-[14px] text-[#667085] mt-1.5 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonCard({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 animate-pulse space-y-3">
      <div className="h-4 w-40 bg-[#EAECF0] rounded" />
      <div className="h-3 w-64 bg-[#F2F4F7] rounded" />
      <div className="pt-2 space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-10 w-full bg-[#F2F4F7] rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-[14px]"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Disclaimer() {
  return (
    <footer className="mt-8 pt-4 border-t border-[#E4E7EC] text-[12px] text-[#667085] flex flex-wrap items-center justify-between gap-2">
      <span>
        Pathwise is a planning aid. Official records and registration remain with the university.
      </span>
      <span className="font-mono text-[11px]">Deterministic Academic Engine</span>
    </footer>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-white border border-[#E4E7EC] rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4E7EC]">
          <h3 className="text-[16px] font-semibold text-[#101828]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/30"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-white border-l border-[#E4E7EC] w-full max-w-md h-full flex flex-col shadow-xl">
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[#E4E7EC]">
          <div className="min-w-0">
            <h3 className="text-[17px] font-semibold text-[#101828] truncate">{title}</h3>
            {subtitle && <p className="text-[13px] text-[#667085] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

// Toast system
interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

const ToastContext = createContext<{
  pushToast: (message: string, type?: 'success' | 'error' | 'info') => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'success') => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-sm text-[13px] font-medium ${
              t.type === 'error'
                ? 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
                : t.type === 'info'
                  ? 'bg-[#EFF8FF] border-[#B2DDFF] text-[#175CD3]'
                  : 'bg-[#ECFDF3] border-[#ABEFC6] text-[#067647]'
            }`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : t.type === 'info' ? (
              <Info className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
