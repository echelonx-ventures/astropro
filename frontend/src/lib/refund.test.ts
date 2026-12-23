import { refundIfCancelled } from './refund';

const now = Date.parse('2026-12-23T10:00:00Z');
const appointment = (hours: number, extra = {}) =>
  ({ status: 'CONFIRMED', scheduledAt: new Date(now + hours * 3_600_000).toISOString(), ...extra }) as any;

describe('refundIfCancelled', () => {
  it('follows the deadline of the consultant, 24 hours by default', () => {
    expect(refundIfCancelled(appointment(25), now)).toBe(true);
    expect(refundIfCancelled(appointment(23), now)).toBe(false);
    expect(refundIfCancelled(appointment(25, { consultant: { cancellationPolicyHours: 48 } }), now)).toBe(false);
  });

  it('stays closed after a late move, and says nothing about unpaid appointments', () => {
    expect(refundIfCancelled(appointment(90, { refundWindowClosedAt: '2026-12-22T10:00:00Z' }), now)).toBe(false);
    expect(refundIfCancelled(appointment(90, { status: 'PENDING' }), now)).toBeNull();
  });
});
