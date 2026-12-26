import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, PlusCircle } from 'lucide-react';
import {
  ASSET_CODES,
  ASSET_META,
  ENTRY_TYPE_LABELS,
  OPERATION_TYPE_LABELS,
  formatAssetAmount,
  formatDateShort,
  formatDateTime,
  formatUsd,
  type AssetCode,
  type InvestorLedgerEntry,
  type LedgerDirection,
  type OperationBalanceSnapshot,
  type Profile,
  type ProfitAllocation,
  type WithdrawalRequest,
} from '../../types/dmex';
import { computeInvestorBalances, exportDailyInvestorStatementCsv } from '../../lib/accounting';
import { recordCapitalAdjustment, updateInvestorStatus } from '../../lib/dmexService';
import {
  EmptyState,
  InlineBanner,
  Modal,
  PageHeader,
  StatusText,
  goldBtnClass,
  inputClassName,
  labelClassName,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminInvestorDetailPage({
  actor,
  investor,
  investorLedger,
  withdrawals,
  snapshots,
  allocations,
  activeAssets,
  onNavigate,
}: {
  actor: Profile;
  investor: Profile | undefined;
  investorLedger: InvestorLedgerEntry[];
  withdrawals: WithdrawalRequest[];
  snapshots: OperationBalanceSnapshot[];
  allocations: ProfitAllocation[];
  activeAssets: AssetCode[];
  onNavigate: (path: string) => void;
}) {
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjAsset, setAdjAsset] = useState<AssetCode>('USD');
  const [adjDirection, setAdjDirection] = useState<LedgerDirection>('increase');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjDesc, setAdjDesc] = useState('');
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const balances = useMemo(() => {
    if (!investor) return null;
    return computeInvestorBalances(investorLedger, withdrawals, investor.uid);
  }, [investor, investorLedger, withdrawals]);

  if (!investor || !balances) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onNavigate('/admin/investors')}
          className={secondaryBtnClass}
        >
          <ArrowLeft className="w-4 h-4" />
          Back to investors
        </button>
        <EmptyState
          title="Investor account not found"
          description="This investor record may not exist or you may have followed an outdated link."
        />
      </div>
    );
  }

  const myLedger = investorLedger.filter((e) => e.investorId === investor.uid);
  const mySnapshots = snapshots.filter((s) => s.investorId === investor.uid);
  const allocByOp = new Map(
    allocations.filter((a) => a.investorId === investor.uid).map((a) => [a.operationId, a])
  );

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await recordCapitalAdjustment(
        actor,
        investor,
        adjAsset,
        adjDirection,
        Number(adjAmount),
        adjRef,
        adjDesc
      );
      setAdjOpen(false);
      setAdjAmount('');
      setAdjRef('');
      setAdjDesc('');
      setFeedback({
        tone: 'success',
        msg: 'Capital adjustment posted to investor ownership ledger and logged in the audit trail. Fund custody ledger was not automatically altered.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to post capital adjustment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = investor.status === 'active' ? 'inactive' : 'active';
      await updateInvestorStatus(actor, investor, next);
      setFeedback({
        tone: 'success',
        msg: `Account status changed to ${next}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Could not update status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = () => {
    exportDailyInvestorStatementCsv({
      investorName: investor.fullName,
      investorEmail: investor.email,
      investorId: investor.uid,
      selectedDate: reportDate,
      ledger: investorLedger,
      withdrawals,
    });
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title={investor.fullName}
        description={`${investor.email} · Status: ${investor.status} · Ownership ledger ID: ${investor.uid}`}
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate(`/admin/investors/${investor.uid}/preview`)}
              className={secondaryBtnClass}
            >
              Preview investor view
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin/investors')}
              className={secondaryBtnClass}
            >
              <ArrowLeft className="w-4 h-4" />
              Directory
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleStatus}
              className={secondaryBtnClass}
            >
              {investor.status === 'active' ? 'Deactivate' : 'Activate'}
            </button>
            <button type="button" onClick={() => setAdjOpen(true)} className={goldBtnClass}>
              <PlusCircle className="w-4 h-4" />
              Capital adjustment
            </button>
          </>
        }
      />

      {feedback && (
        <InlineBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Balances Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {ASSET_CODES.map((code) => {
          const b = balances.capital[code];
          return (
            <div key={code} className="bg-white border border-[#E2E8F0] rounded-lg p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-[#64748B]">{ASSET_META[code].name} capital</span>
                <span className="font-mono text-[11px] text-[#94A3B8]">{code}</span>
              </div>
              <div className="mt-2 font-mono tabular-nums text-xl font-semibold text-[#0F172A]">
                {formatAssetAmount(b.recorded, code)}
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#F1F5F9] text-[11px] space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Reserved</span>
                  <span className="font-mono tabular-nums text-[#B45309]">
                    {formatAssetAmount(b.reserved, code)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Available</span>
                  <span className="font-mono tabular-nums text-[#15803D]">
                    {formatAssetAmount(b.available, code)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        <div className="bg-[#0F172A] text-white rounded-lg p-5">
          <div className="text-xs font-medium text-[#94A3B8]">Accumulated profit (USD)</div>
          <div className="mt-2 font-mono tabular-nums text-xl font-semibold text-white">
            {formatUsd(balances.profitUsd.recorded)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#1E293B] text-[11px] space-y-1">
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Reserved</span>
              <span className="font-mono tabular-nums text-[#C5A052]">
                {formatUsd(balances.profitUsd.reserved)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Available</span>
              <span className="font-mono tabular-nums text-[#4ADE80]">
                {formatUsd(balances.profitUsd.available)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Daily CSV Report */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">Investor daily CSV statement</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Download end-of-day balances and transactions for {investor.fullName}.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            className="px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-md"
          />
          <button type="button" onClick={handleDownloadCsv} className={primaryBtnClass}>
            <Download className="w-4 h-4" />
            Download CSV
          </button>
        </div>
      </div>

      {/* Snapshots & Allocations */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F172A]">Operation eligibility & allocations</h2>
        {mySnapshots.length === 0 ? (
          <EmptyState
            title="No operation snapshots"
            description="Starting balance snapshots will appear here once operations begin while this investor holds eligible capital."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Operation</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Eligible balance</th>
                  <th className="py-3 px-4 text-right">Share</th>
                  <th className="py-3 px-4 text-right">Allocated (USD)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {mySnapshots.map((s) => {
                  const a = allocByOp.get(s.operationId);
                  return (
                    <tr key={s.id}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{s.operationTitle}</div>
                        <div className="text-xs font-mono text-[#64748B]">
                          {formatDateShort(s.snapshotAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#475569]">
                        {OPERATION_TYPE_LABELS[s.operationType]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatAssetAmount(s.eligibleBalance, s.assetCode)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {s.allocationSharePct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          !a ? 'text-[#64748B]' : a.allocatedUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {a ? formatUsd(a.allocatedUsd, true) : 'Pending'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={a ? a.status : 'active'} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Full Investor Ownership Ledger */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F172A]">Ownership ledger</h2>
        {myLedger.length === 0 ? (
          <EmptyState
            title="No ledger movements recorded"
            description="Approve a deposit request or post an administrator capital adjustment to initialize this ledger."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Entry type</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {myLedger.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-3 px-4 text-xs font-mono text-[#475569] whitespace-nowrap">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#0F172A] whitespace-nowrap">
                      {ENTRY_TYPE_LABELS[entry.entryType]}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize text-[#475569]">
                      {entry.balanceCategory}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                      {entry.reference}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] max-w-sm truncate">
                      {entry.description}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        entry.direction === 'increase' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {entry.direction === 'increase' ? '+' : '-'}
                      {formatAssetAmount(entry.amount, entry.assetCode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Capital Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Record capital adjustment"
        subtitle="Posts directly to the investor ownership ledger and audit trail. Does not alter the fund custody ledger."
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClassName} htmlFor="adj-dir">
                Direction
              </label>
              <select
                id="adj-dir"
                value={adjDirection}
                onChange={(e) => setAdjDirection(e.target.value as LedgerDirection)}
                className={inputClassName}
              >
                <option value="increase">Increase (Credit)</option>
                <option value="decrease">Decrease (Debit)</option>
              </select>
            </div>
            <div>
              <label className={labelClassName} htmlFor="adj-asset">
                Asset
              </label>
              <select
                id="adj-asset"
                value={adjAsset}
                onChange={(e) => setAdjAsset(e.target.value as AssetCode)}
                className={inputClassName}
              >
                {activeAssets.map((c) => (
                  <option key={c} value={c}>
                    {ASSET_META[c].name} ({c})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClassName} htmlFor="adj-amt">
              Amount ({ASSET_META[adjAsset].unit})
            </label>
            <input
              id="adj-amt"
              type="number"
              step={adjAsset === 'IQD' ? '1' : '0.01'}
              min="0"
              required
              value={adjAmount}
              onChange={(e) => setAdjAmount(e.target.value)}
              placeholder="0.00"
              className={inputClassName + ' font-mono tabular-nums'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="adj-ref">
              Reference
            </label>
            <input
              id="adj-ref"
              required
              value={adjRef}
              onChange={(e) => setAdjRef(e.target.value)}
              placeholder="e.g., ADJ-2026-014"
              className={inputClassName + ' font-mono'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="adj-desc">
              Description / reason
            </label>
            <textarea
              id="adj-desc"
              rows={2}
              required
              value={adjDesc}
              onChange={(e) => setAdjDesc(e.target.value)}
              placeholder="Document the accounting basis for this adjustment..."
              className={inputClassName}
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setAdjOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Posting...' : 'Post ledger entry'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
