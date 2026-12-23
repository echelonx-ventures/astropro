import { BadRequestException, NotFoundException } from '@nestjs/common';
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
