import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppointmentsService } from './appointments.service';

const HOUR = 3_600_000;

describe('AppointmentsService, after booking', () => {
  let row: any;
  const db: any = {
    $transaction: jest.fn((work: any) => work(db)),
    $queryRaw: jest.fn(),
    appointment: {
      findFirst: jest.fn(async () => row && { ...row, payments: [], reviews: [] }),
      findUniqueOrThrow: jest.fn(async () => ({ ...row })),
      update: jest.fn(async ({ data }: any) => Object.assign(row, data)),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (where.status !== row.status) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
      findMany: jest.fn(),
    },
    consultant: { update: jest.fn() },
  };
  const queue = { addNotification: jest.fn(), cancelAppointmentReminders: jest.fn(), rescheduleAppointmentReminders: jest.fn() };
  const payments = { markForRefund: jest.fn(), sendMarkedRefunds: jest.fn().mockResolvedValue('REFUNDED') };
  const meetings = { createJoinUrl: jest.fn().mockResolvedValue('https://video.test/room?t=1') };
  const service = new AppointmentsService(
    db,
    { assertSlotOpen: jest.fn() } as any,
    {} as any,
    queue as any,
    { getNumber: async () => 24 } as any,
    payments as any,
    meetings as any,
    {} as any,
  );
  const startsIn = (hours: number) => {
    row.scheduledAt = new Date(Date.now() + hours * HOUR);
    row.endsAt = new Date(row.scheduledAt.getTime() + HOUR / 2);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    row = {
      id: 'a1',
      userId: 'customer',
      consultantId: 'c1',
      bookingReference: 'APT-1',
      status: 'CONFIRMED',
      meetingUrl: 'https://video.test/room',
      consultant: { userId: 'expert', cancellationPolicyHours: 24, user: { firstName: 'Ann' } },
      user: { firstName: 'Bo' },
    };
    startsIn(-1);
  });

  it('lists the next appointment first when looking ahead, and the latest first otherwise', async () => {
    db.appointment.findMany.mockResolvedValue([]);
    db.appointment.count = jest.fn().mockResolvedValue(0);
    await service.findAll('customer', { page: 1, limit: 5, fromDate: new Date().toISOString() });
    await service.findAll('customer', { page: 1, limit: 5 });
    const orders = db.appointment.findMany.mock.calls.map(([args]: any) => args.orderBy.scheduledAt);
    expect(orders).toEqual(['asc', 'desc']);
  });

  it('counts a completed consultation once', async () => {
    await service.finish('a1', 'expert', 'COMPLETED');
    expect(row).toMatchObject({ status: 'COMPLETED', completedAt: expect.any(Date) });
    await expect(service.finish('a1', 'expert', 'COMPLETED')).rejects.toThrow(BadRequestException);
    expect(db.consultant.update).toHaveBeenCalledTimes(1);
  });

  it('does not count a no-show as a consultation', async () => {
    await service.finish('a1', 'expert', 'NO_SHOW');
    expect(row.status).toBe('NO_SHOW');
    expect(db.consultant.update).not.toHaveBeenCalled();
  });

  it('cannot be closed before it starts, or when it was never paid', async () => {
    startsIn(1);
    await expect(service.finish('a1', 'expert', 'COMPLETED')).rejects.toThrow('not started');
    startsIn(-1);
    row.status = 'PENDING';
    await expect(service.finish('a1', 'expert', 'COMPLETED')).rejects.toThrow('confirmed');
  });

  it('always refunds when the consultant cancels, even at the last minute', async () => {
    startsIn(0.5);
    await service.cancelByConsultant('a1', 'expert', 'Ill');
    expect(payments.markForRefund).toHaveBeenCalled();
    expect(queue.addNotification.mock.calls[0][0]).toMatchObject({ userId: 'customer' });
  });

  it('refunds a customer only inside the free window', async () => {
    startsIn(2);
    await service.cancel('a1', 'customer', 'Changed plans', true);
    expect(payments.markForRefund).not.toHaveBeenCalled();
    row.status = 'CONFIRMED';
    startsIn(48);
    await service.cancel('a1', 'customer', 'Changed plans', true);
    expect(payments.markForRefund).toHaveBeenCalled();
  });

  it('does not bring a refund back by moving the appointment', async () => {
    startsIn(2);
    await service.reschedule('a1', 'customer', new Date(Date.now() + 90 * HOUR));
    await service.reschedule('a1', 'customer', new Date(Date.now() + 200 * HOUR));
    await service.cancel('a1', 'customer', 'Changed plans', true);
    expect(payments.markForRefund).not.toHaveBeenCalled();
  });

  it('keeps the refund after a move in time, of an unpaid appointment, or when the consultant cancels', async () => {
    startsIn(48);
    await service.reschedule('a1', 'customer', new Date(Date.now() + 90 * HOUR));
    await service.cancel('a1', 'customer', 'Changed plans', true);
    expect(payments.markForRefund).toHaveBeenCalledTimes(1);

    row.status = 'PENDING';
    startsIn(2);
    await service.reschedule('a1', 'customer', new Date(Date.now() + 90 * HOUR));
    expect(row.refundWindowClosedAt).toBeUndefined();

    row.status = 'CONFIRMED';
    startsIn(2);
    await service.reschedule('a1', 'customer', new Date(Date.now() + 90 * HOUR));
    await service.cancelByConsultant('a1', 'expert', 'Ill');
    expect(payments.markForRefund).toHaveBeenCalledTimes(2);
  });

  it('does not let a customer cancel or move it after the start', async () => {
    await expect(service.cancel('a1', 'customer', 'x', true)).rejects.toThrow('already started');
    await expect(service.reschedule('a1', 'customer', new Date(Date.now() + 90 * HOUR))).rejects.toThrow('already started');
  });

  it('opens the video room around the appointment, with the right role', async () => {
    startsIn(1);
    await expect(service.getJoinLink('a1', 'expert')).rejects.toThrow('opens');
    startsIn(0.1);
    await expect(service.getJoinLink('a1', 'expert')).resolves.toMatchObject({ isHost: true });
    await expect(service.getJoinLink('a1', 'customer')).resolves.toMatchObject({ isHost: false });
    startsIn(-3);
    await expect(service.getJoinLink('a1', 'expert')).rejects.toThrow('closed');
  });

  it('hides appointments of others', async () => {
    row = null;
    await expect(service.finish('a1', 'stranger', 'COMPLETED')).rejects.toThrow(NotFoundException);
  });
});

describe('AppointmentsService, unpaid bookings', () => {
  const SLOT = new Date(Date.now() + 48 * HOUR);

  function setup({ verified = true, requireVerified = true, held = 0, fee = 50, questions = [] as string[] } = {}) {
    const db: any = {
      $transaction: jest.fn((work: any) => work(db)),
      $queryRaw: jest.fn(),
      consultant: {
        findUnique: async () => ({
          id: 'c1', userId: 'expert', verificationStatus: 'VERIFIED', isAvailable: true, appointmentDurationMinutes: 30,
          consultationFee: new Prisma.Decimal(fee), currency: 'USD', user: { timezone: 'UTC', status: 'ACTIVE' },
        }),
      },
      user: { findUnique: async () => ({ timezone: 'UTC', emailVerifiedAt: verified ? new Date() : null }) },
      appointment: {
        count: jest.fn().mockResolvedValue(held),
        create: jest.fn(async ({ data }: any) => ({ id: 'a1', createdAt: new Date(), ...data })),
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const queue = { addNotification: jest.fn(), scheduleAppointmentReminders: jest.fn(), cancelAppointmentReminders: jest.fn() };
    const service = new AppointmentsService(
      db,
      { assertSlotOpen: jest.fn() } as any,
      { generateBookingReference: () => 'APT-1', generateMeetingUrl: async () => 'https://video.test' } as any,
      queue as any,
      {
        getNumber: async (_: string, fallback: number) => fallback,
        requireField: () => ({ questions }),
        requireCountry: () => undefined,
        requireCurrency: () => undefined,
        getBoolean: async (key: string, fallback: boolean) => (key === 'feature.require_verified_email' ? requireVerified : fallback),
      } as any,
      { paymentDeadline: async (from: Date) => new Date(from.getTime() + HOUR / 2) } as any,
      {} as any,
      { run: (_: string, work: () => unknown) => work() } as any,
    );
    db.platform = { appointment: { findMany: jest.fn().mockResolvedValue([{ tenantId: 't1' }]) } };
    return { db, queue, service, book: (more: object = {}) => service.create('customer', { consultantId: 'c1', scheduledAt: SLOT, ...more }) };
  }

  it('needs a confirmed email address, unless that is switched off', async () => {
    const refused = setup({ verified: false });
    await expect(refused.book()).rejects.toThrow(ForbiddenException);
    expect(refused.db.appointment.create).not.toHaveBeenCalled();
    await expect(setup({ verified: false, requireVerified: false }).book()).resolves.toBeDefined();
  });

  it('asks what the field needs to know, and keeps it with the question', async () => {
    const { db, book } = setup({ questions: ['Born when?', 'Born where?'] });
    await expect(book({ answers: ['1990', '  '] })).rejects.toThrow('Please answer this: Born where?');
    await expect(book()).rejects.toThrow('Born when?');
    expect(db.appointment.create).not.toHaveBeenCalled();
    await book({ answers: ['1990', 'Pune'], notes: 'Thanks' });
    expect(db.appointment.create.mock.calls[0][0].data.notes).toBe('Born when?\n1990\n\nBorn where?\nPune\n\nThanks');
  });

  it('limits the bookings that cost nothing to make', async () => {
    await expect(setup({ held: 2 }).book()).resolves.toBeDefined();
    const full = setup({ held: 3 });
    await expect(full.book()).rejects.toThrow('already have 3');
    expect(full.db.appointment.create).not.toHaveBeenCalled();
  });

  it('says until when to pay, and only when there is something to pay', async () => {
    expect((await setup().book()).paymentDueAt).toBeInstanceOf(Date);
    expect((await setup({ fee: 0 }).book()).paymentDueAt).toBeNull();
  });

  it('releases overdue bookings, but not while money may be on its way', async () => {
    const { db, queue, service } = setup();
    db.appointment.findMany.mockResolvedValue([
      { id: 'a1', userId: 'customer', bookingReference: 'APT-1' },
      { id: 'a2', userId: 'customer', bookingReference: 'APT-2' },
    ]);
    // a2 was paid for, or released by another server, in the meantime.
    db.appointment.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

    await service.releaseUnpaidAppointments();

    const { where } = db.appointment.findMany.mock.calls[0][0];
    expect(where.status.in).toEqual(['PENDING', 'RESCHEDULED']);
    expect(Date.now() - where.createdAt.lt.getTime()).toBeGreaterThanOrEqual(HOUR / 2);
    expect(where.payments.none.OR[0].status.in).toEqual(['PROCESSING', 'SUCCEEDED']);
    // Checked again at the moment of writing.
    expect(db.appointment.updateMany.mock.calls[0][0].where).toEqual({ AND: [{ id: 'a1' }, where] });
    expect(queue.cancelAppointmentReminders.mock.calls).toEqual([['a1']]);
    expect(queue.addNotification).toHaveBeenCalledTimes(1);
  });
});
