import React, { useMemo, useState } from 'react';
import {
  formatAssetAmount,
  formatDateTime,
  type DepositRequest,
  type DepositStatus,
  type Profile,
} from '../../types/dmex';
import { approveDepositRequest, rejectDepositRequest } from '../../lib/dmexService';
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
  secondaryBtnClass,
} from '../../components/ui/Primitives';

export function AdminDepositsPage({
  actor,
  deposits,
}: {
  actor: Profile;
  deposits: DepositRequest[];
}) {
  const [filter, setFilter] = useState<'all' | DepositStatus>('all');
  const [reviewTarget, setReviewTarget] = useState<{
    req: DepositRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return deposits;
    return deposits.filter((d) => d.status === filter);
  }, [deposits, filter]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (reviewTarget.decision === 'approved') {
        await approveDepositRequest(actor, reviewTarget.req.id, adminNote);
        setFeedback({
          tone: 'success',
          msg: `Approved deposit of ${formatAssetAmount(reviewTarget.req.amount, reviewTarget.req.assetCode)} for ${reviewTarget.req.investorName}. Ownership ledger credited; custody ledger remains independent.`,
        });
      } else {
        await rejectDepositRequest(actor, reviewTarget.req.id, adminNote);
        setFeedback({
          tone: 'success',
          msg: `Rejected deposit request (${reviewTarget.req.reference}) with audit log entry. No capital credited.`,
        });
      }
      setReviewTarget(null);
      setAdminNote('');
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to process deposit request.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deposit requests"
        description="Approving a deposit credits the investor ownership ledger once and logs an audit entry. Physical or bank custody must be independently verified and recorded in Fund Custody."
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
          { value: 'all', label: 'All', count: deposits.length },
          { value: 'pending', label: 'Pending', count: deposits.filter((d) => d.status === 'pending').length },
          { value: 'approved', label: 'Approved', count: deposits.filter((d) => d.status === 'approved').length },
          { value: 'rejected', label: 'Rejected', count: deposits.filter((d) => d.status === 'rejected').length },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No deposit requests match this filter"
          description="Investor deposit requests awaiting approval or review will appear here."
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Investor</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((dep) => (
                <tr key={dep.id} className="hover:bg-[#F8F9FB]">
                  <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                    {formatDateTime(dep.createdAt)}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                    {dep.investorName}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-[#475569] whitespace-nowrap">
                    {dep.reference}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                    {formatAssetAmount(dep.amount, dep.assetCode)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={dep.status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-[#64748B] max-w-xs truncate">
                    {dep.adminNote || dep.note || '—'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {dep.status === 'pending' ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNote('');
                            setReviewTarget({ req: dep, decision: 'approved' });
                          }}
                          className={goldBtnClass + ' !py-1 !px-2.5 !text-xs'}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNote('');
                            setReviewTarget({ req: dep, decision: 'rejected' });
                          }}
                          className={dangerBtnClass + ' !py-1 !px-2.5 !text-xs'}
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Processed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget?.decision === 'approved' ? 'Approve deposit request' : 'Reject deposit request'}
        subtitle={
          reviewTarget
            ? `${reviewTarget.req.investorName} · ${formatAssetAmount(reviewTarget.req.amount, reviewTarget.req.assetCode)} · Ref ${reviewTarget.req.reference}`
            : undefined
        }
      >
        <form onSubmit={handleConfirm} className="space-y-4">
          {reviewTarget?.decision === 'approved' && (
            <InlineBanner
              tone="info"
              message="Approving credits the investor ownership ledger only. Record verified physical or bank custody separately under Fund Custody."
            />
          )}
          <div>
            <label className={labelClassName} htmlFor="dep-admin-note">
              {reviewTarget?.decision === 'approved' ? 'Administrator note (optional)' : 'Rejection reason'}
            </label>
            <textarea
              id="dep-admin-note"
              rows={3}
              required={reviewTarget?.decision === 'rejected'}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder={
                reviewTarget?.decision === 'approved'
                  ? 'Verification note...'
                  : 'Explain why this deposit request is rejected...'
              }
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
              {busy
                ? 'Processing...'
                : reviewTarget?.decision === 'approved'
                ? 'Confirm approval'
                : 'Confirm rejection'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
