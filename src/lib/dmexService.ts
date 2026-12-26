import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  ASSET_CODES,
  ASSET_META,
  BOOTSTRAPPED_ADMIN_EMAIL,
  type AssetCode,
  type FundMovementType,
  type InvestorLedgerEntry,
  type LedgerDirection,
  type Operation,
  type OperationBalanceSnapshot,
  type OperationJewelryDetails,
  type OperationPartialClosing,
  type OperationTradeLegs,
  type OperationTypeCode,
  type Profile,
  type ProfitAllocation,
  type WithdrawalRequest,
  type WithdrawalType,
} from '../types/dmex';
import { computeInvestorBalances, computeProportionalAllocations, roundAmount } from './accounting';
import { OperationType, db, handleFirestoreError } from './firebase';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replaceAll('-', '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function buildAuditPayload(
  actor: Profile,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  reference = ''
) {
  return {
    actorId: actor.uid,
    actorEmail: actor.email,
    actorName: actor.fullName,
    action: action.slice(0, 80),
    entityType: entityType.slice(0, 60),
    entityId: entityId.slice(0, 128),
    summary: summary.slice(0, 500),
    reference: reference.slice(0, 120),
    createdAt: serverTimestamp(),
  };
}

export async function ensureUserProfileAndAssets(user: User): Promise<Profile> {
  const email = (user.email || '').trim().toLowerCase();
  const isBootstrappedAdmin =
    user.emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const profileRef = doc(db, 'profiles', user.uid);

  try {
    if (isBootstrappedAdmin) {
      const adminRef = doc(db, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          email,
          active: true,
          createdAt: serverTimestamp(),
        });
      }
    }

    const snap = await getDoc(profileRef);
    let profile: Profile;

    if (snap.exists()) {
      const data = snap.data() as Omit<Profile, 'id'>;
      profile = { id: snap.id, ...data };
    } else {
      const fullName = (user.displayName || email.split('@')[0] || 'Investor').slice(0, 120);
      const role = isBootstrappedAdmin ? 'admin' : 'investor';
      await setDoc(profileRef, {
        uid: user.uid,
        email,
        fullName,
        role,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = {
        id: user.uid,
        uid: user.uid,
        email,
        fullName,
        role,
        status: 'active',
      };

      // Check and accept matching pending invitation if investor
      if (!isBootstrappedAdmin && email) {
        try {
          const invQ = query(
            collection(db, 'invitations'),
            where('email', '==', email),
            where('status', '==', 'pending'),
            limit(5)
          );
          const invSnap = await getDocs(invQ);
          for (const invDoc of invSnap.docs) {
            await updateDoc(invDoc.ref, {
              status: 'accepted',
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Ignore if no matching invitation exists
        }
      }
    }

    // Ensure core asset registry exists when admin signs in
    if (profile.role === 'admin' && profile.status === 'active') {
      const existingAssets = await getDocs(query(collection(db, 'assets'), limit(10)));
      const existingCodes = new Set(existingAssets.docs.map((d) => d.id));
      const missing = ASSET_CODES.filter((c) => !existingCodes.has(c));
      if (missing.length > 0) {
        const batch = writeBatch(db);
        for (const code of missing) {
          const meta = ASSET_META[code];
          batch.set(doc(db, 'assets', code), {
            code: meta.code,
            name: meta.name,
            unit: meta.unit,
            purpose: meta.purpose,
            decimals: meta.decimals,
            isActive: true,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }

    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${user.uid}`);
  }
}

export async function inviteInvestor(
  actor: Profile,
  fullName: string,
  email: string,
  note: string
): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim().slice(0, 120);
  if (!cleanEmail || !cleanEmail.includes('@') || !cleanName) {
    throw new Error('Please provide a valid full name and email address.');
  }
  const inviteId = makeId('inv');
  const batch = writeBatch(db);
  batch.set(doc(db, 'invitations', inviteId), {
    email: cleanEmail,
    fullName: cleanName,
    status: 'pending',
    invitedBy: actor.uid,
    note: note.trim().slice(0, 400),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'investor_invited',
      'invitation',
      inviteId,
      `Invited investor ${cleanName} (${cleanEmail}).`,
      cleanEmail
    )
  );
  try {
    await batch.commit();
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invitations/${inviteId}`);
  }
}

export async function createManagedInvestor(
  actor: Profile,
  fullName: string,
  email: string
): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim().slice(0, 120);
  if (!cleanEmail || !cleanEmail.includes('@') || !cleanName) {
    throw new Error('Please provide a valid full name and email address.');
  }
  const uid = makeId('investor');
  const batch = writeBatch(db);
  batch.set(doc(db, 'profiles', uid), {
    uid,
    email: cleanEmail,
    fullName: cleanName,
    role: 'investor',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'investor_created',
      'profile',
      uid,
      `Created investor account for ${cleanName} (${cleanEmail}).`,
      cleanEmail
    )
  );
  try {
    await batch.commit();
    return uid;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${uid}`);
  }
}

export async function updateInvestorStatus(
  actor: Profile,
  target: Profile,
  newStatus: 'active' | 'inactive'
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'profiles', target.uid), {
    status: newStatus,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'investor_status_changed',
      'profile',
      target.uid,
      `Updated ${target.fullName} status to ${newStatus}.`,
      target.email
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${target.uid}`);
  }
}

export async function toggleAssetActive(
  actor: Profile,
  assetCode: AssetCode,
  isActive: boolean
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'assets', assetCode), {
    isActive,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'asset_status_changed',
      'asset',
      assetCode,
      `Marked asset ${assetCode} as ${isActive ? 'active' : 'inactive'}.`,
      assetCode
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `assets/${assetCode}`);
  }
}

export async function recordCapitalAdjustment(
  actor: Profile,
  investor: Profile,
  assetCode: AssetCode,
  direction: LedgerDirection,
  amount: number,
  reference: string,
  description: string
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const entryId = makeId('led');
  const cleanRef = (reference.trim() || `ADJ-${Date.now().toString(36).toUpperCase()}`).slice(0, 120);
  const cleanDesc = (description.trim() || `Admin capital ${direction}`).slice(0, 400);

  const batch = writeBatch(db);
  batch.set(doc(db, 'investor_asset_ledger', entryId), {
    investorId: investor.uid,
    investorName: investor.fullName,
    assetCode,
    amount: roundAmount(amount, ASSET_META[assetCode].decimals),
    entryType: 'capital_adjustment',
    direction,
    balanceCategory: 'capital',
    description: cleanDesc,
    reference: cleanRef,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'capital_adjustment',
      'investor_asset_ledger',
      entryId,
      `${direction === 'increase' ? 'Credited' : 'Debited'} ${amount} ${assetCode} capital for ${investor.fullName}.`,
      cleanRef
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `investor_asset_ledger/${entryId}`);
  }
}

export async function submitDepositRequest(
  investor: Profile,
  assetCode: AssetCode,
  amount: number,
  reference: string,
  note: string
): Promise<string> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Deposit amount must be greater than zero.');
  }
  const cleanRef = reference.trim().slice(0, 120);
  if (!cleanRef) {
    throw new Error('Please enter a bank or transaction reference.');
  }
  const requestId = makeId('dep');
  try {
    await setDoc(doc(db, 'deposit_requests', requestId), {
      investorId: investor.uid,
      investorName: investor.fullName,
      assetCode,
      amount: roundAmount(amount, ASSET_META[assetCode].decimals),
      reference: cleanRef,
      note: note.trim().slice(0, 400),
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deposit_requests/${requestId}`);
  }
}

export async function approveDepositRequest(
  actor: Profile,
  requestId: string,
  adminNote: string
): Promise<void> {
  const reqRef = doc(db, 'deposit_requests', requestId);
  const ledgerId = makeId('led');
  const auditId = makeId('aud');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new Error('Deposit request not found.');
      }
      const req = snap.data();
      if (req.status !== 'pending') {
        throw new Error(`Deposit request has already been ${req.status}.`);
      }

      tx.set(doc(db, 'investor_asset_ledger', ledgerId), {
        investorId: req.investorId,
        investorName: req.investorName,
        assetCode: req.assetCode,
        amount: req.amount,
        entryType: 'deposit_credit',
        direction: 'increase',
        balanceCategory: 'capital',
        description: `Approved deposit request (${req.reference})${adminNote.trim() ? ` - ${adminNote.trim()}` : ''}`.slice(0, 400),
        reference: req.reference,
        requestId,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });

      tx.update(reqRef, {
        status: 'approved',
        adminNote: adminNote.trim().slice(0, 400),
        processedBy: actor.uid,
        processedAt: serverTimestamp(),
        ledgerEntryId: ledgerId,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditPayload(
          actor,
          'deposit_approved',
          'deposit_request',
          requestId,
          `Approved deposit of ${req.amount} ${req.assetCode} for ${req.investorName}. Ownership ledger credited; custody ledger unchanged.`,
          req.reference
        )
      );
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already been') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deposit_requests/${requestId}`);
  }
}

export async function rejectDepositRequest(
  actor: Profile,
  requestId: string,
  adminNote: string
): Promise<void> {
  const reqRef = doc(db, 'deposit_requests', requestId);
  const auditId = makeId('aud');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new Error('Deposit request not found.');
      }
      const req = snap.data();
      if (req.status !== 'pending') {
        throw new Error(`Deposit request has already been ${req.status}.`);
      }

      tx.update(reqRef, {
        status: 'rejected',
        adminNote: adminNote.trim().slice(0, 400),
        processedBy: actor.uid,
        processedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditPayload(
          actor,
          'deposit_rejected',
          'deposit_request',
          requestId,
          `Rejected deposit of ${req.amount} ${req.assetCode} for ${req.investorName}. Reason: ${adminNote.trim() || 'No reason provided'}.`,
          req.reference
        )
      );
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already been') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `deposit_requests/${requestId}`);
  }
}

export async function submitWithdrawalRequest(
  investor: Profile,
  withdrawalType: WithdrawalType,
  requestedAsset: AssetCode,
  amount: number,
  note: string,
  investorLedger: InvestorLedgerEntry[],
  investorWithdrawals: WithdrawalRequest[]
): Promise<string> {
  const assetCode: AssetCode = withdrawalType === 'profit' ? 'USD' : requestedAsset;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Withdrawal amount must be greater than zero.');
  }
  const rounded = roundAmount(amount, ASSET_META[assetCode].decimals);
  const summary = computeInvestorBalances(investorLedger, investorWithdrawals, investor.uid);
  const available =
    withdrawalType === 'profit'
      ? summary.profitUsd.available
      : summary.capital[assetCode].available;

  if (rounded > available) {
    throw new Error(
      `Insufficient available balance. Available: ${available} ${ASSET_META[assetCode].shortUnit} (after existing reservations).`
    );
  }

  const requestId = makeId('wdr');
  try {
    await setDoc(doc(db, 'withdrawal_requests', requestId), {
      investorId: investor.uid,
      investorName: investor.fullName,
      withdrawalType,
      assetCode,
      amount: rounded,
      note: note.trim().slice(0, 400),
      status: 'pending',
      adminNote: '',
      paymentReference: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `withdrawal_requests/${requestId}`);
  }
}

export async function cancelOwnWithdrawalRequest(requestId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'withdrawal_requests', requestId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `withdrawal_requests/${requestId}`);
  }
}

export async function reviewWithdrawalRequest(
  actor: Profile,
  requestId: string,
  decision: 'approved' | 'rejected',
  adminNote: string
): Promise<void> {
  const reqRef = doc(db, 'withdrawal_requests', requestId);
  const auditId = makeId('aud');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) throw new Error('Withdrawal request not found.');
      const req = snap.data();

      if (decision === 'approved' && req.status !== 'pending') {
        throw new Error(`Only pending withdrawals can be approved (current: ${req.status}).`);
      }
      if (decision === 'rejected' && req.status !== 'pending' && req.status !== 'approved') {
        throw new Error(`Cannot reject withdrawal with status ${req.status}.`);
      }

      tx.update(reqRef, {
        status: decision,
        adminNote: adminNote.trim().slice(0, 400),
        processedBy: actor.uid,
        processedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditPayload(
          actor,
          decision === 'approved' ? 'withdrawal_approved' : 'withdrawal_rejected',
          'withdrawal_request',
          requestId,
          `${decision === 'approved' ? 'Approved' : 'Rejected'} ${req.withdrawalType} withdrawal of ${req.amount} ${req.assetCode} for ${req.investorName}.${
            decision === 'rejected' ? ' Reserved balance released.' : ' Reservation remains locked pending payment.'
          }`,
          requestId
        )
      );
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Only pending') || error.message.includes('Cannot reject'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `withdrawal_requests/${requestId}`);
  }
}

export async function confirmWithdrawalPayment(
  actor: Profile,
  requestId: string,
  paymentReference: string,
  adminNote: string
): Promise<void> {
  const cleanRef = paymentReference.trim().slice(0, 120);
  if (!cleanRef) {
    throw new Error('Please enter a payment transfer or receipt reference.');
  }
  const reqRef = doc(db, 'withdrawal_requests', requestId);
  const ledgerId = makeId('led');
  const auditId = makeId('aud');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) throw new Error('Withdrawal request not found.');
      const req = snap.data();

      if (req.status !== 'approved' || req.paidAt) {
        throw new Error('Payment can only be confirmed once for an approved withdrawal.');
      }

      tx.set(doc(db, 'investor_asset_ledger', ledgerId), {
        investorId: req.investorId,
        investorName: req.investorName,
        assetCode: req.assetCode,
        amount: req.amount,
        entryType: 'withdrawal_payment',
        direction: 'decrease',
        balanceCategory: req.withdrawalType === 'profit' ? 'profit' : 'capital',
        description: `Paid ${req.withdrawalType} withdrawal (${cleanRef})${adminNote.trim() ? ` - ${adminNote.trim()}` : ''}`.slice(0, 400),
        reference: cleanRef,
        requestId,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });

      tx.update(reqRef, {
        status: 'paid',
        paymentReference: cleanRef,
        adminNote: adminNote.trim().slice(0, 400),
        paidBy: actor.uid,
        paidAt: serverTimestamp(),
        ledgerEntryId: ledgerId,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditPayload(
          actor,
          'withdrawal_paid',
          'withdrawal_request',
          requestId,
          `Confirmed actual payment of ${req.amount} ${req.assetCode} (${req.withdrawalType}) for ${req.investorName}. Single ledger debit posted.`,
          cleanRef
        )
      );
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Payment can only') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `withdrawal_requests/${requestId}`);
  }
}

export async function createOperation(
  actor: Profile,
  params: {
    title: string;
    operationType: OperationTypeCode;
    description: string;
    assetCode: AssetCode;
    quantityUsed: number;
    valuationPriceUsd: number;
    valuationBasis: string;
    tradeLegs?: OperationTradeLegs;
    jewelryDetails?: OperationJewelryDetails;
  }
): Promise<string> {
  if (!params.title.trim()) throw new Error('Operation title is required.');
  if (!Number.isFinite(params.quantityUsed) || params.quantityUsed <= 0) {
    throw new Error('Quantity used must be greater than zero.');
  }
  if (!Number.isFinite(params.valuationPriceUsd) || params.valuationPriceUsd < 0) {
    throw new Error('Valuation price cannot be negative.');
  }
  const opId = makeId('op');
  const opPayload: Record<string, unknown> = {
    title: params.title.trim().slice(0, 140),
    operationType: params.operationType,
    description: params.description.trim().slice(0, 600),
    assetCode: params.assetCode,
    quantityUsed: roundAmount(params.quantityUsed, ASSET_META[params.assetCode].decimals),
    valuationPriceUsd: roundAmount(params.valuationPriceUsd, 4),
    valuationBasis: params.valuationBasis.trim().slice(0, 200),
    status: 'draft',
    totalExpensesUsd: 0,
    grossResultUsd: params.jewelryDetails
      ? params.jewelryDetails.grossLaborProfitUsd
      : params.tradeLegs
      ? params.tradeLegs.beforeCommissionsUsd
      : 0,
    netResultUsd: params.jewelryDetails
      ? params.jewelryDetails.netJewelryResultUsd
      : params.tradeLegs
      ? params.tradeLegs.netAfterCommissionsUsd
      : 0,
    totalEligibleBalance: 0,
    profitPosted: false,
    settlementNotes: '',
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.tradeLegs) {
    opPayload.tradeLegs = params.tradeLegs;
  }
  if (params.jewelryDetails) {
    opPayload.jewelryDetails = params.jewelryDetails;
  }
  const strategyLabel =
    params.operationType === 'local_sale_comex'
      ? 'Premium'
      : params.operationType === 'local_purchase_comex'
      ? 'Discount'
      : params.operationType === 'jewelry_manufacture'
      ? 'Jewelry'
      : params.operationType;
  const batch = writeBatch(db);
  batch.set(doc(db, 'operations', opId), opPayload);
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_created',
      'operation',
      opId,
      params.tradeLegs
        ? `Created draft ${strategyLabel} operation "${params.title.trim()}" (${params.quantityUsed} ${params.assetCode}). Physical: $${params.tradeLegs.physicalResultUsd.toFixed(2)}, Hedge: $${params.tradeLegs.hedgeResultUsd.toFixed(2)}, Before comm: $${params.tradeLegs.beforeCommissionsUsd.toFixed(2)}.`
        : `Created draft ${strategyLabel} operation "${params.title.trim()}" using ${params.quantityUsed} ${params.assetCode}.`,
      opId
    )
  );
  try {
    await batch.commit();
    return opId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operations/${opId}`);
  }
}

export async function addOperationExpense(
  actor: Profile,
  operationId: string,
  description: string,
  assetCode: AssetCode,
  amount: number,
  usdValuation: number
): Promise<void> {
  if (!description.trim()) throw new Error('Expense description is required.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Expense amount must be positive.');
  if (!Number.isFinite(usdValuation) || usdValuation < 0) throw new Error('USD valuation cannot be negative.');

  const opRef = doc(db, 'operations', operationId);
  const expId = makeId('exp');
  const auditId = makeId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(opRef);
      if (!snap.exists()) throw new Error('Operation not found.');
      const op = snap.data();
      if (op.status === 'closed') {
        throw new Error('Cannot add expenses to a closed operation.');
      }

      const nextExpenses = roundAmount((Number(op.totalExpensesUsd) || 0) + usdValuation, 2);

      tx.set(doc(db, 'operation_expenses', expId), {
        operationId,
        description: description.trim().slice(0, 300),
        assetCode,
        amount: roundAmount(amount, ASSET_META[assetCode].decimals),
        usdValuation: roundAmount(usdValuation, 2),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });

      tx.update(opRef, {
        totalExpensesUsd: nextExpenses,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditPayload(
          actor,
          'operation_expense_added',
          'operation_expense',
          expId,
          `Added expense "${description.trim()}" ($${roundAmount(usdValuation, 2).toFixed(2)} USD valuation) to "${op.title}".`,
          operationId
        )
      );
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Cannot add') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `operations/${operationId}`);
  }
}

export async function updateOperationStatus(
  actor: Profile,
  operation: Operation,
  nextStatus: 'planned' | 'closing'
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'operations', operation.id), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_status_changed',
      'operation',
      operation.id,
      `Transitioned operation "${operation.title}" to ${nextStatus}.`,
      operation.id
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `operations/${operation.id}`);
  }
}

export async function startOperationWithSnapshot(
  actor: Profile,
  operation: Operation,
  investors: Profile[],
  ledger: InvestorLedgerEntry[]
): Promise<{ snapshotCount: number; totalEligible: number }> {
  if (operation.status !== 'draft' && operation.status !== 'planned') {
    throw new Error('Only draft or planned operations can be started.');
  }

  // Snapshot every active investor's FULL eligible capital balance for operation.assetCode
  const eligibleRows: { investorId: string; investorName: string; eligibleBalance: number }[] = [];
  for (const inv of investors) {
    if (inv.role !== 'investor' || inv.status !== 'active') continue;
    const balances = computeInvestorBalances(ledger, [], inv.uid);
    const bal = balances.capital[operation.assetCode].recorded;
    if (bal > 0) {
      eligibleRows.push({
        investorId: inv.uid,
        investorName: inv.fullName,
        eligibleBalance: bal,
      });
    }
  }

  const totalEligible = roundAmount(
    eligibleRows.reduce((s, r) => s + r.eligibleBalance, 0),
    ASSET_META[operation.assetCode].decimals
  );

  if (eligibleRows.length === 0 || totalEligible <= 0) {
    throw new Error(
      `No active investors hold positive ${operation.assetCode} capital to snapshot. Approve deposits or credit investor capital first.`
    );
  }

  const batch = writeBatch(db);
  for (const row of eligibleRows) {
    const sharePct = roundAmount((row.eligibleBalance / totalEligible) * 100, 4);
    batch.set(doc(db, 'operation_balance_snapshots', makeId('snp')), {
      operationId: operation.id,
      operationTitle: operation.title,
      operationType: operation.operationType,
      investorId: row.investorId,
      investorName: row.investorName,
      assetCode: operation.assetCode,
      eligibleBalance: row.eligibleBalance,
      totalEligiblePool: totalEligible,
      allocationSharePct: sharePct,
      snapshotAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'operations', operation.id), {
    status: 'active',
    totalEligibleBalance: totalEligible,
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_started',
      'operation',
      operation.id,
      `Started "${operation.title}" and snapshotted ${eligibleRows.length} eligible investors (${totalEligible} ${operation.assetCode} pool).`,
      operation.id
    )
  );

  try {
    await batch.commit();
    return { snapshotCount: eligibleRows.length, totalEligible };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operations/${operation.id}`);
  }
}

export async function saveOperationTradeLegs(
  actor: Profile,
  operation: Operation,
  tradeLegs: OperationTradeLegs
): Promise<void> {
  if (operation.status === 'closed') {
    throw new Error('Cannot modify trade positions on a closed operation.');
  }
  const shouldSyncType =
    operation.operationType === 'local_sale_comex' ||
    operation.operationType === 'local_purchase_comex';
  const syncedOpType: OperationTypeCode = shouldSyncType
    ? tradeLegs.physicalDirection === 'short'
      ? 'local_sale_comex'
      : 'local_purchase_comex'
    : operation.operationType;
  const strategyName = tradeLegs.physicalDirection === 'short' ? 'Premium' : 'Discount';

  const updateData: Record<string, unknown> = {
    tradeLegs,
    grossResultUsd: tradeLegs.beforeCommissionsUsd,
    netResultUsd: roundAmount(tradeLegs.netAfterCommissionsUsd - operation.totalExpensesUsd, 2),
    updatedAt: serverTimestamp(),
  };
  if (shouldSyncType) {
    updateData.operationType = syncedOpType;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'operations', operation.id), updateData);
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_positions_updated',
      'operation',
      operation.id,
      `Updated ${strategyName} positions for "${operation.title}". Physical: $${tradeLegs.physicalResultUsd.toFixed(2)}, Hedge: $${tradeLegs.hedgeResultUsd.toFixed(2)}, Commissions: $${tradeLegs.totalCommissionsUsd.toFixed(2)}.`,
      operation.id
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `operations/${operation.id}`);
  }
}

export async function updateOperationDetails(
  actor: Profile,
  operation: Operation,
  updates: {
    title: string;
    operationType: OperationTypeCode;
    description: string;
    quantityUsed: number;
    valuationPriceUsd: number;
    valuationBasis: string;
    settlementNotes: string;
  }
): Promise<void> {
  if (operation.status === 'closed') {
    throw new Error('Cannot modify details of a closed operation.');
  }
  if (!updates.title.trim()) throw new Error('Operation title is required.');
  if (!Number.isFinite(updates.quantityUsed) || updates.quantityUsed <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }
  if (!Number.isFinite(updates.valuationPriceUsd) || updates.valuationPriceUsd < 0) {
    throw new Error('Valuation price cannot be negative.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'operations', operation.id), {
    title: updates.title.trim().slice(0, 140),
    operationType: updates.operationType,
    description: updates.description.trim().slice(0, 600),
    quantityUsed: roundAmount(updates.quantityUsed, ASSET_META[operation.assetCode].decimals),
    valuationPriceUsd: roundAmount(updates.valuationPriceUsd, 4),
    valuationBasis: updates.valuationBasis.trim().slice(0, 200),
    settlementNotes: updates.settlementNotes.trim().slice(0, 800),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_details_updated',
      'operation',
      operation.id,
      `Updated risk/operation details for "${updates.title.trim()}". Operation kept ${operation.status}.`,
      operation.id
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `operations/${operation.id}`);
  }
}

export async function recordOperationPartialClosing(
  actor: Profile,
  operation: Operation,
  existingClosings: OperationPartialClosing[],
  legs: OperationTradeLegs,
  note: string
): Promise<string> {
  if (operation.status !== 'active' && operation.status !== 'closing') {
    throw new Error('Start and snapshot the operation before recording partial closings.');
  }
  if (legs.physicalQuantityKg <= 0 && legs.brokerLots <= 0) {
    throw new Error('Enter a positive physical quantity (kg) or broker lots for the partial closing.');
  }

  const closingId = makeId('pcl');
  const nextTrancheNumber = existingClosings.length + 1;
  const strategyName = legs.physicalDirection === 'short' ? 'Premium' : 'Discount';

  const priorGross = existingClosings.reduce((s, c) => s + c.beforeCommissionsUsd, 0);
  const priorComm = existingClosings.reduce((s, c) => s + c.totalCommissionsUsd, 0);
  const cumGross = roundAmount(priorGross + legs.beforeCommissionsUsd, 2);
  const cumComm = roundAmount(priorComm + legs.totalCommissionsUsd, 2);
  const cumNet = roundAmount(cumGross - cumComm - operation.totalExpensesUsd, 2);

  const batch = writeBatch(db);
  batch.set(doc(db, 'operation_partial_closings', closingId), {
    operationId: operation.id,
    trancheNumber: nextTrancheNumber,
    physicalDirection: legs.physicalDirection,
    closedQuantityKg: legs.physicalQuantityKg,
    localEntryPriceUsdPerKg: legs.localEntryPriceUsdPerKg,
    localClosingPriceUsdPerKg: legs.localClosingPriceUsdPerKg,
    physicalResultUsd: legs.physicalResultUsd,
    hedgeDirection: legs.hedgeDirection,
    closedBrokerLots: legs.brokerLots,
    closedHedgeOunces: legs.hedgeOunces,
    equivalentKg: legs.equivalentKg,
    brokerEntryPriceUsdPerOz: legs.brokerEntryPriceUsdPerOz,
    brokerClosingPriceUsdPerOz: legs.brokerClosingPriceUsdPerOz,
    hedgeResultUsd: legs.hedgeResultUsd,
    beforeCommissionsUsd: legs.beforeCommissionsUsd,
    localCommissionUsd: legs.localCommissionUsd,
    brokerCommissionUsd: legs.brokerCommissionUsd,
    totalCommissionsUsd: legs.totalCommissionsUsd,
    netAfterCommissionsUsd: legs.netAfterCommissionsUsd,
    note: note.trim().slice(0, 500),
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });

  // Keep operation OPEN in "closing" status until Risk Management executes final close
  batch.update(doc(db, 'operations', operation.id), {
    status: 'closing',
    grossResultUsd: cumGross,
    netResultUsd: cumNet,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_partial_closed',
      'operation',
      operation.id,
      `Partial close #${nextTrancheNumber} (${strategyName}) on "${operation.title}": ${legs.physicalQuantityKg} kg, ${legs.hedgeOunces} oz (${legs.brokerLots} lot). Phys: $${legs.physicalResultUsd.toFixed(2)}, Hedge: $${legs.hedgeResultUsd.toFixed(2)}, Comm: -$${legs.totalCommissionsUsd.toFixed(2)}. Operation remains open.`,
      closingId
    )
  );

  try {
    await batch.commit();
    return closingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operation_partial_closings/${closingId}`);
  }
}

export async function saveOperationJewelryDetails(
  actor: Profile,
  operation: Operation,
  jewelryDetails: OperationJewelryDetails
): Promise<void> {
  if (operation.status === 'closed') {
    throw new Error('Cannot modify jewelry details on a closed operation.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'operations', operation.id), {
    jewelryDetails,
    grossResultUsd: jewelryDetails.grossLaborProfitUsd,
    netResultUsd: roundAmount(jewelryDetails.netJewelryResultUsd - operation.totalExpensesUsd, 2),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_jewelry_updated',
      'operation',
      operation.id,
      `Updated Jewelry details for "${operation.title}": ${jewelryDetails.weightWithdrawnGrams}g ${jewelryDetails.purity} ${jewelryDetails.metalAsset}, labor cost $${jewelryDetails.totalLaborCostUsd.toFixed(2)}, sale labor $${jewelryDetails.totalLaborRevenueUsd.toFixed(2)}, scrap returned ${jewelryDetails.returnedScrapGrams}g.`,
      operation.id
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `operations/${operation.id}`);
  }
}

export async function logJewelryCustodyWithdrawal(
  actor: Profile,
  operation: Operation,
  jewelryDetails: OperationJewelryDetails
): Promise<void> {
  if (operation.jewelryDetails?.custodyWithdrawalLogged) {
    throw new Error('Vault withdrawal for this jewelry operation was already logged.');
  }
  if (jewelryDetails.weightWithdrawnGrams <= 0) {
    throw new Error('Metal weight withdrawn must be greater than zero.');
  }

  const metalQtyInCustodyUnit =
    jewelryDetails.metalAsset === 'XAG'
      ? roundAmount(jewelryDetails.weightWithdrawnGrams / 1000, 4)
      : roundAmount(jewelryDetails.weightWithdrawnGrams, 2);

  const updatedDetails: OperationJewelryDetails = {
    ...jewelryDetails,
    custodyWithdrawalLogged: true,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'fund_asset_ledger', makeId('fl')), {
    assetCode: jewelryDetails.metalAsset,
    amount: metalQtyInCustodyUnit,
    direction: 'decrease',
    movementType: 'settlement_out',
    description: `Jewelry purchase metal withdrawal (${jewelryDetails.weightWithdrawnGrams}g ${jewelryDetails.purity}) — ${operation.title}`,
    reference: operation.id,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });

  if (jewelryDetails.totalLaborCostUsd > 0) {
    batch.set(doc(db, 'fund_asset_ledger', makeId('fl')), {
      assetCode: 'USD',
      amount: roundAmount(jewelryDetails.totalLaborCostUsd, 2),
      direction: 'decrease',
      movementType: 'settlement_out',
      description: `Jewelry labor cash paid ($${jewelryDetails.laborCostPerGramUsd.toFixed(2)}/g × ${jewelryDetails.weightWithdrawnGrams}g) — ${operation.title}`,
      reference: operation.id,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'operations', operation.id), {
    jewelryDetails: updatedDetails,
    grossResultUsd: updatedDetails.grossLaborProfitUsd,
    netResultUsd: roundAmount(updatedDetails.netJewelryResultUsd - operation.totalExpensesUsd, 2),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'jewelry_custody_withdrawn',
      'operation',
      operation.id,
      `Logged custody withdrawal for "${operation.title}": ${jewelryDetails.weightWithdrawnGrams}g ${jewelryDetails.purity} ${jewelryDetails.metalAsset} and $${jewelryDetails.totalLaborCostUsd.toFixed(2)} USD labor cash.`,
      operation.id
    )
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operations/${operation.id}`);
  }
}

export async function logJewelryCustodyReturn(
  actor: Profile,
  operation: Operation,
  jewelryDetails: OperationJewelryDetails
): Promise<void> {
  if (operation.jewelryDetails?.custodyReturnLogged) {
    throw new Error('Bazaar scrap & labor return for this jewelry operation was already logged.');
  }
  if (jewelryDetails.returnedScrapGrams <= 0) {
    throw new Error('Returned scrap weight (grams) must be greater than zero.');
  }

  const metalQtyInCustodyUnit =
    jewelryDetails.metalAsset === 'XAG'
      ? roundAmount(jewelryDetails.returnedScrapGrams / 1000, 4)
      : roundAmount(jewelryDetails.returnedScrapGrams, 2);

  const updatedDetails: OperationJewelryDetails = {
    ...jewelryDetails,
    custodyReturnLogged: true,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'fund_asset_ledger', makeId('fl')), {
    assetCode: jewelryDetails.metalAsset,
    amount: metalQtyInCustodyUnit,
    direction: 'increase',
    movementType: 'settlement_in',
    description: `Jewelry bazaar scrap metal return (${jewelryDetails.returnedScrapGrams}g ${jewelryDetails.purity}, variance ${jewelryDetails.scrapVarianceGrams > 0 ? '+' : ''}${jewelryDetails.scrapVarianceGrams}g) — ${operation.title}`,
    reference: operation.id,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });

  if (jewelryDetails.totalLaborRevenueUsd > 0) {
    batch.set(doc(db, 'fund_asset_ledger', makeId('fl')), {
      assetCode: 'USD',
      amount: roundAmount(jewelryDetails.totalLaborRevenueUsd, 2),
      direction: 'increase',
      movementType: 'settlement_in',
      description: `Jewelry bazaar labor cash received ($${jewelryDetails.saleLaborPerGramUsd.toFixed(2)}/g × ${jewelryDetails.weightWithdrawnGrams}g) — ${operation.title}`,
      reference: operation.id,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'operations', operation.id), {
    jewelryDetails: updatedDetails,
    grossResultUsd: updatedDetails.grossLaborProfitUsd,
    netResultUsd: roundAmount(updatedDetails.netJewelryResultUsd - operation.totalExpensesUsd, 2),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'jewelry_custody_returned',
      'operation',
      operation.id,
      `Logged bazaar return for "${operation.title}": ${jewelryDetails.returnedScrapGrams}g ${jewelryDetails.purity} ${jewelryDetails.metalAsset} scrap and $${jewelryDetails.totalLaborRevenueUsd.toFixed(2)} USD labor cash.`,
      operation.id
    )
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operations/${operation.id}`);
  }
}

export async function closeOperationAndCalculateAllocations(
  actor: Profile,
  operation: Operation,
  snapshots: OperationBalanceSnapshot[],
  grossResultUsd: number,
  settlementNotes: string,
  tradeLegs?: OperationTradeLegs,
  partialClosingOptions?: {
    totalsGrossUsd: number;
    totalsCommissionsUsd: number;
    finalTrancheLegs?: OperationTradeLegs;
    finalTrancheNote?: string;
    nextTrancheNumber?: number;
  },
  jewelryDetails?: OperationJewelryDetails
): Promise<{ netResultUsd: number; profitPerUnitUsd: number; allocationCount: number }> {
  if (operation.status !== 'active' && operation.status !== 'closing') {
    throw new Error('Only active or closing operations can be closed.');
  }
  const opSnapshots = snapshots.filter((s) => s.operationId === operation.id);
  if (opSnapshots.length === 0) {
    throw new Error('No starting balance snapshots found for this operation.');
  }

  let effectiveGross = roundAmount(grossResultUsd, 2);
  let commissions = 0;

  if (jewelryDetails) {
    effectiveGross = jewelryDetails.grossLaborProfitUsd;
    commissions = roundAmount(jewelryDetails.transportationUsd + jewelryDetails.commissionUsd, 2);
  } else if (partialClosingOptions) {
    const finalGross = partialClosingOptions.finalTrancheLegs?.beforeCommissionsUsd ?? 0;
    const finalComm = partialClosingOptions.finalTrancheLegs?.totalCommissionsUsd ?? 0;
    effectiveGross = roundAmount(partialClosingOptions.totalsGrossUsd + finalGross, 2);
    commissions = roundAmount(partialClosingOptions.totalsCommissionsUsd + finalComm, 2);
  } else if (tradeLegs) {
    effectiveGross = tradeLegs.beforeCommissionsUsd;
    commissions = tradeLegs.totalCommissionsUsd;
  }

  const netResultUsd = roundAmount(effectiveGross - commissions - operation.totalExpensesUsd, 2);
  const { totalEligibleBalance, profitPerUnitUsd, rows } = computeProportionalAllocations(
    opSnapshots.map((s) => ({
      investorId: s.investorId,
      investorName: s.investorName,
      eligibleBalance: s.eligibleBalance,
    })),
    netResultUsd
  );

  const batch = writeBatch(db);

  if (
    partialClosingOptions?.finalTrancheLegs &&
    (partialClosingOptions.finalTrancheLegs.physicalQuantityKg > 0 ||
      partialClosingOptions.finalTrancheLegs.brokerLots > 0)
  ) {
    const fLegs = partialClosingOptions.finalTrancheLegs;
    batch.set(doc(db, 'operation_partial_closings', makeId('pcl')), {
      operationId: operation.id,
      trancheNumber: partialClosingOptions.nextTrancheNumber ?? 1,
      physicalDirection: fLegs.physicalDirection,
      closedQuantityKg: fLegs.physicalQuantityKg,
      localEntryPriceUsdPerKg: fLegs.localEntryPriceUsdPerKg,
      localClosingPriceUsdPerKg: fLegs.localClosingPriceUsdPerKg,
      physicalResultUsd: fLegs.physicalResultUsd,
      hedgeDirection: fLegs.hedgeDirection,
      closedBrokerLots: fLegs.brokerLots,
      closedHedgeOunces: fLegs.hedgeOunces,
      equivalentKg: fLegs.equivalentKg,
      brokerEntryPriceUsdPerOz: fLegs.brokerEntryPriceUsdPerOz,
      brokerClosingPriceUsdPerOz: fLegs.brokerClosingPriceUsdPerOz,
      hedgeResultUsd: fLegs.hedgeResultUsd,
      beforeCommissionsUsd: fLegs.beforeCommissionsUsd,
      localCommissionUsd: fLegs.localCommissionUsd,
      brokerCommissionUsd: fLegs.brokerCommissionUsd,
      totalCommissionsUsd: fLegs.totalCommissionsUsd,
      netAfterCommissionsUsd: fLegs.netAfterCommissionsUsd,
      note: (partialClosingOptions.finalTrancheNote || 'Final remaining tranche closed').trim().slice(0, 500),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  for (const row of rows) {
    batch.set(doc(db, 'profit_allocations', makeId('alc')), {
      operationId: operation.id,
      operationTitle: operation.title,
      operationType: operation.operationType,
      assetCode: operation.assetCode,
      investorId: row.investorId,
      investorName: row.investorName,
      eligibleBalance: row.eligibleBalance,
      totalEligibleBalance,
      profitPerUnitUsd,
      netResultUsd,
      allocatedUsd: row.allocatedUsd,
      status: 'calculated',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const updatePayload: Record<string, unknown> = {
    status: 'closed',
    grossResultUsd: effectiveGross,
    netResultUsd,
    totalEligibleBalance,
    settlementNotes: settlementNotes.trim().slice(0, 800),
    closedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (jewelryDetails) {
    updatePayload.jewelryDetails = jewelryDetails;
  } else if (tradeLegs) {
    updatePayload.tradeLegs = tradeLegs;
    if (
      operation.operationType === 'local_sale_comex' ||
      operation.operationType === 'local_purchase_comex'
    ) {
      updatePayload.operationType =
        tradeLegs.physicalDirection === 'short' ? 'local_sale_comex' : 'local_purchase_comex';
    }
  }

  batch.update(doc(db, 'operations', operation.id), updatePayload);

  const strategyName = tradeLegs
    ? tradeLegs.physicalDirection === 'short'
      ? 'Premium'
      : 'Discount'
    : '';
  const closeSummary = jewelryDetails
    ? `Closed Jewelry "${operation.title}" (${jewelryDetails.weightWithdrawnGrams}g ${jewelryDetails.purity} ${jewelryDetails.metalAsset}, returned ${jewelryDetails.returnedScrapGrams}g scrap). Labor profit: $${jewelryDetails.grossLaborProfitUsd.toFixed(2)}, Transport & comm: -$${(jewelryDetails.transportationUsd + jewelryDetails.commissionUsd).toFixed(2)}, Expenses: -$${operation.totalExpensesUsd.toFixed(2)}, Net: $${netResultUsd.toFixed(2)}.`
    : tradeLegs
    ? `Closed ${strategyName} "${operation.title}". Physical: $${tradeLegs.physicalResultUsd.toFixed(2)}, Hedge: $${tradeLegs.hedgeResultUsd.toFixed(2)}, Before comm: $${tradeLegs.beforeCommissionsUsd.toFixed(2)}, Comm: -$${tradeLegs.totalCommissionsUsd.toFixed(2)}, Expenses: -$${operation.totalExpensesUsd.toFixed(2)}, Net: $${netResultUsd.toFixed(2)}.`
    : `Closed "${operation.title}". Gross: $${effectiveGross.toFixed(2)}, Expenses: $${operation.totalExpensesUsd.toFixed(2)}, Net: $${netResultUsd.toFixed(2)}. Calculated ${rows.length} allocations.`;
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'operation_closed',
      'operation',
      operation.id,
      closeSummary,
      operation.id
    )
  );

  try {
    await batch.commit();
    return { netResultUsd, profitPerUnitUsd, allocationCount: rows.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operations/${operation.id}`);
  }
}

export async function approveAndPostOperationProfits(
  actor: Profile,
  operationId: string,
  allocations: ProfitAllocation[]
): Promise<number> {
  const opRef = doc(db, 'operations', operationId);
  const opAllocs = allocations.filter(
    (a) => a.operationId === operationId && a.status === 'calculated'
  );
  const auditId = makeId('aud');

  try {
    return await runTransaction(db, async (tx) => {
      const opSnap = await tx.get(opRef);
      if (!opSnap.exists()) throw new Error('Operation not found.');
      const op = opSnap.data();

      if (op.status !== 'closed') {
        throw new Error('Operation must be closed before posting profits.');
      }
      if (op.profitPosted === true) {
        throw new Error('Profits for this operation have already been posted (duplicate posting blocked).');
      }

      let postedCount = 0;
      for (const alloc of opAllocs) {
        const allocRef = doc(db, 'profit_allocations', alloc.id);
        const allocSnap = await tx.get(allocRef);
        if (!allocSnap.exists() || allocSnap.data().status === 'posted') continue;

        const ledgerId = makeId('led');
        if (Math.abs(alloc.allocatedUsd) > 0) {
          tx.set(doc(db, 'investor_asset_ledger', ledgerId), {
            investorId: alloc.investorId,
            investorName: alloc.investorName,
            assetCode: 'USD',
            amount: roundAmount(Math.abs(alloc.allocatedUsd), 2),
            entryType: 'profit_allocation',
            direction: alloc.allocatedUsd >= 0 ? 'increase' : 'decrease',
            balanceCategory: 'profit',
            description: `${alloc.allocatedUsd >= 0 ? 'Profit' : 'Loss'} allocation — ${alloc.operationTitle} (${alloc.eligibleBalance} / ${alloc.totalEligibleBalance} ${alloc.assetCode})`.slice(0, 400),
            reference: operationId,
            operationId,
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
          });
        }

        tx.update(allocRef, {
          status: 'posted',
          ledgerEntryId: Math.abs(alloc.allocatedUsd) > 0 ? ledgerId : 'zero-allocation',
          postedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        postedCount += 1;
      }

      tx.update(opRef, {
        profitPosted: true,
        postedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditPayload(
          actor,
          'profits_posted',
          'operation',
          operationId,
          `Approved and posted ${postedCount} USD profit/loss allocations for "${op.title}" (Net: $${Number(op.netResultUsd || 0).toFixed(2)}).`,
          operationId
        )
      );

      return postedCount;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already been posted') ||
        error.message.includes('must be closed') ||
        error.message.includes('not found'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `operations/${operationId}`);
  }
}

export async function recordFundCustodyMovement(
  actor: Profile,
  assetCode: AssetCode,
  direction: LedgerDirection,
  movementType: FundMovementType,
  amount: number,
  reference: string,
  description: string
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Custody amount must be greater than zero.');
  }
  const entryId = makeId('fnd');
  const cleanRef = (reference.trim() || `CUST-${Date.now().toString(36).toUpperCase()}`).slice(0, 120);
  const batch = writeBatch(db);
  batch.set(doc(db, 'fund_asset_ledger', entryId), {
    assetCode,
    amount: roundAmount(amount, ASSET_META[assetCode].decimals),
    direction,
    movementType,
    description: (description.trim() || movementType.replaceAll('_', ' ')).slice(0, 400),
    reference: cleanRef,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'fund_custody_recorded',
      'fund_asset_ledger',
      entryId,
      `Recorded independent custody ${direction} of ${amount} ${assetCode} (${movementType.replaceAll('_', ' ')}).`,
      cleanRef
    )
  );
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `fund_asset_ledger/${entryId}`);
  }
}

export async function seedSamplePortfolio(actor: Profile): Promise<boolean> {
  const sentinelRef = doc(db, 'app_meta', 'seed_state');
  const sentinel = await getDoc(sentinelRef);
  if (sentinel.exists() && sentinel.data().seeded === true) {
    return false;
  }

  const batch = writeBatch(db);

  // Investors mirroring the report's exact worked example (Ahmad 30kg, Ali 20kg, Honar 10kg silver)
  const investors = [
    { uid: 'inv-ahmad-01', fullName: 'Ahmad Karim', email: 'ahmad.karim@example.com' },
    { uid: 'inv-ali-02', fullName: 'Ali Hassan', email: 'ali.hassan@example.com' },
    { uid: 'inv-honar-03', fullName: 'Honar Salih', email: 'honar.salih@example.com' },
  ];

  for (const inv of investors) {
    batch.set(doc(db, 'profiles', inv.uid), {
      uid: inv.uid,
      email: inv.email,
      fullName: inv.fullName,
      role: 'investor',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Capital ledger credits (XAG: 30 / 20 / 10 kg; XAU + USD + IQD)
  const capitalEntries: {
    id: string;
    investorId: string;
    investorName: string;
    assetCode: AssetCode;
    amount: number;
    reference: string;
    description: string;
  }[] = [
    {
      id: 'led-seed-ahmad-xag',
      investorId: 'inv-ahmad-01',
      investorName: 'Ahmad Karim',
      assetCode: 'XAG',
      amount: 30,
      reference: 'DEP-2026-001',
      description: 'Initial physical silver capital credit',
    },
    {
      id: 'led-seed-ali-xag',
      investorId: 'inv-ali-02',
      investorName: 'Ali Hassan',
      assetCode: 'XAG',
      amount: 20,
      reference: 'DEP-2026-002',
      description: 'Initial physical silver capital credit',
    },
    {
      id: 'led-seed-honar-xag',
      investorId: 'inv-honar-03',
      investorName: 'Honar Salih',
      assetCode: 'XAG',
      amount: 10,
      reference: 'DEP-2026-003',
      description: 'Initial physical silver capital credit',
    },
    {
      id: 'led-seed-ahmad-xau',
      investorId: 'inv-ahmad-01',
      investorName: 'Ahmad Karim',
      assetCode: 'XAU',
      amount: 1300,
      reference: 'DEP-2026-004',
      description: 'Initial gold capital credit (grams)',
    },
    {
      id: 'led-seed-ali-usd',
      investorId: 'inv-ali-02',
      investorName: 'Ali Hassan',
      assetCode: 'USD',
      amount: 25000,
      reference: 'BANK-2026-005',
      description: 'Wire transfer USD capital deposit',
    },
    {
      id: 'led-seed-honar-iqd',
      investorId: 'inv-honar-03',
      investorName: 'Honar Salih',
      assetCode: 'IQD',
      amount: 15000000,
      reference: 'IQD-2026-006',
      description: 'Local cash capital deposit',
    },
  ];

  for (const e of capitalEntries) {
    batch.set(doc(db, 'investor_asset_ledger', e.id), {
      investorId: e.investorId,
      investorName: e.investorName,
      assetCode: e.assetCode,
      amount: e.amount,
      entryType: 'deposit_credit',
      direction: 'increase',
      balanceCategory: 'capital',
      description: e.description,
      reference: e.reference,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  // Independent Fund Custody ledger (intentionally slightly different on XAG/USD to illustrate reconciliation!)
  const custodyEntries: {
    id: string;
    assetCode: AssetCode;
    amount: number;
    movementType: FundMovementType;
    reference: string;
    description: string;
  }[] = [
    {
      id: 'fnd-seed-xag',
      assetCode: 'XAG',
      amount: 58,
      movementType: 'custody_receipt',
      reference: 'VAULT-XAG-101',
      description: 'Verified physical silver bars in vault (2 kg pending assay verification)',
    },
    {
      id: 'fnd-seed-xau',
      assetCode: 'XAU',
      amount: 1300,
      movementType: 'custody_receipt',
      reference: 'VAULT-XAU-201',
      description: 'Verified physical gold bullion held in custody',
    },
    {
      id: 'fnd-seed-usd',
      assetCode: 'USD',
      amount: 28000,
      movementType: 'custody_receipt',
      reference: 'TREAS-USD-301',
      description: 'Operating treasury USD bank custody balance',
    },
    {
      id: 'fnd-seed-iqd',
      assetCode: 'IQD',
      amount: 15000000,
      movementType: 'custody_receipt',
      reference: 'TREAS-IQD-401',
      description: 'Local safe IQD custody balance',
    },
  ];

  for (const c of custodyEntries) {
    batch.set(doc(db, 'fund_asset_ledger', c.id), {
      assetCode: c.assetCode,
      amount: c.amount,
      direction: 'increase',
      movementType: c.movementType,
      description: c.description,
      reference: c.reference,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  // Closed & posted silver Premium operation matching report example: 60kg pool -> $3,000 net profit ($50/kg)
  const opId = 'op-seed-silver-01';
  batch.set(doc(db, 'operations', opId), {
    title: 'Q4 Silver Premium — Local Sale + COMEX Hedge',
    operationType: 'local_sale_comex',
    description: 'Premium operation: physical local silver sale hedged with COMEX BUY (Long) to capture local market spread.',
    assetCode: 'XAG',
    quantityUsed: 40,
    valuationPriceUsd: 980,
    valuationBasis: 'Spot COMEX + local premium basis',
    status: 'closed',
    totalExpensesUsd: 450,
    grossResultUsd: 3450,
    netResultUsd: 3000,
    totalEligibleBalance: 60,
    profitPosted: true,
    settlementNotes: 'Completed settlement with verified COMEX offset and documented local assay charges.',
    tradeLegs: {
      physicalDirection: 'short',
      physicalQuantityKg: 40,
      localEntryPriceUsdPerKg: 980,
      localClosingPriceUsdPerKg: 900,
      physicalResultUsd: 3200,
      hedgeDirection: 'long',
      brokerLots: 0.2,
      hedgeOunces: 1000,
      equivalentKg: 30,
      brokerEntryPriceUsdPerOz: 30,
      brokerClosingPriceUsdPerOz: 30.25,
      hedgeResultUsd: 250,
      beforeCommissionsUsd: 3450,
      localCommissionUsd: 0,
      brokerCommissionUsd: 0,
      totalCommissionsUsd: 0,
      netAfterCommissionsUsd: 3450,
    },
    createdBy: actor.uid,
    startedAt: serverTimestamp(),
    closedAt: serverTimestamp(),
    postedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'operation_expenses', 'exp-seed-01'), {
    operationId: opId,
    description: 'COMEX brokerage and hedge rollover fees',
    assetCode: 'USD',
    amount: 450,
    usdValuation: 450,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });

  const allocations = [
    { inv: investors[0], bal: 30, share: 50, profit: 1500 },
    { inv: investors[1], bal: 20, share: 33.3333, profit: 1000 },
    { inv: investors[2], bal: 10, share: 16.6667, profit: 500 },
  ];

  for (const a of allocations) {
    batch.set(doc(db, 'operation_balance_snapshots', `snp-seed-${a.inv.uid}`), {
      operationId: opId,
      operationTitle: 'Q4 Silver Premium — Local Sale + COMEX Hedge',
      operationType: 'local_sale_comex',
      investorId: a.inv.uid,
      investorName: a.inv.fullName,
      assetCode: 'XAG',
      eligibleBalance: a.bal,
      totalEligiblePool: 60,
      allocationSharePct: a.share,
      snapshotAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });

    const ledId = `led-seed-prof-${a.inv.uid}`;
    batch.set(doc(db, 'profit_allocations', `alc-seed-${a.inv.uid}`), {
      operationId: opId,
      operationTitle: 'Q4 Silver Premium — Local Sale + COMEX Hedge',
      operationType: 'local_sale_comex',
      assetCode: 'XAG',
      investorId: a.inv.uid,
      investorName: a.inv.fullName,
      eligibleBalance: a.bal,
      totalEligibleBalance: 60,
      profitPerUnitUsd: 50,
      netResultUsd: 3000,
      allocatedUsd: a.profit,
      status: 'posted',
      ledgerEntryId: ledId,
      postedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'investor_asset_ledger', ledId), {
      investorId: a.inv.uid,
      investorName: a.inv.fullName,
      assetCode: 'USD',
      amount: a.profit,
      entryType: 'profit_allocation',
      direction: 'increase',
      balanceCategory: 'profit',
      description: `Profit allocation — Q4 Silver Local Sale + COMEX Hedge (${a.bal} / 60 XAG)`,
      reference: opId,
      operationId: opId,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  // Pending deposit & pending withdrawal for immediate review testing
  batch.set(doc(db, 'deposit_requests', 'dep-seed-pending-01'), {
    investorId: 'inv-honar-03',
    investorName: 'Honar Salih',
    assetCode: 'USD',
    amount: 5000,
    reference: 'BANK-2026-099',
    note: 'Additional cash capital wire awaiting verification',
    status: 'pending',
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'withdrawal_requests', 'wdr-seed-pending-01'), {
    investorId: 'inv-ahmad-01',
    investorName: 'Ahmad Karim',
    withdrawalType: 'profit',
    assetCode: 'USD',
    amount: 500,
    note: 'Quarterly USD profit payout request',
    status: 'pending',
    adminNote: '',
    paymentReference: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(sentinelRef, {
    seeded: true,
    seededBy: actor.uid,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'audit_logs', makeId('aud')),
    buildAuditPayload(
      actor,
      'sample_portfolio_seeded',
      'app_meta',
      'seed_state',
      'Initialized sample DMEX portfolio (3 investors, silver COMEX operation example, custody entries, pending deposit and withdrawal).',
      'SEED-001'
    )
  );

  try {
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_meta/seed_state');
  }
}
