import React from 'react';
import { X } from 'lucide-react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]/80">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-5 bg-[#A17C2E] rounded-full shrink-0" />
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] font-display">{title}</h1>
        </div>
        {description && <p className="mt-1.5 text-sm text-[#64748B] max-w-3xl leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const badgeMap: Record<string, string> = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    approved: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    posted: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    pending: 'bg-amber-50 text-amber-700 border-amber-200/70',
    closing: 'bg-amber-50 text-amber-700 border-amber-200/70',
    planned: 'bg-sky-50 text-sky-700 border-sky-200/70',
    calculated: 'bg-sky-50 text-sky-700 border-sky-200/70',
    draft: 'bg-slate-100 text-slate-700 border-slate-200/70',
    closed: 'bg-slate-900 text-white border-slate-900',
    inactive: 'bg-slate-100 text-slate-600 border-slate-200/70',
    cancelled: 'bg-slate-100 text-slate-600 border-slate-200/70',
    rejected: 'bg-rose-50 text-rose-700 border-rose-200/70',
    revoked: 'bg-rose-50 text-rose-700 border-rose-200/70',
  };
  const label = normalized.charAt(0).toUpperCase() + normalized.slice(1).replaceAll('_', ' ');
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border shadow-[0_1px_2px_rgba(15,23,42,0.02)] whitespace-nowrap ${
        badgeMap[normalized] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {label}
    </span>
  );
}

export function SegmentedFilter<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9]/80 rounded-lg border border-[#E2E8F0] overflow-x-auto max-w-full shadow-inner">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-all duration-150 whitespace-nowrap shrink-0 ${
              active
                ? 'bg-white text-[#0F172A] shadow-sm border border-[#E2E8F0]/60'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-white/40'
            }`}
          >
            {opt.label}
            {typeof opt.count === 'number' && (
              <span className={`ml-1.5 font-mono tabular-nums px-1.5 py-0.2 rounded text-[11px] ${active ? 'bg-[#FBF7EE] text-[#A17C2E]' : 'bg-slate-200/60 text-[#64748B]'}`}>
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/50 backdrop-blur-xs transition-opacity animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} bg-white border border-[#E2E8F0] rounded-xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4.5 bg-[#FAFAFA] border-b border-[#E2E8F0]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] font-display">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/50 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function InlineBanner({
  tone,
  message,
  onDismiss,
}: {
  tone: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    success: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]',
    error: 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]',
    info: 'bg-[#FBF7EE] border-[#E7D5AE] text-[#78591C]',
  };
  return (
    <div className={`flex items-center justify-between gap-3 px-4 py-3 text-sm border rounded-lg shadow-xs ${styles[tone]}`}>
      <span className="min-w-0 break-words font-medium">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="opacity-70 hover:opacity-100 shrink-0 p-1 rounded hover:bg-black/5"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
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
    <div className="py-14 px-6 text-center border border-dashed border-[#CBD5E1] rounded-xl bg-white shadow-xs">
      <h3 className="text-sm font-bold text-[#0F172A] font-display">{title}</h3>
      <p className="mt-1.5 text-sm text-[#64748B] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const inputClassName =
  'w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#A17C2E]/20 focus:border-[#A17C2E] transition-all shadow-xs';

export const labelClassName = 'block text-xs font-semibold text-[#334155] mb-1.5 tracking-wide';

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] shadow-xs hover:shadow-md disabled:opacity-50 transition-all whitespace-nowrap shrink-0';

export const goldBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#A17C2E] to-[#8C6A24] rounded-lg hover:from-[#8C6A24] hover:to-[#78591C] shadow-xs hover:shadow-md disabled:opacity-50 transition-all whitespace-nowrap shrink-0';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8F9FB] shadow-xs hover:border-[#94A3B8] disabled:opacity-50 transition-all whitespace-nowrap shrink-0';

export const dangerBtnClass =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] shadow-xs disabled:opacity-50 transition-all whitespace-nowrap shrink-0';

