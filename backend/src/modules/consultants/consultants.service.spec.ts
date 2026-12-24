import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ConsultantsService } from './consultants.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { EarningsService } from './earnings.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * createReview is the write path for the Review model: a user may review a
 * consultant only for one of THEIR OWN completed appointments, at most one
 * review per appointment, rating 1..5, and only while the platform setting
 * feature.enable_reviews is true. After creation the consultant's
 * ratingAvg/ratingCount must be recomputed from all published reviews.
 */
const requireCurrency = (code: string) => {
  if (!['USD', 'JPY'].includes(code)) throw new Error('not offered');
};

describe('ConsultantsService.createReview', () => {
  let service: ConsultantsService;

  const mockPrisma = {
    consultant: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    appointment: { findFirst: jest.fn() },
    review: { findUnique: jest.fn(), create: jest.fn(), findMany: jest.fn(), count: jest.fn(), aggregate: jest.fn() },
    platformSetting: { findUnique: jest.fn(), upsert: jest.fn() },
  };

  const mockPlatformSettings = {
    getBoolean: jest.fn().mockResolvedValue(true), fieldIds: () => ['LEGAL', 'TAX'], currencyCodes: () => ['USD', 'JPY'], defaultCurrency: () => 'USD', requireCurrency, fieldName: (id: string) => id, requireField: (id: string) => ({ id, name: id, needsLicence: id === 'LEGAL' }),
    getNumber: jest.fn().mockResolvedValue(50),
    getString: jest.fn().mockImplementation((_k: string, d: string) => Promise.resolve(d)),
  };

  const mockNotifications = {
    queueNotification: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPlatformSettings.getBoolean.mockResolvedValue(true);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsultantsService,
        { provide: EarningsService, useValue: {} },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PlatformSettingsService, useValue: mockPlatformSettings },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();
    service = module.get(ConsultantsService);
  });

  const completedAppointment = {
    id: 'apt-1',
    userId: 'user-1',
    consultantId: 'con-1',
    status: 'COMPLETED',
    scheduledAt: new Date(),
  };

  const consultant = { id: 'con-1', userId: 'user-c1', ratingAvg: 4.5, ratingCount: 2, currency: 'USD' };

  it('creates a review for a completed appointment owned by the user', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    mockPrisma.appointment.findFirst.mockResolvedValue(completedAppointment);
    mockPrisma.review.findUnique.mockResolvedValue(null);
    const createdReview = { id: 'rev-1', rating: 5, consultantId: 'con-1', userId: 'user-1', appointmentId: 'apt-1' };
    mockPrisma.review.create.mockResolvedValue(createdReview);
    // Recompute: two more reviews -> new average 5.0 over 3 reviews
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 5 }, _count: 3 });
    mockPrisma.consultant.update.mockResolvedValue({ ...consultant, ratingAvg: 5, ratingCount: 3 });

    const review = await service.createReview('con-1', 'user-1', {
      appointmentId: 'apt-1',
      rating: 5,
      title: 'Great session',
      comment: 'Very detailed reading',
    });

    expect(review).toEqual(createdReview);
    expect(mockPrisma.appointment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'apt-1', userId: 'user-1', consultantId: 'con-1', status: 'COMPLETED' }),
      }),
    );
    expect(mockPrisma.review.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          consultantId: 'con-1',
          userId: 'user-1',
          appointmentId: 'apt-1',
          rating: 5,
          title: 'Great session',
          comment: 'Very detailed reading',
        }),
      }),
    );
    // ratingAvg/ratingCount recomputed
    expect(mockPrisma.consultant.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'con-1' },
        data: expect.objectContaining({ ratingCount: 3 }),
      }),
    );
  });

  it('recomputes ratingAvg as the mean of published reviews rounded to 2 decimals', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    mockPrisma.appointment.findFirst.mockResolvedValue(completedAppointment);
    mockPrisma.review.findUnique.mockResolvedValue(null);
    mockPrisma.review.create.mockResolvedValue({ id: 'rev-2' });
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4.3333 }, _count: 6 });
    mockPrisma.consultant.update.mockResolvedValue({});

    await service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 4 });

    expect(mockPrisma.review.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ consultantId: 'con-1', status: 'published' }) }),
    );
    expect(mockPrisma.consultant.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ratingAvg: 4.33, ratingCount: 6 }) }),
    );
  });

  it('rejects rating below 1 or above 5', async () => {
    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 0 }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 6 }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('rejects a non-integer rating', async () => {
    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 4.5 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects when the appointment does not belong to the user or consultant', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    mockPrisma.appointment.findFirst.mockResolvedValue(null);

    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-9', rating: 5 }),
    ).rejects.toThrow(NotFoundException);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('rejects when the appointment is not COMPLETED', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    // The completed-scoped lookup finds nothing; the diagnostic lookup finds
    // the appointment in PENDING status.
    mockPrisma.appointment.findFirst.mockImplementation(({ where }: any) =>
      Promise.resolve(where.status ? null : { id: 'apt-2', status: 'PENDING', userId: 'user-1', consultantId: 'con-1' }),
    );

    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-2', rating: 5 }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('rejects a second review for the same appointment', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    mockPrisma.appointment.findFirst.mockResolvedValue(completedAppointment);
    mockPrisma.review.findUnique.mockResolvedValue({ id: 'rev-existing' });

    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 5 }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('rejects when feature.enable_reviews is disabled', async () => {
    mockPlatformSettings.getBoolean.mockResolvedValue(false);
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);

    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 5 }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('rejects when the consultant does not exist', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(null);

    await expect(
      service.createReview('con-x', 'user-1', { appointmentId: 'apt-1', rating: 5 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('notifies the consultant after a review is created', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    mockPrisma.appointment.findFirst.mockResolvedValue(completedAppointment);
    mockPrisma.review.findUnique.mockResolvedValue(null);
    mockPrisma.review.create.mockResolvedValue({ id: 'rev-3', rating: 5 });
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 5 }, _count: 3 });
    mockPrisma.consultant.update.mockResolvedValue({});

    await service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 5 });

    expect(mockNotifications.queueNotification).toHaveBeenCalledWith(
      'user-c1',
      'REVIEW_CREATED',
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ consultantId: 'con-1', rating: 5 }),
      ['in_app'],
    );
  });

  it('does not fail the request when the notification queue is down', async () => {
    mockPrisma.consultant.findUnique.mockResolvedValue(consultant);
    mockPrisma.appointment.findFirst.mockResolvedValue(completedAppointment);
    mockPrisma.review.findUnique.mockResolvedValue(null);
    mockPrisma.review.create.mockResolvedValue({ id: 'rev-4', rating: 5 });
    mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 5 }, _count: 3 });
    mockPrisma.consultant.update.mockResolvedValue({});
    mockNotifications.queueNotification.mockRejectedValue(new Error('redis down'));

    await expect(
      service.createReview('con-1', 'user-1', { appointmentId: 'apt-1', rating: 5 }),
    ).resolves.toBeDefined();
  });
});

describe('ConsultantsService review listing honours feature flag', () => {
  it('getConsultantReviews returns empty when reviews are disabled', async () => {
    const mockPrisma = {
      consultant: { findUnique: jest.fn(), update: jest.fn() },
      appointment: { findFirst: jest.fn() },
      review: { findUnique: jest.fn(), create: jest.fn(), findMany: jest.fn(), count: jest.fn(), aggregate: jest.fn() },
      platformSetting: { findUnique: jest.fn(), upsert: jest.fn() },
    };
    const mockPlatformSettings = {
      getBoolean: jest.fn().mockResolvedValue(false), fieldIds: () => ['LEGAL', 'TAX'], currencyCodes: () => ['USD', 'JPY'], defaultCurrency: () => 'USD', requireCurrency, fieldName: (id: string) => id, requireField: (id: string) => ({ id, name: id, needsLicence: id === 'LEGAL' }),
      getNumber: jest.fn().mockResolvedValue(50),
      getString: jest.fn().mockImplementation((_k: string, d: string) => Promise.resolve(d)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsultantsService,
        { provide: EarningsService, useValue: {} },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PlatformSettingsService, useValue: mockPlatformSettings },
        { provide: NotificationsService, useValue: { queueNotification: jest.fn() } },
      ],
    }).compile();
    const service = module.get(ConsultantsService);

    const result = await service.getConsultantReviews('con-1', { page: 1, limit: 20 });
    expect(result.items).toEqual([]);
    expect(result.pagination.total).toBe(0);
    expect(mockPrisma.review.findMany).not.toHaveBeenCalled();
  });
});

/**
 * findAll is the public directory listing. Prisma requires orderBy to be an
 * array of relation inputs (ConsultantOrderByWithRelationInput[]); passing a
 * bare object throws "Invalid value provided" and the endpoint 500s.
 */
describe('ConsultantsService.findAll', () => {
  let service: ConsultantsService;

  const mockPrisma = {
    consultant: { findMany: jest.fn(), count: jest.fn() },
    appointment: { findFirst: jest.fn() },
    review: { findUnique: jest.fn(), create: jest.fn(), findMany: jest.fn(), count: jest.fn(), aggregate: jest.fn() },
    platformSetting: { findUnique: jest.fn(), upsert: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsultantsService,
        { provide: EarningsService, useValue: {} },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PlatformSettingsService, useValue: { getBoolean: jest.fn().mockResolvedValue(true), fieldIds: () => ['LEGAL', 'TAX'], currencyCodes: () => ['USD', 'JPY'], defaultCurrency: () => 'USD', requireCurrency, fieldName: (id: string) => id, requireField: (id: string) => ({ id, name: id, needsLicence: id === 'LEGAL' }) } },
        { provide: NotificationsService, useValue: { queueNotification: jest.fn() } },
      ],
    }).compile();
    service = module.get(ConsultantsService);
    mockPrisma.consultant.findMany.mockResolvedValue([]);
    mockPrisma.consultant.count.mockResolvedValue(0);
  });

  const baseParams = { page: 1, limit: 12 };

  it('passes orderBy as an array for the default sort', async () => {
    await service.findAll(baseParams);
    const args = mockPrisma.consultant.findMany.mock.calls[0][0];
    expect(Array.isArray(args.orderBy)).toBe(true);
    expect(args.orderBy).toEqual([{ ratingAvg: 'desc' }, { ratingCount: 'desc' }]);
  });

  it('passes orderBy as an array when sorting by price', async () => {
    await service.findAll({ ...baseParams, sortBy: 'price', sortOrder: 'asc' });
    const args = mockPrisma.consultant.findMany.mock.calls[0][0];
    expect(Array.isArray(args.orderBy)).toBe(true);
    expect(args.orderBy).toEqual([{ currency: 'asc' }, { consultationFee: 'asc' }]);
  });

  it('lists only prices in currencies of the site, and compares amounts only within one', async () => {
    const wanted = async (query: object) => {
      await service.findAll(query as any);
      return mockPrisma.consultant.findMany.mock.calls.at(-1)[0].where.currency;
    };
    expect(await wanted({})).toEqual({ in: ['USD', 'JPY'] });
    expect(await wanted({ currency: 'JPY' })).toEqual({ in: ['JPY'] });
    expect(await wanted({ maxPrice: 100 })).toEqual({ in: ['USD'] });
    expect(await wanted({ currency: 'EUR' })).toEqual({ in: [] });
  });

  it('passes orderBy as an array when sorting by experience', async () => {
    await service.findAll({ ...baseParams, sortBy: 'experience', sortOrder: 'desc' });
    const args = mockPrisma.consultant.findMany.mock.calls[0][0];
    expect(Array.isArray(args.orderBy)).toBe(true);
    expect(args.orderBy).toEqual([{ yearsOfExperience: 'desc' }]);
  });

  it('returns empty items and pagination when no consultants match', async () => {
    const result = await service.findAll(baseParams);
    expect(result.items).toEqual([]);
    expect(result.pagination.total).toBe(0);
  });
});