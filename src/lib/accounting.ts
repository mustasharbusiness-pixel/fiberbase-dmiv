import {
  ASSET_CODES,
  ASSET_META,
  BROKER_KG_PER_LOT,
  BROKER_OZ_PER_LOT,
  type AssetCode,
  type FundLedgerEntry,
  type InvestorBalanceSummary,
  type InvestorLedgerEntry,
  type Operation,
  type OperationJewelryDetails,
  type OperationPartialClosing,
  type OperationTradeLegs,
  type PositionDirection,
  type ReconciliationRow,
  type WithdrawalRequest,
  tsToDate,
} from '../types/dmex';

const EPS = 1e-8;

export function roundAmount(value: number, decimals = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calculateTradeLegs(params: {
  physicalDirection: PositionDirection;
  physicalQuantityKg: number;
  localEntryPriceUsdPerKg: number;
  localClosingPriceUsdPerKg: number;
  hedgeDirection?: PositionDirection;
  brokerLots: number;
  brokerEntryPriceUsdPerOz: number;
  brokerClosingPriceUsdPerOz: number;
  localCommissionUsd: number;
  brokerCommissionUsd: number;
}): OperationTradeLegs {
  const physicalQuantityKg = Math.max(0, Number.isFinite(params.physicalQuantityKg) ? params.physicalQuantityKg : 0);
  const localEntryPriceUsdPerKg = Math.max(0, Number.isFinite(params.localEntryPriceUsdPerKg) ? params.localEntryPriceUsdPerKg : 0);
  const localClosingPriceUsdPerKg = Math.max(0, Number.isFinite(params.localClosingPriceUsdPerKg) ? params.localClosingPriceUsdPerKg : 0);

  const physicalResultUsd = roundAmount(
    (params.physicalDirection === 'short'
      ? localEntryPriceUsdPerKg - localClosingPriceUsdPerKg
      : localClosingPriceUsdPerKg - localEntryPriceUsdPerKg) * physicalQuantityKg,
    2
  );

  // Automatic opposite hedge rule:
  // Physical SELL (short) -> Broker BUY (long): (Close - Entry) * oz
  // Physical BUY (long)   -> Broker SELL (short): (Entry - Close) * oz
  const effectiveHedgeDirection: PositionDirection =
    params.physicalDirection === 'short' ? 'long' : 'short';

  // Rule: 0.01 lot = 50 oz = 1.5 kg (1 lot = 5,000 oz = 150 kg)
  const brokerLots = Math.max(0, Number.isFinite(params.brokerLots) ? params.brokerLots : 0);
  const hedgeOunces = roundAmount(brokerLots * BROKER_OZ_PER_LOT, 4);
  const equivalentKg = roundAmount(brokerLots * BROKER_KG_PER_LOT, 4);
  const brokerEntryPriceUsdPerOz = Math.max(0, Number.isFinite(params.brokerEntryPriceUsdPerOz) ? params.brokerEntryPriceUsdPerOz : 0);
  const brokerClosingPriceUsdPerOz = Math.max(0, Number.isFinite(params.brokerClosingPriceUsdPerOz) ? params.brokerClosingPriceUsdPerOz : 0);

  const hedgeResultUsd = roundAmount(
    (effectiveHedgeDirection === 'long'
      ? brokerClosingPriceUsdPerOz - brokerEntryPriceUsdPerOz
      : brokerEntryPriceUsdPerOz - brokerClosingPriceUsdPerOz) * hedgeOunces,
    2
  );

  const beforeCommissionsUsd = roundAmount(physicalResultUsd + hedgeResultUsd, 2);
  const localCommissionUsd = roundAmount(
    Math.max(0, Number.isFinite(params.localCommissionUsd) ? params.localCommissionUsd : 0),
    2
  );
  const brokerCommissionUsd = roundAmount(
    Math.max(0, Number.isFinite(params.brokerCommissionUsd) ? params.brokerCommissionUsd : 0),
    2
  );
  const totalCommissionsUsd = roundAmount(localCommissionUsd + brokerCommissionUsd, 2);
  const netAfterCommissionsUsd = roundAmount(beforeCommissionsUsd - totalCommissionsUsd, 2);

  return {
    physicalDirection: params.physicalDirection,
    physicalQuantityKg: roundAmount(physicalQuantityKg, 4),
    localEntryPriceUsdPerKg: roundAmount(localEntryPriceUsdPerKg, 4),
    localClosingPriceUsdPerKg: roundAmount(localClosingPriceUsdPerKg, 4),
    physicalResultUsd,
    hedgeDirection: effectiveHedgeDirection,
    brokerLots: roundAmount(brokerLots, 6),
    hedgeOunces,
    equivalentKg,
    brokerEntryPriceUsdPerOz: roundAmount(brokerEntryPriceUsdPerOz, 4),
    brokerClosingPriceUsdPerOz: roundAmount(brokerClosingPriceUsdPerOz, 4),
    hedgeResultUsd,
    beforeCommissionsUsd,
    localCommissionUsd,
    brokerCommissionUsd,
    totalCommissionsUsd,
    netAfterCommissionsUsd,
  };
}

export function calculateJewelryDetails(params: {
  metalAsset: 'XAU' | 'XAG';
  purity: string;
  weightWithdrawnGrams: number;
  laborCostPerGramUsd: number;
  saleLaborPerGramUsd: number;
  returnedScrapGrams: number;
  transportationUsd: number;
  commissionUsd: number;
  custodyWithdrawalLogged?: boolean;
  custodyReturnLogged?: boolean;
}): OperationJewelryDetails {
  const weightWithdrawnGrams = roundAmount(
    Math.max(0, Number.isFinite(params.weightWithdrawnGrams) ? params.weightWithdrawnGrams : 0),
    2
  );
  const laborCostPerGramUsd = roundAmount(
    Math.max(0, Number.isFinite(params.laborCostPerGramUsd) ? params.laborCostPerGramUsd : 0),
    4
  );
  const saleLaborPerGramUsd = roundAmount(
    Math.max(0, Number.isFinite(params.saleLaborPerGramUsd) ? params.saleLaborPerGramUsd : 0),
    4
  );
  const returnedScrapGrams = roundAmount(
    Math.max(0, Number.isFinite(params.returnedScrapGrams) ? params.returnedScrapGrams : 0),
    2
  );
  const transportationUsd = roundAmount(
    Math.max(0, Number.isFinite(params.transportationUsd) ? params.transportationUsd : 0),
    2
  );
  const commissionUsd = roundAmount(
    Math.max(0, Number.isFinite(params.commissionUsd) ? params.commissionUsd : 0),
    2
  );

  const totalLaborCostUsd = roundAmount(weightWithdrawnGrams * laborCostPerGramUsd, 2);
  const totalLaborRevenueUsd = roundAmount(weightWithdrawnGrams * saleLaborPerGramUsd, 2);
  const grossLaborProfitUsd = roundAmount(totalLaborRevenueUsd - totalLaborCostUsd, 2);
  const scrapVarianceGrams = roundAmount(returnedScrapGrams - weightWithdrawnGrams, 2);
  const netJewelryResultUsd = roundAmount(
    grossLaborProfitUsd - transportationUsd - commissionUsd,
    2
  );

  return {
    metalAsset: params.metalAsset,
    purity: (params.purity || (params.metalAsset === 'XAU' ? '21K' : '925')).trim().slice(0, 24),
    weightWithdrawnGrams,
    laborCostPerGramUsd,
    totalLaborCostUsd,
    saleLaborPerGramUsd,
    returnedScrapGrams,
    scrapVarianceGrams,
    totalLaborRevenueUsd,
    grossLaborProfitUsd,
    transportationUsd,
    commissionUsd,
    netJewelryResultUsd,
    custodyWithdrawalLogged: Boolean(params.custodyWithdrawalLogged),
    custodyReturnLogged: Boolean(params.custodyReturnLogged),
  };
}

export interface PartialClosingsSummary {
  count: number;
  totalClosedKg: number;
  totalClosedLots: number;
  totalClosedOunces: number;
  totalEquivalentKg: number;
  remainingKg: number;
  remainingLots: number;
  remainingOunces: number;
  physicalResultUsd: number;
  hedgeResultUsd: number;
  beforeCommissionsUsd: number;
  localCommissionUsd: number;
  brokerCommissionUsd: number;
  totalCommissionsUsd: number;
  netAfterCommissionsUsd: number;
  isFullyClosedByQty: boolean;
}

export function summarizePartialClosings(
  operation: Pick<Operation, 'quantityUsed' | 'tradeLegs'>,
  closings: OperationPartialClosing[]
): PartialClosingsSummary {
  const baseQty = operation.tradeLegs?.physicalQuantityKg && operation.tradeLegs.physicalQuantityKg > 0
    ? operation.tradeLegs.physicalQuantityKg
    : operation.quantityUsed;
  const baseLots = operation.tradeLegs?.brokerLots ?? 0;
  const baseOunces = operation.tradeLegs?.hedgeOunces ?? 0;

  let totalClosedKg = 0;
  let totalClosedLots = 0;
  let totalClosedOunces = 0;
  let totalEquivalentKg = 0;
  let physicalResultUsd = 0;
  let hedgeResultUsd = 0;
  let localCommissionUsd = 0;
  let brokerCommissionUsd = 0;

  for (const c of closings) {
    totalClosedKg += c.closedQuantityKg;
    totalClosedLots += c.closedBrokerLots;
    totalClosedOunces += c.closedHedgeOunces;
    totalEquivalentKg += c.equivalentKg;
    physicalResultUsd += c.physicalResultUsd;
    hedgeResultUsd += c.hedgeResultUsd;
    localCommissionUsd += c.localCommissionUsd;
    brokerCommissionUsd += c.brokerCommissionUsd;
  }

  totalClosedKg = roundAmount(totalClosedKg, 4);
  totalClosedLots = roundAmount(totalClosedLots, 6);
  totalClosedOunces = roundAmount(totalClosedOunces, 4);
  totalEquivalentKg = roundAmount(totalEquivalentKg, 4);
  physicalResultUsd = roundAmount(physicalResultUsd, 2);
  hedgeResultUsd = roundAmount(hedgeResultUsd, 2);
  localCommissionUsd = roundAmount(localCommissionUsd, 2);
  brokerCommissionUsd = roundAmount(brokerCommissionUsd, 2);

  const beforeCommissionsUsd = roundAmount(physicalResultUsd + hedgeResultUsd, 2);
  const totalCommissionsUsd = roundAmount(localCommissionUsd + brokerCommissionUsd, 2);
  const netAfterCommissionsUsd = roundAmount(beforeCommissionsUsd - totalCommissionsUsd, 2);
  const remainingKg = roundAmount(Math.max(0, baseQty - totalClosedKg), 4);
  const remainingLots = roundAmount(Math.max(0, baseLots - totalClosedLots), 6);
  const remainingOunces = roundAmount(Math.max(0, baseOunces - totalClosedOunces), 4);

  return {
    count: closings.length,
    totalClosedKg,
    totalClosedLots,
    totalClosedOunces,
    totalEquivalentKg,
    remainingKg,
    remainingLots,
    remainingOunces,
    physicalResultUsd,
    hedgeResultUsd,
    beforeCommissionsUsd,
    localCommissionUsd,
    brokerCommissionUsd,
    totalCommissionsUsd,
    netAfterCommissionsUsd,
    isFullyClosedByQty: closings.length > 0 && remainingKg <= EPS,
  };
}

export function computeInvestorBalances(
  ledger: InvestorLedgerEntry[],
  withdrawals: WithdrawalRequest[],
  investorId: string,
  asOfDate?: Date
): InvestorBalanceSummary {
  const cutoff = asOfDate
    ? new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate(), 23, 59, 59, 999)
    : null;

  const capitalRecorded: Record<AssetCode, number> = { XAU: 0, XAG: 0, USD: 0, IQD: 0 };
  let profitRecorded = 0;

  for (const entry of ledger) {
    if (entry.investorId !== investorId) continue;
    if (cutoff) {
      const entryDate = tsToDate(entry.createdAt);
      if (entryDate && entryDate > cutoff) continue;
    }
    const delta = entry.direction === 'increase' ? entry.amount : -entry.amount;
    if (entry.balanceCategory === 'profit' && entry.assetCode === 'USD') {
      profitRecorded += delta;
    } else if (entry.balanceCategory === 'capital') {
      capitalRecorded[entry.assetCode] += delta;
    }
  }

  const capitalReserved: Record<AssetCode, number> = { XAU: 0, XAG: 0, USD: 0, IQD: 0 };
  let profitReserved = 0;

  if (!cutoff) {
    for (const req of withdrawals) {
      if (req.investorId !== investorId) continue;
      if (req.status !== 'pending' && req.status !== 'approved') continue;
      if (req.withdrawalType === 'profit') {
        profitReserved += req.amount;
      } else {
        capitalReserved[req.assetCode] += req.amount;
      }
    }
  }

  const capital = {} as InvestorBalanceSummary['capital'];
  for (const code of ASSET_CODES) {
    const decimals = ASSET_META[code].decimals;
    const rec = roundAmount(capitalRecorded[code], decimals);
    const res = roundAmount(capitalReserved[code], decimals);
    const avail = roundAmount(rec - res, decimals);
    capital[code] = {
      assetCode: code,
      recorded: Math.abs(rec) < EPS ? 0 : rec,
      reserved: Math.abs(res) < EPS ? 0 : res,
      available: Math.abs(avail) < EPS ? 0 : avail,
    };
  }

  const pRec = roundAmount(profitRecorded, 2);
  const pRes = roundAmount(profitReserved, 2);
  const pAvail = roundAmount(pRec - pRes, 2);

  return {
    capital,
    profitUsd: {
      assetCode: 'USD',
      recorded: Math.abs(pRec) < EPS ? 0 : pRec,
      reserved: Math.abs(pRes) < EPS ? 0 : pRes,
      available: Math.abs(pAvail) < EPS ? 0 : pAvail,
    },
  };
}

export function computeFundCustodyBalances(fundLedger: FundLedgerEntry[]): Record<AssetCode, number> {
  const totals: Record<AssetCode, number> = { XAU: 0, XAG: 0, USD: 0, IQD: 0 };
  for (const entry of fundLedger) {
    const delta = entry.direction === 'increase' ? entry.amount : -entry.amount;
    totals[entry.assetCode] += delta;
  }
  for (const code of ASSET_CODES) {
    totals[code] = roundAmount(totals[code], ASSET_META[code].decimals);
  }
  return totals;
}

export function computeReconciliationMatrix(
  investorLedger: InvestorLedgerEntry[],
  fundLedger: FundLedgerEntry[]
): ReconciliationRow[] {
  const investorCapital: Record<AssetCode, number> = { XAU: 0, XAG: 0, USD: 0, IQD: 0 };
  let investorProfitUsd = 0;

  for (const entry of investorLedger) {
    const delta = entry.direction === 'increase' ? entry.amount : -entry.amount;
    if (entry.balanceCategory === 'profit' && entry.assetCode === 'USD') {
      investorProfitUsd += delta;
    } else if (entry.balanceCategory === 'capital') {
      investorCapital[entry.assetCode] += delta;
    }
  }

  const custody = computeFundCustodyBalances(fundLedger);

  return ASSET_CODES.map((code) => {
    const decimals = ASSET_META[code].decimals;
    const cap = roundAmount(investorCapital[code], decimals);
    const prof = code === 'USD' ? roundAmount(investorProfitUsd, 2) : 0;
    const ownership = roundAmount(cap + prof, decimals);
    const cust = custody[code];
    const diff = roundAmount(cust - ownership, decimals);

    return {
      assetCode: code,
      unit: ASSET_META[code].unit,
      investorCapitalTotal: cap,
      investorProfitTotalUsd: prof,
      totalInvestorOwnership: ownership,
      fundCustodyBalance: cust,
      difference: Math.abs(diff) < EPS ? 0 : diff,
    };
  });
}

export function computeProportionalAllocations(
  snapshots: { investorId: string; investorName: string; eligibleBalance: number }[],
  netResultUsd: number
): {
  totalEligibleBalance: number;
  profitPerUnitUsd: number;
  rows: { investorId: string; investorName: string; eligibleBalance: number; allocatedUsd: number }[];
} {
  const totalEligibleBalance = roundAmount(
    snapshots.reduce((sum, s) => sum + s.eligibleBalance, 0),
    4
  );

  if (totalEligibleBalance <= 0) {
    return { totalEligibleBalance: 0, profitPerUnitUsd: 0, rows: [] };
  }

  const profitPerUnitUsd = netResultUsd / totalEligibleBalance;
  const rows = snapshots.map((s) => ({
    investorId: s.investorId,
    investorName: s.investorName,
    eligibleBalance: s.eligibleBalance,
    allocatedUsd: roundAmount(netResultUsd * (s.eligibleBalance / totalEligibleBalance), 2),
  }));

  // Adjust last non-zero row for rounding drift so allocations sum exactly to netResultUsd
  if (rows.length > 0) {
    const sum = roundAmount(
      rows.reduce((acc, r) => acc + r.allocatedUsd, 0),
      2
    );
    const drift = roundAmount(netResultUsd - sum, 2);
    if (Math.abs(drift) > 0 && Math.abs(drift) <= 0.1) {
      rows[rows.length - 1].allocatedUsd = roundAmount(
        rows[rows.length - 1].allocatedUsd + drift,
        2
      );
    }
  }

  return {
    totalEligibleBalance,
    profitPerUnitUsd: roundAmount(profitPerUnitUsd, 4),
    rows,
  };
}

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function triggerCsvDownload(filename: string, rows: (string | number)[][]): void {
  const content = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportDailyInvestorStatementCsv(params: {
  investorName: string;
  investorEmail: string;
  investorId: string;
  selectedDate: string; // YYYY-MM-DD
  ledger: InvestorLedgerEntry[];
  withdrawals: WithdrawalRequest[];
}): void {
  const [y, m, d] = params.selectedDate.split('-').map(Number);
  const asOfDate = new Date(y, m - 1, d);
  const balances = computeInvestorBalances(params.ledger, params.withdrawals, params.investorId, asOfDate);

  const dayEntries = params.ledger.filter((entry) => {
    if (entry.investorId !== params.investorId) return false;
    const dt = tsToDate(entry.createdAt);
    if (!dt) return false;
    return (
      dt.getFullYear() === y &&
      dt.getMonth() === m - 1 &&
      dt.getDate() === d
    );
  });

  const rows: (string | number)[][] = [
    ['DMEX Invest Portfolio - Daily Account Statement'],
    ['Investor Name', params.investorName],
    ['Investor Email', params.investorEmail],
    ['Investor ID', params.investorId],
    ['Statement Date', params.selectedDate],
    [],
    ['End-of-Day Balances', 'Asset', 'Unit', 'Balance'],
    ['Capital', 'XAU', 'Gram', balances.capital.XAU.recorded],
    ['Capital', 'XAG', 'Kilogram', balances.capital.XAG.recorded],
    ['Capital', 'USD', 'USD', balances.capital.USD.recorded],
    ['Capital', 'IQD', 'IQD', balances.capital.IQD.recorded],
    ['Profit', 'USD', 'USD', balances.profitUsd.recorded],
    [],
    ['Transactions on Selected Date'],
    ['Timestamp', 'Asset', 'Category', 'Entry Type', 'Direction', 'Amount', 'Reference', 'Description'],
  ];

  if (dayEntries.length === 0) {
    rows.push(['No transactions recorded on this date', '', '', '', '', '', '', '']);
  } else {
    for (const entry of dayEntries) {
      const dt = tsToDate(entry.createdAt);
      rows.push([
        dt ? dt.toISOString() : '',
        entry.assetCode,
        entry.balanceCategory,
        entry.entryType,
        entry.direction,
        entry.amount,
        entry.reference,
        entry.description,
      ]);
    }
  }

  triggerCsvDownload(
    `dmex-statement-${params.investorName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${params.selectedDate}.csv`,
    rows
  );
}
