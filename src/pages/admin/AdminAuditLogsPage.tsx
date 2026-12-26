import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { formatDateTime, tsToDate, type AuditLog } from '../../types/dmex';
import { triggerCsvDownload } from '../../lib/accounting';
import { EmptyState, PageHeader, inputClassName, secondaryBtnClass } from '../../components/ui/Primitives';

export function AdminAuditLogsPage({ auditLogs }: { auditLogs: AuditLog[] }) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const uniqueActions = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.action))).sort(),
    [auditLogs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs
      .filter((l) => (actionFilter === 'all' ? true : l.action === actionFilter))
      .filter((l) => {
        if (!q) return true;
        return (
          l.summary.toLowerCase().includes(q) ||
          l.actorEmail.toLowerCase().includes(q) ||
          l.reference.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q)
        );
      });
  }, [auditLogs, actionFilter, search]);

  const handleExport = () => {
    const rows: (string | number)[][] = [
      ['Timestamp', 'Actor Name', 'Actor Email', 'Action', 'Entity Type', 'Entity ID', 'Reference', 'Summary'],
      ...filtered.map((l) => [
        tsToDate(l.createdAt)?.toISOString() || '',
        l.actorName,
        l.actorEmail,
        l.action,
        l.entityType,
        l.entityId,
        l.reference,
        l.summary,
      ]),
    ];
    triggerCsvDownload(`dmex-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit logs"
        description="Immutable chronological record of administrative financial actions across deposits, withdrawals, operations, profit postings, capital adjustments, and fund custody."
        actions={
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className={secondaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search summary, actor, reference..."
            className={inputClassName + ' pl-9'}
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="Filter by action type"
          className={inputClassName + ' sm:w-64'}
        >
          <option value="all">All action types ({auditLogs.length})</option>
          {uniqueActions.map((a) => (
            <option key={a} value={a}>
              {a.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No audit records found"
          description="Administrative actions will be recorded immutably as operations, deposits, withdrawals, and custody entries are processed."
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-[#F8F9FB]">
                  <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-[#0F172A] capitalize whitespace-nowrap">
                    {log.action.replaceAll('_', ' ')}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                    <div>{log.actorName}</div>
                    <div className="text-[11px] text-[#94A3B8]">{log.actorEmail}</div>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-[#64748B] whitespace-nowrap">
                    {log.reference || '—'}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#475569] min-w-[260px]">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
