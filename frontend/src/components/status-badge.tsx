import { Badge, type BadgeProps } from '@/components/ui/badge';
import { humanize } from '@/lib/utils/format';

const VARIANTS: Record<string, BadgeProps['variant']> = {
  PENDING: 'warning',
  REQUESTED: 'warning',
  RESCHEDULED: 'warning',
  PROCESSING: 'info',
  CONFIRMED: 'success',
  COMPLETED: 'success',
  SUCCEEDED: 'success',
  VERIFIED: 'success',
  APPROVED: 'success',
  ACTIVE: 'success',
  LIVE: 'success',
  PREPARING: 'info',
  PAUSED: 'warning',
  CLOSED: 'secondary',
  CANCELLED: 'destructive',
  NO_SHOW: 'destructive',
  REJECTED: 'destructive',
  FAILED: 'destructive',
  SUSPENDED: 'destructive',
  REFUNDED: 'secondary',
  DELETED: 'secondary',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge variant={VARIANTS[status] ?? 'outline'}>{label ?? humanize(status)}</Badge>;
}
