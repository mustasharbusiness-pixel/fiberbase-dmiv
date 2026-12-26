import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal, RotateCcw } from 'lucide-react';
import {
  formatUsd,
  tsToDate,
  type InvestorLedgerEntry,
} from '../../types/dmex';
import { SegmentedFilter, inputClassName } from '../ui/Primitives';

interface ReferenceRates {
  xauUsdPerGram: number;
  xagUsdPerKg: number;
  iqdPerUsd: number;
}

const DEFAULT_RATES: ReferenceRates = {
  xauUsdPerGram: 85,
  xagUsdPerKg: 980,
  iqdPerUsd: 1310,
};

type Timeframe = '7d' | '30d' | '90d' | 'all';
type AllocationMode = 'percent' | 'usd';

interface TimelinePoint {
  dateKey: string;
  label: string;
  xauQty: number;
  xagQty: number;
  usdCap: number;
  iqdQty: number;
  profitUsd: number;
  xauUsd: number;
  xagUsd: number;
  iqdUsd: number;
  capitalUsd: number;
  totalUsd: number;
  xauPct: number;
  xagPct: number;
  usdCapPct: number;
  iqdPct: number;
  profitPct: number;
}

const SERIES_COLORS = {
  XAU: '#A17C2E',
  XAG: '#64748B',
  USD: '#0F172A',
  IQD: '#0369A1',
  PROFIT: '#15803D',
};

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatAxisDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function compactUsd(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(0)}k`;
  return `$${val.toFixed(0)}`;
}

function buildPortfolioTimeline(
  entries: InvestorLedgerEntry[],
  rates: ReferenceRates,
  timeframe: Timeframe
): TimelinePoint[] {
  if (entries.length === 0) return [];

  const safeIqdRate = rates.iqdPerUsd > 0 ? rates.iqdPerUsd : DEFAULT_RATES.iqdPerUsd;
  const sorted = [...entries].sort((a, b) => {
    const da = tsToDate(a.createdAt)?.getTime() ?? 0;
    const db = tsToDate(b.createdAt)?.getTime() ?? 0;
    return da - db;
  });

  // Group movements by calendar date
  const dayBuckets = new Map<string, InvestorLedgerEntry[]>();
  for (const entry of sorted) {
    const d = tsToDate(entry.createdAt) || new Date();
    const key = toDateKey(d);
    const list = dayBuckets.get(key) || [];
    list.push(entry);
    dayBuckets.set(key, list);
  }

  const orderedKeys = Array.from(dayBuckets.keys()).sort();
  let xauQty = 0;
  let xagQty = 0;
  let usdCap = 0;
  let iqdQty = 0;
  let profitUsd = 0;

  const makePoint = (dateKey: string, labelOverride?: string): TimelinePoint => {
    const xauUsd = Math.max(0, xauQty) * Math.max(0, rates.xauUsdPerGram);
    const xagUsd = Math.max(0, xagQty) * Math.max(0, rates.xagUsdPerKg);
    const usdCapClamped = Math.max(0, usdCap);
    const iqdUsd = Math.max(0, iqdQty) / safeIqdRate;
    const profitClamped = Math.max(0, profitUsd);

    const capitalUsd = xauUsd + xagUsd + usdCapClamped + iqdUsd;
    const totalUsd = xauUsd + xagUsd + usdCapClamped + iqdUsd + profitUsd;
    const positiveSum = xauUsd + xagUsd + usdCapClamped + iqdUsd + profitClamped;

    const pct = (part: number) => (positiveSum > 0 ? Math.round((part / positiveSum) * 1000) / 10 : 0);

    return {
      dateKey,
      label: labelOverride || formatAxisDate(dateKey),
      xauQty,
      xagQty,
      usdCap,
      iqdQty,
      profitUsd,
      xauUsd: Math.round(xauUsd * 100) / 100,
      xagUsd: Math.round(xagUsd * 100) / 100,
      iqdUsd: Math.round(iqdUsd * 100) / 100,
      capitalUsd: Math.round(capitalUsd * 100) / 100,
      totalUsd: Math.round(totalUsd * 100) / 100,
      xauPct: pct(xauUsd),
      xagPct: pct(xagUsd),
      usdCapPct: pct(usdCapClamped),
      iqdPct: pct(iqdUsd),
      profitPct: pct(profitClamped),
    };
  };

  const allPoints: TimelinePoint[] = [];

  // Opening zero baseline one day before first ledger entry so single-day portfolios render a clear trend line
  const [fy, fm, fd] = orderedKeys[0].split('-').map(Number);
  const openingDate = new Date(fy, fm - 1, fd - 1);
  allPoints.push(makePoint(toDateKey(openingDate), 'Start'));

  for (const key of orderedKeys) {
    const bucket = dayBuckets.get(key) || [];
    for (const entry of bucket) {
      const delta = entry.direction === 'increase' ? entry.amount : -entry.amount;
      if (entry.balanceCategory === 'profit' && entry.assetCode === 'USD') {
        profitUsd += delta;
      } else if (entry.balanceCategory === 'capital') {
        if (entry.assetCode === 'XAU') xauQty += delta;
        if (entry.assetCode === 'XAG') xagQty += delta;
        if (entry.assetCode === 'USD') usdCap += delta;
        if (entry.assetCode === 'IQD') iqdQty += delta;
      }
    }
    allPoints.push(makePoint(key));
  }

  // Carry latest balance forward to today if the last entry occurred before today
  const todayKey = toDateKey(new Date());
  if (orderedKeys[orderedKeys.length - 1] < todayKey) {
    allPoints.push(makePoint(todayKey, 'Today'));
  }

  if (timeframe === 'all' || allPoints.length <= 2) {
    return allPoints;
  }

  const daysBack = timeframe === '7d' ? 7 : timeframe === '30d' ? 30 : 90;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysBack);
  const cutoffKey = toDateKey(cutoff);

  const filtered = allPoints.filter((p) => p.dateKey >= cutoffKey);
  if (filtered.length === 0) {
    return [allPoints[allPoints.length - 1]];
  }
  if (filtered.length === 1) {
    const idx = allPoints.indexOf(filtered[0]);
    if (idx > 0) return [allPoints[idx - 1], filtered[0]];
  }
  return filtered;
}

export function PortfolioAnalyticsSection({
  ledger,
}: {
  ledger: InvestorLedgerEntry[];
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>('all');
  const [allocMode, setAllocMode] = useState<AllocationMode>('percent');
  const [showRates, setShowRates] = useState(false);
  const [rates, setRates] = useState<ReferenceRates>(DEFAULT_RATES);

  const timeline = useMemo(
    () => buildPortfolioTimeline(ledger, rates, timeframe),
    [ledger, rates, timeframe]
  );

  const latest = timeline[timeline.length - 1] || null;
  const first = timeline[0] || null;
  const valuationChange = latest && first ? latest.totalUsd - first.totalUsd : 0;

  if (ledger.length === 0) {
    return (
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#F1F5F9]">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Portfolio valuation & asset allocation trends
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Historical charts populate automatically from your recorded ledger movements.
            </p>
          </div>
        </div>
        <div className="py-10 text-center text-sm text-[#64748B]">
          No ledger history yet. Once your first deposit or profit allocation is posted, valuation
          and allocation charts will appear here.
        </div>
      </section>
    );
  }

  const legendItems = latest
    ? [
        { key: 'XAU', label: 'Gold (XAU)', pct: latest.xauPct, usd: latest.xauUsd, color: SERIES_COLORS.XAU },
        { key: 'XAG', label: 'Silver (XAG)', pct: latest.xagPct, usd: latest.xagUsd, color: SERIES_COLORS.XAG },
        { key: 'USD', label: 'Cash (USD)', pct: latest.usdCapPct, usd: latest.usdCap, color: SERIES_COLORS.USD },
        { key: 'IQD', label: 'Cash (IQD)', pct: latest.iqdPct, usd: latest.iqdUsd, color: SERIES_COLORS.IQD },
        { key: 'PROFIT', label: 'Profit (USD)', pct: latest.profitPct, usd: Math.max(0, latest.profitUsd), color: SERIES_COLORS.PROFIT },
      ]
    : [];

  return (
    <section className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">
            Valuation & allocation history
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Derived chronologically from your ownership ledger using adjustable USD reference rates.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <SegmentedFilter
            value={timeframe}
            onChange={setTimeframe}
            options={[
              { value: '7d', label: '7D' },
              { value: '30d', label: '30D' },
              { value: '90d', label: '90D' },
              { value: 'all', label: 'All' },
            ]}
          />
          <button
            type="button"
            onClick={() => setShowRates((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F8F9FB] transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#64748B]" />
            Reference rates
          </button>
        </div>
      </div>

      {/* Adjustable Valuation Reference Rates */}
      {showRates && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="text-xs text-[#475569]">
              <span className="font-medium text-[#0F172A]">Reference conversion rates</span> · Used
              solely to display combined USD trend charts (does not alter ledger quantities).
            </div>
            <button
              type="button"
              onClick={() => setRates(DEFAULT_RATES)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#A17C2E] hover:underline whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Reset defaults
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="rate-xau" className="block text-[11px] font-medium text-[#64748B] mb-1">
                Gold (USD per gram)
              </label>
              <input
                id="rate-xau"
                type="number"
                step="0.5"
                min="0"
                value={rates.xauUsdPerGram}
                onChange={(e) =>
                  setRates((prev) => ({ ...prev, xauUsdPerGram: Number(e.target.value) || 0 }))
                }
                className={inputClassName + ' font-mono tabular-nums !py-1.5 !text-xs'}
              />
            </div>
            <div>
              <label htmlFor="rate-xag" className="block text-[11px] font-medium text-[#64748B] mb-1">
                Silver (USD per kg)
              </label>
              <input
                id="rate-xag"
                type="number"
                step="1"
                min="0"
                value={rates.xagUsdPerKg}
                onChange={(e) =>
                  setRates((prev) => ({ ...prev, xagUsdPerKg: Number(e.target.value) || 0 }))
                }
                className={inputClassName + ' font-mono tabular-nums !py-1.5 !text-xs'}
              />
            </div>
            <div>
              <label htmlFor="rate-iqd" className="block text-[11px] font-medium text-[#64748B] mb-1">
                Iraqi Dinar (IQD per 1 USD)
              </label>
              <input
                id="rate-iqd"
                type="number"
                step="1"
                min="1"
                value={rates.iqdPerUsd}
                onChange={(e) =>
                  setRates((prev) => ({ ...prev, iqdPerUsd: Number(e.target.value) || 1 }))
                }
                className={inputClassName + ' font-mono tabular-nums !py-1.5 !text-xs'}
              />
            </div>
          </div>
        </div>
      )}

      {/* Two-Column Recharts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Portfolio Valuation Trend */}
        <div className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <div className="text-xs font-medium text-[#64748B]">Estimated total portfolio value</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#0F172A]">
                {latest ? formatUsd(latest.totalUsd) : '$0.00'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-[#64748B]">Period net change</div>
              <div
                className={`mt-1 font-mono tabular-nums text-sm font-medium ${
                  valuationChange >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatUsd(valuationChange, true)}
              </div>
            </div>
          </div>

          <div className="h-64 w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dmexTotalFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A17C2E" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#A17C2E" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="dmexCapitalFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F172A" stopOpacity={0.12} />
                    <stop offset="95%" stopColor="#0F172A" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={compactUsd}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatUsd(Number(value || 0)),
                    name === 'totalUsd' ? 'Total value (capital + profit)' : 'Capital value',
                  ]}
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="totalUsd"
                  stroke="#A17C2E"
                  strokeWidth={2}
                  fill="url(#dmexTotalFill)"
                />
                <Area
                  type="monotone"
                  dataKey="capitalUsd"
                  stroke="#0F172A"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  fill="url(#dmexCapitalFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#A17C2E] inline-block" />
              Total valuation (USD)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t border-dashed border-[#0F172A] inline-block" />
              Capital principal (USD)
            </span>
          </div>
        </div>

        {/* Historical Asset Allocation */}
        <div className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <div className="text-xs font-medium text-[#64748B]">Historical asset allocation</div>
              <div className="mt-1 text-sm font-semibold text-[#0F172A]">
                Composition across capital assets & profit
              </div>
            </div>
            <SegmentedFilter
              value={allocMode}
              onChange={setAllocMode}
              options={[
                { value: 'percent', label: 'Share %' },
                { value: 'usd', label: 'USD' },
              ]}
            />
          </div>

          <div className="h-64 w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={timeline}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                stackOffset={allocMode === 'percent' ? 'expand' : 'none'}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={
                    allocMode === 'percent'
                      ? (v: number) => `${Math.round(v * 100)}%`
                      : compactUsd
                  }
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => {
                    const labels: Record<string, string> = {
                      xauUsd: 'Gold (XAU)',
                      xagUsd: 'Silver (XAG)',
                      usdCap: 'Cash (USD)',
                      iqdUsd: 'Cash (IQD)',
                      profitUsd: 'Profit (USD)',
                      xauPct: 'Gold (XAU)',
                      xagPct: 'Silver (XAG)',
                      usdCapPct: 'Cash (USD)',
                      iqdPct: 'Cash (IQD)',
                      profitPct: 'Profit (USD)',
                    };
                    const key = String(name || '');
                    const label = labels[key] || key;
                    return allocMode === 'percent'
                      ? [`${Number(value || 0).toFixed(1)}%`, label]
                      : [formatUsd(Number(value || 0)), label];
                  }}
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={allocMode === 'percent' ? 'xauPct' : 'xauUsd'}
                  stackId="1"
                  stroke={SERIES_COLORS.XAU}
                  fill={SERIES_COLORS.XAU}
                  fillOpacity={0.85}
                />
                <Area
                  type="monotone"
                  dataKey={allocMode === 'percent' ? 'xagPct' : 'xagUsd'}
                  stackId="1"
                  stroke={SERIES_COLORS.XAG}
                  fill={SERIES_COLORS.XAG}
                  fillOpacity={0.8}
                />
                <Area
                  type="monotone"
                  dataKey={allocMode === 'percent' ? 'usdCapPct' : 'usdCap'}
                  stackId="1"
                  stroke={SERIES_COLORS.USD}
                  fill={SERIES_COLORS.USD}
                  fillOpacity={0.85}
                />
                <Area
                  type="monotone"
                  dataKey={allocMode === 'percent' ? 'iqdPct' : 'iqdUsd'}
                  stackId="1"
                  stroke={SERIES_COLORS.IQD}
                  fill={SERIES_COLORS.IQD}
                  fillOpacity={0.8}
                />
                <Area
                  type="monotone"
                  dataKey={allocMode === 'percent' ? 'profitPct' : 'profitUsd'}
                  stackId="1"
                  stroke={SERIES_COLORS.PROFIT}
                  fill={SERIES_COLORS.PROFIT}
                  fillOpacity={0.8}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#475569]">
            {legendItems.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="w-2.5 h-2.5 rounded-[2px] inline-block shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
                <span className="font-mono tabular-nums text-[#64748B]">
                  {allocMode === 'percent' ? `${item.pct.toFixed(1)}%` : formatUsd(item.usd)}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
