import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, ConsultantPayout, PaymentStatus, PayoutStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CryptoService, EncryptedData } from '../../common/crypto/crypto.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { amountProblem, moneyText } from '../payments/money';
import { BankDetailsDto } from './dto/consultant-profile.dto';

/**
 * Money is earned once the consultation is over. A no-show counts, and so does
 * a late cancellation: in both the customer paid and is not refunded.
 */
const EARNED_WHEN: AppointmentStatus[] = ['COMPLETED', 'NO_SHOW', 'CANCELLED'];

/** Payments the consultant keeps their share of. A refundReason means it goes back. */
export const KEPT_PAYMENT = { status: PaymentStatus.SUCCEEDED, refundReason: null } satisfies Prisma.PaymentWhereInput;

export interface Balance {
  currency: string;
  /** From finished consultations, all time. */
  earned: number;
  /** Paid by customers for consultations still to come. */
  upcoming: number;
  paidOut: number;
  /** Requested or being transferred. */
  inPayout: number;
  available: number;
}

/** The only place that decides what a consultant may be paid. */
@Injectable()
export class EarningsService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private platformSettings: PlatformSettingsService,
  ) {}

  /** One balance per currency: amounts in different currencies are never added up. */
  async getBalances(consultantId: string, db: Prisma.TransactionClient = this.prisma): Promise<Balance[]> {
    const paidFor = (status: Prisma.EnumAppointmentStatusFilter) =>
      db.payment.groupBy({
        by: ['currency'],
        where: { ...KEPT_PAYMENT, appointment: { consultantId, status } },
        _sum: { consultantEarning: true },
      });
    const [earned, upcoming, payouts] = await Promise.all([
      paidFor({ in: EARNED_WHEN }),
      paidFor({ notIn: EARNED_WHEN }),
      db.consultantPayout.groupBy({
        by: ['currency', 'status'],
        where: { consultantId, status: { notIn: [PayoutStatus.FAILED, PayoutStatus.CANCELLED] } },
        _sum: { amount: true },
      }),
    ]);

    const currencies = [...new Set([...earned, ...upcoming, ...payouts].map((row) => row.currency))].sort();
    return currencies.map((currency) => {
      const sum = (rows: Array<{ currency: string; _sum: { consultantEarning?: Prisma.Decimal | null; amount?: Prisma.Decimal | null } }>) =>
        rows
          .filter((row) => row.currency === currency)
          .reduce((total, row) => total.plus(row._sum.consultantEarning ?? row._sum.amount ?? 0), new Prisma.Decimal(0));
      const total = sum(earned);
      const paidOut = sum(payouts.filter((row) => row.status === PayoutStatus.COMPLETED));
      const inPayout = sum(payouts.filter((row) => row.status !== PayoutStatus.COMPLETED));
      return {
        currency,
        earned: total.toNumber(),
        upcoming: sum(upcoming).toNumber(),
        paidOut: paidOut.toNumber(),
        inPayout: inPayout.toNumber(),
        // Below zero when something was refunded after it had been paid out.
        available: total.minus(paidOut).minus(inPayout).toNumber(),
      };
    });
  }

  /** Records a payout request, for at most what is available in that currency. */
  async createPayout(
    consultantId: string,
    request: { amount: number; currency?: string; bankDetails: BankDetailsDto },
  ): Promise<ConsultantPayout> {
    return this.prisma.$transaction(async (tx) => {
      // Locks the consultant, so two requests at once cannot both be paid
      // from the same earnings.
      await tx.$queryRaw`SELECT id FROM consultants WHERE id = ${consultantId} FOR UPDATE`;
      const consultant = await tx.consultant.findUnique({ where: { id: consultantId }, select: { currency: true } });
      if (!consultant) throw new NotFoundException('Consultant not found');

      const currency = request.currency ?? consultant.currency;
      const { payoutMinimum = 0 } = this.platformSettings.currency(currency);
      if (request.amount < payoutMinimum) throw new BadRequestException(`The smallest payout is ${moneyText(payoutMinimum, currency)}`);
      const problem = amountProblem(request.amount, currency);
      if (problem) throw new BadRequestException(problem);
      const available = (await this.getBalances(consultantId, tx)).find((b) => b.currency === currency)?.available ?? 0;
      if (request.amount > available) {
        throw new BadRequestException(
          `Requested amount exceeds available earnings (${moneyText(Math.max(available, 0), currency)})`,
        );
      }

      return tx.consultantPayout.create({
        data: {
          consultantId,
          payoutReference: `PO-${randomUUID()}`,
          amount: request.amount,
          currency,
          bankDetails: this.crypto.encryptObject(request.bankDetails) as unknown as Prisma.InputJsonValue,
          status: PayoutStatus.REQUESTED,
        },
      });
    });
  }

  readBankDetails(stored: Prisma.JsonValue): BankDetailsDto {
    const isEncrypted = Boolean(stored && typeof stored === 'object' && 'iv' in stored && 'tag' in stored);
    return isEncrypted
      ? this.crypto.decryptObject<BankDetailsDto>(stored as unknown as EncryptedData)
      : (stored as unknown as BankDetailsDto);
  }

  /** A payout as it may be listed: the full account number stays out of it. */
  toListItem<T extends ConsultantPayout>(payout: T) {
    const { bankName, accountNumber } = this.readBankDetails(payout.bankDetails);
    return {
      ...payout,
      amount: payout.amount.toNumber(),
      bankDetails: { bankName, accountNumber: `****${String(accountNumber ?? '').slice(-4)}` },
    };
  }
}
