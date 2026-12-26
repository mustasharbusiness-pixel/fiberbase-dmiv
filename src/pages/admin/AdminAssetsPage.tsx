import React, { useState } from 'react';
import { formatDateTime, type AssetRecord, type Profile } from '../../types/dmex';
import { toggleAssetActive } from '../../lib/dmexService';
import { InlineBanner, PageHeader, StatusText, secondaryBtnClass } from '../../components/ui/Primitives';

export function AdminAssetsPage({
  actor,
  assets,
}: {
  actor: Profile;
  assets: AssetRecord[];
}) {
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; msg: string } | null>(null);

  const handleToggle = async (asset: AssetRecord) => {
    setBusyCode(asset.code);
    setFeedback(null);
    try {
      await toggleAssetActive(actor, asset.code, !asset.isActive);
      setFeedback({
        tone: 'success',
        msg: `${asset.name} (${asset.code}) is now ${!asset.isActive ? 'active' : 'inactive'} in selection workflows.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Unable to update asset status.',
      });
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset registry"
        description="Supported precious-metal and cash assets with defined physical accounting units. Investment profits and losses are always settled in USD."
      />

      {feedback && (
        <InlineBanner
          tone={feedback.tone}
          message={feedback.msg}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
              <th className="py-3 px-4">Asset</th>
              <th className="py-3 px-4">Code</th>
              <th className="py-3 px-4">Unit</th>
              <th className="py-3 px-4">Accounting purpose</th>
              <th className="py-3 px-4">Decimals</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Updated</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {assets.map((asset) => (
              <tr key={asset.code}>
                <td className="py-3.5 px-4 font-medium text-[#0F172A]">{asset.name}</td>
                <td className="py-3.5 px-4 font-mono text-xs text-[#475569]">{asset.code}</td>
                <td className="py-3.5 px-4 text-[#475569]">{asset.unit}</td>
                <td className="py-3.5 px-4 text-xs text-[#475569]">{asset.purpose}</td>
                <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#64748B]">
                  {asset.decimals}
                </td>
                <td className="py-3.5 px-4">
                  <StatusText status={asset.isActive ? 'active' : 'inactive'} />
                </td>
                <td className="py-3.5 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                  {formatDateTime(asset.updatedAt)}
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    disabled={busyCode === asset.code}
                    onClick={() => handleToggle(asset)}
                    className={secondaryBtnClass + ' !py-1.5 !px-3 !text-xs'}
                  >
                    {asset.isActive ? 'Set inactive' : 'Set active'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
