import { useEffect, useState } from 'react';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import type {
  AssetRecord,
  AuditLog,
  DepositRequest,
  FundLedgerEntry,
  Invitation,
  InvestorLedgerEntry,
  Operation,
  OperationBalanceSnapshot,
  OperationExpense,
  OperationPartialClosing,
  Profile,
  ProfitAllocation,
  WithdrawalRequest,
} from '../types/dmex';

export interface DmexDataState {
  loading: boolean;
  assets: AssetRecord[];
  profiles: Profile[];
  invitations: Invitation[];
  investorLedger: InvestorLedgerEntry[];
  fundLedger: FundLedgerEntry[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  operations: Operation[];
  expenses: OperationExpense[];
  partialClosings: OperationPartialClosing[];
  snapshots: OperationBalanceSnapshot[];
  allocations: ProfitAllocation[];
  auditLogs: AuditLog[];
  isSeeded: boolean;
}

const EMPTY_STATE: DmexDataState = {
  loading: true,
  assets: [],
  profiles: [],
  invitations: [],
  investorLedger: [],
  fundLedger: [],
  deposits: [],
  withdrawals: [],
  operations: [],
  expenses: [],
  partialClosings: [],
  snapshots: [],
  allocations: [],
  auditLogs: [],
  isSeeded: false,
};

function mapDocs<T>(docs: { id: string; data: () => Record<string, unknown> }[]): T[] {
  return docs.map((d) => ({ id: d.id, ...d.data() }) as T);
}

export function useDmexData(profile: Profile | null, authReady: boolean): DmexDataState {
  const [state, setState] = useState<DmexDataState>(EMPTY_STATE);
  const uid = profile?.uid;
  const role = profile?.role;

  useEffect(() => {
    if (!authReady || !uid || !role) {
      setState(EMPTY_STATE);
      return;
    }

    const unsubs: (() => void)[] = [];
    const loadedFlags = new Set<string>();
    const expectedKeys =
      role === 'admin'
        ? [
            'assets',
            'profiles',
            'invitations',
            'investor_asset_ledger',
            'fund_asset_ledger',
            'deposit_requests',
            'withdrawal_requests',
            'operations',
            'operation_expenses',
            'operation_partial_closings',
            'operation_balance_snapshots',
            'profit_allocations',
            'audit_logs',
          ]
        : [
            'assets',
            'investor_asset_ledger',
            'deposit_requests',
            'withdrawal_requests',
            'operation_balance_snapshots',
            'profit_allocations',
          ];

    const markLoaded = (key: string) => {
      loadedFlags.add(key);
      if (loadedFlags.size >= expectedKeys.length) {
        setState((prev) => ({ ...prev, loading: false }));
      }
    };

    // Assets (readable by all signed-in users)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'assets'), limit(20)),
        (snap) => {
          setState((prev) => ({ ...prev, assets: mapDocs<AssetRecord>(snap.docs) }));
          markLoaded('assets');
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'assets')
      )
    );

    if (role === 'admin') {
      // Check one-time seed sentinel
      getDoc(doc(db, 'app_meta', 'seed_state'))
        .then((s) => {
          setState((prev) => ({ ...prev, isSeeded: s.exists() && s.data().seeded === true }));
        })
        .catch(() => {
          // Sentinel absent
        });

      const listenAdmin = <T,>(
        colName: string,
        stateKey: keyof DmexDataState,
        maxRows: number,
        orderField?: string
      ) => {
        const q = orderField
          ? query(collection(db, colName), orderBy(orderField, 'desc'), limit(maxRows))
          : query(collection(db, colName), limit(maxRows));
        unsubs.push(
          onSnapshot(
            q,
            (snap) => {
              setState((prev) => ({
                ...prev,
                [stateKey]: mapDocs<T>(snap.docs),
                ...(colName === 'app_meta' ? {} : {}),
              }));
              markLoaded(colName);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, colName)
          )
        );
      };

      listenAdmin<Profile>('profiles', 'profiles', 200, 'createdAt');
      listenAdmin<Invitation>('invitations', 'invitations', 100, 'createdAt');
      listenAdmin<InvestorLedgerEntry>('investor_asset_ledger', 'investorLedger', 500, 'createdAt');
      listenAdmin<FundLedgerEntry>('fund_asset_ledger', 'fundLedger', 500, 'createdAt');
      listenAdmin<DepositRequest>('deposit_requests', 'deposits', 200, 'createdAt');
      listenAdmin<WithdrawalRequest>('withdrawal_requests', 'withdrawals', 200, 'createdAt');
      listenAdmin<Operation>('operations', 'operations', 150, 'createdAt');
      listenAdmin<OperationExpense>('operation_expenses', 'expenses', 400, 'createdAt');
      listenAdmin<OperationPartialClosing>(
        'operation_partial_closings',
        'partialClosings',
        500,
        'createdAt'
      );
      listenAdmin<OperationBalanceSnapshot>(
        'operation_balance_snapshots',
        'snapshots',
        500,
        'createdAt'
      );
      listenAdmin<ProfitAllocation>('profit_allocations', 'allocations', 500, 'createdAt');
      listenAdmin<AuditLog>('audit_logs', 'auditLogs', 300, 'createdAt');
      unsubs.push(
        onSnapshot(
          doc(db, 'app_meta', 'seed_state'),
          (snap) => {
            setState((prev) => ({ ...prev, isSeeded: snap.exists() && snap.data().seeded === true }));
          },
          () => {
            // Optional metadata
          }
        )
      );
    } else {
      // Strictly investor-scoped queries
      const listenInvestor = <T,>(
        colName: string,
        stateKey: keyof DmexDataState,
        maxRows: number
      ) => {
        const q = query(
          collection(db, colName),
          where('investorId', '==', uid),
          limit(maxRows)
        );
        unsubs.push(
          onSnapshot(
            q,
            (snap) => {
              const items = mapDocs<T>(snap.docs);
              items.sort((a: unknown, b: unknown) => {
                const ta = (a as { createdAt?: { toMillis?: () => number } })?.createdAt?.toMillis?.() || 0;
                const tb = (b as { createdAt?: { toMillis?: () => number } })?.createdAt?.toMillis?.() || 0;
                return tb - ta;
              });
              setState((prev) => ({ ...prev, [stateKey]: items }));
              markLoaded(colName);
            },
            (error) => handleFirestoreError(error, OperationType.LIST, colName)
          )
        );
      };

      listenInvestor<InvestorLedgerEntry>('investor_asset_ledger', 'investorLedger', 300);
      listenInvestor<DepositRequest>('deposit_requests', 'deposits', 100);
      listenInvestor<WithdrawalRequest>('withdrawal_requests', 'withdrawals', 100);
      listenInvestor<OperationBalanceSnapshot>('operation_balance_snapshots', 'snapshots', 150);
      listenInvestor<ProfitAllocation>('profit_allocations', 'allocations', 150);
    }

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, uid, role]);

  return state;
}
