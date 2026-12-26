import React, { useMemo, useState } from 'react';
import { Plus, Scissors, ShieldAlert, CheckCircle } from 'lucide-react';
import {
  BROKER_KG_PER_LOT,
  BROKER_OZ_PER_LOT,
  formatDateTime,
  formatUsd,
  getStrategyFromPhysicalDirection,
  type Operation,
  type OperationPartialClosing,
  type OperationTradeLegs,
  type PositionDirection,
} from '../../types/dmex';
import { calculateTradeLegs, roundAmount, summarizePartialClosings } from '../../lib/accounting';
import {
  goldBtnClass,
  inputClassName,
  labelClassName,
  secondaryBtnClass,
} from '../ui/Primitives';

interface PartialClosingsSectionProps {
  operation: Operation;
  closings: OperationPartialClosing[];
  busy?: boolean;
  onRecordPartialClose: (legs: OperationTradeLegs, note: string) => Promise<void>;
}

export function PartialClosingsSection({
  operation,
  closings,
  busy = false,
  onRecordPartialClose,
}: PartialClosingsSectionProps) {
  const isClosed = operation.status === 'closed';
  const canRecord = operation.status === 'active' || operation.status === 'closing';
  const physicalDirection: PositionDirection =
    operation.tradeLegs?.physicalDirection ??
    (operation.operationType === 'local_purchase_comex' ? 'long' : 'short');
  const strategy = getStrategyFromPhysicalDirection(physicalDirection);

  const sortedClosings = useMemo(
    () => [...closings].sort((a, b) => a.trancheNumber - b.trancheNumber),
    [closings]
  );

  const summary = useMemo(
    () => summarizePartialClosings(operation, sortedClosings),
    [operation, sortedClosings]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [qtyKg, setQtyKg] = useState('');
  const [localEntry, setLocalEntry] = useState('');
  const [localClose, setLocalClose] = useState('');
  const [lots, setLots] = useState('');
  const [oz, setOz] = useState('');
  const [brokerEntry, setBrokerEntry] = useState('');
  const [brokerClose, setBrokerClose] = useState('');
  const [localComm, setLocalComm] = useState('0');
  const [brokerComm, setBrokerComm] = useState('0');
  const [note, setNote] = useState('');

  const openFormWithRemaining = () => {
    setQtyKg(summary.remainingKg > 0 ? String(summary.remainingKg) : '');
    setLocalEntry(
      operation.tradeLegs?.localEntryPriceUsdPerKg
        ? String(operation.tradeLegs.localEntryPriceUsdPerKg)
        : String(operation.valuationPriceUsd || '')
    );
    setLocalClose(
      operation.tradeLegs?.localClosingPriceUsdPerKg
        ? String(operation.tradeLegs.localClosingPriceUsdPerKg)
        : ''
    );
    setLots(summary.remainingLots > 0 ? String(summary.remainingLots) : '');
    setOz(summary.remainingOunces > 0 ? String(summary.remainingOunces) : '');
    setBrokerEntry(
      operation.tradeLegs?.brokerEntryPriceUsdPerOz
        ? String(operation.tradeLegs.brokerEntryPriceUsdPerOz)
        : ''
    );
    setBrokerClose(
      operation.tradeLegs?.brokerClosingPriceUsdPerOz
        ? String(operation.tradeLegs.brokerClosingPriceUsdPerOz)
        : ''
    );
    setLocalComm('0');
    setBrokerComm('0');
    setNote('');
    setFormOpen(true);
  };

  const handleLotsChange = (raw: string) => {
    setLots(raw);
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num) || num < 0) {
      setOz('');
    } else {
      setOz(String(roundAmount(num * BROKER_OZ_PER_LOT, 4)));
    }
  };

  const handleOzChange = (raw: string) => {
    setOz(raw);
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num) || num < 0) {
      setLots('');
    } else {
      setLots(String(roundAmount(num / BROKER_OZ_PER_LOT, 6)));
    }
  };

  const previewLegs = useMemo(
    () =>
      calculateTradeLegs({
        physicalDirection,
        physicalQuantityKg: Number(qtyKg || 0),
        localEntryPriceUsdPerKg: Number(localEntry || 0),
        localClosingPriceUsdPerKg: Number(localClose || 0),
        brokerLots: Number(lots || 0),
        brokerEntryPriceUsdPerOz: Number(brokerEntry || 0),
        brokerClosingPriceUsdPerOz: Number(brokerClose || 0),
        localCommissionUsd: Number(localComm || 0),
        brokerCommissionUsd: Number(brokerComm || 0),
      }),
    [physicalDirection, qtyKg, localEntry, localClose, lots, brokerEntry, brokerClose, localComm, brokerComm]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRecordPartialClose(previewLegs, note);
    setFormOpen(false);
    setNote('');
  };

  const originalQty =
    operation.tradeLegs?.physicalQuantityKg && operation.tradeLegs.physicalQuantityKg > 0
      ? operation.tradeLegs.physicalQuantityKg
      : operation.quantityUsed;
  const closedPct = originalQty > 0 ? Math.min(100, (summary.totalClosedKg / originalQty) * 100) : 0;

  const physFormula =
    physicalDirection === 'short'
      ? `(${previewLegs.localEntryPriceUsdPerKg} − ${previewLegs.localClosingPriceUsdPerKg}) $/kg × ${previewLegs.physicalQuantityKg} kg`
      : `(${previewLegs.localClosingPriceUsdPerKg} − ${previewLegs.localEntryPriceUsdPerKg}) $/kg × ${previewLegs.physicalQuantityKg} kg`;

  const hedgeFormula =
    previewLegs.hedgeDirection === 'short'
      ? `(${previewLegs.brokerEntryPriceUsdPerOz} − ${previewLegs.brokerClosingPriceUsdPerOz}) $/oz × ${previewLegs.hedgeOunces} oz`
      : `(${previewLegs.brokerClosingPriceUsdPerOz} − ${previewLegs.brokerEntryPriceUsdPerOz}) $/oz × ${previewLegs.hedgeOunces} oz`;

  return (
    <section className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
      <div className="px-6 py-4.5 bg-[#FAFAFA] border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-[#0F172A] font-display">
              Risk Management — Partial Closings (Tranches)
            </h3>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#FBF7EE] text-[#A17C2E] border border-[#E7D5AE]">
              {strategy.name} ({strategy.physicalLabel} + {strategy.hedgeLabel})
            </span>
          </div>
          <p className="text-xs text-[#64748B] mt-1">
            Lock realized profit or loss step-by-step by closing portions of physical inventory and COMEX hedge lots while keeping the operation open.
          </p>
        </div>
        {canRecord && !formOpen && (
          <button
            type="button"
            disabled={busy}
            onClick={openFormWithRemaining}
            className={goldBtnClass + ' !text-xs !py-2 !px-3.5 shrink-0'}
          >
            <Scissors className="w-4 h-4" />
            Record partial closing tranche
          </button>
        )}
      </div>

      <div className="p-6 space-y-6">
        {/* Coverage & Quantity Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-[#F8F9FB] rounded-lg border border-[#E2E8F0]">
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Closed / Original Qty</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-[#0F172A]">
              {summary.totalClosedKg} / {originalQty} <span className="text-xs font-normal text-[#64748B]">kg</span>
            </div>
            <div className="mt-2 h-2 bg-white rounded-full overflow-hidden border border-[#CBD5E1]">
              <div
                className="h-full bg-gradient-to-r from-[#A17C2E] to-[#8C6A24] transition-all"
                style={{ width: `${closedPct}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] font-mono text-[#64748B]">
              {closedPct.toFixed(1)}% closed · {sortedClosings.length} tranche(s)
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Remaining Open Qty</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-[#0F172A]">
              {summary.remainingKg} <span className="text-xs font-normal text-[#64748B]">kg</span>
            </div>
            <div className="text-xs font-mono text-[#A17C2E] font-medium mt-0.5">
              {summary.remainingLots} lot(s) ({summary.remainingOunces.toLocaleString()} oz)
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Realized (Before Comm.)</div>
            <div
              className={`mt-1 font-mono tabular-nums text-base font-bold ${
                summary.beforeCommissionsUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
              }`}
            >
              {formatUsd(summary.beforeCommissionsUsd, true)}
            </div>
            <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
              Phys {formatUsd(summary.physicalResultUsd, true)} · Hedge {formatUsd(summary.hedgeResultUsd, true)}
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Realized Net (After Comm.)</div>
            <div
              className={`mt-1 font-mono tabular-nums text-base font-bold ${
                summary.netAfterCommissionsUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
              }`}
            >
              {formatUsd(summary.netAfterCommissionsUsd, true)}
            </div>
            <div className="text-[11px] font-mono text-[#B45309] mt-0.5">
              Commissions: -{formatUsd(summary.totalCommissionsUsd)}
            </div>
          </div>
        </div>

        {!canRecord && !isClosed && (
          <div className="flex items-center gap-3 px-4 py-3 bg-[#FBF7EE] border border-[#E7D5AE] rounded-lg text-xs text-[#78591C]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Operation must be in <strong>Active</strong> or <strong>Partial / Closing</strong> status to record tranches. Start and snapshot this operation first.
            </span>
          </div>
        )}

        {/* Inline Data Entry Form with Precise Unit Labels */}
        {formOpen && canRecord && (
          <form
            onSubmit={handleSubmit}
            className="border-2 border-[#A17C2E]/40 bg-[#FFFDF9] rounded-xl p-6 space-y-5 shadow-md"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7D5AE]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#A17C2E] text-white flex items-center justify-center font-mono text-xs font-bold">
                  #{sortedClosings.length + 1}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#0F172A] font-display">
                    Record Partial Closing Tranche — Data Entry & Unit Calculation
                  </h4>
                  <p className="text-xs text-[#64748B]">
                    Enter exact closed quantity in kg and COMEX lots/oz with entry and closing prices.
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-medium text-[#A17C2E] bg-white px-2.5 py-1 rounded-md border border-[#E7D5AE]">
                1 Lot = {BROKER_OZ_PER_LOT.toLocaleString()} oz = {BROKER_KG_PER_LOT} kg
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 1. Physical Leg Tranche Input */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-[#F1F5F9]">
                  <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wide">
                    01. Physical Inventory Leg ({strategy.physicalLabel})
                  </span>
                  <span className="text-xs font-mono font-semibold text-[#15803D]">
                    {formatUsd(previewLegs.physicalResultUsd, true)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className={labelClassName} htmlFor="pc-qty">
                      Qty (<span className="text-[#A17C2E]">kg</span>)
                    </label>
                    <input
                      id="pc-qty"
                      type="number"
                      step="0.01"
                      min="0"
                      max={summary.remainingKg > 0 ? summary.remainingKg * 1.05 : 9999}
                      required
                      value={qtyKg}
                      onChange={(e) => setQtyKg(e.target.value)}
                      placeholder="1.50"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="pc-le">
                      Entry Price (<span className="text-[#A17C2E]">$/kg</span>)
                    </label>
                    <input
                      id="pc-le"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={localEntry}
                      onChange={(e) => setLocalEntry(e.target.value)}
                      placeholder="1300.00"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="pc-lc">
                      Closing Price (<span className="text-[#A17C2E]">$/kg</span>)
                    </label>
                    <input
                      id="pc-lc"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={localClose}
                      onChange={(e) => setLocalClose(e.target.value)}
                      placeholder="1220.00"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                </div>
                <div className="text-[11px] font-mono text-[#64748B] bg-[#F8F9FB] p-2 rounded border border-[#E2E8F0]">
                  Formula: {physFormula}
                </div>
              </div>

              {/* 2. COMEX Hedge Leg Tranche Input */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-[#F1F5F9]">
                  <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wide">
                    02. COMEX Broker Hedge Leg ({strategy.hedgeLabel})
                  </span>
                  <span className="text-xs font-mono font-semibold text-[#15803D]">
                    {formatUsd(previewLegs.hedgeResultUsd, true)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className={labelClassName} htmlFor="pc-lots">
                      Lots (<span className="text-[#A17C2E]">lots</span>)
                    </label>
                    <input
                      id="pc-lots"
                      type="number"
                      step="0.01"
                      min="0"
                      value={lots}
                      onChange={(e) => handleLotsChange(e.target.value)}
                      placeholder="0.01"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="pc-oz">
                      Weight (<span className="text-[#A17C2E]">oz</span>)
                    </label>
                    <input
                      id="pc-oz"
                      type="number"
                      step="1"
                      min="0"
                      value={oz}
                      onChange={(e) => handleOzChange(e.target.value)}
                      placeholder="50"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="pc-be">
                      Entry (<span className="text-[#A17C2E]">$/oz</span>)
                    </label>
                    <input
                      id="pc-be"
                      type="number"
                      step="0.01"
                      min="0"
                      value={brokerEntry}
                      onChange={(e) => setBrokerEntry(e.target.value)}
                      placeholder="37.00"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor="pc-bc">
                      Close (<span className="text-[#A17C2E]">$/oz</span>)
                    </label>
                    <input
                      id="pc-bc"
                      type="number"
                      step="0.01"
                      min="0"
                      value={brokerClose}
                      onChange={(e) => setBrokerClose(e.target.value)}
                      placeholder="37.30"
                      className={inputClassName + ' font-mono tabular-nums'}
                    />
                  </div>
                </div>
                <div className="text-[11px] font-mono text-[#64748B] bg-[#F8F9FB] p-2 rounded border border-[#E2E8F0]">
                  Formula: {hedgeFormula}
                </div>
              </div>
            </div>

            {/* Commissions & Reference Note */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white border border-[#E2E8F0] rounded-lg p-4 shadow-xs">
              <div>
                <label className={labelClassName} htmlFor="pc-cl">
                  Local Commission (<span className="text-[#A17C2E]">USD</span>)
                </label>
                <input
                  id="pc-cl"
                  type="number"
                  step="0.01"
                  min="0"
                  value={localComm}
                  onChange={(e) => setLocalComm(e.target.value)}
                  className={inputClassName + ' font-mono tabular-nums'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="pc-cb">
                  Broker Commission (<span className="text-[#A17C2E]">USD</span>)
                </label>
                <input
                  id="pc-cb"
                  type="number"
                  step="0.01"
                  min="0"
                  value={brokerComm}
                  onChange={(e) => setBrokerComm(e.target.value)}
                  className={inputClassName + ' font-mono tabular-nums'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="pc-note">
                  Ticket Reference / Note
                </label>
                <input
                  id="pc-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., Tranche 1 closed via COMEX order #8492"
                  className={inputClassName}
                />
              </div>
            </div>

            {/* Live Calculation Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#0F172A] text-white rounded-lg font-mono">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-[#94A3B8]">Physical P/L</div>
                  <div className={`mt-0.5 font-bold ${previewLegs.physicalResultUsd < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'}`}>
                    {formatUsd(previewLegs.physicalResultUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[#94A3B8]">Hedge P/L</div>
                  <div className={`mt-0.5 font-bold ${previewLegs.hedgeResultUsd < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'}`}>
                    {formatUsd(previewLegs.hedgeResultUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[#94A3B8]">Before Comm.</div>
                  <div className="mt-0.5 font-bold text-white">
                    {formatUsd(previewLegs.beforeCommissionsUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[#94A3B8]">Tranche Net P/L</div>
                  <div className={`mt-0.5 font-bold text-sm ${previewLegs.netAfterCommissionsUsd < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'}`}>
                    {formatUsd(previewLegs.netAfterCommissionsUsd, true)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className={secondaryBtnClass + ' !text-xs !bg-transparent !text-white !border-slate-600 hover:!bg-slate-800'}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={goldBtnClass + ' !text-xs !py-2.5'}
                >
                  <CheckCircle className="w-4 h-4" />
                  {busy ? 'Recording...' : 'Record Tranche & Keep Open'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Recorded Tranches Table */}
        {sortedClosings.length === 0 ? (
          <div className="py-8 px-6 text-center border border-dashed border-[#CBD5E1] rounded-lg bg-[#FAFAFA]">
            <p className="text-sm font-semibold text-[#0F172A]">No partial closing tranches recorded yet.</p>
            <p className="text-xs text-[#64748B] mt-1">
              Click "Record partial closing tranche" above to realize profits or losses incrementally.
            </p>
          </div>
        ) : (
          <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8F9FB] border-b border-[#E2E8F0] text-left font-semibold text-[#64748B]">
                  <th className="py-3 px-4">Tranche</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4 text-right">Physical Inventory ($/kg)</th>
                  <th className="py-3 px-4 text-right">Physical P/L</th>
                  <th className="py-3 px-4 text-right">COMEX Hedge ($/oz)</th>
                  <th className="py-3 px-4 text-right">Hedge P/L</th>
                  <th className="py-3 px-4 text-right">Commissions</th>
                  <th className="py-3 px-4 text-right">Net Tranche</th>
                  <th className="py-3 px-4">Ticket Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {sortedClosings.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F8F9FB]/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-[#0F172A]">
                      #{c.trancheNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#64748B] whitespace-nowrap">
                      {formatDateTime(c.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#475569]">
                      <div className="font-semibold text-[#0F172A]">{c.closedQuantityKg} kg</div>
                      <div className="text-[11px] text-[#94A3B8]">
                        ${c.localEntryPriceUsdPerKg.toLocaleString()} → ${c.localClosingPriceUsdPerKg.toLocaleString()}
                      </div>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        c.physicalResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {formatUsd(c.physicalResultUsd, true)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#475569]">
                      <div className="font-semibold text-[#0F172A]">
                        {c.closedBrokerLots} lot ({c.closedHedgeOunces.toLocaleString()} oz)
                      </div>
                      <div className="text-[11px] text-[#94A3B8]">
                        ${c.brokerEntryPriceUsdPerOz.toFixed(2)} → ${c.brokerClosingPriceUsdPerOz.toFixed(2)}
                      </div>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        c.hedgeResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {formatUsd(c.hedgeResultUsd, true)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#B45309] whitespace-nowrap">
                      -{formatUsd(c.totalCommissionsUsd)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-bold text-sm whitespace-nowrap ${
                        c.netAfterCommissionsUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {formatUsd(c.netAfterCommissionsUsd, true)}
                    </td>
                    <td className="py-3 px-4 text-[#475569] max-w-[200px] truncate">
                      {c.note || '—'}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#0F172A] text-white font-mono tabular-nums">
                  <td colSpan={2} className="py-3 px-4 font-sans font-bold">
                    Cumulative Realized ({summary.count} tranche{summary.count === 1 ? '' : 's'})
                  </td>
                  <td className="py-3 px-4 text-right font-bold">{summary.totalClosedKg} kg</td>
                  <td className="py-3 px-4 text-right font-bold">
                    {formatUsd(summary.physicalResultUsd, true)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold">
                    {summary.totalClosedLots} lot ({summary.totalClosedOunces.toLocaleString()} oz)
                  </td>
                  <td className="py-3 px-4 text-right font-bold">
                    {formatUsd(summary.hedgeResultUsd, true)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-[#FCD34D]">
                    -{formatUsd(summary.totalCommissionsUsd)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-bold text-base ${
                      summary.netAfterCommissionsUsd < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'
                    }`}
                  >
                    {formatUsd(summary.netAfterCommissionsUsd, true)}
                  </td>
                  <td className="py-3 px-4 text-xs font-sans text-[#CBD5E1]">
                    {summary.remainingKg > 0 ? `${summary.remainingKg} kg open` : 'Fully closed'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

