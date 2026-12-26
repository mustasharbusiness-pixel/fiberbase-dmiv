# DMEX Invest Portfolio — Security Specification

## 1. Data Invariants
1. **Strict Role Separation**: Users can only self-register as `role: "investor"` (except the verified bootstrapped admin email). Users cannot modify `role` or `status` on their own profile.
2. **Append-Only Financial Ledgers**: `investor_asset_ledger`, `fund_asset_ledger`, `operation_balance_snapshots`, and `audit_logs` are strictly immutable — updates and deletes are unconditionally denied.
3. **Separate Ownership vs Custody**: `investor_asset_ledger` and `fund_asset_ledger` have independent write permissions and are never automatically mirrored.
4. **Profit Withdrawal Rule**: `withdrawal_requests` with `withdrawalType: "profit"` MUST specify `assetCode: "USD"`.
5. **Terminal State Locking**: Once a `deposit_request` is `approved` or `rejected`, or a `withdrawal_request` is `paid`, `rejected`, or `cancelled`, no further updates are permitted.
6. **Idempotent Profit Posting**: Once an operation reaches `profitPosted: true`, it cannot revert to `false`. Once a `profit_allocation` reaches `status: "posted"`, it cannot revert or be re-posted.
7. **Server Timestamps Only**: All `createdAt` / `updatedAt` fields must equal `request.time`.
8. **Zero Blanket Reads / PII Isolation**: Every `allow list` on investor-owned collections strictly enforces `isAdmin() || resource.data.investorId == request.auth.uid`. Admin-only collections (`fund_asset_ledger`, `operations`, `operation_expenses`, `audit_logs`, `invitations`) reject non-admin reads.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Investor registers `/profiles/{uid}` with `role: "admin"` -> DENIED.
2. Investor updates own `/profiles/{uid}` to flip `role` to `"admin"` -> DENIED.
3. Investor creates `/investor_asset_ledger/{id}` to credit themselves gold -> DENIED.
4. Investor deletes or edits an existing `/investor_asset_ledger/{id}` -> DENIED.
5. Investor reads another investor's `/investor_asset_ledger` via unconstrained list query -> DENIED.
6. Investor creates `/withdrawal_requests/{id}` with `withdrawalType: "profit"` and `assetCode: "XAU"` -> DENIED.
7. Investor creates `/deposit_requests/{id}` directly with `status: "approved"` -> DENIED.
8. Investor approves their own `/deposit_requests/{id}` via update -> DENIED.
9. Unverified email matching bootstrapped admin attempts `/admin` write -> DENIED.
10. Admin attempts to update or delete an immutable `/audit_logs/{id}` entry -> DENIED.
11. Shadow update injecting undeclared field `isVerified: true` into `/deposit_requests/{id}` -> DENIED.
12. Poisoned 1,500-character document ID on `/deposit_requests/{poisonedId}` -> DENIED.
