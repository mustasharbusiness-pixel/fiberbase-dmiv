import React, { useMemo, useState } from 'react';
import { ArrowRight, Database } from 'lucide-react';
import {
  ASSET_META,
  formatAssetAmount,
  formatDateTime,
  formatUsd,
  getOperationStrategyLabel,
  type AuditLog,
  type DepositRequest,
  type FundLedgerEntry,
  type InvestorLedgerEntry,
  type Operation,
  type Profile,
  type WithdrawalRequest,
} from '../../types/dmex';
import { computeReconciliationMatrix } from '../../lib/accounting';
import { seedSamplePortfolio } from '../../lib/dmexService';
import {
  InlineBanner,
  PageHeader,
  StatusText,
  goldBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminOverviewPage({
  actor,
  profiles,
  investorLedger,
  fundLedger,
  deposits,
  withdrawals,
  operations,
  auditLogs,
  isSeeded,
  onNavigate,
}: {
  actor: Profile;
  profiles: Profile[];
  investorLedger: InvestorLedgerEntry[];
  fundLedger: FundLedgerEntry[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  operations: Operation[];
  auditLogs: AuditLog[];
  isSeeded: boolean;
  onNavigate: (path: string) => void;
}) {
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; msg: string } | null>(null);

  const investors = useMemo(
    () => profiles.filter((p) => p.role === 'investor' && p.status === 'active'),
    [profiles]
  );
  const activeOps = useMemo(
    () => operations.filter((o) => o.status === 'active' || o.status === 'closing'),
    [operations]
  );
  const pendingDeposits = useMemo(
    () => deposits.filter((d) => d.status === 'pending'),
    [deposits]
  );
  const pendingWithdrawals = useMemo(
    () => withdrawals.filter((w) => w.status === 'pending' || w.status === 'approved'),
    [withdrawals]
  );

  const reconciliation = useMemo(
    () => computeReconciliationMatrix(investorLedger, fundLedger),
    [investorLedger, fundLedger]
  );

  const totalNetPostedProfit = useMemo(
    () =>
      operations
        .filter((o) => o.profitPosted)
        .reduce((sum, o) => sum + (o.netResultUsd || 0), 0),
    [operations]
  );

  const handleSeed = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const created = await seedSamplePortfolio(actor);
      if (created) {
        setFeedback({
          tone: 'success',
          msg: 'Loaded sample portfolio data (3 investors matching the silver 30/20/10 kg allocation example, custody entries, pending deposit, and pending withdrawal).',
        });
      } else {
        setFeedback({
          tone: 'info',
          msg: 'Sample portfolio data has already been initialized.',
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to seed sample data.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const canOfferSeed = !isSeeded && investors.length === 0 && investorLedger.length === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Administrator overview"
        description="Centralized control panel for investor capital ownership, investment operations, deposit and withdrawal approvals, and independent fund custody."
        actions={
          <>
            {canOfferSeed && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeed}
                className={secondaryBtnClass}
              >
                <Database className="w-4 h-4" />
                {seeding ? 'Loading sample...' : 'Load sample portfolio'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('/admin/operations')}
              className={goldBtnClass}
            >
              Manage operations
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

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/admin/investors')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg p-5 transition-colors"
        >
          <div className="text-xs font-medium text-[#64748B]">Active investors</div>
          <div className="mt-2 font-mono tabular-nums text-3xl font-semibold text-[#0F172A]">
            {investors.length}
          </div>
          <div className="mt-2 text-xs text-[#64748B] flex items-center gap-1">
            <span>View directory</span>
            <ArrowRight className="w-3 h-3" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/admin/operations')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg p-5 transition-colors"
        >
          <div className="text-xs font-medium text-[#64748B]">Active operations</div>
          <div className="mt-2 font-mono tabular-nums text-3xl font-semibold text-[#0F172A]">
            {activeOps.length}
          </div>
          <div className="mt-2 text-xs text-[#64748B] font-mono tabular-nums">
            Posted P/L {formatUsd(totalNetPostedProfit)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/admin/deposits')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg p-5 transition-colors"
        >
          <div className="text-xs font-medium text-[#64748B]">Pending deposits</div>
          <div
            className={`mt-2 font-mono tabular-nums text-3xl font-semibold ${
              pendingDeposits.length > 0 ? 'text-[#B45309]' : 'text-[#0F172A]'
            }`}
          >
            {pendingDeposits.length}
          </div>
          <div className="mt-2 text-xs text-[#64748B] flex items-center gap-1">
            <span>Review requests</span>
            <ArrowRight className="w-3 h-3" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/admin/withdrawals')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg p-5 transition-colors"
        >
          <div className="text-xs font-medium text-[#64748B]">Open withdrawals</div>
          <div
            className={`mt-2 font-mono tabular-nums text-3xl font-semibold ${
              pendingWithdrawals.length > 0 ? 'text-[#B45309]' : 'text-[#0F172A]'
            }`}
          >
            {pendingWithdrawals.length}
          </div>
          <div className="mt-2 text-xs text-[#64748B] flex items-center gap-1">
            <span>Approve or pay</span>
            <ArrowRight className="w-3 h-3" />
          </div>
        </button>
      </section>

      {/* Ownership vs Custody Summary */}
      <section>
        <div className="flex items-center justify-between mb-3 gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Ownership vs custody reconciliation
            </h2>
            <p className="text-xs text-[#64748B]">
              Differences require independent investigation and are not automatically classified as
              losses.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/admin/fund-assets')}
            className={secondaryBtnClass + ' !text-xs !py-1.5 !px-3'}
          >
            Open custody ledger
          </button>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Asset</th>
                <th className="py-3 px-4 text-right">Investor capital</th>
                <th className="py-3 px-4 text-right">Investor profit (USD)</th>
                <th className="py-3 px-4 text-right">Total ownership</th>
                <th className="py-3 px-4 text-right">Fund custody</th>
                <th className="py-3 px-4 text-right">Difference</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {reconciliation.map((row) => (
                <tr key={row.assetCode} className="hover:bg-[#F8F9FB]">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-medium text-[#0F172A]">
                      {ASSET_META[row.assetCode].name}
                    </span>
                    <span className="ml-2 font-mono text-xs text-[#64748B]">{row.assetCode}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(row.investorCapitalTotal, row.assetCode)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569] whitespace-nowrap">
                    {row.assetCode === 'USD' ? formatUsd(row.investorProfitTotalUsd) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(row.totalInvestorOwnership, row.assetCode)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(row.fundCustodyBalance, row.assetCode)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                      row.difference === 0 ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {row.difference > 0 ? '+' : ''}
                    {formatAssetAmount(row.difference, row.assetCode)}
                  </td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    {row.difference === 0 ? (
                      <span className="text-[#15803D] font-medium">Balanced</span>
                    ) : (
                      <span className="text-[#B45309] font-medium">Needs review</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Operations & Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Recent operations</h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/operations')}
              className="text-xs font-medium text-[#A17C2E] hover:underline"
            >
              View all
            </button>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
            {operations.length === 0 ? (
              <div className="p-6 text-sm text-[#64748B]">
                No operations recorded yet. Create a draft operation or load sample data.
              </div>
            ) : (
              operations.slice(0, 5).map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onNavigate('/admin/operations')}
                  className="w-full text-left px-4 py-3.5 hover:bg-[#F8F9FB] flex items-center justify-between gap-4 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#0F172A] truncate">{op.title}</div>
                    <div className="mt-0.5 text-xs text-[#64748B] font-mono">
                      <span className="font-sans font-semibold text-[#A17C2E]">
                        {getOperationStrategyLabel(op)}
                      </span>{' '}
                      · {formatAssetAmount(op.quantityUsed, op.assetCode)} ·{' '}
                      <StatusText status={op.status} />
                    </div>
                    {op.jewelryDetails ? (
                      <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#64748B]">
                        {op.jewelryDetails.purity} · {op.jewelryDetails.weightWithdrawnGrams.toLocaleString()} g · Labor{' '}
                        {formatUsd(op.jewelryDetails.grossLaborProfitUsd, true)}
                      </div>
                    ) : (
                      op.tradeLegs && (
                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#64748B]">
                          Phys {formatUsd(op.tradeLegs.physicalResultUsd, true)} · Hedge{' '}
                          {formatUsd(op.tradeLegs.hedgeResultUsd, true)}
                        </div>
                      )
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono tabular-nums text-sm font-medium ${
                        op.status === 'closed'
                          ? op.netResultUsd < 0
                            ? 'text-[#B91C1C]'
                            : 'text-[#15803D]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {op.status === 'closed' ? formatUsd(op.netResultUsd, true) : 'Open'}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">
                      {op.profitPosted ? 'Profits posted' : op.status === 'closed' ? 'Awaiting approval' : 'In progress'}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Recent audit activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/audit-logs')}
              className="text-xs font-medium text-[#A17C2E] hover:underline"
            >
              View trail
            </button>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-sm text-[#64748B]">
                Administrative actions will be logged chronologically here.
              </div>
            ) : (
              auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="px-4 py-3.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs font-medium text-[#0F172A] capitalize">
                      {log.action.replaceAll('_', ' ')}
                    </span>
                    <span className="text-[11px] font-mono text-[#94A3B8] whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B] line-clamp-2">{log.summary}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
