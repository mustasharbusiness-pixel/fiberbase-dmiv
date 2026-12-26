import React from 'react';
import { ArrowRight, ShieldCheck, Layers, Scale } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { InlineBanner } from './ui/Primitives';

export function LoginScreen() {
  const { signInWithGoogle, authLoading, authError } = useAuth();

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F8F9FB]">
      {/* Left Institutional Panel */}
      <div className="lg:col-span-7 bg-[#0F172A] text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="24" height="24" rx="4" stroke="#C5A052" strokeWidth="1.5" />
              <path d="M8 19L14 7L20 19H8Z" stroke="#C5A052" strokeWidth="1.5" strokeLinejoin="round" />
              <line x1="11" y1="15.5" x2="17" y2="15.5" stroke="#C5A052" strokeWidth="1.5" />
            </svg>
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              DMEX Invest Portfolio
            </span>
          </div>

          <div className="mt-16 lg:mt-24 max-w-xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold leading-[1.15] tracking-tight text-white">
              Structured accounting for precious metals and pooled capital.
            </h1>
            <p className="mt-5 text-base text-[#94A3B8] leading-relaxed">
              Manage individual investor capital across gold, silver, USD, and IQD alongside
              snapshot-based operation allocations, withdrawal reservations, and independent fund
              custody reconciliation.
            </p>
          </div>
        </div>

        <div className="mt-14 pt-8 border-t border-[#1E293B] grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div>
            <Layers className="w-4 h-4 text-[#C5A052] mb-2.5" />
            <div className="text-sm font-medium text-white">Dual-ledger separation</div>
            <p className="mt-1 text-xs text-[#94A3B8] leading-relaxed">
              Investor ownership and physical fund custody remain independent records.
            </p>
          </div>
          <div>
            <Scale className="w-4 h-4 text-[#C5A052] mb-2.5" />
            <div className="text-sm font-medium text-white">Snapshot eligibility</div>
            <p className="mt-1 text-xs text-[#94A3B8] leading-relaxed">
              Operation start snapshots allocate USD net results across full eligible balances.
            </p>
          </div>
          <div>
            <ShieldCheck className="w-4 h-4 text-[#C5A052] mb-2.5" />
            <div className="text-sm font-medium text-white">Reserved withdrawals</div>
            <p className="mt-1 text-xs text-[#94A3B8] leading-relaxed">
              Pending requests lock available balance until rejected or paid once.
            </p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 sm:p-12 lg:p-16">
        <div className="w-full max-w-sm">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Sign in to your account
          </h2>
          <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
            Access your investor portfolio or administrator console using your verified Google
            account.
          </p>

          <div className="mt-8 bg-white border border-[#E2E8F0] rounded-lg p-6">
            {authError && (
              <div className="mb-4">
                <InlineBanner tone="error" message={authError} />
              </div>
            )}

            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={authLoading}
              className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B] disabled:opacity-50 transition-colors"
            >
              <span>{authLoading ? 'Signing in...' : 'Continue with Google'}</span>
              {!authLoading && <ArrowRight className="w-4 h-4" />}
            </button>

            <div className="mt-6 pt-5 border-t border-[#E2E8F0] space-y-2.5 text-xs text-[#64748B]">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-medium text-[#334155]">Supported assets</span>
                <span className="font-mono text-[#0F172A]">XAU · XAG · USD · IQD</span>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-medium text-[#334155]">Profit currency</span>
                <span className="font-mono text-[#0F172A]">USD only</span>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-medium text-[#334155]">Access control</span>
                <span className="text-[#0F172A]">Admin · Investor roles</span>
              </div>
            </div>
          </div>

          <p className="mt-6 text-xs text-[#64748B] leading-relaxed">
            Invited investors are automatically matched by email upon sign-in. Account privileges
            are enforced strictly on the database layer.
          </p>
        </div>
      </div>
    </div>
  );
}
