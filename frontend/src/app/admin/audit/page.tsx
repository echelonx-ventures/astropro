'use client';

import { AdminList, Person } from '@/components/admin/admin-list';
import { adminApi } from '@/lib/api';
import { formatDateTime, humanize } from '@/lib/utils/format';

export default function AuditLogPage() {
  return (
    <AdminList
      name="audit"
      title="Audit log"
      description="Who did what, newest first."
      searchHint="Search by action, email or record id"
      load={adminApi.listAuditLogs}
      head={['When', 'Who', 'What', 'Record', 'Details']}
      row={(entry) => (
        <>
          <td className="whitespace-nowrap">{formatDateTime(entry.createdAt)}</td>
          <td>
            {entry.user ? <Person user={entry.user} /> : 'System'}
            {entry.ipAddress && <div className="text-muted-foreground">{entry.ipAddress}</div>}
          </td>
          <td>{humanize(entry.action)}</td>
          <td>
            {entry.entityType}
            <div className="break-all text-xs text-muted-foreground">{entry.entityId}</div>
          </td>
          <td>
            {entry.metadata && Object.keys(entry.metadata).length > 0 && (
              <pre className="min-w-64 max-w-md whitespace-pre-wrap break-all text-xs">{JSON.stringify(entry.metadata, null, 1)}</pre>
            )}
          </td>
        </>
      )}
    />
  );
}
