import React, { useMemo, useState } from 'react';
import { Plus, Play, CheckCircle2, Receipt, ShieldCheck, Printer, PencilLine } from 'lucide-react';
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
  type AssetCode,
  type InvestorLedgerEntry,
  type Operation,
  type OperationBalanceSnapshot,
  type OperationExpense,
  type OperationJewelryDetails,
  type OperationPartialClosing,
  type OperationStatus,
  type OperationTradeLegs,
  type OperationTypeCode,
  type PositionDirection,
  type Profile,
  type ProfitAllocation,
} from '../../types/dmex';
import {
  calculateJewelryDetails,
  calculateTradeLegs,
  roundAmount,
  summarizePartialClosings,
} from '../../lib/accounting';
import {
  addOperationExpense,
  approveAndPostOperationProfits,
  closeOperationAndCalculateAllocations,
  createOperation,
  logJewelryCustodyReturn,
  logJewelryCustodyWithdrawal,
  recordOperationPartialClosing,
  saveOperationJewelryDetails,
  saveOperationTradeLegs,
  startOperationWithSnapshot,
  updateOperationDetails,
  updateOperationStatus,
} from '../../lib/dmexService';
import { TradeLegsSection } from '../../components/admin/TradeLegsSection';
import { JewelryDetailsSection } from '../../components/admin/JewelryDetailsSection';
import { PartialClosingsSection } from '../../components/admin/PartialClosingsSection';
import { OperationPrintReportModal } from '../../components/admin/OperationPrintReportModal';
import {
  EmptyState,
  InlineBanner,
  Modal,
  PageHeader,
  SegmentedFilter,
  StatusText,
  goldBtnClass,
  inputClassName,
  labelClassName,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminOperationsPage({
  actor,
  operations,
  expenses,
  partialClosings,
  snapshots,
  allocations,
  profiles,
  investorLedger,
  activeAssets,
}: {
  actor: Profile;
  operations: Operation[];
  expenses: OperationExpense[];
  partialClosings: OperationPartialClosing[];
  snapshots: OperationBalanceSnapshot[];
  allocations: ProfitAllocation[];
  profiles: Profile[];
  investorLedger: InvestorLedgerEntry[];
  activeAssets: AssetCode[];
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | OperationStatus>('all');
  const [selectedOpId, setSelectedOpId] = useState<string | null>(operations[0]?.id || null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; msg: string } | null>(null);

  // Create operation form
  const [title, setTitle] = useState('');
  const [opType, setOpType] = useState<OperationTypeCode>('local_sale_comex');
  const [description, setDescription] = useState('');
  const [assetCode, setAssetCode] = useState<AssetCode>('XAG');
  const [quantityUsed, setQuantityUsed] = useState('');
  const [valuationPriceUsd, setValuationPriceUsd] = useState('');
  const [valuationBasis, setValuationBasis] = useState('');
  const [cLocalClosing, setCLocalClosing] = useState('');
  const [cBrokerLots, setCBrokerLots] = useState('');
  const [cHedgeOunces, setCHedgeOunces] = useState('');
  const [cBrokerEntry, setCBrokerEntry] = useState('');
  const [cBrokerClosing, setCBrokerClosing] = useState('');
  const [cLocalComm, setCLocalComm] = useState('0');
  const [cBrokerComm, setCBrokerComm] = useState('0');
  // Create jewelry form
  const [cJwPurity, setCJwPurity] = useState('21K');
  const [cJwLaborCostPerG, setCJwLaborCostPerG] = useState('');
  const [cJwSaleLaborPerG, setCJwSaleLaborPerG] = useState('');
  const [cJwReturnedScrapG, setCJwReturnedScrapG] = useState('');
  const [cJwTransportUsd, setCJwTransportUsd] = useState('0');
  const [cJwCommUsd, setCJwCommUsd] = useState('0');

  // Edit details form (keep open while adding risk management details)
  const [eTitle, setETitle] = useState('');
  const [eType, setEType] = useState<OperationTypeCode>('local_sale_comex');
  const [eDescription, setEDescription] = useState('');
  const [eQty, setEQty] = useState('');
  const [eValPrice, setEValPrice] = useState('');
  const [eValBasis, setEValBasis] = useState('');
  const [eRiskNotes, setERiskNotes] = useState('');

  // Expense form
  const [expDesc, setExpDesc] = useState('');
  const [expAsset, setExpAsset] = useState<AssetCode>('USD');
  const [expAmount, setExpAmount] = useState('');
  const [expUsd, setExpUsd] = useState('');

  // Close form
  const [grossResultUsd, setGrossResultUsd] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [draftLegs, setDraftLegs] = useState<OperationTradeLegs | null>(null);
  const [draftJewelry, setDraftJewelry] = useState<OperationJewelryDetails | null>(null);
  const [useLegsOnClose, setUseLegsOnClose] = useState(true);
  const [useJewelryOnClose, setUseJewelryOnClose] = useState(false);
  const [usePartialsOnClose, setUsePartialsOnClose] = useState(false);
  const [includeFinalTranche, setIncludeFinalTranche] = useState(false);
  const [finalLocalClose, setFinalLocalClose] = useState('');
  const [finalBrokerClose, setFinalBrokerClose] = useState('');
  const [finalLocalComm, setFinalLocalComm] = useState('0');
  const [finalBrokerComm, setFinalBrokerComm] = useState('0');
  const [finalTrancheNote, setFinalTrancheNote] = useState('');

  const filteredOps = useMemo(() => {
    if (statusFilter === 'all') return operations;
    return operations.filter((o) => o.status === statusFilter);
  }, [operations, statusFilter]);

  const activeOp = useMemo(() => {
    if (selectedOpId) {
      const found = operations.find((o) => o.id === selectedOpId);
      if (found) return found;
    }
    return filteredOps[0] || operations[0] || null;
  }, [selectedOpId, operations, filteredOps]);

  const opExpenses = useMemo(
    () => (activeOp ? expenses.filter((e) => e.operationId === activeOp.id) : []),
    [expenses, activeOp]
  );
  const opPartialClosings = useMemo(
    () => (activeOp ? partialClosings.filter((c) => c.operationId === activeOp.id) : []),
    [partialClosings, activeOp]
  );
  const opPartialSummary = useMemo(
    () => (activeOp ? summarizePartialClosings(activeOp, opPartialClosings) : null),
    [activeOp, opPartialClosings]
  );
  const opSnapshots = useMemo(
    () => (activeOp ? snapshots.filter((s) => s.operationId === activeOp.id) : []),
    [snapshots, activeOp]
  );
  const opAllocations = useMemo(
    () => (activeOp ? allocations.filter((a) => a.operationId === activeOp.id) : []),
    [allocations, activeOp]
  );

  const isCreateHedged =
    opType === 'local_sale_comex' || opType === 'local_purchase_comex';
  const isCreateJewelry = opType === 'jewelry_manufacture';
  const createPhysicalDir: PositionDirection =
    opType === 'local_purchase_comex' ? 'long' : 'short';
  const createStrategy = getStrategyFromPhysicalDirection(createPhysicalDir);

  const createJewelry = useMemo(() => {
    const metal: 'XAU' | 'XAG' = assetCode === 'XAG' ? 'XAG' : 'XAU';
    const qtyNum = Number(quantityUsed || 0);
    const withdrawnGrams = metal === 'XAG' ? qtyNum * 1000 : qtyNum;
    const returnedGrams = cJwReturnedScrapG !== '' ? Number(cJwReturnedScrapG) : withdrawnGrams;
    return calculateJewelryDetails({
      metalAsset: metal,
      purity: cJwPurity || (metal === 'XAU' ? '21K' : '925'),
      weightWithdrawnGrams: withdrawnGrams,
      laborCostPerGramUsd: Number(cJwLaborCostPerG || 0),
      saleLaborPerGramUsd: Number(cJwSaleLaborPerG || 0),
      returnedScrapGrams: returnedGrams,
      transportationUsd: Number(cJwTransportUsd || 0),
      commissionUsd: Number(cJwCommUsd || 0),
    });
  }, [assetCode, quantityUsed, cJwPurity, cJwLaborCostPerG, cJwSaleLaborPerG, cJwReturnedScrapG, cJwTransportUsd, cJwCommUsd]);

  const createLegs = useMemo(
    () =>
      calculateTradeLegs({
        physicalDirection: createPhysicalDir,
        physicalQuantityKg: Number(quantityUsed || 0),
        localEntryPriceUsdPerKg: Number(valuationPriceUsd || 0),
        localClosingPriceUsdPerKg: Number(cLocalClosing || 0),
        brokerLots: Number(cBrokerLots || 0),
        brokerEntryPriceUsdPerOz: Number(cBrokerEntry || 0),
        brokerClosingPriceUsdPerOz: Number(cBrokerClosing || 0),
        localCommissionUsd: Number(cLocalComm || 0),
        brokerCommissionUsd: Number(cBrokerComm || 0),
      }),
    [
      createPhysicalDir,
      quantityUsed,
      valuationPriceUsd,
      cLocalClosing,
      cBrokerLots,
      cBrokerEntry,
      cBrokerClosing,
      cLocalComm,
      cBrokerComm,
    ]
  );

  const handleCreateLotsChange = (raw: string) => {
    setCBrokerLots(raw);
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num) || num < 0) {
      setCHedgeOunces('');
    } else {
      setCHedgeOunces(String(roundAmount(num * BROKER_OZ_PER_LOT, 4)));
    }
  };

  const handleCreateOuncesChange = (raw: string) => {
    setCHedgeOunces(raw);
    const num = Number(raw);
    if (raw === '' || !Number.isFinite(num) || num < 0) {
      setCBrokerLots('');
    } else {
      setCBrokerLots(String(roundAmount(num / BROKER_OZ_PER_LOT, 6)));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const hasLegInputs =
        isCreateHedged ||
        Boolean(cLocalClosing) ||
        Boolean(cBrokerLots) ||
        Boolean(cBrokerEntry) ||
        Boolean(cBrokerClosing) ||
        Number(cLocalComm || 0) > 0 ||
        Number(cBrokerComm || 0) > 0;
      const newId = await createOperation(actor, {
        title,
        operationType: opType,
        description,
        assetCode,
        quantityUsed: Number(quantityUsed),
        valuationPriceUsd: isCreateJewelry
          ? Number(valuationPriceUsd || cJwLaborCostPerG || 0)
          : Number(valuationPriceUsd),
        valuationBasis,
        tradeLegs: !isCreateJewelry && hasLegInputs ? createLegs : undefined,
        jewelryDetails: isCreateJewelry ? createJewelry : undefined,
      });
      setCreateOpen(false);
      setSelectedOpId(newId);
      setDraftLegs(!isCreateJewelry && hasLegInputs ? createLegs : null);
      setDraftJewelry(isCreateJewelry ? createJewelry : null);
      setTitle('');
      setDescription('');
      setQuantityUsed('');
      setValuationPriceUsd('');
      setValuationBasis('');
      setCLocalClosing('');
      setCBrokerLots('');
      setCHedgeOunces('');
      setCBrokerEntry('');
      setCBrokerClosing('');
      setCLocalComm('0');
      setCBrokerComm('0');
      setCJwPurity('21K');
      setCJwLaborCostPerG('');
      setCJwSaleLaborPerG('');
      setCJwReturnedScrapG('');
      setCJwTransportUsd('0');
      setCJwCommUsd('0');
      setFeedback({
        tone: 'success',
        msg: isCreateJewelry
          ? `Draft Jewelry operation created (${createJewelry.weightWithdrawnGrams.toLocaleString()} g ${createJewelry.purity} ${createJewelry.metalAsset}, gross labor profit ${formatUsd(createJewelry.grossLaborProfitUsd, true)}).`
          : hasLegInputs
          ? `Draft ${createStrategy.name} operation created with physical, hedge, and commission calculations.`
          : 'Draft operation created.',
      });
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Create failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPlanned = async () => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateOperationStatus(actor, activeOp, 'planned');
      setFeedback({ tone: 'success', msg: 'Operation moved to planned status.' });
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await startOperationWithSnapshot(actor, activeOp, profiles, investorLedger);
      setFeedback({
        tone: 'success',
        msg: `Operation started. Snapshotted ${res.snapshotCount} eligible investor(s) with total pool of ${formatAssetAmount(res.totalEligible, activeOp.assetCode)}. Deposits after this point will not participate retroactively.`,
      });
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Unable to start operation.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      const amt = Number(expAmount);
      const usdVal = expAsset === 'USD' && !expUsd ? amt : Number(expUsd);
      await addOperationExpense(actor, activeOp.id, expDesc, expAsset, amt, usdVal);
      setExpenseOpen(false);
      setExpDesc('');
      setExpAmount('');
      setExpUsd('');
      setFeedback({ tone: 'success', msg: 'Expense recorded against operation.' });
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Failed to add expense.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTradeLegs = async (legs: OperationTradeLegs) => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveOperationTradeLegs(actor, activeOp, legs);
      setDraftLegs(legs);
      setFeedback({
        tone: 'success',
        msg: `Saved positions — Physical: ${formatUsd(legs.physicalResultUsd, true)}, Hedge: ${formatUsd(legs.hedgeResultUsd, true)}, Before commissions: ${formatUsd(legs.beforeCommissionsUsd, true)}, Commissions: -${formatUsd(legs.totalCommissionsUsd)}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to save trade positions.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveJewelry = async (details: OperationJewelryDetails) => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveOperationJewelryDetails(actor, activeOp, details);
      setDraftJewelry(details);
      setFeedback({
        tone: 'success',
        msg: `Saved jewelry details — Labor profit: ${formatUsd(details.grossLaborProfitUsd, true)}, Transport & comm: -${formatUsd(details.transportationUsd + details.commissionUsd)}, Scrap variance: ${details.scrapVarianceGrams > 0 ? '+' : ''}${details.scrapVarianceGrams.toFixed(2)} g.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to save jewelry details.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLogJewelryWithdrawal = async (details: OperationJewelryDetails) => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await logJewelryCustodyWithdrawal(actor, activeOp, details);
      setDraftJewelry({ ...details, custodyWithdrawalLogged: true });
      setFeedback({
        tone: 'success',
        msg: `Vault withdrawal logged in Fund Custody: ${details.weightWithdrawnGrams.toLocaleString()} g ${details.purity} ${details.metalAsset} and ${formatUsd(details.totalLaborCostUsd)} USD labor cash out.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to log vault withdrawal.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLogJewelryReturn = async (details: OperationJewelryDetails) => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await logJewelryCustodyReturn(actor, activeOp, details);
      setDraftJewelry({ ...details, custodyReturnLogged: true });
      setFeedback({
        tone: 'success',
        msg: `Bazaar return logged in Fund Custody: ${details.returnedScrapGrams.toLocaleString()} g ${details.purity} ${details.metalAsset} scrap and ${formatUsd(details.totalLaborRevenueUsd)} USD labor cash in.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to log bazaar return.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openEditDetails = () => {
    if (!activeOp) return;
    setETitle(activeOp.title);
    setEType(activeOp.operationType);
    setEDescription(activeOp.description || '');
    setEQty(String(activeOp.quantityUsed));
    setEValPrice(String(activeOp.valuationPriceUsd));
    setEValBasis(activeOp.valuationBasis || '');
    setERiskNotes(activeOp.settlementNotes || '');
    setEditOpen(true);
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateOperationDetails(actor, activeOp, {
        title: eTitle,
        operationType: eType,
        description: eDescription,
        quantityUsed: Number(eQty),
        valuationPriceUsd: Number(eValPrice),
        valuationBasis: eValBasis,
        settlementNotes: eRiskNotes,
      });
      setEditOpen(false);
      setFeedback({
        tone: 'success',
        msg: 'Operation details and risk notes updated. Operation remains open until final closing.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to update operation details.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPartialClose = async (legs: OperationTradeLegs, note: string) => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      await recordOperationPartialClosing(actor, activeOp, opPartialClosings, legs, note);
      setFeedback({
        tone: 'success',
        msg: `Partial closing tranche #${opPartialClosings.length + 1} recorded (Phys ${formatUsd(legs.physicalResultUsd, true)}, Hedge ${formatUsd(legs.hedgeResultUsd, true)}, Comm -${formatUsd(legs.totalCommissionsUsd)}). Operation remains open in closing status.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to record partial closing.',
      });
    } finally {
      setBusy(false);
    }
  };

  const finalTranchePreview = useMemo(() => {
    if (!activeOp || !opPartialSummary || !includeFinalTranche) return null;
    const physDir: PositionDirection =
      activeOp.tradeLegs?.physicalDirection ??
      (activeOp.operationType === 'local_purchase_comex' ? 'long' : 'short');
    return calculateTradeLegs({
      physicalDirection: physDir,
      physicalQuantityKg: opPartialSummary.remainingKg,
      localEntryPriceUsdPerKg: activeOp.tradeLegs?.localEntryPriceUsdPerKg ?? activeOp.valuationPriceUsd,
      localClosingPriceUsdPerKg: Number(finalLocalClose || 0),
      brokerLots: opPartialSummary.remainingLots,
      brokerEntryPriceUsdPerOz: activeOp.tradeLegs?.brokerEntryPriceUsdPerOz ?? 0,
      brokerClosingPriceUsdPerOz: Number(finalBrokerClose || 0),
      localCommissionUsd: Number(finalLocalComm || 0),
      brokerCommissionUsd: Number(finalBrokerComm || 0),
    });
  }, [activeOp, opPartialSummary, includeFinalTranche, finalLocalClose, finalBrokerClose, finalLocalComm, finalBrokerComm]);

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (useJewelryOnClose && activeOp.operationType === 'jewelry_manufacture') {
        const jw = draftJewelry ?? activeOp.jewelryDetails;
        if (!jw) {
          throw new Error('Save jewelry labor and scrap return details before closing.');
        }
        const res = await closeOperationAndCalculateAllocations(
          actor,
          activeOp,
          snapshots,
          jw.grossLaborProfitUsd,
          settlementNotes,
          undefined,
          undefined,
          jw
        );
        setCloseOpen(false);
        setSettlementNotes('');
        setFeedback({
          tone: 'success',
          msg: `Jewelry operation closed. Net result: ${formatUsd(res.netResultUsd, true)} (${formatUsd(res.profitPerUnitUsd, true)} per ${ASSET_META[activeOp.assetCode].unit.toLowerCase()}). Review allocations below before posting.`,
        });
      } else if (usePartialsOnClose && opPartialSummary && opPartialClosings.length > 0) {
        const res = await closeOperationAndCalculateAllocations(
          actor,
          activeOp,
          snapshots,
          opPartialSummary.beforeCommissionsUsd,
          settlementNotes,
          activeOp.tradeLegs,
          {
            totalsGrossUsd: opPartialSummary.beforeCommissionsUsd,
            totalsCommissionsUsd: opPartialSummary.totalCommissionsUsd,
            finalTrancheLegs: finalTranchePreview ?? undefined,
            finalTrancheNote: finalTrancheNote,
            nextTrancheNumber: opPartialClosings.length + 1,
          }
        );
        setCloseOpen(false);
        setFinalLocalClose('');
        setFinalBrokerClose('');
        setFinalLocalComm('0');
        setFinalBrokerComm('0');
        setFinalTrancheNote('');
        setSettlementNotes('');
        setFeedback({
          tone: 'success',
          msg: `Operation closed combining ${opPartialClosings.length + (finalTranchePreview ? 1 : 0)} tranche(s). Final net result: ${formatUsd(res.netResultUsd, true)} (${formatUsd(res.profitPerUnitUsd, true)} per ${ASSET_META[activeOp.assetCode].unit.toLowerCase()}).`,
        });
      } else {
        const selectedLegs = useLegsOnClose && draftLegs ? draftLegs : undefined;
        const res = await closeOperationAndCalculateAllocations(
          actor,
          activeOp,
          snapshots,
          selectedLegs ? selectedLegs.beforeCommissionsUsd : Number(grossResultUsd),
          settlementNotes,
          selectedLegs
        );
        setCloseOpen(false);
        setGrossResultUsd('');
        setSettlementNotes('');
        setFeedback({
          tone: 'success',
          msg: `Operation closed. Net result: ${formatUsd(res.netResultUsd, true)} (${formatUsd(res.profitPerUnitUsd, true)} per ${ASSET_META[activeOp.assetCode].unit.toLowerCase()}). Review allocations below before posting.`,
        });
      }
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Close failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePostProfits = async () => {
    if (!activeOp) return;
    setBusy(true);
    setFeedback(null);
    try {
      const count = await approveAndPostOperationProfits(actor, activeOp.id, allocations);
      setFeedback({
        tone: 'success',
        msg: `Approved and posted ${count} USD profit/loss allocation(s) to investor ledgers. Duplicate posting is now permanently locked.`,
      });
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Posting failed.' });
    } finally {
      setBusy(false);
    }
  };

  const activeJwForClose = draftJewelry ?? activeOp?.jewelryDetails ?? null;
  const previewNet = activeOp
    ? useJewelryOnClose && activeJwForClose
      ? activeJwForClose.netJewelryResultUsd - activeOp.totalExpensesUsd
      : usePartialsOnClose && opPartialSummary
      ? opPartialSummary.netAfterCommissionsUsd +
        (finalTranchePreview?.netAfterCommissionsUsd ?? 0) -
        activeOp.totalExpensesUsd
      : useLegsOnClose && draftLegs
      ? draftLegs.netAfterCommissionsUsd - activeOp.totalExpensesUsd
      : Number(grossResultUsd || 0) - activeOp.totalExpensesUsd
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Investment operations"
        description="Create operations, snapshot full eligible investor balances at start, record USD-valued expenses, close operations, and post idempotent USD profit/loss allocations."
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className={goldBtnClass}>
            <Plus className="w-4 h-4" />
            New operation
          </button>
        }
      />

      {feedback && (
        <InlineBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <SegmentedFilter
        value={statusFilter}
        onChange={setStatusFilter}
        options={[
          { value: 'all', label: 'All', count: operations.length },
          { value: 'draft', label: 'Draft', count: operations.filter((o) => o.status === 'draft').length },
          { value: 'planned', label: 'Planned', count: operations.filter((o) => o.status === 'planned').length },
          { value: 'active', label: 'Active', count: operations.filter((o) => o.status === 'active').length },
          { value: 'closing', label: 'Partial / Closing', count: operations.filter((o) => o.status === 'closing').length },
          { value: 'closed', label: 'Closed', count: operations.filter((o) => o.status === 'closed').length },
        ]}
      />

      {operations.length === 0 ? (
        <EmptyState
          title="No investment operations created"
          description="Create your first operation in draft status. When started, DMEX snapshots all active investors holding the selected asset."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              Create operation
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Operations List */}
          <div className="xl:col-span-4 bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
            {filteredOps.length === 0 ? (
              <div className="p-6 text-sm text-[#64748B]">No operations in this status.</div>
            ) : (
              filteredOps.map((op) => {
                const selected = activeOp?.id === op.id;
                const stratLabel = getOperationStrategyLabel(op);
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => {
                      setSelectedOpId(op.id);
                      setDraftLegs(op.tradeLegs || null);
                      setDraftJewelry(op.jewelryDetails || null);
                    }}
                    className={`w-full text-left px-4 py-4 transition-colors ${
                      selected ? 'bg-[#FBF7EE]' : 'hover:bg-[#F8F9FB]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-sm text-[#0F172A] leading-snug">
                        {op.title}
                      </div>
                      <StatusText status={op.status} />
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
                      <span className="font-semibold text-[#A17C2E]">{stratLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {op.jewelryDetails
                          ? `${op.jewelryDetails.purity} ${op.jewelryDetails.metalAsset} · ${op.jewelryDetails.weightWithdrawnGrams.toLocaleString()} g`
                          : op.tradeLegs
                          ? `${getStrategyFromPhysicalDirection(op.tradeLegs.physicalDirection).physicalLabel} + ${getStrategyFromPhysicalDirection(op.tradeLegs.physicalDirection).hedgeLabel}`
                          : OPERATION_TYPE_LABELS[op.operationType]}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-[#475569]">
                        {formatAssetAmount(op.quantityUsed, op.assetCode)}
                      </span>
                      <span
                        className={
                          op.status === 'closed'
                            ? op.netResultUsd < 0
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#15803D] font-medium'
                            : 'text-[#94A3B8]'
                        }
                      >
                        {op.status === 'closed'
                          ? formatUsd(op.netResultUsd, true)
                          : op.jewelryDetails
                          ? `Net ${formatUsd(op.jewelryDetails.netJewelryResultUsd - op.totalExpensesUsd, true)}`
                          : op.tradeLegs
                          ? `Net ${formatUsd(op.tradeLegs.netAfterCommissionsUsd - op.totalExpensesUsd, true)}`
                          : `Exp ${formatUsd(op.totalExpensesUsd)}`}
                      </span>
                    </div>
                    {op.jewelryDetails ? (
                      <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                        <span>Labor {formatUsd(op.jewelryDetails.grossLaborProfitUsd, true)}</span>
                        <span>Scrap {op.jewelryDetails.returnedScrapGrams.toLocaleString()} g</span>
                        <span>
                          Costs -{formatUsd(op.jewelryDetails.transportationUsd + op.jewelryDetails.commissionUsd)}
                        </span>
                      </div>
                    ) : (
                      op.tradeLegs && (
                        <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                          <span>Phys {formatUsd(op.tradeLegs.physicalResultUsd, true)}</span>
                          <span>Hedge {formatUsd(op.tradeLegs.hedgeResultUsd, true)}</span>
                          <span>Comm -{formatUsd(op.tradeLegs.totalCommissionsUsd)}</span>
                        </div>
                      )
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Operation Detail Workspace */}
          {activeOp && (
            <div className="xl:col-span-8 space-y-6 min-w-0">
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                      <span className="font-semibold text-[#A17C2E]">
                        {getOperationStrategyLabel(activeOp)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeOp.tradeLegs
                          ? `${getStrategyFromPhysicalDirection(activeOp.tradeLegs.physicalDirection).physicalLabel} + ${getStrategyFromPhysicalDirection(activeOp.tradeLegs.physicalDirection).hedgeLabel}`
                          : OPERATION_TYPE_LABELS[activeOp.operationType]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusText status={activeOp.status} />
                      {activeOp.profitPosted && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#15803D] font-medium">Profits posted</span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 text-xl font-semibold text-[#0F172A]">{activeOp.title}</h2>
                    {activeOp.description && (
                      <p className="mt-1.5 text-sm text-[#475569]">{activeOp.description}</p>
                    )}
                  </div>

                  {/* Lifecycle & Risk Management Buttons */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => setPrintOpen(true)}
                      className={secondaryBtnClass + ' !text-xs'}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print / PDF
                    </button>
                    {activeOp.status !== 'closed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={openEditDetails}
                        className={secondaryBtnClass + ' !text-xs'}
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                        Edit details
                      </button>
                    )}
                    {activeOp.status === 'draft' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleMarkPlanned}
                        className={secondaryBtnClass + ' !text-xs'}
                      >
                        Mark planned
                      </button>
                    )}
                    {(activeOp.status === 'draft' || activeOp.status === 'planned') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleStart}
                        className={goldBtnClass + ' !text-xs'}
                      >
                        <Play className="w-3.5 h-3.5" />
                        Start & snapshot
                      </button>
                    )}
                    {activeOp.status !== 'closed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setExpenseOpen(true)}
                        className={secondaryBtnClass + ' !text-xs'}
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Add expense
                      </button>
                    )}
                    {(activeOp.status === 'active' || activeOp.status === 'closing') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const isJw = activeOp.operationType === 'jewelry_manufacture';
                          setUseJewelryOnClose(isJw);
                          const hasPartials = !isJw && opPartialClosings.length > 0;
                          setUsePartialsOnClose(hasPartials);
                          setIncludeFinalTranche(
                            hasPartials && Boolean(opPartialSummary && opPartialSummary.remainingKg > 0)
                          );
                          setFinalLocalClose(
                            activeOp.tradeLegs?.localClosingPriceUsdPerKg
                              ? String(activeOp.tradeLegs.localClosingPriceUsdPerKg)
                              : ''
                          );
                          setFinalBrokerClose(
                            activeOp.tradeLegs?.brokerClosingPriceUsdPerOz
                              ? String(activeOp.tradeLegs.brokerClosingPriceUsdPerOz)
                              : ''
                          );
                          const legs = activeOp.tradeLegs || draftLegs;
                          const hasLegs =
                            !isJw &&
                            (Boolean(activeOp.tradeLegs) ||
                              activeOp.operationType === 'local_sale_comex' ||
                              activeOp.operationType === 'local_purchase_comex' ||
                              Boolean(
                                legs &&
                                  (legs.physicalResultUsd !== 0 ||
                                    legs.hedgeResultUsd !== 0 ||
                                    legs.totalCommissionsUsd !== 0)
                              ));
                          setUseLegsOnClose(!hasPartials && hasLegs);
                          setGrossResultUsd(
                            isJw && (draftJewelry ?? activeOp.jewelryDetails)
                              ? String((draftJewelry ?? activeOp.jewelryDetails)!.grossLaborProfitUsd)
                              : activeOp.tradeLegs
                              ? String(activeOp.tradeLegs.beforeCommissionsUsd)
                              : ''
                          );
                          setSettlementNotes(activeOp.settlementNotes || '');
                          setCloseOpen(true);
                        }}
                        className={primaryBtnClass + ' !text-xs'}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Final close
                      </button>
                    )}
                    {activeOp.status === 'closed' && !activeOp.profitPosted && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handlePostProfits}
                        className={goldBtnClass + ' !text-xs'}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Approve & post USD P/L
                      </button>
                    )}
                  </div>
                </div>

                {/* Metrics Grid */}
                <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-xs text-[#64748B]">Asset quantity used</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#0F172A]">
                      {formatAssetAmount(activeOp.quantityUsed, activeOp.assetCode)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Valuation (USD/unit)</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#0F172A]">
                      {formatUsd(activeOp.valuationPriceUsd)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Total USD expenses</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#B45309]">
                      {formatUsd(activeOp.totalExpensesUsd)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Eligible snapshot pool</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#0F172A]">
                      {activeOp.totalEligibleBalance > 0
                        ? formatAssetAmount(activeOp.totalEligibleBalance, activeOp.assetCode)
                        : 'Not started'}
                    </div>
                  </div>
                </div>

                {activeOp.jewelryDetails ? (
                  <div className="mt-5 pt-5 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-5 gap-4">
                    <div>
                      <div className="text-xs text-[#64748B]">Labor cost paid</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#B45309]">
                        -{formatUsd(activeOp.jewelryDetails.totalLaborCostUsd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#64748B]">Bazaar sale labor</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#15803D]">
                        +{formatUsd(activeOp.jewelryDetails.totalLaborRevenueUsd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#64748B]">Gross labor profit</div>
                      <div
                        className={`mt-1 font-mono tabular-nums text-sm font-semibold ${
                          activeOp.jewelryDetails.grossLaborProfitUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {formatUsd(activeOp.jewelryDetails.grossLaborProfitUsd, true)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#64748B]">Transp., comm. & exp.</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#B45309]">
                        -{formatUsd(
                          activeOp.jewelryDetails.transportationUsd +
                            activeOp.jewelryDetails.commissionUsd +
                            activeOp.totalExpensesUsd
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#64748B]">
                        {activeOp.status === 'closed' ? 'Net result allocated' : 'Projected net P/L'}
                      </div>
                      <div
                        className={`mt-1 font-mono tabular-nums text-sm font-semibold ${
                          activeOp.netResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {formatUsd(activeOp.netResultUsd, true)}
                      </div>
                    </div>
                  </div>
                ) : (activeOp.status === 'closed' || activeOp.tradeLegs || opPartialClosings.length > 0) && (() => {
                  const hasPart = opPartialClosings.length > 0 && opPartialSummary;
                  const phys = hasPart ? opPartialSummary.physicalResultUsd : activeOp.tradeLegs?.physicalResultUsd ?? 0;
                  const hedge = hasPart ? opPartialSummary.hedgeResultUsd : activeOp.tradeLegs?.hedgeResultUsd ?? 0;
                  const beforeComm = hasPart
                    ? opPartialSummary.beforeCommissionsUsd
                    : activeOp.tradeLegs
                    ? activeOp.tradeLegs.beforeCommissionsUsd
                    : activeOp.grossResultUsd;
                  const commExp = (hasPart ? opPartialSummary.totalCommissionsUsd : activeOp.tradeLegs?.totalCommissionsUsd ?? 0) + activeOp.totalExpensesUsd;
                  return (
                    <div className="mt-5 pt-5 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-5 gap-4">
                      <div>
                        <div className="text-xs text-[#64748B]">
                          {hasPart ? 'Realized physical P/L' : 'Physical P/L'}
                        </div>
                        <div
                          className={`mt-1 font-mono tabular-nums text-sm font-semibold ${
                            phys < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {hasPart || activeOp.tradeLegs ? formatUsd(phys, true) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#64748B]">
                          {hasPart ? 'Realized hedge P/L' : 'COMEX hedge P/L'}
                        </div>
                        <div
                          className={`mt-1 font-mono tabular-nums text-sm font-semibold ${
                            hedge < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {hasPart || activeOp.tradeLegs ? formatUsd(hedge, true) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#64748B]">Before commissions</div>
                        <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#0F172A]">
                          {formatUsd(beforeComm, true)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#64748B]">Comm. & expenses</div>
                        <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#B45309]">
                          -{formatUsd(commExp)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#64748B]">
                          {activeOp.status === 'closed'
                            ? 'Net result allocated'
                            : hasPart
                            ? 'Realized net so far'
                            : 'Projected net P/L'}
                        </div>
                        <div
                          className={`mt-1 font-mono tabular-nums text-sm font-semibold ${
                            activeOp.netResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {formatUsd(activeOp.netResultUsd, true)}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {activeOp.settlementNotes && (
                  <div className="mt-4 pt-4 border-t border-[#F1F5F9] text-xs text-[#475569]">
                    <span className="font-medium text-[#0F172A]">Risk & settlement notes: </span>
                    {activeOp.settlementNotes}
                  </div>
                )}
              </div>

              {activeOp.operationType === 'jewelry_manufacture' ? (
                <JewelryDetailsSection
                  operation={activeOp}
                  busy={busy}
                  onSave={handleSaveJewelry}
                  onLogWithdrawal={handleLogJewelryWithdrawal}
                  onLogReturn={handleLogJewelryReturn}
                  onDetailsChange={setDraftJewelry}
                />
              ) : (
                <>
                  {/* Separate Physical Trade + Broker Hedge + Commissions Section */}
                  <TradeLegsSection
                    operation={activeOp}
                    busy={busy}
                    onSave={handleSaveTradeLegs}
                    onLegsChange={setDraftLegs}
                  />

                  {/* Risk Management Partial Closings (Tranches) */}
                  <PartialClosingsSection
                    operation={activeOp}
                    closings={opPartialClosings}
                    busy={busy}
                    onRecordPartialClose={handleRecordPartialClose}
                  />
                </>
              )}

              {/* Operation Expenses */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#0F172A]">Operation expenses</h3>
                {opExpenses.length === 0 ? (
                  <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-5 text-xs text-[#64748B]">
                    No expenses recorded for this operation yet.
                  </div>
                ) : (
                  <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Description</th>
                          <th className="py-2.5 px-4 text-right">Original amount</th>
                          <th className="py-2.5 px-4 text-right">USD valuation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {opExpenses.map((exp) => (
                          <tr key={exp.id}>
                            <td className="py-2.5 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                              {formatDateTime(exp.createdAt)}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-[#0F172A]">{exp.description}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">
                              {formatAssetAmount(exp.amount, exp.assetCode)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium text-[#B45309] whitespace-nowrap">
                              {formatUsd(exp.usdValuation)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Starting Balance Snapshots */}
              <section className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Starting balance snapshot (eligible pool)
                  </h3>
                  <span className="text-xs text-[#64748B]">
                    Allocations use full eligible balance, not quantity used
                  </span>
                </div>
                {opSnapshots.length === 0 ? (
                  <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-5 text-xs text-[#64748B]">
                    Click "Start & snapshot" to freeze eligible investor balances before operation
                    activity begins.
                  </div>
                ) : (
                  <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                          <th className="py-2.5 px-4">Investor</th>
                          <th className="py-2.5 px-4 text-right">Eligible balance</th>
                          <th className="py-2.5 px-4 text-right">Total pool</th>
                          <th className="py-2.5 px-4 text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {opSnapshots.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-4 font-medium text-xs text-[#0F172A]">
                              {s.investorName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#0F172A] whitespace-nowrap">
                              {formatAssetAmount(s.eligibleBalance, s.assetCode)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#64748B] whitespace-nowrap">
                              {formatAssetAmount(s.totalEligiblePool, s.assetCode)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">
                              {s.allocationSharePct.toFixed(2)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Profit Allocations */}
              {opAllocations.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      Proportional profit / loss allocations (USD)
                    </h3>
                    <span className="text-xs font-mono text-[#64748B]">
                      {formatUsd(opAllocations[0].profitPerUnitUsd, true)} per{' '}
                      {ASSET_META[activeOp.assetCode].unit.toLowerCase()}
                    </span>
                  </div>
                  <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                          <th className="py-2.5 px-4">Investor</th>
                          <th className="py-2.5 px-4 text-right">Eligible balance</th>
                          <th className="py-2.5 px-4 text-right">Allocation (USD)</th>
                          <th className="py-2.5 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {opAllocations.map((a) => (
                          <tr key={a.id}>
                            <td className="py-2.5 px-4 text-xs font-medium text-[#0F172A]">
                              {a.investorName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">
                              {formatAssetAmount(a.eligibleBalance, a.assetCode)}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${
                                a.allocatedUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                              }`}
                            >
                              {formatUsd(a.allocatedUsd, true)}
                            </td>
                            <td className="py-2.5 px-4">
                              <StatusText status={a.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create Operation Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create draft operation"
        subtitle="Operations remain in draft until you start them and snapshot eligible investor balances."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={labelClassName} htmlFor="op-title">
              Operation title
            </label>
            <input
              id="op-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                opType === 'jewelry_manufacture'
                  ? 'e.g., Jewelry — 1,000g 21K Gold Bazaar Turnaround'
                  : opType === 'local_purchase_comex'
                  ? 'e.g., Discount — Physical Silver Buy + COMEX Hedge #02'
                  : 'e.g., Premium — Physical Silver Sale + COMEX Hedge #02'
              }
              className={inputClassName}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName} htmlFor="op-type">
                Operation type / strategy
              </label>
              <select
                id="op-type"
                value={opType}
                onChange={(e) => {
                  const next = e.target.value as OperationTypeCode;
                  setOpType(next);
                  if (next === 'jewelry_manufacture') {
                    setAssetCode('XAU');
                    setCJwPurity('21K');
                  }
                }}
                className={inputClassName}
              >
                {Object.entries(OPERATION_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName} htmlFor="op-asset">
                Asset
              </label>
              <select
                id="op-asset"
                value={assetCode}
                onChange={(e) => {
                  const next = e.target.value as AssetCode;
                  setAssetCode(next);
                  if (opType === 'jewelry_manufacture') {
                    setCJwPurity(next === 'XAG' ? '925' : '21K');
                  }
                }}
                className={inputClassName}
              >
                {(isCreateJewelry ? activeAssets.filter((c) => c === 'XAU' || c === 'XAG') : activeAssets).map((c) => (
                  <option key={c} value={c}>
                    {ASSET_META[c].name} ({c} · {ASSET_META[c].unit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName} htmlFor="op-qty">
                {isCreateJewelry
                  ? `Weight withdrawn (${ASSET_META[assetCode].unit})`
                  : `Quantity (${ASSET_META[assetCode].unit})`}
              </label>
              <input
                id="op-qty"
                type="number"
                step={assetCode === 'IQD' ? '1' : '0.01'}
                min="0"
                required
                value={quantityUsed}
                onChange={(e) => setQuantityUsed(e.target.value)}
                placeholder={isCreateJewelry ? '1000' : '3'}
                className={inputClassName + ' font-mono tabular-nums'}
              />
            </div>
            <div>
              <label className={labelClassName} htmlFor="op-val">
                {isCreateJewelry
                  ? 'Metal spot / ref ($/unit)'
                  : isCreateHedged
                  ? createPhysicalDir === 'short'
                    ? 'Local sale ($/kg)'
                    : 'Local buy ($/kg)'
                  : 'Valuation price (USD/unit)'}
              </label>
              <input
                id="op-val"
                type="number"
                step="0.01"
                min="0"
                required={!isCreateJewelry}
                value={valuationPriceUsd}
                onChange={(e) => setValuationPriceUsd(e.target.value)}
                placeholder={isCreateJewelry ? '85.00' : createPhysicalDir === 'short' ? '1300' : '1220'}
                className={inputClassName + ' font-mono tabular-nums'}
              />
            </div>
            {isCreateJewelry && (
              <div>
                <label className={labelClassName} htmlFor="op-jw-purity">
                  Purity / Karat
                </label>
                <input
                  id="op-jw-purity"
                  value={cJwPurity}
                  onChange={(e) => setCJwPurity(e.target.value)}
                  placeholder="21K"
                  className={inputClassName + ' font-mono'}
                />
              </div>
            )}
            {isCreateHedged && (
              <div>
                <label className={labelClassName} htmlFor="op-local-close">
                  {createPhysicalDir === 'short' ? 'Closing buy ($/kg)' : 'Closing sale ($/kg)'}
                </label>
                <input
                  id="op-local-close"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cLocalClosing}
                  onChange={(e) => setCLocalClosing(e.target.value)}
                  placeholder={createPhysicalDir === 'short' ? '1220' : '1300'}
                  className={inputClassName + ' font-mono tabular-nums'}
                />
              </div>
            )}
          </div>

          {isCreateHedged && (
            <div className="p-4 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                <div className="text-xs font-semibold text-[#0F172A]">
                  {createStrategy.name}: {createStrategy.physicalLabel} + {createStrategy.hedgeLabel}
                </div>
                <div className="text-[11px] font-mono text-[#64748B]">
                  1 lot = {BROKER_OZ_PER_LOT.toLocaleString()} oz = {BROKER_KG_PER_LOT} kg · ≈{' '}
                  {createLegs.equivalentKg} kg equiv
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelClassName} htmlFor="op-lots">
                    Broker lots
                  </label>
                  <input
                    id="op-lots"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cBrokerLots}
                    onChange={(e) => handleCreateLotsChange(e.target.value)}
                    placeholder="0.02"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-oz">
                    Hedge (oz)
                  </label>
                  <input
                    id="op-oz"
                    type="number"
                    step="1"
                    min="0"
                    value={cHedgeOunces}
                    onChange={(e) => handleCreateOuncesChange(e.target.value)}
                    placeholder="100"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-b-entry">
                    Broker entry ($/oz)
                  </label>
                  <input
                    id="op-b-entry"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cBrokerEntry}
                    onChange={(e) => setCBrokerEntry(e.target.value)}
                    placeholder={createPhysicalDir === 'short' ? '37.00' : '37.30'}
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-b-close">
                    Broker close ($/oz)
                  </label>
                  <input
                    id="op-b-close"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cBrokerClosing}
                    onChange={(e) => setCBrokerClosing(e.target.value)}
                    placeholder={createPhysicalDir === 'short' ? '37.30' : '37.00'}
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClassName} htmlFor="op-comm-l">
                    Local commission (C_L)
                  </label>
                  <input
                    id="op-comm-l"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cLocalComm}
                    onChange={(e) => setCLocalComm(e.target.value)}
                    placeholder="0.00"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-comm-b">
                    Broker commission (C_B)
                  </label>
                  <input
                    id="op-comm-b"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cBrokerComm}
                    onChange={(e) => setCBrokerComm(e.target.value)}
                    placeholder="0.00"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Physical P/L</div>
                  <div className={createLegs.physicalResultUsd < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold'}>
                    {formatUsd(createLegs.physicalResultUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Hedge P/L</div>
                  <div className={createLegs.hedgeResultUsd < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold'}>
                    {formatUsd(createLegs.hedgeResultUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Before comm.</div>
                  <div className="text-[#0F172A] font-semibold">
                    {formatUsd(createLegs.beforeCommissionsUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Net after comm.</div>
                  <div className={createLegs.netAfterCommissionsUsd < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold'}>
                    {formatUsd(createLegs.netAfterCommissionsUsd, true)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isCreateJewelry && (
            <div className="p-4 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                <div className="text-xs font-semibold text-[#0F172A]">
                  Jewelry labor & bazaar scrap return ({createJewelry.purity} {createJewelry.metalAsset})
                </div>
                <div className="text-[11px] font-mono text-[#64748B]">
                  {createJewelry.weightWithdrawnGrams.toLocaleString()} g withdrawn
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClassName} htmlFor="op-jw-lcost">
                    Labor cost ($/g)
                  </label>
                  <input
                    id="op-jw-lcost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cJwLaborCostPerG}
                    onChange={(e) => setCJwLaborCostPerG(e.target.value)}
                    placeholder="3.00"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-jw-lsale">
                    Sale labor ($/g)
                  </label>
                  <input
                    id="op-jw-lsale"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cJwSaleLaborPerG}
                    onChange={(e) => setCJwSaleLaborPerG(e.target.value)}
                    placeholder="8.00"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-jw-scrap">
                    Scrap returned (g)
                  </label>
                  <input
                    id="op-jw-scrap"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cJwReturnedScrapG}
                    onChange={(e) => setCJwReturnedScrapG(e.target.value)}
                    placeholder={String(createJewelry.weightWithdrawnGrams || 1000)}
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClassName} htmlFor="op-jw-trans">
                    Transportation (USD)
                  </label>
                  <input
                    id="op-jw-trans"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cJwTransportUsd}
                    onChange={(e) => setCJwTransportUsd(e.target.value)}
                    placeholder="0.00"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor="op-jw-comm">
                    Commissions (USD)
                  </label>
                  <input
                    id="op-jw-comm"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cJwCommUsd}
                    onChange={(e) => setCJwCommUsd(e.target.value)}
                    placeholder="0.00"
                    className={inputClassName + ' font-mono tabular-nums'}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Labor cost</div>
                  <div className="text-[#B45309] font-semibold">
                    -{formatUsd(createJewelry.totalLaborCostUsd)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Sale labor</div>
                  <div className="text-[#15803D] font-semibold">
                    +{formatUsd(createJewelry.totalLaborRevenueUsd)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Gross profit</div>
                  <div className={createJewelry.grossLaborProfitUsd < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold'}>
                    {formatUsd(createJewelry.grossLaborProfitUsd, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#64748B]">Net result</div>
                  <div className={createJewelry.netJewelryResultUsd < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold'}>
                    {formatUsd(createJewelry.netJewelryResultUsd, true)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className={labelClassName} htmlFor="op-basis">
              Valuation basis
            </label>
            <input
              id="op-basis"
              value={valuationBasis}
              onChange={(e) => setValuationBasis(e.target.value)}
              placeholder={
                opType === 'local_purchase_comex'
                  ? 'e.g., Discount — COMEX spot benchmark minus local discount'
                  : 'e.g., Premium — COMEX spot benchmark + local premium'
              }
              className={inputClassName}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="op-desc">
              Description
            </label>
            <textarea
              id="op-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Hedge details, execution channel, or counterparties..."
              className={inputClassName}
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Creating...' : 'Create draft'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Expense Modal */}
      <Modal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        title="Add operation expense"
        subtitle="Record the original currency/asset amount and its USD valuation for net P/L calculation."
      >
        <form onSubmit={handleAddExpense} className="space-y-4">
          <div>
            <label className={labelClassName} htmlFor="exp-desc">
              Expense description
            </label>
            <input
              id="exp-desc"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="e.g., Brokerage fee, assay charge, logistics"
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClassName} htmlFor="exp-asset">
                Original asset
              </label>
              <select
                id="exp-asset"
                value={expAsset}
                onChange={(e) => setExpAsset(e.target.value as AssetCode)}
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
              <label className={labelClassName} htmlFor="exp-amt">
                Original amount
              </label>
              <input
                id="exp-amt"
                type="number"
                step={expAsset === 'IQD' ? '1' : '0.01'}
                min="0"
                required
                value={expAmount}
                onChange={(e) => {
                  setExpAmount(e.target.value);
                  if (expAsset === 'USD') setExpUsd(e.target.value);
                }}
                placeholder="0.00"
                className={inputClassName + ' font-mono tabular-nums'}
              />
            </div>
          </div>
          <div>
            <label className={labelClassName} htmlFor="exp-usd">
              USD valuation
            </label>
            <input
              id="exp-usd"
              type="number"
              step="0.01"
              min="0"
              required
              value={expUsd}
              onChange={(e) => setExpUsd(e.target.value)}
              placeholder="0.00"
              className={inputClassName + ' font-mono tabular-nums'}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setExpenseOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Recording...' : 'Record expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Operation Details Modal (keep open while adding risk management notes) */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit operation & risk details"
        subtitle="Update strategy, description, valuation, and risk notes while keeping the operation open until final closing."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveDetails} className="space-y-4">
          <div>
            <label className={labelClassName} htmlFor="ed-title">
              Operation title
            </label>
            <input
              id="ed-title"
              required
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName} htmlFor="ed-type">
                Strategy / type
              </label>
              <select
                id="ed-type"
                value={eType}
                onChange={(e) => setEType(e.target.value as OperationTypeCode)}
                className={inputClassName}
              >
                {Object.entries(OPERATION_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClassName} htmlFor="ed-qty">
                Original quantity ({activeOp ? ASSET_META[activeOp.assetCode].unit : 'unit'})
              </label>
              <input
                id="ed-qty"
                type="number"
                step="0.01"
                min="0"
                required
                value={eQty}
                onChange={(e) => setEQty(e.target.value)}
                className={inputClassName + ' font-mono tabular-nums'}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName} htmlFor="ed-val">
                Valuation price (USD/unit)
              </label>
              <input
                id="ed-val"
                type="number"
                step="0.01"
                min="0"
                required
                value={eValPrice}
                onChange={(e) => setEValPrice(e.target.value)}
                className={inputClassName + ' font-mono tabular-nums'}
              />
            </div>
            <div>
              <label className={labelClassName} htmlFor="ed-basis">
                Valuation basis
              </label>
              <input
                id="ed-basis"
                value={eValBasis}
                onChange={(e) => setEValBasis(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
          <div>
            <label className={labelClassName} htmlFor="ed-desc">
              Operation description & execution details
            </label>
            <textarea
              id="ed-desc"
              rows={2}
              value={eDescription}
              onChange={(e) => setEDescription(e.target.value)}
              placeholder="Counterparties, execution channels, broker account, terms..."
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName} htmlFor="ed-notes">
              Risk management & ongoing notes
            </label>
            <textarea
              id="ed-notes"
              rows={3}
              value={eRiskNotes}
              onChange={(e) => setERiskNotes(e.target.value)}
              placeholder="Hedge adjustments, margin calls, stop levels, partial close plan..."
              className={inputClassName}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setEditOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={goldBtnClass}>
              {busy ? 'Saving...' : 'Save details & keep open'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Close Operation Modal */}
      <Modal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title="Final close operation & calculate allocations"
        subtitle="Combine partial closings or full physical + broker hedge results, commissions, and recorded expenses."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleClose} className="space-y-4">
          {!useJewelryOnClose && (opPartialClosings.length > 0 || draftLegs) && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-md">
              {opPartialClosings.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setUsePartialsOnClose(true);
                    setUseLegsOnClose(false);
                  }}
                  className={`flex-1 py-1.5 px-2 text-xs font-medium rounded transition-colors ${
                    usePartialsOnClose ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  Partial closings ({opPartialClosings.length})
                </button>
              )}
              {draftLegs && (
                <button
                  type="button"
                  onClick={() => {
                    setUsePartialsOnClose(false);
                    setUseLegsOnClose(true);
                  }}
                  className={`flex-1 py-1.5 px-2 text-xs font-medium rounded transition-colors ${
                    !usePartialsOnClose && useLegsOnClose ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  Full position legs
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setUsePartialsOnClose(false);
                  setUseLegsOnClose(false);
                }}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded transition-colors ${
                  !usePartialsOnClose && !useLegsOnClose ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
                }`}
              >
                Manual gross USD
              </button>
            </div>
          )}

          {useJewelryOnClose && activeJwForClose ? (
            <div className="p-3.5 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md space-y-1.5 text-xs">
              <div className="flex justify-between pb-1.5 border-b border-[#E2E8F0]">
                <span className="font-semibold text-[#A17C2E]">
                  Jewelry — {activeJwForClose.purity} {activeJwForClose.metalAsset}
                </span>
                <span className="font-mono text-[#64748B]">
                  {activeJwForClose.weightWithdrawnGrams.toLocaleString()} g out /{' '}
                  {activeJwForClose.returnedScrapGrams.toLocaleString()} g scrap back
                  {activeJwForClose.scrapVarianceGrams !== 0
                    ? ` (${activeJwForClose.scrapVarianceGrams > 0 ? '+' : ''}${activeJwForClose.scrapVarianceGrams.toFixed(2)} g)`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">
                  Bazaar sale labor ({activeJwForClose.weightWithdrawnGrams.toLocaleString()} g × ${activeJwForClose.saleLaborPerGramUsd.toFixed(2)}/g)
                </span>
                <span className="font-mono tabular-nums font-medium text-[#15803D]">
                  +{formatUsd(activeJwForClose.totalLaborRevenueUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">
                  Labor cost paid ({activeJwForClose.weightWithdrawnGrams.toLocaleString()} g × ${activeJwForClose.laborCostPerGramUsd.toFixed(2)}/g)
                </span>
                <span className="font-mono tabular-nums font-medium text-[#B45309]">
                  -{formatUsd(activeJwForClose.totalLaborCostUsd)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">Gross labor profit</span>
                <span className={`font-mono tabular-nums font-semibold ${activeJwForClose.grossLaborProfitUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                  {formatUsd(activeJwForClose.grossLaborProfitUsd, true)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Transportation</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatUsd(activeJwForClose.transportationUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Commissions</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatUsd(activeJwForClose.commissionUsd)}
                </span>
              </div>
            </div>
          ) : usePartialsOnClose && opPartialSummary ? (
            <div className="space-y-3">
              <div className="p-3.5 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md space-y-1.5 text-xs">
                <div className="flex justify-between font-medium text-[#0F172A] pb-1.5 border-b border-[#E2E8F0]">
                  <span>Realized across {opPartialSummary.count} partial tranche(s)</span>
                  <span className="font-mono">{opPartialSummary.totalClosedKg} kg closed</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Physical P/L</span>
                  <span className="font-mono tabular-nums font-medium">
                    {formatUsd(opPartialSummary.physicalResultUsd, true)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Broker hedge P/L</span>
                  <span className="font-mono tabular-nums font-medium">
                    {formatUsd(opPartialSummary.hedgeResultUsd, true)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Commissions (C_L + C_B)</span>
                  <span className="font-mono tabular-nums text-[#B45309]">
                    -{formatUsd(opPartialSummary.totalCommissionsUsd)}
                  </span>
                </div>
              </div>

              {opPartialSummary.remainingKg > 0 && (
                <div className="p-3.5 border border-[#E2E8F0] rounded-md space-y-3 text-xs">
                  <label className="flex items-center gap-2 font-medium text-[#0F172A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeFinalTranche}
                      onChange={(e) => setIncludeFinalTranche(e.target.checked)}
                    />
                    Also close remaining open {opPartialSummary.remainingKg} kg / {opPartialSummary.remainingLots} lot as final tranche #{opPartialClosings.length + 1}
                  </label>

                  {includeFinalTranche && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label className={labelClassName} htmlFor="fc-lc">Local close ($/kg)</label>
                          <input
                            id="fc-lc"
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={finalLocalClose}
                            onChange={(e) => setFinalLocalClose(e.target.value)}
                            className={inputClassName + ' font-mono tabular-nums'}
                          />
                        </div>
                        <div>
                          <label className={labelClassName} htmlFor="fc-bc">Broker close ($/oz)</label>
                          <input
                            id="fc-bc"
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={finalBrokerClose}
                            onChange={(e) => setFinalBrokerClose(e.target.value)}
                            className={inputClassName + ' font-mono tabular-nums'}
                          />
                        </div>
                        <div>
                          <label className={labelClassName} htmlFor="fc-cl">C_L (USD)</label>
                          <input
                            id="fc-cl"
                            type="number"
                            step="0.01"
                            min="0"
                            value={finalLocalComm}
                            onChange={(e) => setFinalLocalComm(e.target.value)}
                            className={inputClassName + ' font-mono tabular-nums'}
                          />
                        </div>
                        <div>
                          <label className={labelClassName} htmlFor="fc-cb">C_B (USD)</label>
                          <input
                            id="fc-cb"
                            type="number"
                            step="0.01"
                            min="0"
                            value={finalBrokerComm}
                            onChange={(e) => setFinalBrokerComm(e.target.value)}
                            className={inputClassName + ' font-mono tabular-nums'}
                          />
                        </div>
                      </div>
                      <input
                        value={finalTrancheNote}
                        onChange={(e) => setFinalTrancheNote(e.target.value)}
                        placeholder="Final tranche note / broker ticket reference"
                        className={inputClassName}
                      />
                      {finalTranchePreview && (
                        <div className="font-mono text-[11px] text-[#475569] flex justify-between">
                          <span>Final tranche P/L (after comm.)</span>
                          <span className="font-semibold text-[#0F172A]">
                            {formatUsd(finalTranchePreview.netAfterCommissionsUsd, true)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : !useLegsOnClose || !draftLegs ? (
            <div>
              <label className={labelClassName} htmlFor="cl-gross">
                Gross profit or loss (USD)
              </label>
              <input
                id="cl-gross"
                type="number"
                step="0.01"
                required
                value={grossResultUsd}
                onChange={(e) => setGrossResultUsd(e.target.value)}
                placeholder="e.g., 210.00 or -800.00"
                className={inputClassName + ' font-mono tabular-nums'}
              />
            </div>
          ) : (
            <div className="p-3.5 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md space-y-1.5 text-xs">
              <div className="flex justify-between pb-1.5 border-b border-[#E2E8F0]">
                <span className="font-semibold text-[#A17C2E]">
                  {getStrategyFromPhysicalDirection(draftLegs.physicalDirection).name} strategy
                </span>
                <span className="text-[#64748B]">
                  {getStrategyFromPhysicalDirection(draftLegs.physicalDirection).physicalLabel} +{' '}
                  {getStrategyFromPhysicalDirection(draftLegs.physicalDirection).hedgeLabel}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">
                  {getStrategyFromPhysicalDirection(draftLegs.physicalDirection).physicalLabel} ({draftLegs.physicalQuantityKg} kg)
                </span>
                <span className={`font-mono tabular-nums font-medium ${draftLegs.physicalResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                  {formatUsd(draftLegs.physicalResultUsd, true)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">
                  {getStrategyFromPhysicalDirection(draftLegs.physicalDirection).hedgeLabel} ({draftLegs.hedgeOunces} oz · {draftLegs.brokerLots} lot)
                </span>
                <span className={`font-mono tabular-nums font-medium ${draftLegs.hedgeResultUsd < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                  {formatUsd(draftLegs.hedgeResultUsd, true)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">Before commissions</span>
                <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                  {formatUsd(draftLegs.beforeCommissionsUsd, true)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Local commission (C_L)</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatUsd(draftLegs.localCommissionUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Broker commission (C_B)</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatUsd(draftLegs.brokerCommissionUsd)}
                </span>
              </div>
            </div>
          )}

          {activeOp && (
            <div className="p-3.5 bg-[#F8F9FB] border border-[#E2E8F0] rounded-md space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Other recorded USD expenses</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatUsd(activeOp.totalExpensesUsd)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#E2E8F0] font-semibold">
                <span className="text-[#0F172A]">Final net result (USD)</span>
                <span
                  className={`font-mono tabular-nums ${
                    previewNet < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {formatUsd(previewNet, true)}
                </span>
              </div>
            </div>
          )}

          <div>
            <label className={labelClassName} htmlFor="cl-notes">
              Settlement documentation notes
            </label>
            <textarea
              id="cl-notes"
              rows={3}
              value={settlementNotes}
              onChange={(e) => setSettlementNotes(e.target.value)}
              placeholder="Closing position, hedge offset confirmation, settlement references..."
              className={inputClassName}
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setCloseOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={primaryBtnClass}>
              {busy ? 'Closing...' : 'Close & calculate'}
            </button>
          </div>
        </form>
      </Modal>

      {activeOp && (
        <OperationPrintReportModal
          open={printOpen}
          onClose={() => setPrintOpen(false)}
          operation={activeOp}
          expenses={opExpenses}
          partialClosings={opPartialClosings}
          snapshots={opSnapshots}
          allocations={opAllocations}
        />
      )}
    </div>
  );
}
