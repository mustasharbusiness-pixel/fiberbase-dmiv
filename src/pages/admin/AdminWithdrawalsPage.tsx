import React, { useMemo, useState } from 'react';
import {
  formatAssetAmount,
  formatDateTime,
  type Profile,
  type WithdrawalRequest,
  type WithdrawalStatus,
} from '../../types/dmex';
import { confirmWithdrawalPayment, reviewWithdrawalRequest } from '../../lib/dmexService';
import {
  EmptyState,
  InlineBanner,
  Modal,
  PageHeader,
  SegmentedFilter,
  StatusText,
  dangerBtnClass,
  goldBtnClass,
  inputClassName,
  labelClassName,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminWithdrawalsPage({
  actor,
  withdrawals,
}: {
  actor: Profile;
  withdrawals: WithdrawalRequest[];
}) {
  const [filter, setFilter] = useState<'all' | WithdrawalStatus>('all');
  const [reviewTarget, setReviewTarget] = useState<{
    req: WithdrawalRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [payTarget, setPayTarget] = useState<WithdrawalRequest | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return withdrawals;
    return withdrawals.filter((w) => w.status === filter);
  }, [withdrawals, filter]);

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await reviewWithdrawalRequest(actor, reviewTarget.req.id, reviewTarget.decision, adminNote);
      setFeedback({
        tone: 'success',
        msg:
          reviewTarget.decision === 'approved'
            ? 'Withdrawal approved. Reserved balance remains locked until payment is confirmed.'
            : 'Withdrawal rejected and reserved balance released back to available balance.',
      });
      setReviewTarget(null);
      setAdminNote('');
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to review withdrawal.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !paymentConfirmed) return;
    setBusy(true);
    setFeedback(null);
    try {
      await confirmWithdrawalPayment(actor, payTarget.id, paymentRef, adminNote);
      setFeedback({
        tone: 'success',
        msg: `Payment confirmed for ${payTarget.investorName}. Single debit of ${formatAssetAmount(payTarget.amount, payTarget.assetCode)} recorded in the ownership ledger.`,
      });
      setPayTarget(null);
      setPaymentRef('');
      setAdminNote('');
      setPaymentConfirmed(false);
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to confirm payment.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawal requests"
        description="Pending and approved withdrawals reserve balance to prevent double spending. Rejecting releases the reservation; confirming payment records a single ledger debit."
      />

      {feedback && (
        <InlineBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <SegmentedFilter
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All', count: withdrawals.length },
          { value: 'pending', label: 'Pending', count: withdrawals.filter((w) => w.status === 'pending').length },
          { value: 'approved', label: 'Approved', count: withdrawals.filter((w) => w.status === 'approved').length },
          { value: 'paid', label: 'Paid', count: withdrawals.filter((w) => w.status === 'paid').length },
          { value: 'rejected', label: 'Rejected', count: withdrawals.filter((w) => w.status === 'rejected').length },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No withdrawal requests in this status"
          description="Capital and USD profit withdrawal requests submitted by investors appear here for review."
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Investor</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Reference / Note</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((req) => (
                <tr key={req.id} className="hover:bg-[#F8F9FB]">
                  <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                    {formatDateTime(req.createdAt)}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                    {req.investorName}
                  </td>
                  <td className="py-3 px-4 text-xs capitalize text-[#475569]">
                    {req.withdrawalType}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(req.amount, req.assetCode)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={req.status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-[#64748B] max-w-xs truncate">
                    {req.paymentReference || req.adminNote || req.note || '—'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {req.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminNote('');
                              setReviewTarget({ req, decision: 'approved' });
                            }}
                            className={goldBtnClass + ' !py-1 !px-2.5 !text-xs'}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminNote('');
                              setReviewTarget({ req, decision: 'rejected' });
                            }}
                            className={dangerBtnClass + ' !py-1 !px-2.5 !text-xs'}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {req.status === 'approved' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentRef('');
                              setAdminNote('');
                              setPaymentConfirmed(false);
                              setPayTarget(req);
                            }}
                            className={primaryBtnClass + ' !py-1 !px-2.5 !text-xs'}
                          >
                            Confirm payment
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminNote('');
                              setReviewTarget({ req, decision: 'rejected' });
                            }}
                            className={dangerBtnClass + ' !py-1 !px-2.5 !text-xs'}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {req.status !== 'pending' && req.status !== 'approved' && (
                        <span className="text-xs text-[#94A3B8]">Final</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Approve / Reject Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget?.decision === 'approved' ? 'Approve withdrawal' : 'Reject withdrawal'}
        subtitle={
          reviewTarget
            ? `${reviewTarget.req.investorName} · ${formatAssetAmount(reviewTarget.req.amount, reviewTarget.req.assetCode)} (${reviewTarget.req.withdrawalType})`
            : undefined
        }
      >
        <form onSubmit={handleReview} className="space-y-4">
          <InlineBanner
            tone="info"
            message={
              reviewTarget?.decision === 'approved'
                ? 'Approving keeps the balance reserved until you separately confirm actual payment.'
                : 'Rejecting releases the reserved balance back to the investor immediately with no ledger debit.'
            }
          />
          <div>
            <label className={labelClassName} htmlFor="w-admin-note">
              {reviewTarget?.decision === 'approved' ? 'Approval note (optional)' : 'Rejection reason'}
            </label>
            <textarea
              id="w-admin-note"
              rows={3}
              required={reviewTarget?.decision === 'rejected'}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setReviewTarget(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={reviewTarget?.decision === 'approved' ? goldBtnClass : dangerBtnClass}
            >
              {busy ? 'Processing...' : 'Confirm'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Confirm actual withdrawal payment"
        subtitle={
          payTarget
            ? `${payTarget.investorName} · ${formatAssetAmount(payTarget.amount, payTarget.assetCode)} (${payTarget.withdrawalType})`
            : undefined
        }
      >
        <form onSubmit={handleConfirmPayment} className="space-y-4">
          <InlineBanner
            tone="info"
            message="Only confirm after the physical metal delivery or bank transfer has genuinely been paid. This posts a single irreversible debit to the investor ledger."
          />

          <div>
            <label className={labelClassName} htmlFor="pay-ref">
              Payment / wire / handover reference
            </label>
            <input
              id="pay-ref"
              required
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="e.g., WIRE-OUT-2026-044"
              className={inputClassName + ' font-mono'}
            />
          </div>

          <div>
            <label className={labelClassName} htmlFor="pay-note">
              Settlement note (optional)
            </label>
            <textarea
              id="pay-note"
              rows={2}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              className={inputClassName}
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#0F172A] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={paymentConfirmed}
              onChange={(e) => setPaymentConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-[#CBD5E1]"
            />
            <span>
              I confirm that this withdrawal has actually been paid to the investor and should now
              debit their ownership ledger once.
            </span>
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setPayTarget(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !paymentConfirmed}
              className={primaryBtnClass}
            >
              {busy ? 'Recording debit...' : 'Record payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
