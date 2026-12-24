import { BadRequestException, Injectable } from '@nestjs/common';
import { leaveTenants } from '../tenants/leave-tenants';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, UserRole, UserStatus } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { EarningsService } from '../consultants/earnings.service';
import { DocumentsService } from '../documents/documents.service';
import { DeleteAccountDto } from './dto/delete-account.dto';

/**
 * What a person gets when they download their data. Listed field by field, so
 * that a new column (a token, a storage path) never ends up in it by accident.
 */
const EXPORT = {
  tenantMemberships: { select: { role: true, createdAt: true, tenant: { select: { name: true } } } },
  email: true,
  emailVerifiedAt: true,
  firstName: true,
  lastName: true,
  phone: true,
  signInPhone: true,
  role: true,
  timezone: true,
  country: true,
  locale: true,
  currency: true,
  twoFactorEnabled: true,
  lastLoginAt: true,
  lastLoginIp: true,
  createdAt: true,
  preferences: {
    select: {
      emailNotifications: true,
      smsNotifications: true,
      pushNotifications: true,
      appointmentReminderMinutes: true,
      theme: true,
    },
  },
  oauthAccounts: { select: { provider: true, createdAt: true } },
  refreshTokens: { select: { createdAt: true, ipAddress: true, userAgent: true }, orderBy: { createdAt: 'desc' } },
  consents: { select: { consentType: true, status: true, version: true, grantedAt: true, revokedAt: true } },
  kycRecords: {
    select: { documentType: true, documentNumber: true, status: true, reviewNotes: true, createdAt: true },
  },
  appointments: {
    select: {
      bookingReference: true,
      domain: true,
      status: true,
      scheduledAt: true,
      durationMinutes: true,
      notes: true,
      cancellationReason: true,
      amountCharged: true,
      currency: true,
      consultant: { select: { user: { select: { firstName: true, lastName: true } } } },
    },
    orderBy: { scheduledAt: 'desc' },
  },
  payments: {
    select: {
      paymentReference: true,
      type: true,
      amount: true,
      taxAmount: true,
      currency: true,
      status: true,
      paymentMethod: true,
      refundedAmount: true,
      paidAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  },
  invoices: { select: { invoiceNumber: true, totalAmount: true, currency: true, status: true, issuedAt: true } },
  documents: {
    where: { status: { not: 'DELETED' } },
    select: { name: true, mimeType: true, sizeBytes: true, createdAt: true },
  },
  reviews: { select: { rating: true, title: true, comment: true, response: true, createdAt: true } },
  messages: { select: { body: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
  chatSessions: {
    select: {
      domain: true,
      title: true,
      createdAt: true,
      messages: { select: { role: true, content: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
    },
  },
  notifications: { select: { title: true, message: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
  referralCode: { select: { code: true, usageCount: true } },
  consultant: {
    select: {
      domain: true,
      bio: true,
      tagline: true,
      yearsOfExperience: true,
      hourlyRate: true,
      consultationFee: true,
      currency: true,
      licenseNumber: true,
      licenseExpiry: true,
      verificationStatus: true,
      createdAt: true,
      specialties: { select: { name: true } },
      availability: { select: { dayOfWeek: true, startTime: true, endTime: true, isAvailable: true } },
      exceptions: { select: { date: true, isAvailable: true, startTime: true, endTime: true, reason: true } },
      // Customers are left out: their data is not this person's to take along.
      appointments: {
        select: { bookingReference: true, status: true, scheduledAt: true, durationMinutes: true },
        orderBy: { scheduledAt: 'desc' },
      },
      reviews: { select: { rating: true, title: true, comment: true, response: true, createdAt: true } },
      payouts: { select: { payoutReference: true, amount: true, currency: true, status: true, createdAt: true } },
    },
  },
} satisfies Prisma.UserSelect;

/**
 * Compliance service for GDPR and data protection operations.
 *
 * - Data Export: Generates a comprehensive JSON export of all user data
 * - Account deletion: right to erasure (GDPR Article 17)
 */
@Injectable()
export class ComplianceService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private documents: DocumentsService,
    private earnings: EarningsService,
  ) {}

  /** Everything we hold about the person, for themself (GDPR Articles 15 and 20). */
  async exportUserData(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: EXPORT });
    await this.prisma.auditLog.create({
      data: { userId, action: 'DATA_EXPORTED', entityType: 'User', entityId: userId },
    });
    const { refreshTokens, chatSessions, messages, kycRecords, oauthAccounts, ...rest } = user;
    return {
      exportedAt: new Date().toISOString(),
      ...rest,
      signIns: refreshTokens,
      connectedAccounts: oauthAccounts,
      identityChecks: kycRecords,
      messagesSent: messages,
      aiChats: chatSessions,
    };
  }

  /**
   * Closes the account of the person themself and erases their personal data.
   *
   * Appointments, payments, invoices and payouts stay, because the other side
   * and the tax office need them, but they then belong to a nameless user.
   */
  async deleteOwnAccount(userId: string, proof: DeleteAccountDto): Promise<void> {
    await this.assertNothingOpen(userId);
    await this.auth.confirmIdentity(userId, proof.password, proof.code);

    const files = await this.prisma.$transaction(async (tx) => {
      const { avatarUrl, email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { avatarUrl: true, email: true } });
      await leaveTenants(tx, userId, email);
      const documents = await tx.document.findMany({ where: { ownerId: userId }, select: { storageKey: true } });
      await tx.documentShare.deleteMany({ where: { OR: [{ sharedWith: userId }, { sharedBy: userId }] } });
      await tx.document.deleteMany({ where: { ownerId: userId } });
      await tx.kycRecord.deleteMany({ where: { userId } });
      await tx.message.deleteMany({ where: { senderId: userId } });
      await tx.aiChatSession.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.oauthAccount.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      await tx.consent.deleteMany({ where: { userId } });
      await tx.userPreferences.deleteMany({ where: { userId } });
      await tx.referralCode.deleteMany({ where: { userId } });

      await tx.appointment.updateMany({ where: { userId }, data: { notes: null } });
      // The stars stay, or a consultant's rating would change; the words go.
      await tx.review.updateMany({ where: { userId }, data: { title: null, comment: null } });
      await tx.auditLog.updateMany({ where: { userId }, data: { ipAddress: null, userAgent: null } });

      await tx.consultantAvailability.deleteMany({ where: { consultant: { userId } } });
      await tx.availabilityException.deleteMany({ where: { consultant: { userId } } });
      await tx.consultant.updateMany({
        where: { userId },
        data: { isAvailable: false, bio: null, tagline: null, licenseNumber: null, licenseExpiry: null },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          // Frees the address, so the person can sign up again.
          email: `deleted_${userId}@deleted.invalid`,
          emailVerifiedAt: null,
          firstName: 'Deleted',
          lastName: 'User',
          phone: null,
          phoneVerifiedAt: null,
          signInPhone: null,
          avatarUrl: null,
          passwordHash: null,
          twoFactorEnabled: false,
          twoFactorSecret: null,
          twoFactorBackupCodes: null,
          lastLoginIp: null,
          status: UserStatus.DELETED,
          deletedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: { userId, action: 'ACCOUNT_DELETED_BY_OWNER', entityType: 'User', entityId: userId },
      });
      return [...documents.map(({ storageKey }) => storageKey), ...this.documents.avatarFiles(avatarUrl)];
    });

    // Only once the records are gone: a file cannot be brought back if they are not.
    await this.documents.removeFiles(files);
  }

  /** Nobody may lose an appointment or money by closing an account. */
  private async assertNothingOpen(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { role: true, consultant: { select: { id: true } } },
    });
    if (user.role === UserRole.SUPER_ADMIN) {
      const others = await this.prisma.user.count({
        where: { role: UserRole.SUPER_ADMIN, status: UserStatus.ACTIVE, id: { not: userId } },
      });
      if (!others) throw new BadRequestException('You are the only super admin, so this account must stay');
    }

    const upcoming = await this.prisma.appointment.count({
      where: {
        status: { in: ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'RESCHEDULED'] },
        endsAt: { gt: new Date() },
        OR: [{ userId }, { consultant: { userId } }],
      },
    });
    if (upcoming > 0) throw new BadRequestException(`Cancel your upcoming appointments first (${upcoming})`);

    if (user.consultant) {
      const balances = await this.earnings.getBalances(user.consultant.id);
      if (balances.some((b) => b.available > 0 || b.inPayout > 0 || b.upcoming > 0)) {
        throw new BadRequestException(
          'You still have earnings that were not paid out. Request a payout and wait for it, or contact support if the amount is too small',
        );
      }
    }
  }
}
