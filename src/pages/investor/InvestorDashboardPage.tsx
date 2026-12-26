import React, { useMemo, useState } from 'react';
import { Download, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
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
  type OperationBalanceSnapshot,
  type Profile,
  type ProfitAllocation,
  type WithdrawalRequest,
  type WithdrawalType,
} from '../../types/dmex';
import { computeInvestorBalances, exportDailyInvestorStatementCsv } from '../../lib/accounting';
import { cancelOwnWithdrawalRequest, submitWithdrawalRequest } from '../../lib/dmexService';
import {
  EmptyState,
  InlineBanner,
  Modal,
  PageHeader,
  StatusText,
  dangerBtnClass,
  goldBtnClass,
  inputClassName,
  labelClassName,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives';
import { PortfolioAnalyticsSection } from '../../components/investor/PortfolioAnalyticsSection';

export function InvestorDashboardPage({
  profile,
  ledger,
  withdrawals,
  snapshots,
  allocations,
  activeAssets,
  isAdminPreview,
  onNavigate,
}: {
  profile: Profile;
  ledger: InvestorLedgerEntry[];
  withdrawals: WithdrawalRequest[];
  snapshots: OperationBalanceSnapshot[];
  allocations: ProfitAllocation[];
  activeAssets: AssetCode[];
  isAdminPreview?: boolean;
  onNavigate: (path: string) => void;
}) {
  const balances = useMemo(
    () => computeInvestorBalances(ledger, withdrawals, profile.uid),
    [ledger, withdrawals, profile.uid]
  );

  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [wType, setWType] = useState<WithdrawalType>('profit');
  const [wAsset, setWAsset] = useState<AssetCode>('USD');
  const [wAmount, setWAmount] = useState('');
  const [wNote, setWNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const allocByOp = useMemo(() => {
    const map = new Map<string, ProfitAllocation>();
    for (const a of allocations) {
      if (a.investorId === profile.uid) map.set(a.operationId, a);
    }
    return map;
  }, [allocations, profile.uid]);

  const mySnapshots = useMemo(
    () => snapshots.filter((s) => s.investorId === profile.uid),
    [snapshots, profile.uid]
  );

  const myWithdrawals = useMemo(
    () => withdrawals.filter((w) => w.investorId === profile.uid),
    [withdrawals, profile.uid]
  );

  const myLedger = useMemo(
    () => ledger.filter((e) => e.investorId === profile.uid),
    [ledger, profile.uid]
  );

  const effectiveAsset: AssetCode = wType === 'profit' ? 'USD' : wAsset;
  const availableForRequest =
    wType === 'profit'
      ? balances.profitUsd.available
      : balances.capital[effectiveAsset].available;

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await submitWithdrawalRequest(
        profile,
        wType,
        effectiveAsset,
        Number(wAmount),
        wNote,
        myLedger,
        myWithdrawals
      );
      setWithdrawOpen(false);
      setWAmount('');
      setWNote('');
      setFeedback({
        tone: 'success',
        msg: 'Withdrawal request submitted. The requested amount is now reserved pending administrator review.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to submit withdrawal request.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelWithdrawal = async (req: WithdrawalRequest) => {
    setBusy(true);
    setFeedback(null);
    try {
      await cancelOwnWithdrawalRequest(req.id);
      setFeedback({
        tone: 'success',
        msg: 'Withdrawal request cancelled and reservation released.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Could not cancel request.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = () => {
    exportDailyInvestorStatementCsv({
      investorName: profile.fullName,
      investorEmail: profile.email,
      investorId: profile.uid,
      selectedDate: reportDate,
      ledger: myLedger,
      withdrawals: myWithdrawals,
    });
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Investor portfolio"
        description={`${profile.fullName} · Capital ownership balances, USD profit accumulation, and withdrawal controls.`}
        actions={
          !isAdminPreview ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('/investor/deposit')}
                className={secondaryBtnClass}
              >
                <ArrowDownLeft className="w-4 h-4" />
                Request deposit
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setWithdrawOpen(true);
                }}
                className={goldBtnClass}
              >
                <ArrowUpRight className="w-4 h-4" />
                Request withdrawal
              </button>
            </>
          ) : undefined
        }
      />

      {feedback && (
        <InlineBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Profit Summary */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="text-xs font-medium text-[#64748B]">Accumulated profit balance (USD)</div>
            <div
              className={`mt-2 font-mono tabular-nums text-3xl sm:text-4xl font-semibold tracking-tight ${
                balances.profitUsd.recorded < 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'
              }`}
            >
              {formatUsd(balances.profitUsd.recorded)}
            </div>
            <p className="mt-1.5 text-xs text-[#64748B]">
              Recorded profit is separated from physical capital and can only be withdrawn in USD.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 md:text-right border-t md:border-t-0 pt-4 md:pt-0 border-[#E2E8F0]">
            <div>
              <div className="text-xs text-[#64748B]">Reserved profit</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-medium text-[#B45309]">
                {formatUsd(balances.profitUsd.reserved)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Available to withdraw</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-medium text-[#15803D]">
                {formatUsd(balances.profitUsd.available)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capital Balances Grid */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Capital balances by asset</h2>
          <span className="text-xs text-[#64748B]">Recorded · Reserved · Available</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {ASSET_CODES.map((code) => {
            const meta = ASSET_META[code];
            const b = balances.capital[code];
            return (
              <div
                key={code}
                className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">{meta.name}</span>
                    <span className="font-mono text-xs text-[#64748B]">{meta.code}</span>
                  </div>
                  <div className="mt-3 font-mono tabular-nums text-2xl font-semibold text-[#0F172A]">
                    {formatAssetAmount(b.recorded, code)}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-[#F1F5F9] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Reserved</span>
                    <span className="font-mono tabular-nums text-[#B45309]">
                      {formatAssetAmount(b.reserved, code)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Available</span>
                    <span className="font-mono tabular-nums font-medium text-[#15803D]">
                      {formatAssetAmount(b.available, code)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Historical Valuation & Asset Allocation Trends (Recharts) */}
      <PortfolioAnalyticsSection ledger={myLedger} />

      {/* Daily CSV Report */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">Daily account CSV report</h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Export end-of-day capital balances, USD profit balance, and transactions recorded on the
            selected date.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            aria-label="Select report date"
            className="px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#A17C2E]"
          />
          <button type="button" onClick={handleDownloadCsv} className={primaryBtnClass}>
            <Download className="w-4 h-4" />
            Download CSV
          </button>
        </div>
      </section>

      {/* Eligible Operation History */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Eligible investment operations</h2>
          <span className="text-xs text-[#64748B]">Based on operation-start balance snapshots</span>
        </div>
        {mySnapshots.length === 0 ? (
          <EmptyState
            title="No eligible operations yet"
            description="Operations that include your starting balance snapshot will appear here with proportional USD profit or loss allocations."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Operation</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Eligible balance</th>
                  <th className="py-3 px-4 text-right">Pool share</th>
                  <th className="py-3 px-4 text-right">Allocated (USD)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {mySnapshots.map((snap) => {
                  const alloc = allocByOp.get(snap.operationId);
                  return (
                    <tr key={snap.id} className="hover:bg-[#F8F9FB]">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{snap.operationTitle}</div>
                        <div className="text-xs text-[#64748B] font-mono">
                          Snapshot {formatDateShort(snap.snapshotAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                        {OPERATION_TYPE_LABELS[snap.operationType]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                        {formatAssetAmount(snap.eligibleBalance, snap.assetCode)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569] whitespace-nowrap">
                        {snap.allocationSharePct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          !alloc
                            ? 'text-[#64748B]'
                            : alloc.allocatedUsd < 0
                            ? 'text-[#B91C1C]'
                            : 'text-[#15803D]'
                        }`}
                      >
                        {alloc ? formatUsd(alloc.allocatedUsd, true) : 'Pending close'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={alloc ? alloc.status : 'active'} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Withdrawal Requests */}
      <section>
        <h2 className="text-base font-semibold text-[#0F172A] mb-3">Withdrawal requests</h2>
        {myWithdrawals.length === 0 ? (
          <EmptyState
            title="No withdrawal requests"
            description="Pending or approved withdrawals reserve balance immediately until rejected, cancelled, or paid."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Reference / Note</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {myWithdrawals.map((req) => (
                  <tr key={req.id} className="hover:bg-[#F8F9FB]">
                    <td className="py-3 px-4 text-xs font-mono text-[#475569] whitespace-nowrap">
                      {formatDateShort(req.createdAt)}
                    </td>
                    <td className="py-3 px-4 capitalize text-[#0F172A]">{req.withdrawalType}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                      {formatAssetAmount(req.amount, req.assetCode)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={req.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] max-w-xs truncate">
                      {req.paymentReference || req.adminNote || req.note || '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!isAdminPreview && req.status === 'pending' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCancelWithdrawal(req)}
                          className={dangerBtnClass + ' !py-1 !px-2.5 !text-xs'}
                        >
                          Cancel
                        </button>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Personal Ownership Ledger */}
      <section>
        <h2 className="text-base font-semibold text-[#0F172A] mb-3">Account ledger history</h2>
        {myLedger.length === 0 ? (
          <EmptyState
            title="No ledger entries yet"
            description="Approved deposits, capital adjustments, profit allocations, and paid withdrawals are recorded here."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {myLedger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8F9FB]">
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

      {/* Withdrawal Request Modal */}
      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title="Submit withdrawal request"
        subtitle="The requested amount will be reserved immediately against your available balance."
      >
        <form onSubmit={handleSubmitWithdrawal} className="space-y-4">
          <div>
            <label className={labelClassName}>Withdrawal type</label>
            <div className="grid grid-cols-2 gap-2">
              {(['profit', 'capital'] as WithdrawalType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setWType(t);
                    if (t === 'profit') setWAsset('USD');
                  }}
                  className={`py-2 px-3 text-sm font-medium rounded-md border transition-colors ${
                    wType === t
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-[#CBD5E1] bg-white text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {t === 'profit' ? 'Profit (USD only)' : 'Capital asset'}
                </button>
              ))}
            </div>
          </div>

          {wType === 'capital' && (
            <div>
              <label className={labelClassName} htmlFor="w-asset">
                Capital asset
              </label>
              <select
                id="w-asset"
                value={wAsset}
                onChange={(e) => setWAsset(e.target.value as AssetCode)}
                className={inputClassName}
              >
                {activeAssets.map((code) => (
                  <option key={code} value={code}>
                    {ASSET_META[code].name} ({code} · {ASSET_META[code].unit})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="p-3 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md flex items-center justify-between text-xs">
            <span className="text-[#64748B]">Available for request ({effectiveAsset})</span>
            <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
              {formatAssetAmount(availableForRequest, effectiveAsset)}
            </span>
          </div>

          <div>
            <label className={labelClassName} htmlFor="w-amount">
              Amount ({ASSET_META[effectiveAsset].unit})
            </label>
            <input
              id="w-amount"
              type="number"
              step={effectiveAsset === 'IQD' ? '1' : '0.01'}
              min="0"
              required
              value={wAmount}
              onChange={(e) => setWAmount(e.target.value)}
              placeholder="0.00"
              className={inputClassName + ' font-mono tabular-nums'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="w-note">
              Note (optional)
            </label>
            <textarea
              id="w-note"
              rows={2}
              value={wNote}
              onChange={(e) => setWNote(e.target.value)}
              placeholder="Bank account instructions or payout reference..."
              className={inputClassName}
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setWithdrawOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Submitting...' : 'Submit request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
