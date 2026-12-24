import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EarningsService } from './earnings.service';

const money = (n: number) => new Prisma.Decimal(n);
const bankDetails = { accountName: 'Ann Lee', accountNumber: '000123456789', bankName: 'Test Bank', bankCode: 'TEST0001' };

describe('EarningsService', () => {
  let earned: any[];
  let payouts: any[];
  let created: any;
  const db: any = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn((work: any) => work(db)),
    consultant: { findUnique: jest.fn() },
    payment: { groupBy: jest.fn(async ({ where }: any) => (where.appointment.status.in ? earned : [])) },
    consultantPayout: {
      groupBy: jest.fn(async () => payouts),
      create: jest.fn(async ({ data }: any) => (created = data)),
    },
  };
  const crypto: any = {
    encryptObject: (o: object) => ({ iv: 'i', tag: 't', ciphertext: Buffer.from(JSON.stringify(o)).toString('base64') }),
    decryptObject: (e: any) => JSON.parse(Buffer.from(e.ciphertext, 'base64').toString()),
  };
  const service = new EarningsService(db, crypto, { currency: (code: string) => ({ code, payoutMinimum: ({ USD: 50, JPY: 1000 } as Record<string, number>)[code] }) } as any);

  beforeEach(() => {
    earned = [{ currency: 'USD', _sum: { consultantEarning: money(300) } }];
    payouts = [];
    db.consultant.findUnique.mockResolvedValue({ currency: 'USD' });
  });

  it('counts only kept payments of finished consultations as earned', async () => {
    await service.getBalances('c1');
    expect(db.payment.groupBy.mock.calls[0][0].where).toEqual({
      status: 'SUCCEEDED',
      refundReason: null,
      appointment: { consultantId: 'c1', status: { in: ['COMPLETED', 'NO_SHOW', 'CANCELLED'] } },
    });
  });

  it('takes paid and requested payouts off, and keeps currencies apart', async () => {
    earned.push({ currency: 'INR', _sum: { consultantEarning: money(1000) } });
    payouts = [
      { currency: 'USD', status: 'COMPLETED', _sum: { amount: money(100) } },
      { currency: 'USD', status: 'REQUESTED', _sum: { amount: money(50.5) } },
    ];
    const [inr, usd] = await service.getBalances('c1');
    expect(inr).toMatchObject({ currency: 'INR', available: 1000 });
    expect(usd).toMatchObject({ currency: 'USD', earned: 300, paidOut: 100, inPayout: 50.5, available: 149.5 });
  });

  it('refuses more than is available, and less than the minimum', async () => {
    await expect(service.createPayout('c1', { amount: 300.01, bankDetails })).rejects.toThrow(BadRequestException);
    await expect(service.createPayout('c1', { amount: 49.99, bankDetails })).rejects.toThrow('smallest payout');
    await expect(service.createPayout('c1', { amount: 60, currency: 'INR', bankDetails })).rejects.toThrow('exceeds');
    earned.push({ currency: 'JPY', _sum: { consultantEarning: money(5000) } });
    await expect(service.createPayout('c1', { amount: 999, currency: 'JPY', bankDetails })).rejects.toThrow('smallest payout is 1000 JPY');
    await expect(service.createPayout('c1', { amount: 1000.5, currency: 'JPY', bankDetails })).rejects.toThrow('no decimals');
    expect(db.consultantPayout.create).not.toHaveBeenCalled();
  });

  it('refuses an unknown consultant', async () => {
    db.consultant.findUnique.mockResolvedValue(null);
    await expect(service.createPayout('x', { amount: 60, bankDetails })).rejects.toThrow(NotFoundException);
  });

  it('stores bank details encrypted and lists them masked', async () => {
    await service.createPayout('c1', { amount: 300, bankDetails });
    expect(JSON.stringify(created)).not.toContain('000123456789');
    expect(service.readBankDetails(created.bankDetails)).toEqual(bankDetails);
    const listed = service.toListItem({ ...created, amount: money(300) });
    expect(listed.bankDetails).toEqual({ bankName: 'Test Bank', accountNumber: '****6789' });
  });
});
