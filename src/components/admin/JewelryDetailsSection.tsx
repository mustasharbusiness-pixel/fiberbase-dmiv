import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Save } from 'lucide-react';
import {
  formatUsd,
  type Operation,
  type OperationJewelryDetails,
} from '../../types/dmex';
import { calculateJewelryDetails, roundAmount } from '../../lib/accounting';
import {
  goldBtnClass,
  inputClassName,
  labelClassName,
  secondaryBtnClass,
} from '../ui/Primitives';

interface JewelryDetailsSectionProps {
  operation: Operation;
  busy?: boolean;
  onSave: (details: OperationJewelryDetails) => Promise<void>;
  onLogWithdrawal: (details: OperationJewelryDetails) => Promise<void>;
  onLogReturn: (details: OperationJewelryDetails) => Promise<void>;
  onDetailsChange?: (details: OperationJewelryDetails) => void;
}

export function JewelryDetailsSection({
  operation,
  busy = false,
  onSave,
  onLogWithdrawal,
  onLogReturn,
  onDetailsChange,
}: JewelryDetailsSectionProps) {
  const isClosed = operation.status === 'closed';
  const existing = operation.jewelryDetails;
  const defaultMetal: 'XAU' | 'XAG' = operation.assetCode === 'XAG' ? 'XAG' : 'XAU';
  const defaultGrams =
    existing?.weightWithdrawnGrams ??
    (operation.assetCode === 'XAG' ? operation.quantityUsed * 1000 : operation.quantityUsed);

  const [metalAsset, setMetalAsset] = useState<'XAU' | 'XAG'>(existing?.metalAsset ?? defaultMetal);
  const [purity, setPurity] = useState(existing?.purity ?? (defaultMetal === 'XAU' ? '21K' : '925'));
  const [weightGrams, setWeightGrams] = useState(defaultGrams > 0 ? String(defaultGrams) : '');
  const [laborCostPerG, setLaborCostPerG] = useState(
    existing ? String(existing.laborCostPerGramUsd) : ''
  );
  const [saleLaborPerG, setSaleLaborPerG] = useState(
    existing ? String(existing.saleLaborPerGramUsd) : ''
  );
  const [returnedScrapG, setReturnedScrapG] = useState(
    existing ? String(existing.returnedScrapGrams) : defaultGrams > 0 ? String(defaultGrams) : ''
  );
  const [transportationUsd, setTransportationUsd] = useState(
    existing ? String(existing.transportationUsd) : '0'
  );
  const [commissionUsd, setCommissionUsd] = useState(
    existing ? String(existing.commissionUsd) : '0'
  );

  useEffect(() => {
    const next = operation.jewelryDetails;
    const defM: 'XAU' | 'XAG' = operation.assetCode === 'XAG' ? 'XAG' : 'XAU';
    const defG =
      next?.weightWithdrawnGrams ??
      (operation.assetCode === 'XAG' ? operation.quantityUsed * 1000 : operation.quantityUsed);
    setMetalAsset(next?.metalAsset ?? defM);
    setPurity(next?.purity ?? (defM === 'XAU' ? '21K' : '925'));
    setWeightGrams(defG > 0 ? String(defG) : '');
    setLaborCostPerG(next ? String(next.laborCostPerGramUsd) : '');
    setSaleLaborPerG(next ? String(next.saleLaborPerGramUsd) : '');
    setReturnedScrapG(next ? String(next.returnedScrapGrams) : defG > 0 ? String(defG) : '');
    setTransportationUsd(next ? String(next.transportationUsd) : '0');
    setCommissionUsd(next ? String(next.commissionUsd) : '0');
  }, [operation.id, operation.jewelryDetails, operation.assetCode, operation.quantityUsed]);

  const details = useMemo(
    () =>
      calculateJewelryDetails({
        metalAsset,
        purity,
        weightWithdrawnGrams: Number(weightGrams || 0),
        laborCostPerGramUsd: Number(laborCostPerG || 0),
        saleLaborPerGramUsd: Number(saleLaborPerG || 0),
        returnedScrapGrams: Number(returnedScrapG || 0),
        transportationUsd: Number(transportationUsd || 0),
        commissionUsd: Number(commissionUsd || 0),
        custodyWithdrawalLogged: existing?.custodyWithdrawalLogged ?? false,
        custodyReturnLogged: existing?.custodyReturnLogged ?? false,
      }),
    [
      metalAsset,
      purity,
      weightGrams,
      laborCostPerG,
      saleLaborPerG,
      returnedScrapG,
      transportationUsd,
      commissionUsd,
      existing?.custodyWithdrawalLogged,
      existing?.custodyReturnLogged,
    ]
  );

  useEffect(() => {
    onDetailsChange?.(details);
  }, [details, onDetailsChange]);

  const finalNetUsd = roundAmount(
    details.netJewelryResultUsd - operation.totalExpensesUsd,
    2
  );

  return (
    <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Jewelry purchasing, labor & bazaar scrap return
            </h3>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className="text-xs font-semibold text-[#A17C2E]">
              {details.purity} {details.metalAsset} ({details.weightWithdrawnGrams.toLocaleString()} g)
            </span>
          </div>
          <p className="text-xs text-[#64748B] mt-0.5">
            Withdraw metal & labor cash, sell to bazaar/goldsmith at higher labor per gram, receive scrap metal back in grams, then deduct transportation & commissions.
          </p>
        </div>
        {!isClosed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onSave(details)}
            className={goldBtnClass + ' !text-xs !py-1.5 !px-3 shrink-0'}
          >
            <Save className="w-3.5 h-3.5" />
            {busy ? 'Saving...' : 'Save jewelry details'}
          </button>
        )}
      </div>

      <div className="p-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 01. Purchase & Withdrawal */}
          <div className="border border-[#E2E8F0] rounded-lg p-5 space-y-4 bg-[#F8F9FB]/50">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <h4 className="text-xs font-semibold text-[#0F172A]">
                  01. Metal withdrawal & labor cost paid
                </h4>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Gold/silver weight withdrawn from custody + USD labor cash
                </p>
              </div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#B45309] whitespace-nowrap">
                -{formatUsd(details.totalLaborCostUsd)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClassName} htmlFor="jw-metal">
                  Metal asset
                </label>
                <select
                  id="jw-metal"
                  disabled={isClosed || details.custodyWithdrawalLogged}
                  value={metalAsset}
                  onChange={(e) => {
                    const next = e.target.value as 'XAU' | 'XAG';
                    setMetalAsset(next);
                    if (!existing) setPurity(next === 'XAU' ? '21K' : '925');
                  }}
                  className={inputClassName + ' disabled:bg-[#F1F5F9]'}
                >
                  <option value="XAU">Gold (XAU)</option>
                  <option value="XAG">Silver (XAG)</option>
                </select>
              </div>
              <div>
                <label className={labelClassName} htmlFor="jw-purity">
                  Purity / Karat
                </label>
                <input
                  id="jw-purity"
                  disabled={isClosed}
                  value={purity}
                  onChange={(e) => setPurity(e.target.value)}
                  placeholder="21K"
                  className={inputClassName + ' font-mono disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClassName} htmlFor="jw-grams">
                  Weight withdrawn (g)
                </label>
                <input
                  id="jw-grams"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isClosed}
                  value={weightGrams}
                  onChange={(e) => setWeightGrams(e.target.value)}
                  placeholder="1000"
                  className={inputClassName + ' font-mono tabular-nums disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="jw-lcost">
                  Labor cost ($/g)
                </label>
                <input
                  id="jw-lcost"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isClosed}
                  value={laborCostPerG}
                  onChange={(e) => setLaborCostPerG(e.target.value)}
                  placeholder="3.00"
                  className={inputClassName + ' font-mono tabular-nums disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[#64748B]">
                {details.weightWithdrawnGrams.toLocaleString()} g × ${details.laborCostPerGramUsd.toFixed(2)}/g ={' '}
                {formatUsd(details.totalLaborCostUsd)}
              </span>
              {details.custodyWithdrawalLogged ? (
                <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Custody withdrawn
                </span>
              ) : (
                !isClosed && (
                  <button
                    type="button"
                    disabled={busy || details.weightWithdrawnGrams <= 0}
                    onClick={() => void onLogWithdrawal(details)}
                    className={secondaryBtnClass + ' !text-[11px] !py-1 !px-2.5'}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Log vault withdrawal
                  </button>
                )
              )}
            </div>
          </div>

          {/* 02. Bazaar Sale & Scrap Metal Return */}
          <div className="border border-[#E2E8F0] rounded-lg p-5 space-y-4 bg-[#F8F9FB]/50">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <h4 className="text-xs font-semibold text-[#0F172A]">
                  02. Bazaar sale & scrap metal return
                </h4>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Labor collected from goldsmith + scrap metal returned in grams
                </p>
              </div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#15803D] whitespace-nowrap">
                +{formatUsd(details.totalLaborRevenueUsd)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClassName} htmlFor="jw-lsale">
                  Goldsmith sale labor ($/g)
                </label>
                <input
                  id="jw-lsale"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isClosed}
                  value={saleLaborPerG}
                  onChange={(e) => setSaleLaborPerG(e.target.value)}
                  placeholder="8.00"
                  className={inputClassName + ' font-mono tabular-nums disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="jw-scrap">
                  Scrap metal returned (g)
                </label>
                <input
                  id="jw-scrap"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isClosed}
                  value={returnedScrapG}
                  onChange={(e) => setReturnedScrapG(e.target.value)}
                  placeholder="1000"
                  className={inputClassName + ' font-mono tabular-nums disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>

            <div className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-md flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Scrap weight variance (returned − withdrawn)</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  details.scrapVarianceGrams === 0
                    ? 'text-[#15803D]'
                    : details.scrapVarianceGrams < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#B45309]'
                }`}
              >
                {details.scrapVarianceGrams > 0 ? '+' : ''}
                {details.scrapVarianceGrams.toFixed(2)} g
              </span>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[#64748B]">
                {details.weightWithdrawnGrams.toLocaleString()} g × ${details.saleLaborPerGramUsd.toFixed(2)}/g ={' '}
                {formatUsd(details.totalLaborRevenueUsd)}
              </span>
              {details.custodyReturnLogged ? (
                <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Scrap & cash returned
                </span>
              ) : (
                !isClosed && (
                  <button
                    type="button"
                    disabled={busy || details.returnedScrapGrams <= 0}
                    onClick={() => void onLogReturn(details)}
                    className={secondaryBtnClass + ' !text-[11px] !py-1 !px-2.5'}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    Log bazaar return
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* 03. Transportation & Commissions + 04. Combined Calculation */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 border border-[#E2E8F0] rounded-lg p-5 space-y-4">
            <h4 className="text-xs font-semibold text-[#0F172A] pb-2 border-b border-[#F1F5F9]">
              03. Transportation & commissions (USD)
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClassName} htmlFor="jw-trans">
                  Transportation (USD)
                </label>
                <input
                  id="jw-trans"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isClosed}
                  value={transportationUsd}
                  onChange={(e) => setTransportationUsd(e.target.value)}
                  placeholder="0.00"
                  className={inputClassName + ' font-mono tabular-nums disabled:bg-[#F1F5F9]'}
                />
              </div>
              <div>
                <label className={labelClassName} htmlFor="jw-comm">
                  Commissions (USD)
                </label>
                <input
                  id="jw-comm"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isClosed}
                  value={commissionUsd}
                  onChange={(e) => setCommissionUsd(e.target.value)}
                  placeholder="0.00"
                  className={inputClassName + ' font-mono tabular-nums disabled:bg-[#F1F5F9]'}
                />
              </div>
            </div>
            <p className="text-[11px] text-[#64748B]">
              Formula: Net Profit = (Sale Labor − Cost Labor) × Grams − Transportation − Commissions
              {operation.totalExpensesUsd > 0 ? ' − Other Expenses' : ''}
            </p>
          </div>

          <div className="lg:col-span-7 border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8F9FB] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[#0F172A]">
                04. Jewelry settlement result
              </h4>
              <span className="text-xs font-mono text-[#64748B]">
                (${details.saleLaborPerGramUsd.toFixed(2)} − ${details.laborCostPerGramUsd.toFixed(2)}) ×{' '}
                {details.weightWithdrawnGrams.toLocaleString()} g
              </span>
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-[#F1F5F9]">
                <tr>
                  <td className="py-2.5 px-4 text-[#475569]">
                    Bazaar labor revenue ({details.weightWithdrawnGrams.toLocaleString()} g × ${details.saleLaborPerGramUsd.toFixed(2)}/g)
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#15803D] whitespace-nowrap">
                    +{formatUsd(details.totalLaborRevenueUsd)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#475569]">
                    Labor cost paid ({details.weightWithdrawnGrams.toLocaleString()} g × ${details.laborCostPerGramUsd.toFixed(2)}/g)
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#B45309] whitespace-nowrap">
                    -{formatUsd(details.totalLaborCostUsd)}
                  </td>
                </tr>
                <tr className="bg-[#F8F9FB]">
                  <td className="py-2.5 px-4 font-medium text-[#0F172A]">Gross labor profit</td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                      details.grossLaborProfitUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatUsd(details.grossLaborProfitUsd, true)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#475569]">Transportation</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#B45309] whitespace-nowrap">
                    -{formatUsd(details.transportationUsd)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#475569]">Commissions</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#B45309] whitespace-nowrap">
                    -{formatUsd(details.commissionUsd)}
                  </td>
                </tr>
                {operation.totalExpensesUsd > 0 && (
                  <tr>
                    <td className="py-2.5 px-4 text-[#475569]">Other operation expenses</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#B45309] whitespace-nowrap">
                      -{formatUsd(operation.totalExpensesUsd)}
                    </td>
                  </tr>
                )}
                <tr className="bg-[#0F172A] text-white">
                  <td className="py-3 px-4 font-semibold">Final net profit / loss</td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums text-sm font-semibold whitespace-nowrap ${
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
