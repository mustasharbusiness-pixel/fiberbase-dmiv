import React, { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ASSET_CODES,
  ASSET_META,
  FUND_MOVEMENT_LABELS,
  formatAssetAmount,
  formatDateTime,
  formatUsd,
  type AssetCode,
  type FundLedgerEntry,
  type FundMovementType,
  type InvestorLedgerEntry,
  type LedgerDirection,
  type Profile,
} from '../../types/dmex';
import { computeReconciliationMatrix, triggerCsvDownload } from '../../lib/accounting';
import { recordFundCustodyMovement } from '../../lib/dmexService';
import {
  EmptyState,
  InlineBanner,
  Modal,
  PageHeader,
  SegmentedFilter,
  goldBtnClass,
  inputClassName,
  labelClassName,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminFundAssetsPage({
  actor,
  investorLedger,
  fundLedger,
  activeAssets,
}: {
  actor: Profile;
  investorLedger: InvestorLedgerEntry[];
  fundLedger: FundLedgerEntry[];
  activeAssets: AssetCode[];
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [assetCode, setAssetCode] = useState<AssetCode>('XAG');
  const [direction, setDirection] = useState<LedgerDirection>('increase');
  const [movementType, setMovementType] = useState<FundMovementType>('custody_receipt');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | AssetCode>('all');
  const [chartAsset, setChartAsset] = useState<AssetCode>('XAG');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const reconciliation = useMemo(
    () => computeReconciliationMatrix(investorLedger, fundLedger),
    [investorLedger, fundLedger]
  );

  const selectedRecon = reconciliation.find((r) => r.assetCode === chartAsset) || reconciliation[0];
  const chartData = [
    { name: 'Investor ownership', value: selectedRecon.totalInvestorOwnership },
    { name: 'Fund custody', value: selectedRecon.fundCustodyBalance },
  ];

  const filteredLedger = useMemo(() => {
    if (ledgerFilter === 'all') return fundLedger;
    return fundLedger.filter((f) => f.assetCode === ledgerFilter);
  }, [fundLedger, ledgerFilter]);

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await recordFundCustodyMovement(
        actor,
        assetCode,
        direction,
        movementType,
        Number(amount),
        reference,
        description
      );
      setModalOpen(false);
      setAmount('');
      setReference('');
      setDescription('');
      setFeedback({
        tone: 'success',
        msg: 'Independent custody movement recorded in the fund asset ledger. Investor ownership balances were not changed.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to record custody entry.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportReconciliation = () => {
    const rows: (string | number)[][] = [
      ['DMEX Invest Portfolio - Ownership vs Custody Reconciliation Report'],
      ['Generated At', new Date().toISOString()],
      [],
      ['Asset', 'Unit', 'Investor Capital', 'Investor Profit (USD)', 'Total Ownership', 'Fund Custody', 'Unreconciled Difference (Custody - Ownership)', 'Status'],
      ...reconciliation.map((r) => [
        r.assetCode,
        r.unit,
        r.investorCapitalTotal,
        r.investorProfitTotalUsd,
        r.totalInvestorOwnership,
        r.fundCustodyBalance,
        r.difference,
        r.difference === 0 ? 'Balanced' : 'Requires investigation',
      ]),
    ];
    triggerCsvDownload(`dmex-reconciliation-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Fund custody & reconciliation"
        description="Independent record of physical metals and cash held in fund custody. Never automatically mirrors investor deposits, and unreconciled differences are flagged for investigation rather than classified as losses."
        actions={
          <>
            <button type="button" onClick={handleExportReconciliation} className={secondaryBtnClass}>
              <Download className="w-4 h-4" />
              Export report CSV
            </button>
            <button type="button" onClick={() => setModalOpen(true)} className={goldBtnClass}>
              <Plus className="w-4 h-4" />
              Record custody movement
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

      {/* Reconciliation Matrix + Visual Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto flex flex-col">
          <div className="px-5 py-4 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A]">Reconciliation matrix</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Compares total investor ownership (capital + USD profit) against independently verified
              fund custody.
            </p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Asset</th>
                <th className="py-3 px-4 text-right">Capital</th>
                <th className="py-3 px-4 text-right">Profit (USD)</th>
                <th className="py-3 px-4 text-right">Total ownership</th>
                <th className="py-3 px-4 text-right">Custody balance</th>
                <th className="py-3 px-4 text-right">Difference</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {reconciliation.map((r) => (
                <tr key={r.assetCode} className="hover:bg-[#F8F9FB]">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className="font-medium text-[#0F172A]">
                      {ASSET_META[r.assetCode].name}
                    </span>
                    <span className="ml-2 font-mono text-xs text-[#64748B]">{r.assetCode}</span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#475569] whitespace-nowrap">
                    {formatAssetAmount(r.investorCapitalTotal, r.assetCode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#475569] whitespace-nowrap">
                    {r.assetCode === 'USD' ? formatUsd(r.investorProfitTotalUsd) : '—'}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(r.totalInvestorOwnership, r.assetCode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(r.fundCustodyBalance, r.assetCode)}
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                      r.difference === 0 ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {r.difference > 0 ? '+' : ''}
                    {formatAssetAmount(r.difference, r.assetCode)}
                  </td>
                  <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                    {r.difference === 0 ? (
                      <span className="text-[#15803D] font-medium">Balanced</span>
                    ) : (
                      <span className="text-[#B45309] font-medium">Investigate</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="xl:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Asset comparison</h2>
            <select
              value={chartAsset}
              onChange={(e) => setChartAsset(e.target.value as AssetCode)}
              aria-label="Select asset to compare"
              className="px-2 py-1 text-xs font-mono border border-[#CBD5E1] rounded bg-white text-[#0F172A]"
            >
              {ASSET_CODES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  formatter={(v: unknown) => formatAssetAmount(Number(v || 0), chartAsset)}
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="value" fill="#A17C2E" radius={[4, 4, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-[#64748B]">
            Difference ({chartAsset}):{' '}
            <span className="font-mono font-medium text-[#0F172A]">
              {selectedRecon.difference > 0 ? '+' : ''}
              {formatAssetAmount(selectedRecon.difference, chartAsset)}
            </span>
          </p>
        </div>
      </div>

      {/* Fund Custody Ledger */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Fund asset custody ledger</h2>
          <SegmentedFilter
            value={ledgerFilter}
            onChange={setLedgerFilter}
            options={[
              { value: 'all', label: 'All', count: fundLedger.length },
              ...ASSET_CODES.map((c) => ({
                value: c,
                label: c,
                count: fundLedger.filter((f) => f.assetCode === c).length,
              })),
            ]}
          />
        </div>

        {filteredLedger.length === 0 ? (
          <EmptyState
            title="No custody movements recorded"
            description="Record verified vault receipts, bank transfers, releases, or reconciliation entries independently of investor ownership credits."
            action={
              <button type="button" onClick={() => setModalOpen(true)} className={goldBtnClass}>
                Record first movement
              </button>
            }
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Movement type</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredLedger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8F9FB]">
                    <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#0F172A] whitespace-nowrap">
                      {FUND_MOVEMENT_LABELS[entry.movementType]}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#475569] whitespace-nowrap">
                      {entry.reference}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] max-w-md truncate">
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

      {/* Record Custody Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record custody movement"
        subtitle="Creates an immutable entry strictly in the independent fund custody ledger."
      >
        <form onSubmit={handleRecord} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClassName} htmlFor="f-asset">
                Asset
              </label>
              <select
                id="f-asset"
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value as AssetCode)}
                className={inputClassName}
              >
                {activeAssets.map((c) => (
                  <option key={c} value={c}>
                    {ASSET_META[c].name} ({c})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName} htmlFor="f-dir">
                Direction
              </label>
              <select
                id="f-dir"
                value={direction}
                onChange={(e) => setDirection(e.target.value as LedgerDirection)}
                className={inputClassName}
              >
                <option value="increase">Increase (Receipt / In)</option>
                <option value="decrease">Decrease (Release / Out)</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClassName} htmlFor="f-type">
              Movement type
            </label>
            <select
              id="f-type"
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as FundMovementType)}
              className={inputClassName}
            >
              {Object.entries(FUND_MOVEMENT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClassName} htmlFor="f-amt">
              Amount ({ASSET_META[assetCode].unit})
            </label>
            <input
              id="f-amt"
              type="number"
              step={assetCode === 'IQD' ? '1' : '0.01'}
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClassName + ' font-mono tabular-nums'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="f-ref">
              Custody / vault / bank reference
            </label>
            <input
              id="f-ref"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g., VAULT-XAG-104"
              className={inputClassName + ' font-mono'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="f-desc">
              Description
            </label>
            <textarea
              id="f-desc"
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the verified physical or bank custody movement..."
              className={inputClassName}
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Recording...' : 'Record movement'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
