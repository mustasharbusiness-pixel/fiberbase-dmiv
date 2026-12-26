import React, { useMemo, useState } from 'react';
import { UserPlus, Search, ArrowRight } from 'lucide-react';
import {
  formatAssetAmount,
  formatDateShort,
  formatUsd,
  type Invitation,
  type InvestorLedgerEntry,
  type Profile,
  type WithdrawalRequest,
} from '../../types/dmex';
import { computeInvestorBalances } from '../../lib/accounting';
import { createManagedInvestor, inviteInvestor } from '../../lib/dmexService';
import {
  EmptyState,
  InlineBanner,
  Modal,
  PageHeader,
  SegmentedFilter,
  StatusText,
  goldBtnClass,
  inputClassName,
  labelClassName,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminInvestorsPage({
  actor,
  profiles,
  invitations,
  investorLedger,
  withdrawals,
  onNavigate,
}: {
  actor: Profile;
  profiles: Profile[];
  invitations: Invitation[];
  investorLedger: InvestorLedgerEntry[];
  withdrawals: WithdrawalRequest[];
  onNavigate: (path: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const investors = useMemo(() => {
    return profiles
      .filter((p) => p.role === 'investor')
      .filter((p) => (statusFilter === 'all' ? true : p.status === statusFilter))
      .filter((p) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return p.fullName.toLowerCase().includes(q) || p.email.toLowerCase().includes(q);
      });
  }, [profiles, statusFilter, search]);

  const allInvestorsCount = profiles.filter((p) => p.role === 'investor').length;
  const activeCount = profiles.filter((p) => p.role === 'investor' && p.status === 'active').length;
  const inactiveCount = allInvestorsCount - activeCount;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await inviteInvestor(actor, fullName, email, note);
      setInviteOpen(false);
      setFullName('');
      setEmail('');
      setNote('');
      setFeedback({
        tone: 'success',
        msg: 'Investor invitation recorded. When they sign in with that Google email, their invitation will be matched and accepted automatically.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to invite investor.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateManaged = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const uid = await createManagedInvestor(actor, fullName, email);
      setCreateOpen(false);
      setFullName('');
      setEmail('');
      setFeedback({
        tone: 'success',
        msg: 'Investor account created successfully.',
      });
      onNavigate(`/admin/investors/${uid}`);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to create investor account.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Investors"
        description="Manage individual investor capital accounts, invite new investors by email, and review ownership ledgers."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setFullName('');
                setEmail('');
                setNote('');
                setInviteOpen(true);
              }}
              className={secondaryBtnClass}
            >
              Invite by email
            </button>
            <button
              type="button"
              onClick={() => {
                setFullName('');
                setEmail('');
                setCreateOpen(true);
              }}
              className={goldBtnClass}
            >
              <UserPlus className="w-4 h-4" />
              New investor
            </button>
          </>
        }
      />

      {feedback && (
        <div className="space-y-2">
          <InlineBanner
            tone={feedback.tone}
            message={feedback.msg}
            onDismiss={() => setFeedback(null)}
          />
          {feedback.tone === 'success' && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white border border-[#E2E8F0] rounded-md text-xs text-[#475569]">
              <span className="truncate font-mono">{`${window.location.origin}/`}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/`).catch(() => {});
                  setFeedback({
                    tone: 'success',
                    msg: 'Investor sign-in link copied. Share it with the investor so they can continue with Google using the invited email.',
                  });
                }}
                className="font-medium text-[#A17C2E] hover:underline whitespace-nowrap shrink-0"
              >
                Copy sign-in link
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SegmentedFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'All', count: allInvestorsCount },
            { value: 'active', label: 'Active', count: activeCount },
            { value: 'inactive', label: 'Inactive', count: inactiveCount },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email..."
            className={inputClassName + ' pl-9'}
          />
        </div>
      </div>

      {investors.length === 0 ? (
        <EmptyState
          title="No investor accounts found"
          description="Create an investor account or send an email invitation to start managing capital balances."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              Create first investor
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Investor</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Gold (XAU)</th>
                <th className="py-3 px-4 text-right">Silver (XAG)</th>
                <th className="py-3 px-4 text-right">Cash (USD)</th>
                <th className="py-3 px-4 text-right">Cash (IQD)</th>
                <th className="py-3 px-4 text-right">Profit (USD)</th>
                <th className="py-3 px-4 text-right">Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {investors.map((inv) => {
                const bal = computeInvestorBalances(investorLedger, withdrawals, inv.uid);
                return (
                  <tr
                    key={inv.uid}
                    onClick={() => onNavigate(`/admin/investors/${inv.uid}`)}
                    className="hover:bg-[#F8F9FB] cursor-pointer"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F172A]">{inv.fullName}</div>
                      <div className="text-xs text-[#64748B]">{inv.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={inv.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                      {formatAssetAmount(bal.capital.XAU.recorded, 'XAU')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                      {formatAssetAmount(bal.capital.XAG.recorded, 'XAG')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                      {formatAssetAmount(bal.capital.USD.recorded, 'USD')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                      {formatAssetAmount(bal.capital.IQD.recorded, 'IQD')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        bal.profitUsd.recorded < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {formatUsd(bal.profitUsd.recorded)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#A17C2E]">
                        Open
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <section className="pt-4 space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Investor invitations</h2>
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Invited</th>
                  <th className="py-3 px-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 px-4 font-medium text-[#0F172A]">{inv.fullName}</td>
                    <td className="py-3 px-4 text-[#475569]">{inv.email}</td>
                    <td className="py-3 px-4">
                      <StatusText status={inv.status} />
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#64748B]">
                      {formatDateShort(inv.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B] max-w-xs truncate">
                      {inv.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Invite Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite investor"
        subtitle="The invitation is automatically accepted when the investor signs in with this verified Google email."
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label className={labelClassName} htmlFor="inv-name">
              Full name
            </label>
            <input
              id="inv-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Investor full name"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName} htmlFor="inv-email">
              Email address
            </label>
            <input
              id="inv-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="investor@domain.com"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName} htmlFor="inv-note">
              Note (optional)
            </label>
            <textarea
              id="inv-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Onboarding reference or instructions..."
              className={inputClassName}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setInviteOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Sending...' : 'Record invitation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Managed Investor Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create investor account"
        subtitle="Create an investor record directly for portfolio accounting and capital ledger tracking."
      >
        <form onSubmit={handleCreateManaged} className="space-y-4">
          <div>
            <label className={labelClassName} htmlFor="cr-name">
              Full name
            </label>
            <input
              id="cr-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Investor full name"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName} htmlFor="cr-email">
              Email address
            </label>
            <input
              id="cr-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="investor@domain.com"
              className={inputClassName}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Creating...' : 'Create account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
