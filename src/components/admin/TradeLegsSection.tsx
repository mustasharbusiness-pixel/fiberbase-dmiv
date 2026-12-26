import React, { useEffect, useMemo, useState } from 'react';
import { Save, CheckCircle2 } from 'lucide-react';
import {
  BROKER_KG_PER_LOT,
  BROKER_OZ_PER_LOT,
  formatUsd,
  getStrategyFromPhysicalDirection,
  type Operation,
  type OperationTradeLegs,
  type PositionDirection,
} from '../../types/dmex';
import { calculateTradeLegs, roundAmount } from '../../lib/accounting';
import {
  goldBtnClass,
  inputClassName,
  labelClassName,
} from '../ui/Primitives';

interface TradeLegsSectionProps {
  operation: Operation;
  busy?: boolean;
  onSave: (tradeLegs: OperationTradeLegs) => Promise<void>;
  onLegsChange?: (tradeLegs: OperationTradeLegs) => void;
}

export function TradeLegsSection({
  operation,
  busy = false,
  onSave,
  onLegsChange,
}: TradeLegsSectionProps) {
  const isClosed = operation.status === 'closed';
  const defaultPhysicalDir: PositionDirection =
    operation.operationType === 'local_purchase_comex' ? 'long' : 'short';

  const existing = operation.tradeLegs;

  const [physicalDirection, setPhysicalDirection] = useState<PositionDirection>(
    existing?.physicalDirection ?? defaultPhysicalDir
  );
  const [physicalQty, setPhysicalQty] = useState(
    existing ? String(existing.physicalQuantityKg) : String(operation.quantityUsed || '')
  );
  const [localEntry, setLocalEntry] = useState(
    existing ? String(existing.localEntryPriceUsdPerKg) : String(operation.valuationPriceUsd || '')
  );
  const [localClosing, setLocalClosing] = useState(
    existing ? String(existing.localClosingPriceUsdPerKg) : ''
  );

  const hedgeDirection: PositionDirection = physicalDirection === 'short' ? 'long' : 'short';
  const strategy = getStrategyFromPhysicalDirection(physicalDirection);
  const [brokerLots, setBrokerLots] = useState(
    existing ? String(existing.brokerLots) : ''
  );
  const [hedgeOunces, setHedgeOunces] = useState(
    existing ? String(existing.hedgeOunces) : ''
  );
  const [brokerEntry, setBrokerEntry] = useState(
    existing ? String(existing.brokerEntryPriceUsdPerOz) : ''
  );
  const [brokerClosing, setBrokerClosing] = useState(
    existing ? String(existing.brokerClosingPriceUsdPerOz) : ''
  );

  const [localComm, setLocalComm] = useState(
    existing ? String(existing.localCommissionUsd) : '0'
  );
  const [brokerComm, setBrokerComm] = useState(
    existing ? String(existing.brokerCommissionUsd) : '0'
  );

  useEffect(() => {
    const next = operation.tradeLegs;
    const defPhys: PositionDirection =
      operation.operationType === 'local_purchase_comex' ? 'long' : 'short';
    setPhysicalDirection(next?.physicalDirection ?? defPhys);
    setPhysicalQty(next ? String(next.physicalQuantityKg) : String(operation.quantityUsed || ''));
    setLocalEntry(next ? String(next.localEntryPriceUsdPerKg) : String(operation.valuationPriceUsd || ''));
    setLocalClosing(next ? String(next.localClosingPriceUsdPerKg) : '');
    setBrokerLots(next ? String(next.brokerLots) : '');
    setHedgeOunces(next ? String(next.hedgeOunces) : '');
    setBrokerEntry(next ? String(next.brokerEntryPriceUsdPerOz) : '');
    setBrokerClosing(next ? String(next.brokerClosingPriceUsdPerOz) : '');
    setLocalComm(next ? String(next.localCommissionUsd) : '0');
    setBrokerComm(next ? String(next.brokerCommissionUsd) : '0');
  }, [operation.id, operation.tradeLegs, operation.operationType, operation.quantityUsed, operation.valuationPriceUsd]);

  const legs = useMemo(
    () =>
      calculateTradeLegs({
        physicalDirection,
        physicalQuantityKg: Number(physicalQty || 0),
        localEntryPriceUsdPerKg: Number(localEntry || 0),
        localClosingPriceUsdPerKg: Number(localClosing || 0),
        hedgeDirection,
        brokerLots: Number(brokerLots || 0),
        brokerEntryPriceUsdPerOz: Number(brokerEntry || 0),
        brokerClosingPriceUsdPerOz: Number(brokerClosing || 0),
        localCommissionUsd: Number(localComm || 0),
        brokerCommissionUsd: Number(brokerComm || 0),
      }),
    [
      physicalDirection,
      physicalQty,
      localEntry,
      localClosing,
      hedgeDirection,
      brokerLots,
      brokerEntry,
      brokerClosing,
      localComm,
      brokerComm,
    ]
  );

  useEffect(() => {
    onLegsChange?.(legs);
  }, [legs, onLegsChange]);

  const handleLotsChange = (raw: string) => {
    setBrokerLots(raw);
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num) || num < 0) {
      setHedgeOunces('');
    } else {
      setHedgeOunces(String(roundAmount(num * BROKER_OZ_PER_LOT, 4)));
    }
  };

  const handleOuncesChange = (raw: string) => {
    setHedgeOunces(raw);
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num) || num < 0) {
      setBrokerLots('');
    } else {
      setBrokerLots(String(roundAmount(num / BROKER_OZ_PER_LOT, 6)));
    }
  };

  const finalNetUsd = roundAmount(
    legs.netAfterCommissionsUsd - operation.totalExpensesUsd,
    2
  );

  const physFormula =
    physicalDirection === 'short'
      ? `(${localEntry || '0'} − ${localClosing || '0'}) $/kg × ${physicalQty || '0'} kg`
      : `(${localClosing || '0'} − ${localEntry || '0'}) $/kg × ${physicalQty || '0'} kg`;

  const hedgeFormula =
    hedgeDirection === 'short'
      ? `(${brokerEntry || '0'} − ${brokerClosing || '0'}) $/oz × ${hedgeOunces || '0'} oz`
      : `(${brokerClosing || '0'} − ${brokerEntry || '0'}) $/oz × ${hedgeOunces || '0'} oz`;

  const spaciousInput = inputClassName + ' !py-3 !text-base font-mono tabular-nums bg-white shadow-xs';

  return (
    <section className="bg-white border border-[#E2E8F0] rounded-xl shadow-sm overflow-hidden">
      <div className="px-6 py-5 bg-[#FAFAFA] border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-[#0F172A] font-display">
              Physical Trade & COMEX Hedge Settlement
            </h3>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-mono font-semibold bg-[#FBF7EE] text-[#A17C2E] border border-[#E7D5AE]">
              {strategy.name} ({strategy.physicalLabel} + {strategy.hedgeLabel})
            </span>
          </div>
          <p className="text-xs text-[#64748B] mt-1">
            Enter physical inventory and broker hedge positions precisely. Conversion rule: 1 lot = {BROKER_OZ_PER_LOT.toLocaleString()} oz = {BROKER_KG_PER_LOT} kg.
          </p>
        </div>
        {!isClosed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onSave(legs)}
            className={goldBtnClass + ' !text-sm !py-3 !px-5 shadow-md'}
          >
            <Save className="w-4 h-4" />
            {busy ? 'Saving Positions...' : 'Save Trade Positions'}
          </button>
        )}
      </div>

      <div className="p-6 lg:p-8 space-y-8">
        {/* Strategy Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={isClosed}
            onClick={() => setPhysicalDirection('short')}
            className={`text-left p-5 rounded-xl border-2 transition-all ${
              physicalDirection === 'short'
                ? 'border-[#0F172A] bg-[#FBF7EE] shadow-sm'
                : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
            } ${isClosed ? 'cursor-default' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-base text-[#0F172A] font-display">Premium Strategy</span>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                {physicalDirection === 'short' ? 'Active Strategy' : 'Select'}
              </span>
            </div>
            <div className="mt-1.5 text-sm font-medium text-[#334155]">
              Physical SELL (Short) + Broker BUY (Long Hedge)
            </div>
            <div className="mt-2 font-mono text-xs text-[#64748B]">
              Physical P/L: (Sale Price − Closing Buy Price) × Qty
            </div>
          </button>

          <button
            type="button"
            disabled={isClosed}
            onClick={() => setPhysicalDirection('long')}
            className={`text-left p-5 rounded-xl border-2 transition-all ${
              physicalDirection === 'long'
                ? 'border-[#0F172A] bg-[#FBF7EE] shadow-sm'
                : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
            } ${isClosed ? 'cursor-default' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-base text-[#0F172A] font-display">Discount Strategy</span>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                {physicalDirection === 'long' ? 'Active Strategy' : 'Select'}
              </span>
            </div>
            <div className="mt-1.5 text-sm font-medium text-[#334155]">
              Physical BUY (Long) + Broker SELL (Short Hedge)
            </div>
            <div className="mt-2 font-mono text-xs text-[#64748B]">
              Physical P/L: (Closing Sale Price − Buy Price) × Qty
            </div>
          </button>
        </div>

        {/* 1. Physical Position & 2. Broker Hedge Position Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Physical Position Card */}
          <div className="border border-[#E2E8F0] rounded-xl p-6 space-y-5 bg-[#F8F9FB]/60 shadow-xs">
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
              <div>
                <h4 className="text-sm font-bold text-[#0F172A] font-display">01. Physical Inventory Position</h4>
                <p className="text-xs text-[#64748B] mt-0.5">Local market trade in kilograms (kg)</p>
              </div>
              <div
                className={`font-mono tabular-nums text-base font-bold whitespace-nowrap ${
                  legs.physicalResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {formatUsd(legs.physicalResultUsd, true)}
              </div>
            </div>

            <div>
              <label className={labelClassName} htmlFor="tl-phys-dir">
                Physical Trade Direction
              </label>
              <select
                id="tl-phys-dir"
                disabled={isClosed}
                value={physicalDirection}
                onChange={(e) => setPhysicalDirection(e.target.value as PositionDirection)}
                className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
              >
                <option value="short">Premium — Physical SELL (Short) → Close with Local Buy</option>
                <option value="long">Discount — Physical BUY (Long) → Close with Local Sale</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelClassName} htmlFor="tl-phys-qty">
                  Quantity (<span className="text-[#A17C2E]">kg</span>)
                </label>
                <input
                  id="tl-phys-qty"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={physicalQty}
                  onChange={(e) => setPhysicalQty(e.target.value)}
                  placeholder="3.00"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="tl-phys-entry">
                  {physicalDirection === 'short' ? 'Local Sale' : 'Local Buy'} (<span className="text-[#A17C2E]">$/kg</span>)
                </label>
                <input
                  id="tl-phys-entry"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={localEntry}
                  onChange={(e) => setLocalEntry(e.target.value)}
                  placeholder="1300.00"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="tl-phys-close">
                  Closing Price (<span className="text-[#A17C2E]">$/kg</span>)
                </label>
                <input
                  id="tl-phys-close"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={localClosing}
                  onChange={(e) => setLocalClosing(e.target.value)}
                  placeholder="1220.00"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[#64748B] truncate">{physFormula}</span>
              <span className="font-semibold text-[#0F172A] shrink-0">
                {legs.physicalResultUsd < 0 ? 'Loss' : 'Profit'}
              </span>
            </div>
          </div>

          {/* Broker Hedge Position Card */}
          <div className="border border-[#E2E8F0] rounded-xl p-6 space-y-5 bg-[#F8F9FB]/60 shadow-xs">
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
              <div>
                <h4 className="text-sm font-bold text-[#0F172A] font-display">02. COMEX Broker Hedge Position</h4>
                <p className="text-xs text-[#64748B] mt-0.5">COMEX futures hedge in lots & ounces</p>
              </div>
              <div
                className={`font-mono tabular-nums text-base font-bold whitespace-nowrap ${
                  legs.hedgeResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {formatUsd(legs.hedgeResultUsd, true)}
              </div>
            </div>

            <div>
              <span className={labelClassName}>Automatic Broker Hedge Action</span>
              <div className="px-4 py-3 text-sm bg-white border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">
                  {hedgeDirection === 'long' ? 'Broker BUY (Long Hedge)' : 'Broker SELL (Short Hedge)'}
                </span>
                <span className="font-mono text-xs text-[#64748B]">
                  {hedgeDirection === 'long' ? '(Close − Entry) × oz' : '(Entry − Close) × oz'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className={labelClassName} htmlFor="tl-lots">
                  Lots (<span className="text-[#A17C2E]">lots</span>)
                </label>
                <input
                  id="tl-lots"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={brokerLots}
                  onChange={(e) => handleLotsChange(e.target.value)}
                  placeholder="0.02"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="tl-oz">
                  Weight (<span className="text-[#A17C2E]">oz</span>)
                </label>
                <input
                  id="tl-oz"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={hedgeOunces}
                  onChange={(e) => handleOuncesChange(e.target.value)}
                  placeholder="100"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="tl-b-entry">
                  Entry (<span className="text-[#A17C2E]">$/oz</span>)
                </label>
                <input
                  id="tl-b-entry"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={brokerEntry}
                  onChange={(e) => setBrokerEntry(e.target.value)}
                  placeholder="37.00"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="tl-b-close">
                  Close (<span className="text-[#A17C2E]">$/oz</span>)
                </label>
                <input
                  id="tl-b-close"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={brokerClosing}
                  onChange={(e) => setBrokerClosing(e.target.value)}
                  placeholder="37.30"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[#64748B] truncate">{hedgeFormula}</span>
              <span className="text-[#475569] shrink-0 font-semibold">
                ≈ {legs.equivalentKg} kg equiv
              </span>
            </div>
          </div>
        </div>

        {/* 3. Commissions & 4. Combined Calculation */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 border border-[#E2E8F0] rounded-xl p-6 space-y-5 bg-[#FAFAFA]">
            <h4 className="text-sm font-bold text-[#0F172A] font-display pb-3 border-b border-[#E2E8F0]">
              03. Commissions & Fees (USD)
            </h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelClassName} htmlFor="tl-comm-local">
                  Local Commission (<span className="text-[#A17C2E]">USD</span>)
                </label>
                <input
                  id="tl-comm-local"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={localComm}
                  onChange={(e) => setLocalComm(e.target.value)}
                  placeholder="0.00"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="tl-comm-broker">
                  Broker Commission (<span className="text-[#A17C2E]">USD</span>)
                </label>
                <input
                  id="tl-comm-broker"
                  type="text"
                  inputMode="decimal"
                  disabled={isClosed}
                  value={brokerComm}
                  onChange={(e) => setBrokerComm(e.target.value)}
                  placeholder="0.00"
                  className={spaciousInput + ' disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Net Profit = Physical P/L + COMEX Hedge P/L − Local Commission − Broker Commission
              {operation.totalExpensesUsd > 0 ? ' − Operation Expenses' : ''}
            </p>
          </div>

          <div className="lg:col-span-7 border border-[#E2E8F0] rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 bg-[#0F172A] text-white flex items-center justify-between gap-2 font-display">
              <h4 className="text-sm font-bold">04. Combined Operation Net P/L Summary</h4>
              <span className="text-xs font-mono text-[#D4AF37]">
                {strategy.name}
              </span>
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-[#F1F5F9]">
                <tr>
                  <td className="py-3 px-5 text-[#475569]">
                    <div className="font-bold text-sm text-[#0F172A]">
                      Physical Result ({strategy.physicalLabel})
                    </div>
                    <div className="font-mono text-xs text-[#64748B] mt-0.5">
                      {physFormula}
                    </div>
                  </td>
                  <td
                    className={`py-3 px-5 text-right font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                      legs.physicalResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatUsd(legs.physicalResultUsd, true)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-5 text-[#475569]">
                    <div className="font-bold text-sm text-[#0F172A]">
                      COMEX Hedge Result ({strategy.hedgeLabel})
                    </div>
                    <div className="font-mono text-xs text-[#64748B] mt-0.5">
                      {hedgeFormula} · {legs.brokerLots} lot ≈ {legs.equivalentKg} kg
                    </div>
                  </td>
                  <td
                    className={`py-3 px-5 text-right font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                      legs.hedgeResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatUsd(legs.hedgeResultUsd, true)}
                  </td>
                </tr>
                <tr className="bg-[#F8F9FB]">
                  <td className="py-3 px-5 font-bold text-sm text-[#0F172A]">Total Before Commissions</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-sm font-bold text-[#0F172A] whitespace-nowrap">
                    {formatUsd(legs.beforeCommissionsUsd, true)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-5 text-[#475569]">Local Commission (C_L)</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-[#B45309] font-semibold whitespace-nowrap">
                    -{formatUsd(legs.localCommissionUsd)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-5 text-[#475569]">Broker Commission (C_B)</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-[#B45309] font-semibold whitespace-nowrap">
                    -{formatUsd(legs.brokerCommissionUsd)}
                  </td>
                </tr>
                {operation.totalExpensesUsd > 0 && (
                  <tr>
                    <td className="py-3 px-5 text-[#475569]">Recorded Operation Expenses</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[#B45309] font-semibold whitespace-nowrap">
                      -{formatUsd(operation.totalExpensesUsd)}
                    </td>
                  </tr>
                )}
                <tr className="bg-[#0F172A] text-white">
                  <td className="py-4 px-5 font-bold text-base font-display">Final Net Profit / Loss</td>
                  <td
                    className={`py-4 px-5 text-right font-mono tabular-nums text-lg font-bold whitespace-nowrap ${
                      finalNetUsd < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'
                    }`}
                  >
                    {formatUsd(finalNetUsd, true)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

