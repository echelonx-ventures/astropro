import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AdminService } from './admin.service';

const decimal = (n: number) => new Prisma.Decimal(n);

describe('AdminService', () => {
  let payout: any;
  let user: any;
  let available: number;
  const db: any = {
    $transaction: jest.fn((work: any) => work(db)),
    consultantPayout: {
      // Behaves like the database: changes the row only when the condition holds.
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (!payout || !where.status.in.includes(payout.status)) return { count: 0 };
        Object.assign(payout, data);
        return { count: 1 };
      }),
      findUnique: jest.fn(async () => payout),
    },
    user: { findUnique: jest.fn(async () => user), update: jest.fn(async ({ data }: any) => ({ ...user, ...data })) },
    refreshToken: { updateMany: jest.fn() },
    oauthAccount: { deleteMany: jest.fn() },
    consultant: { updateMany: jest.fn() },
    appointment: { count: jest.fn() },
    platformSetting: { upsert: jest.fn(async ({ create }: any) => create) },
    auditLog: { create: jest.fn() },
  };
  const notifications = { queueNotification: jest.fn() };
  const earnings: any = {
    getBalances: jest.fn(async () => [{ currency: 'USD', available, inPayout: 0 }]),
    createPayout: jest.fn(),
    toListItem: (p: any) => p,
  };
  const service = new AdminService(
    db,
    {} as any,
    {} as any,
    { invalidate: jest.fn() } as any,
    notifications as any,
    {} as any,
    earnings,
    {} as any,
  );
  const lastAudit = () => db.auditLog.create.mock.calls.at(-1)?.[0].data;

  beforeEach(() => {
    jest.clearAllMocks();
    notifications.queueNotification.mockResolvedValue(undefined);
    db.appointment.count.mockResolvedValue(0);
    available = 0;
    payout = {
      id: 'p1',
      consultantId: 'c1',
      amount: decimal(500),
      currency: 'USD',
      status: 'REQUESTED',
      payoutReference: 'PO-1',
      consultant: { id: 'c1', userId: 'u-c1' },
    };
    user = { id: 'u1', email: 'a@test.com', role: 'USER', status: 'ACTIVE', consultant: null };
  });

  describe('payouts', () => {
    it('goes from requested to processing to completed, and tells the consultant', async () => {
      await service.processPayout('p1', 'admin');
      expect(payout.status).toBe('PROCESSING');
      expect(lastAudit()).toMatchObject({ action: 'PAYOUT_PROCESS', userId: 'admin' });
      await service.completePayout('p1', 'admin');
      expect(payout.status).toBe('COMPLETED');
      expect(notifications.queueNotification.mock.calls[0].slice(0, 2)).toEqual(['u-c1', 'PAYOUT_COMPLETED']);
    });

    it('lets only one of two admins complete it', async () => {
      payout.status = 'PROCESSING';
      const results = await Promise.allSettled([service.completePayout('p1', 'a'), service.completePayout('p1', 'b')]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(db.auditLog.create).toHaveBeenCalledTimes(1);
    });

    it('is not approved when a refund left too little', async () => {
      available = -20;
      await expect(service.processPayout('p1', 'admin')).rejects.toThrow('refund');
      expect(payout.status).toBe('REQUESTED');
    });

    it('cannot skip a step, or be cancelled once completed', async () => {
      await expect(service.completePayout('p1', 'admin')).rejects.toThrow(BadRequestException);
      payout.status = 'COMPLETED';
      await expect(service.cancelPayout('p1', 'late', 'admin')).rejects.toThrow(BadRequestException);
    });

    it('is cancelled with a reason the consultant gets to see', async () => {
      await service.cancelPayout('p1', 'Wrong account', 'admin');
      expect(payout).toMatchObject({ status: 'CANCELLED', failureReason: 'Wrong account' });
      expect(notifications.queueNotification.mock.calls[0][3]).toContain('Wrong account');
    });

    it('is completed even when the message cannot be queued', async () => {
      payout.status = 'PROCESSING';
      notifications.queueNotification.mockRejectedValue(new Error('redis down'));
      await expect(service.completePayout('p1', 'admin')).resolves.toMatchObject({ status: 'COMPLETED' });
    });

    it('reports an unknown payout', async () => {
      payout = null;
      await expect(service.processPayout('x', 'admin')).rejects.toThrow(NotFoundException);
    });

    it('keeps bank details out of the audit trail', async () => {
      earnings.createPayout.mockResolvedValue(payout);
      const bankDetails = { accountName: 'A', accountNumber: '000123456789', bankName: 'B', bankCode: 'TEST01' };
      await service.initiatePayout({ consultantId: 'c1', amount: 500, bankDetails }, 'admin');
      expect(JSON.stringify(lastAudit())).not.toContain('000123456789');
    });
  });

  describe('accounts', () => {
    const admin = { id: 'admin', role: 'ADMIN' };
    const superAdmin = { id: 'super', role: 'SUPER_ADMIN' };

    it('signs a suspended person out everywhere', async () => {
      await service.updateUserStatus('u1', 'SUSPENDED', admin);
      expect(db.refreshToken.updateMany).toHaveBeenCalled();
      expect(db.user.update.mock.calls[0][0].data).toEqual({ status: 'SUSPENDED' });
    });

    it('protects admins, super admins and your own account', async () => {
      user.role = 'ADMIN';
      await expect(service.updateUserStatus('u1', 'SUSPENDED', admin)).rejects.toThrow(ForbiddenException);
      await expect(service.updateUserStatus('u1', 'SUSPENDED', superAdmin)).resolves.toBeDefined();
      user.role = 'SUPER_ADMIN';
      await expect(service.updateUserStatus('u1', 'SUSPENDED', superAdmin)).rejects.toThrow(ForbiddenException);
      user = { ...user, id: 'admin', role: 'USER' };
      await expect(service.updateUserStatus('admin', 'SUSPENDED', admin)).rejects.toThrow(BadRequestException);
    });

    it('does not delete someone with appointments ahead or money owed', async () => {
      db.appointment.count.mockResolvedValueOnce(2);
      await expect(service.deleteUser('u1', superAdmin)).rejects.toThrow('upcoming appointments');
      user.consultant = { id: 'c1' };
      available = 80;
      await expect(service.deleteUser('u1', superAdmin)).rejects.toThrow('Pay out');
      available = 0;
      await service.deleteUser('u1', superAdmin);
      expect(db.user.update.mock.calls[0][0].data).toMatchObject({ status: 'DELETED' });
    });
  });

  it('refuses settings that would break charging', async () => {
    const key = 'payment.platform_fee_percentage';
    await expect(service.upsertSetting({ key, value: 150 }, 'admin')).rejects.toThrow('between');
    await expect(service.upsertSetting({ key, value: '10' }, 'admin')).rejects.toThrow('number');
    await expect(service.upsertSetting({ key, value: 12 }, 'admin')).resolves.toMatchObject({ value: 12 });
  });
});
