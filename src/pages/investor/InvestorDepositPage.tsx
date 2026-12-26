import React, { useState } from 'react';
import {
  ASSET_META,
  formatAssetAmount,
  formatDateTime,
  type AssetCode,
  type DepositRequest,
  type Profile,
} from '../../types/dmex';
import { submitDepositRequest } from '../../lib/dmexService';
import {
  EmptyState,
  InlineBanner,
  PageHeader,
  StatusText,
  goldBtnClass,
  inputClassName,
  labelClassName,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function InvestorDepositPage({
  profile,
  deposits,
  activeAssets,
  onNavigate,
}: {
  profile: Profile;
  deposits: DepositRequest[];
  activeAssets: AssetCode[];
  onNavigate: (path: string) => void;
}) {
  const [assetCode, setAssetCode] = useState<AssetCode>(activeAssets[0] || 'USD');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const myDeposits = deposits.filter((d) => d.investorId === profile.uid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await submitDepositRequest(profile, assetCode, Number(amount), reference, note);
      setAmount('');
      setReference('');
      setNote('');
      setFeedback({
        tone: 'success',
        msg: 'Deposit request submitted in pending status. Capital is credited only after administrator approval.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to submit deposit request.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Deposit request"
        description="Submit a capital deposit request with a transfer or physical delivery reference. Submitting a request does not credit your balance until approved."
        actions={
          <button type="button" onClick={() => onNavigate('/investor')} className={secondaryBtnClass}>
            Back to portfolio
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#0F172A]">New deposit request</h2>

          <div>
            <label className={labelClassName} htmlFor="dep-asset">
              Asset
            </label>
            <select
              id="dep-asset"
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value as AssetCode)}
              className={inputClassName}
            >
              {activeAssets.map((code) => (
                <option key={code} value={code}>
                  {ASSET_META[code].name} ({code} · {ASSET_META[code].unit})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClassName} htmlFor="dep-amount">
              Amount ({ASSET_META[assetCode].unit})
            </label>
            <input
              id="dep-amount"
              type="number"
              step={assetCode === 'IQD' ? '1' : '0.01'}
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className={inputClassName + ' font-mono tabular-nums'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="dep-ref">
              Transaction / bank reference
            </label>
            <input
              id="dep-ref"
              type="text"
              required
              maxLength={120}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g., BANK-001 or VAULT-REC-204"
              className={inputClassName + ' font-mono'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="dep-note">
              Note (optional)
            </label>
            <textarea
              id="dep-note"
              rows={2}
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Additional transfer details..."
              className={inputClassName}
            />
          </div>

          <button type="submit" disabled={busy} className={goldBtnClass + ' w-full'}>
            {busy ? 'Submitting...' : 'Submit deposit request'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Your deposit history</h2>
          {myDeposits.length === 0 ? (
            <EmptyState
              title="No deposit requests submitted"
              description="Submitted requests remain pending until reviewed and approved or rejected by an administrator."
            />
          ) : (
            <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Admin note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {myDeposits.map((dep) => (
                    <tr key={dep.id} className="hover:bg-[#F8F9FB]">
                      <td className="py-3 px-4 text-xs font-mono text-[#475569] whitespace-nowrap">
                        {formatDateTime(dep.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#0F172A] whitespace-nowrap">
                        {dep.reference}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                        {formatAssetAmount(dep.amount, dep.assetCode)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={dep.status} />
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] max-w-xs truncate">
                        {dep.adminNote || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
