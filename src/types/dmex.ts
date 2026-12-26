import type { Timestamp } from 'firebase/firestore';

export type AssetCode = 'XAU' | 'XAG' | 'USD' | 'IQD';
export type UserRole = 'admin' | 'investor';
export type UserStatus = 'active' | 'inactive';
export type LedgerDirection = 'increase' | 'decrease';
export type BalanceCategory = 'capital' | 'profit';
export type LedgerEntryType =
  | 'deposit_credit'
  | 'capital_adjustment'
  | 'profit_allocation'
  | 'withdrawal_payment';
export type FundMovementType =
  | 'custody_receipt'
  | 'custody_release'
  | 'vault_transfer'
  | 'settlement_in'
  | 'settlement_out'
  | 'reconciliation_entry';
export type DepositStatus = 'pending' | 'approved' | 'rejected';
export type WithdrawalType = 'profit' | 'capital';
export type WithdrawalStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'cancelled';
export type OperationTypeCode =
  | 'local_sale_comex'
  | 'local_purchase_comex'
  | 'jewelry_manufacture'
  | 'bank_hedging';
export type OperationStatus = 'draft' | 'planned' | 'active' | 'closing' | 'closed';
export type AllocationStatus = 'calculated' | 'posted';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mustashar.business@gmail.com';

export const ASSET_META: Record<
  AssetCode,
  { code: AssetCode; name: string; unit: string; shortUnit: string; purpose: string; decimals: number }
> = {
  XAU: {
    code: 'XAU',
    name: 'Gold',
    unit: 'Gram',
    shortUnit: 'g',
    purpose: 'Investor physical gold capital',
    decimals: 2,
  },
  XAG: {
    code: 'XAG',
    name: 'Silver',
    unit: 'Kilogram',
    shortUnit: 'kg',
    purpose: 'Investor physical silver capital',
    decimals: 2,
  },
  USD: {
    code: 'USD',
    name: 'US Dollar',
    unit: 'USD',
    shortUnit: 'USD',
    purpose: 'Cash capital and profit distribution',
    decimals: 2,
  },
  IQD: {
    code: 'IQD',
    name: 'Iraqi Dinar',
    unit: 'IQD',
    shortUnit: 'IQD',
    purpose: 'Local cash capital',
    decimals: 0,
  },
};

export const ASSET_CODES: AssetCode[] = ['XAU', 'XAG', 'USD', 'IQD'];

export const OPERATION_TYPE_LABELS: Record<OperationTypeCode, string> = {
  local_sale_comex: 'Premium — Physical sale + COMEX hedge',
  local_purchase_comex: 'Discount — Physical buy + COMEX hedge',
  jewelry_manufacture: 'Jewelry — Buy, labor & bazaar scrap return',
  bank_hedging: 'Bank hedging',
};

export const OPERATION_TYPE_SHORT_LABELS: Record<OperationTypeCode, string> = {
  local_sale_comex: 'Premium',
  local_purchase_comex: 'Discount',
  jewelry_manufacture: 'Jewelry',
  bank_hedging: 'Bank hedge',
};

export function getStrategyFromPhysicalDirection(direction: PositionDirection): {
  name: 'Premium' | 'Discount';
  operationType: 'local_sale_comex' | 'local_purchase_comex';
  physicalLabel: string;
  hedgeLabel: string;
  hedgeFormulaLabel: string;
  physicalFormulaLabel: string;
} {
  if (direction === 'short') {
    return {
      name: 'Premium',
      operationType: 'local_sale_comex',
      physicalLabel: 'Physical SELL',
      hedgeLabel: 'Broker BUY (Long)',
      physicalFormulaLabel: '(Sale − Close Buy) × kg',
      hedgeFormulaLabel: '(Close − Entry) × oz',
    };
  }
  return {
    name: 'Discount',
    operationType: 'local_purchase_comex',
    physicalLabel: 'Physical BUY',
    hedgeLabel: 'Broker SELL (Short)',
    physicalFormulaLabel: '(Close Sale − Buy) × kg',
    hedgeFormulaLabel: '(Entry − Close) × oz',
  };
}

export function getOperationStrategyLabel(operation: Pick<Operation, 'operationType' | 'tradeLegs'>): string {
  if (operation.tradeLegs) {
    return getStrategyFromPhysicalDirection(operation.tradeLegs.physicalDirection).name;
  }
  return OPERATION_TYPE_SHORT_LABELS[operation.operationType];
}

export const FUND_MOVEMENT_LABELS: Record<FundMovementType, string> = {
  custody_receipt: 'Custody receipt',
  custody_release: 'Custody release',
  vault_transfer: 'Vault transfer',
  settlement_in: 'Operation settlement in',
  settlement_out: 'Operation settlement out',
  reconciliation_entry: 'Reconciliation entry',
};

export const ENTRY_TYPE_LABELS: Record<LedgerEntryType, string> = {
  deposit_credit: 'Deposit credit',
  capital_adjustment: 'Capital adjustment',
  profit_allocation: 'Profit allocation',
  withdrawal_payment: 'Withdrawal payment',
};

export interface Profile {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Invitation {
  id: string;
  email: string;
  fullName: string;
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  note?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AssetRecord {
  id: string;
  code: AssetCode;
  name: string;
  unit: string;
  purpose: string;
  decimals: number;
  isActive: boolean;
  updatedAt?: Timestamp | null;
}

export interface InvestorLedgerEntry {
  id: string;
  investorId: string;
  investorName: string;
  assetCode: AssetCode;
  amount: number;
  entryType: LedgerEntryType;
  direction: LedgerDirection;
  balanceCategory: BalanceCategory;
  description: string;
  reference: string;
  operationId?: string;
  requestId?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface FundLedgerEntry {
  id: string;
  assetCode: AssetCode;
  amount: number;
  direction: LedgerDirection;
  movementType: FundMovementType;
  description: string;
  reference: string;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface DepositRequest {
  id: string;
  investorId: string;
  investorName: string;
  assetCode: AssetCode;
  amount: number;
  reference: string;
  note: string;
  status: DepositStatus;
  adminNote: string;
  processedBy?: string;
  processedAt?: Timestamp | null;
  ledgerEntryId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WithdrawalRequest {
  id: string;
  investorId: string;
  investorName: string;
  withdrawalType: WithdrawalType;
  assetCode: AssetCode;
  amount: number;
  note: string;
  status: WithdrawalStatus;
  adminNote: string;
  paymentReference: string;
  processedBy?: string;
  processedAt?: Timestamp | null;
  paidBy?: string;
  paidAt?: Timestamp | null;
  ledgerEntryId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const BROKER_OZ_PER_LOT = 5000; // 0.01 lot = 50 oz
export const BROKER_KG_PER_LOT = 150;  // 0.01 lot = 1.5 kg

export type PositionDirection = 'short' | 'long';

export interface OperationTradeLegs {
  physicalDirection: PositionDirection;
  physicalQuantityKg: number;
  localEntryPriceUsdPerKg: number;
  localClosingPriceUsdPerKg: number;
  physicalResultUsd: number;
  hedgeDirection: PositionDirection;
  brokerLots: number;
  hedgeOunces: number;
  equivalentKg: number;
  brokerEntryPriceUsdPerOz: number;
  brokerClosingPriceUsdPerOz: number;
  hedgeResultUsd: number;
  beforeCommissionsUsd: number;
  localCommissionUsd: number;
  brokerCommissionUsd: number;
  totalCommissionsUsd: number;
  netAfterCommissionsUsd: number;
}

export interface OperationJewelryDetails {
  metalAsset: 'XAU' | 'XAG';
  purity: string;
  weightWithdrawnGrams: number;
  laborCostPerGramUsd: number;
  totalLaborCostUsd: number;
  saleLaborPerGramUsd: number;
  returnedScrapGrams: number;
  scrapVarianceGrams: number;
  totalLaborRevenueUsd: number;
  grossLaborProfitUsd: number;
  transportationUsd: number;
  commissionUsd: number;
  netJewelryResultUsd: number;
  custodyWithdrawalLogged: boolean;
  custodyReturnLogged: boolean;
}

export interface Operation {
  id: string;
  title: string;
  operationType: OperationTypeCode;
  description: string;
  assetCode: AssetCode;
  quantityUsed: number;
  valuationPriceUsd: number;
  valuationBasis: string;
  status: OperationStatus;
  totalExpensesUsd: number;
  grossResultUsd: number;
  netResultUsd: number;
  totalEligibleBalance: number;
  profitPosted: boolean;
  settlementNotes: string;
  tradeLegs?: OperationTradeLegs;
  jewelryDetails?: OperationJewelryDetails;
  createdBy: string;
  startedAt?: Timestamp | null;
  closedAt?: Timestamp | null;
  postedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OperationExpense {
  id: string;
  operationId: string;
  description: string;
  assetCode: AssetCode;
  amount: number;
  usdValuation: number;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface OperationPartialClosing {
  id: string;
  operationId: string;
  trancheNumber: number;
  physicalDirection: PositionDirection;
  closedQuantityKg: number;
  localEntryPriceUsdPerKg: number;
  localClosingPriceUsdPerKg: number;
  physicalResultUsd: number;
  hedgeDirection: PositionDirection;
  closedBrokerLots: number;
  closedHedgeOunces: number;
  equivalentKg: number;
  brokerEntryPriceUsdPerOz: number;
  brokerClosingPriceUsdPerOz: number;
  hedgeResultUsd: number;
  beforeCommissionsUsd: number;
  localCommissionUsd: number;
  brokerCommissionUsd: number;
  totalCommissionsUsd: number;
  netAfterCommissionsUsd: number;
  note: string;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface OperationBalanceSnapshot {
  id: string;
  operationId: string;
  operationTitle: string;
  operationType: OperationTypeCode;
  investorId: string;
  investorName: string;
  assetCode: AssetCode;
  eligibleBalance: number;
  totalEligiblePool: number;
  allocationSharePct: number;
  snapshotAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

export interface ProfitAllocation {
  id: string;
  operationId: string;
  operationTitle: string;
  operationType: OperationTypeCode;
  assetCode: AssetCode;
  investorId: string;
  investorName: string;
  eligibleBalance: number;
  totalEligibleBalance: number;
  profitPerUnitUsd: number;
  netResultUsd: number;
  allocatedUsd: number;
  status: AllocationStatus;
  ledgerEntryId?: string;
  postedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  reference: string;
  createdAt?: Timestamp | null;
}

export interface AssetBalanceBreakdown {
  assetCode: AssetCode;
  recorded: number;
  reserved: number;
  available: number;
}

export interface InvestorBalanceSummary {
  capital: Record<AssetCode, AssetBalanceBreakdown>;
  profitUsd: AssetBalanceBreakdown;
}

export interface ReconciliationRow {
  assetCode: AssetCode;
  unit: string;
  investorCapitalTotal: number;
  investorProfitTotalUsd: number;
  totalInvestorOwnership: number;
  fundCustodyBalance: number;
  difference: number; // custody - ownership
}

export function tsToDate(ts?: Timestamp | null): Date | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate();
  return null;
}

export function formatDateShort(ts?: Timestamp | null): string {
  const d = tsToDate(ts);
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(ts?: Timestamp | null): string {
  const d = tsToDate(ts);
  if (!d) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatAssetAmount(amount: number, assetCode: AssetCode, withUnit = true): string {
  const meta = ASSET_META[assetCode];
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(Number.isFinite(amount) ? amount : 0);
  if (!withUnit) return formatted;
  return `${formatted} ${meta.shortUnit}`;
}

export function formatUsd(amount: number, signed = false): string {
  const abs = Math.abs(Number.isFinite(amount) ? amount : 0);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  if (amount < 0) return `-$${formatted}`;
  if (signed && amount > 0) return `+$${formatted}`;
  return `$${formatted}`;
}
