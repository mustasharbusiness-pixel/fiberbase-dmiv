import React, { useEffect, useMemo } from 'react';
import { Printer, X } from 'lucide-react';
import {
  ASSET_META,
  BROKER_KG_PER_LOT,
  BROKER_OZ_PER_LOT,
  OPERATION_TYPE_LABELS,
  formatAssetAmount,
  formatDateTime,
  formatUsd,
  getOperationStrategyLabel,
  getStrategyFromPhysicalDirection,
  type Operation,
  type OperationBalanceSnapshot,
  type OperationExpense,
  type OperationPartialClosing,
  type ProfitAllocation,
} from '../../types/dmex';
import { summarizePartialClosings } from '../../lib/accounting';
import { goldBtnClass, secondaryBtnClass } from '../ui/Primitives';

interface OperationPrintReportModalProps {
  open: boolean;
  onClose: () => void;
  operation: Operation;
  expenses: OperationExpense[];
  partialClosings: OperationPartialClosing[];
  snapshots: OperationBalanceSnapshot[];
  allocations: ProfitAllocation[];
}

export function OperationPrintReportModal({
  open,
  onClose,
  operation,
  expenses,
  partialClosings,
  snapshots,
  allocations,
}: OperationPrintReportModalProps) {
  useEffect(() => {
    if (!open) return;
    const onAfterPrint = () => {
      document.body.classList.remove('printing-operation-report');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.classList.remove('printing-operation-report');
    };
  }, [open]);

  const sortedClosings = useMemo(
    () => [...partialClosings].sort((a, b) => a.trancheNumber - b.trancheNumber),
    [partialClosings]
  );

  const partialSummary = useMemo(
    () => summarizePartialClosings(operation, sortedClosings),
    [operation, sortedClosings]
  );

  if (!open) return null;

  const physicalDir =
    operation.tradeLegs?.physicalDirection ??
    (operation.operationType === 'local_purchase_comex' ? 'long' : 'short');
  const strategy = getStrategyFromPhysicalDirection(physicalDir);
  const strategyShort = getOperationStrategyLabel(operation);

  const jw = operation.jewelryDetails;
  const usePartials = !jw && sortedClosings.length > 0;
  const finalPhysicalUsd = usePartials
    ? partialSummary.physicalResultUsd
    : operation.tradeLegs?.physicalResultUsd ?? 0;
  const finalHedgeUsd = usePartials
    ? partialSummary.hedgeResultUsd
    : operation.tradeLegs?.hedgeResultUsd ?? 0;
  const finalBeforeCommUsd = jw
    ? jw.grossLaborProfitUsd
    : usePartials
    ? partialSummary.beforeCommissionsUsd
    : operation.tradeLegs?.beforeCommissionsUsd ?? operation.grossResultUsd;
  const finalLocalCommUsd = usePartials
    ? partialSummary.localCommissionUsd
    : operation.tradeLegs?.localCommissionUsd ?? 0;
  const finalBrokerCommUsd = usePartials
    ? partialSummary.brokerCommissionUsd
    : operation.tradeLegs?.brokerCommissionUsd ?? 0;
  const finalNetUsd = operation.status === 'closed'
    ? operation.netResultUsd
    : jw
    ? jw.netJewelryResultUsd - operation.totalExpensesUsd
    : finalBeforeCommUsd - finalLocalCommUsd - finalBrokerCommUsd - operation.totalExpensesUsd;

  const originalQty =
    operation.tradeLegs?.physicalQuantityKg && operation.tradeLegs.physicalQuantityKg > 0
      ? operation.tradeLegs.physicalQuantityKg
      : operation.quantityUsed;

  const handlePrint = () => {
    document.body.classList.add('printing-operation-report');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/60 flex items-start justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Printable operation report"
    >
      <div className="w-full max-w-4xl bg-white rounded-lg border border-[#E2E8F0] my-4 overflow-hidden">
        {/* Top Action Toolbar (Hidden in print) */}
        <div className="no-print px-6 py-4 bg-[#F8F9FB] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Operation report preview — Print / Save as PDF
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Choose "Save as PDF" in your browser print dialog to export a clean A4 PDF report.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handlePrint} className={goldBtnClass + ' !text-xs'}>
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className={secondaryBtnClass + ' !text-xs'}
            >
              <X className="w-4 h-4" />
              Close
            </button>
          </div>
        </div>

        {/* Printable Report Content */}
        <div id="dmex-print-report" className="p-8 space-y-6 text-[#0F172A] bg-white">
          {/* Document Header */}
          <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-[#0F172A]">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A17C2E]">
                DMEX Invest Portfolio
              </div>
              <h1 className="mt-1 text-2xl font-bold text-[#0F172A]">{operation.title}</h1>
              <div className="mt-1 text-xs text-[#475569]">
                {strategyShort} — {OPERATION_TYPE_LABELS[operation.operationType]}
              </div>
            </div>
            <div className="text-right text-xs font-mono space-y-1 shrink-0">
              <div className="font-semibold text-[#0F172A] uppercase">
                Status: {operation.status}
                {operation.profitPosted ? ' (Posted)' : ''}
              </div>
              <div className="text-[#64748B]">Ref: {operation.id}</div>
              <div className="text-[#64748B]">
                Printed: {new Date().toLocaleString('en-GB')}
              </div>
            </div>
          </div>

          {/* Core Details Grid */}
          <section className="print-break-inside-avoid grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md text-xs">
            <div>
              <div className="text-[#64748B]">Asset</div>
              <div className="mt-0.5 font-semibold text-[#0F172A]">
                {ASSET_META[operation.assetCode].name} ({operation.assetCode})
              </div>
            </div>
            <div>
              <div className="text-[#64748B]">
                {jw ? 'Weight Withdrawn / Scrap Back' : 'Original / Remaining Qty'}
              </div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold">
                {jw
                  ? `${jw.weightWithdrawnGrams.toLocaleString()} g / ${jw.returnedScrapGrams.toLocaleString()} g`
                  : `${originalQty} / ${usePartials ? partialSummary.remainingKg : operation.status === 'closed' ? 0 : originalQty} kg`}
              </div>
            </div>
            <div>
              <div className="text-[#64748B]">Valuation Price (USD)</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold">
                {formatUsd(operation.valuationPriceUsd)}
              </div>
            </div>
            <div>
              <div className="text-[#64748B]">Eligible Snapshot Pool</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold">
                {operation.totalEligibleBalance > 0
                  ? formatAssetAmount(operation.totalEligibleBalance, operation.assetCode)
                  : 'Not started'}
              </div>
            </div>
            <div className="col-span-2">
              <div className="text-[#64748B]">Valuation Basis</div>
              <div className="mt-0.5 text-[#0F172A]">{operation.valuationBasis || '—'}</div>
            </div>
            <div>
              <div className="text-[#64748B]">Started</div>
              <div className="mt-0.5 font-mono text-[#0F172A]">{formatDateTime(operation.startedAt)}</div>
            </div>
            <div>
              <div className="text-[#64748B]">Closed</div>
              <div className="mt-0.5 font-mono text-[#0F172A]">{formatDateTime(operation.closedAt)}</div>
            </div>
          </section>

          {(operation.description || operation.settlementNotes) && (
            <section className="print-break-inside-avoid grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="border border-[#E2E8F0] rounded-md p-3.5">
                <div className="font-semibold text-[#0F172A] mb-1">Operation details & execution</div>
                <p className="text-[#475569] leading-relaxed whitespace-pre-wrap">
                  {operation.description || '—'}
                </p>
              </div>
              <div className="border border-[#E2E8F0] rounded-md p-3.5">
                <div className="font-semibold text-[#0F172A] mb-1">Risk & settlement notes</div>
                <p className="text-[#475569] leading-relaxed whitespace-pre-wrap">
                  {operation.settlementNotes || '—'}
                </p>
              </div>
            </section>
          )}

          {/* Jewelry Purchasing Schedule */}
          {jw && (
            <section className="print-break-inside-avoid space-y-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                  1. Jewelry purchasing, labor & scrap return schedule ({jw.purity} {jw.metalAsset})
                </h2>
                <span className="text-[11px] font-mono text-[#64748B]">
                  Scrap variance: {jw.scrapVarianceGrams > 0 ? '+' : ''}
                  {jw.scrapVarianceGrams.toFixed(2)} g
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="border border-[#E2E8F0] rounded-md p-3.5 space-y-1">
                  <div className="font-semibold text-[#0F172A]">
                    Metal withdrawal & labor cost paid
                  </div>
                  <div className="font-mono text-[#475569]">
                    Withdrawn: {jw.weightWithdrawnGrams.toLocaleString()} g ({jw.purity} {jw.metalAsset})
                  </div>
                  <div className="font-mono text-[#475569]">
                    Labor cost: ${jw.laborCostPerGramUsd.toFixed(2)}/g · Total: -{formatUsd(jw.totalLaborCostUsd)}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    Custody withdrawal: {jw.custodyWithdrawalLogged ? 'Logged in fund ledger' : 'Not logged'}
                  </div>
                </div>
                <div className="border border-[#E2E8F0] rounded-md p-3.5 space-y-1">
                  <div className="font-semibold text-[#0F172A]">
                    Bazaar sale & scrap metal return
                  </div>
                  <div className="font-mono text-[#475569]">
                    Scrap returned: {jw.returnedScrapGrams.toLocaleString()} g (var {jw.scrapVarianceGrams > 0 ? '+' : ''}{jw.scrapVarianceGrams.toFixed(2)} g)
                  </div>
                  <div className="font-mono text-[#475569]">
                    Sale labor: ${jw.saleLaborPerGramUsd.toFixed(2)}/g · Total: +{formatUsd(jw.totalLaborRevenueUsd)}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    Custody return: {jw.custodyReturnLogged ? 'Logged in fund ledger' : 'Not logged'}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Trade Leg Setup */}
          {!jw && operation.tradeLegs && (
            <section className="print-break-inside-avoid space-y-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                  1. Position setup & hedge rules ({strategy.name})
                </h2>
                <span className="text-[11px] font-mono text-[#64748B]">
                  0.01 lot = 50 oz = 1.5 kg (1 lot = {BROKER_OZ_PER_LOT.toLocaleString()} oz = {BROKER_KG_PER_LOT} kg)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="border border-[#E2E8F0] rounded-md p-3.5 space-y-1">
                  <div className="font-semibold text-[#0F172A]">
                    Physical Position — {strategy.physicalLabel}
                  </div>
                  <div className="font-mono text-[#475569]">
                    Qty: {operation.tradeLegs.physicalQuantityKg} kg
                  </div>
                  <div className="font-mono text-[#475569]">
                    Entry: ${operation.tradeLegs.localEntryPriceUsdPerKg.toFixed(2)}/kg · Close: $
                    {operation.tradeLegs.localClosingPriceUsdPerKg.toFixed(2)}/kg
                  </div>
                  <div className="font-mono text-[#64748B] text-[11px]">
                    Formula: {strategy.physicalFormulaLabel}
                  </div>
                </div>
                <div className="border border-[#E2E8F0] rounded-md p-3.5 space-y-1">
                  <div className="font-semibold text-[#0F172A]">
                    Broker Hedge — {strategy.hedgeLabel}
                  </div>
                  <div className="font-mono text-[#475569]">
                    {operation.tradeLegs.brokerLots} lot = {operation.tradeLegs.hedgeOunces} oz (≈{' '}
                    {operation.tradeLegs.equivalentKg} kg)
                  </div>
                  <div className="font-mono text-[#475569]">
                    Entry: ${operation.tradeLegs.brokerEntryPriceUsdPerOz.toFixed(2)}/oz · Close: $
                    {operation.tradeLegs.brokerClosingPriceUsdPerOz.toFixed(2)}/oz
                  </div>
                  <div className="font-mono text-[#64748B] text-[11px]">
                    Formula: {strategy.hedgeFormulaLabel}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Partial Closings History */}
          {sortedClosings.length > 0 && (
            <section className="print-break-inside-avoid space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                2. Partial closing tranches ({sortedClosings.length})
              </h2>
              <table className="w-full text-[11px] border border-[#E2E8F0]">
                <thead>
                  <tr className="bg-[#F8F9FB] border-b border-[#E2E8F0] text-left text-[#475569]">
                    <th className="py-2 px-2.5">#</th>
                    <th className="py-2 px-2.5">Date</th>
                    <th className="py-2 px-2.5 text-right">Physical (kg & $/kg)</th>
                    <th className="py-2 px-2.5 text-right">Phys P/L</th>
                    <th className="py-2 px-2.5 text-right">Hedge (lot / oz & $/oz)</th>
                    <th className="py-2 px-2.5 text-right">Hedge P/L</th>
                    <th className="py-2 px-2.5 text-right">Comm.</th>
                    <th className="py-2 px-2.5 text-right">Net</th>
                    <th className="py-2 px-2.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                  {sortedClosings.map((c) => (
                    <tr key={c.id}>
                      <td className="py-1.5 px-2.5">#{c.trancheNumber}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateTime(c.createdAt)}</td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                        {c.closedQuantityKg} kg (${c.localEntryPriceUsdPerKg}→${c.localClosingPriceUsdPerKg})
                      </td>
                      <td className="py-1.5 px-2.5 text-right">{formatUsd(c.physicalResultUsd, true)}</td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                        {c.closedBrokerLots} / {c.closedHedgeOunces} oz (${c.brokerEntryPriceUsdPerOz.toFixed(2)}→${c.brokerClosingPriceUsdPerOz.toFixed(2)})
                      </td>
                      <td className="py-1.5 px-2.5 text-right">{formatUsd(c.hedgeResultUsd, true)}</td>
                      <td className="py-1.5 px-2.5 text-right">-{formatUsd(c.totalCommissionsUsd)}</td>
                      <td className="py-1.5 px-2.5 text-right font-semibold">
                        {formatUsd(c.netAfterCommissionsUsd, true)}
                      </td>
                      <td className="py-1.5 px-2.5 font-sans text-[#475569]">{c.note || '—'}</td>
                    </tr>
                  ))}
                  <tr className="bg-[#F8F9FB] font-semibold">
                    <td colSpan={2} className="py-2 px-2.5 font-sans">Totals</td>
                    <td className="py-2 px-2.5 text-right">{partialSummary.totalClosedKg} kg</td>
                    <td className="py-2 px-2.5 text-right">{formatUsd(partialSummary.physicalResultUsd, true)}</td>
                    <td className="py-2 px-2.5 text-right">
                      {partialSummary.totalClosedLots} / {partialSummary.totalClosedOunces} oz
                    </td>
                    <td className="py-2 px-2.5 text-right">{formatUsd(partialSummary.hedgeResultUsd, true)}</td>
                    <td className="py-2 px-2.5 text-right">-{formatUsd(partialSummary.totalCommissionsUsd)}</td>
                    <td className="py-2 px-2.5 text-right">{formatUsd(partialSummary.netAfterCommissionsUsd, true)}</td>
                    <td className="py-2 px-2.5 font-sans font-normal text-[#64748B]">
                      {partialSummary.remainingKg} kg open
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          )}

          {/* Expenses Table */}
          {expenses.length > 0 && (
            <section className="print-break-inside-avoid space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                Operation expenses
              </h2>
              <table className="w-full text-xs border border-[#E2E8F0]">
                <thead>
                  <tr className="bg-[#F8F9FB] border-b border-[#E2E8F0] text-left text-[#475569]">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Description</th>
                    <th className="py-2 px-3 text-right">Original Amount</th>
                    <th className="py-2 px-3 text-right">USD Valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-1.5 px-3 font-mono text-[#64748B] whitespace-nowrap">
                        {formatDateTime(exp.createdAt)}
                      </td>
                      <td className="py-1.5 px-3">{exp.description}</td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatAssetAmount(exp.amount, exp.assetCode)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                        {formatUsd(exp.usdValuation)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#F8F9FB] font-semibold">
                    <td colSpan={3} className="py-2 px-3">Total recorded expenses (USD)</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      -{formatUsd(operation.totalExpensesUsd)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          )}

          {/* Combined Financial Result */}
          <section className="print-break-inside-avoid space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
              Combined financial settlement (USD)
            </h2>
            <table className="w-full text-xs border border-[#E2E8F0]">
              <tbody className="divide-y divide-[#E2E8F0]">
                {jw ? (
                  <>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">
                        Bazaar sale labor ({jw.weightWithdrawnGrams.toLocaleString()} g × ${jw.saleLaborPerGramUsd.toFixed(2)}/g)
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                        +{formatUsd(jw.totalLaborRevenueUsd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">
                        Labor cost paid ({jw.weightWithdrawnGrams.toLocaleString()} g × ${jw.laborCostPerGramUsd.toFixed(2)}/g)
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                        -{formatUsd(jw.totalLaborCostUsd)}
                      </td>
                    </tr>
                    <tr className="bg-[#F8F9FB] font-medium">
                      <td className="py-2 px-3">Gross labor profit</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatUsd(jw.grossLaborProfitUsd, true)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">Transportation</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        -{formatUsd(jw.transportationUsd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">Commissions</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        -{formatUsd(jw.commissionUsd)}
                      </td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">
                        Physical trade result ({strategy.physicalLabel})
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                        {formatUsd(finalPhysicalUsd, true)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">
                        Broker COMEX hedge result ({strategy.hedgeLabel})
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                        {formatUsd(finalHedgeUsd, true)}
                      </td>
                    </tr>
                    <tr className="bg-[#F8F9FB] font-medium">
                      <td className="py-2 px-3">Before commissions</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatUsd(finalBeforeCommUsd, true)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">Local commission (C_L)</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        -{formatUsd(finalLocalCommUsd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 text-[#475569]">Broker commission (C_B)</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        -{formatUsd(finalBrokerCommUsd)}
                      </td>
                    </tr>
                  </>
                )}
                <tr>
                  <td className="py-2 px-3 text-[#475569]">Other recorded operation expenses</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    -{formatUsd(operation.totalExpensesUsd)}
                  </td>
                </tr>
                <tr className="bg-[#0F172A] text-white font-semibold">
                  <td className="py-2.5 px-3">
                    {operation.status === 'closed' ? 'Final net profit / loss allocated' : 'Projected net profit / loss'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sm">
                    {formatUsd(finalNetUsd, true)}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* Snapshots & Allocations */}
          {snapshots.length > 0 && (
            <section className="print-break-inside-avoid space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                Eligible balance snapshots & proportional allocations
              </h2>
              <table className="w-full text-xs border border-[#E2E8F0]">
                <thead>
                  <tr className="bg-[#F8F9FB] border-b border-[#E2E8F0] text-left text-[#475569]">
                    <th className="py-2 px-3">Investor</th>
                    <th className="py-2 px-3 text-right">Eligible balance</th>
                    <th className="py-2 px-3 text-right">Pool share</th>
                    <th className="py-2 px-3 text-right">Allocated (USD)</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {snapshots.map((s) => {
                    const alloc = allocations.find((a) => a.investorId === s.investorId);
                    return (
                      <tr key={s.id}>
                        <td className="py-1.5 px-3 font-medium">{s.investorName}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          {formatAssetAmount(s.eligibleBalance, s.assetCode)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                          {s.allocationSharePct.toFixed(2)}%
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                          {alloc ? formatUsd(alloc.allocatedUsd, true) : 'Pending close'}
                        </td>
                        <td className="py-1.5 px-3 capitalize">
                          {alloc ? alloc.status : 'Active'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* Sign-off Footer */}
          <footer className="print-break-inside-avoid pt-8 grid grid-cols-3 gap-6 text-[11px] text-[#64748B]">
            <div className="border-t border-[#94A3B8] pt-2">
              Prepared by (Risk Management)
            </div>
            <div className="border-t border-[#94A3B8] pt-2">
              Reviewed by (Operations Control)
            </div>
            <div className="border-t border-[#94A3B8] pt-2">
              Approved by (Fund Administrator)
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
