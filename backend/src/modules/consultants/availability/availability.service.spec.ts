import { AvailabilityService } from './availability.service';
import { zonedTimeToUtc } from './zoned-time';

const clock = (time: string) => new Date(`1970-01-01T${time}:00Z`);

function setup(overrides: Record<string, unknown> = {}, appointments: { scheduledAt: Date; endsAt: Date }[] = []) {
  const prisma = {
    consultant: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'con-1',
        isAvailable: true,
        verificationStatus: 'VERIFIED',
        appointmentDurationMinutes: 60,
        maxDailyAppointments: 8,
        user: { timezone: 'Asia/Kolkata' },
        // Mondays, 09:00 to 11:30 in the consultant's own timezone
        availability: [{ dayOfWeek: 1, startTime: clock('09:00'), endTime: clock('11:30'), isAvailable: true }],
        exceptions: [],
        ...overrides,
      }),
    },
    appointment: { findMany: jest.fn().mockResolvedValue(appointments) },
  };
  return new AvailabilityService(prisma as any);
}

describe('AvailabilityService', () => {
  const from = new Date('2030-01-06T00:00:00Z'); // a Sunday
  const to = new Date('2030-01-12T23:59:59Z');

  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2030-01-01T00:00:00Z')));
  afterEach(() => jest.useRealTimers());

  it('reads weekly hours in the consultant timezone and drops slots that would overrun', async () => {
    const slots = await setup().getAvailableSlots('con-1', from, to);
    expect(slots.map((s) => s.start)).toEqual(['2030-01-07T03:30:00.000Z', '2030-01-07T04:30:00.000Z']);
  });

  it('marks a slot that partly overlaps an appointment as taken', async () => {
    const slots = await setup({}, [
      { scheduledAt: new Date('2030-01-07T04:00:00Z'), endsAt: new Date('2030-01-07T04:30:00Z') },
    ]).getAvailableSlots('con-1', from, to);
    expect(slots.map((s) => s.available)).toEqual([false, true]);
  });

  it('closes the day once the daily limit is reached', async () => {
    const slots = await setup({ maxDailyAppointments: 1 }, [
      { scheduledAt: new Date('2030-01-07T03:30:00Z'), endsAt: new Date('2030-01-07T04:30:00Z') },
    ]).getAvailableSlots('con-1', from, to);
    expect(slots.some((s) => s.available)).toBe(false);
  });

  it('offers nothing on a day off, or for an unverified consultant', async () => {
    const dayOff = setup({ exceptions: [{ date: new Date('2030-01-07'), isAvailable: false }] });
    await expect(dayOff.getAvailableSlots('con-1', from, to)).resolves.toEqual([]);
    const pending = setup({ verificationStatus: 'PENDING' });
    await expect(pending.getAvailableSlots('con-1', from, to)).resolves.toEqual([]);
  });

  it('only accepts the exact start of an open slot', async () => {
    const service = setup();
    await expect(service.assertSlotOpen('con-1', new Date('2030-01-07T03:30:00Z'))).resolves.toBeUndefined();
    await expect(service.assertSlotOpen('con-1', new Date('2030-01-07T03:45:00Z'))).rejects.toThrow('not available');
    await expect(service.assertSlotOpen('con-1', new Date('2029-12-31T03:30:00Z'))).rejects.toThrow('future');
  });

  it('follows daylight saving changes', () => {
    expect(zonedTimeToUtc('2030-03-09', 540, 'America/New_York').toISOString()).toBe('2030-03-09T14:00:00.000Z');
    expect(zonedTimeToUtc('2030-03-10', 540, 'America/New_York').toISOString()).toBe('2030-03-10T13:00:00.000Z');
  });
});
