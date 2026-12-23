import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { DocumentsService, UploadedFileData } from './documents.service';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queue/queue.service';
import { VirusScannerService } from './virus-scanner.service';
import { DocumentStatus } from '@prisma/client';
import { mkdtemp, readdir, rm } from 'fs/promises';
import { existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const mockPrisma = {
  document: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  user: { findFirst: jest.fn(), findUniqueOrThrow: jest.fn() },
  documentShare: { upsert: jest.fn(), deleteMany: jest.fn() },
  kycRecord: { findMany: jest.fn().mockResolvedValue([]) },
  appointment: { count: jest.fn(), findMany: jest.fn() },
  auditLog: { create: jest.fn() },
  $transaction: jest.fn(),
};

const mockQueueService = {
  addDocumentProcessing: jest.fn().mockResolvedValue(undefined),
  addNotification: jest.fn().mockResolvedValue(undefined),
};

const scannedAt = new Date('2026-12-23T10:00:00Z');
const mockScanner = { isConfigured: true, scan: jest.fn() };

const file = (overrides: Partial<UploadedFileData> = {}): UploadedFileData => ({
  originalname: 'consent.pdf',
  mimetype: 'application/pdf',
  size: 11,
  buffer: Buffer.from('hello world'),
  ...overrides,
});

describe('DocumentsService', () => {
  let service: DocumentsService;
  let storageDir: string;

  const createMock = jest.mocked(mockPrisma.document.create);
  const findUniqueMock = jest.mocked(mockPrisma.document.findUnique);

  const buildModule = async (encryptionKey: string | null, env = 'development'): Promise<TestingModule> => {
    const module = await Test.createTestingModule({
      providers: [
        DocumentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: VirusScannerService, useValue: mockScanner },
        {
          provide: ConfigService,
          useValue: {
            get: (path: string, def?: unknown) => {
              if (path === 'documents.encryptionKey') return encryptionKey;
              if (path === 'documents.storagePath') return storageDir;
              if (path === 'storage.allowedMimeTypes') return ['application/pdf', 'image/png'];
              if (path === 'storage.maxFileSize') return 1024 * 1024;
              if (path === 'app.nodeEnv') return env;
              return def;
            },
          },
        },
      ],
    }).compile();
    return module;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockScanner.scan.mockResolvedValue({ clean: true, scannedAt });
    storageDir = await mkdtemp(join(tmpdir(), 'docs-test-'));
    const module = await buildModule('test-encryption-key-32-bytes-long');
    service = module.get(DocumentsService);
  });

  afterEach(async () => {
    await rm(storageDir, { recursive: true, force: true });
  });

  it('rejects files with a disallowed MIME type', async () => {
    await expect(
      service.uploadDocument('user-1', file({ mimetype: 'application/x-msdownload' }), {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('stores the file encrypted and registers metadata', async () => {
    createMock.mockResolvedValue({ id: 'doc-1', name: 'consent' } as never);

    const doc = await service.uploadDocument('user-1', file(), { name: 'consent' });

    expect(mockPrisma.document.create).toHaveBeenCalledTimes(1);
    const data = mockPrisma.document.create.mock.calls[0][0].data;
    expect(data.encryptionKeyId).toBe('aes-256-gcm');
    expect(data.status).toBe(DocumentStatus.ACTIVE);

    // The object on disk must NOT contain the plaintext.
    const key = data.storageKey as string;
    const onDisk = await import('fs/promises').then((fs) =>
      fs.readFile(join(storageDir, key)),
    );
    expect(onDisk.includes(Buffer.from('hello world'))).toBe(false);
    expect(existsSync(join(storageDir, key))).toBe(true);
  });

  it.each([
    ['encrypted', 'test-encryption-key-32-bytes-long'],
    ['stored before a key was set', null],
  ])('reads back a document that was %s', async (_, uploadKey) => {
    service = (await buildModule(uploadKey)).get(DocumentsService);
    createMock.mockResolvedValue({ id: 'doc-2', name: 'consent.pdf' } as never);
    findUniqueMock.mockResolvedValue(null);

    const doc = await service.uploadDocument('user-1', file(), {});
    service = (await buildModule('test-encryption-key-32-bytes-long')).get(DocumentsService);
    const { storageKey, encryptionKeyId } = createMock.mock.calls[0][0].data;
    findUniqueMock.mockResolvedValue({
      id: 'doc-2',
      ownerId: 'user-1',
      storageKey,
      encryptionKeyId,
      mimeType: 'application/pdf',
      sizeBytes: BigInt(11),
      shares: [],
      status: DocumentStatus.ACTIVE,
    } as never);

    const result = await service.downloadDocument('user-1', 'doc-2');
    expect(result.buffer.toString()).toBe('hello world');
  });

  it('stores nothing when the file is infected or cannot be scanned', async () => {
    mockScanner.scan.mockResolvedValueOnce({ clean: false, virus: 'Eicar' });
    await expect(service.uploadDocument('user-1', file(), {})).rejects.toThrow('contains a virus and was not uploaded');
    expect(mockPrisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1',
      action: 'document.virus_blocked',
      newValues: { name: 'consent.pdf', virus: 'Eicar' },
    });
    mockScanner.scan.mockRejectedValueOnce(new Error('down'));
    await expect(service.uploadDocument('user-1', file(), {})).rejects.toThrow('down');
    expect(createMock).not.toHaveBeenCalled();
    expect(await readdir(storageDir)).toEqual([]);
  });

  it('scans an older file once, the first time it is opened', async () => {
    createMock.mockResolvedValue({ id: 'doc-5' } as never);
    await service.uploadDocument('user-1', file(), {});
    const stored = { ...createMock.mock.calls[0][0].data, id: 'doc-5', shares: [], scannedAt: null };
    expect(createMock.mock.calls[0][0].data.scannedAt).toBe(scannedAt);
    mockScanner.scan.mockClear();

    findUniqueMock.mockResolvedValue(stored as never);
    mockScanner.scan.mockResolvedValueOnce({ clean: false, virus: 'Eicar' });
    await expect(service.downloadDocument('user-1', 'doc-5')).rejects.toThrow('cannot be opened');
    expect(mockPrisma.document.update).not.toHaveBeenCalled();

    await service.readForReview('doc-5', 'admin-1');
    expect(mockScanner.scan.mock.calls[1][0].toString()).toBe('hello world');
    expect(mockPrisma.document.update).toHaveBeenCalledWith({ where: { id: 'doc-5' }, data: { scannedAt } });

    findUniqueMock.mockResolvedValue({ ...stored, scannedAt } as never);
    await service.downloadDocument('user-1', 'doc-5');
    expect(mockScanner.scan).toHaveBeenCalledTimes(2);
  });

  it('denies download for users without a share', async () => {
    findUniqueMock.mockResolvedValue({
      id: 'doc-3',
      ownerId: 'other-user',
      storageKey: 'x/y.pdf',
      mimeType: 'application/pdf',
      sizeBytes: BigInt(3),
      shares: [],
      status: DocumentStatus.ACTIVE,
    } as never);

    await expect(service.downloadDocument('user-1', 'doc-3')).rejects.toThrow();
  });

  it('refuses unencrypted uploads in production', async () => {
    const module = await buildModule(null, 'production');
    const svc = module.get(DocumentsService);

    await expect(
      svc.uploadDocument('user-1', file(), { name: 'consent' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      svc.uploadDocument('user-1', file(), { name: 'consent' }),
    ).rejects.toThrow(/requires encryption in production/);
  });

  it('allows unencrypted uploads in development with a warning', async () => {
    const module = await buildModule(null, 'development');
    const svc = module.get(DocumentsService);
    createMock.mockResolvedValue({ id: 'doc-4', name: 'draft' } as never);

    const doc = await svc.uploadDocument('user-1', file(), { name: 'draft' });
    expect(mockPrisma.document.create).toHaveBeenCalledTimes(1);
    const data = mockPrisma.document.create.mock.calls[0][0].data;
    expect(data.encryptionKeyId).toBe('none');
  });

  it('refuses an upload without a file, or for an appointment of someone else', async () => {
    await expect(service.uploadDocument('user-1', undefined, {})).rejects.toThrow(BadRequestException);
    mockPrisma.appointment.count.mockResolvedValue(0);
    await expect(service.uploadDocument('user-1', file(), { appointmentId: 'a1' })).rejects.toThrow(
      'Appointment not found',
    );
    expect(createMock).not.toHaveBeenCalled();
  });

  describe('sharing', () => {
    beforeEach(() => {
      mockPrisma.document.findFirst.mockResolvedValue({ id: 'doc-1', name: 'plan.pdf' });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'expert' });
      mockPrisma.user.findUniqueOrThrow.mockResolvedValue({ firstName: 'Ann', lastName: 'Lee' });
    });

    it('finds the person whatever the case of the email, and tells them', async () => {
      await service.shareDocument('user-1', 'doc-1', { sharedWith: ' Expert@Mail.test ' });
      expect(mockPrisma.user.findFirst.mock.calls[0][0].where.OR).toContainEqual({ email: 'expert@mail.test' });
      expect(mockQueueService.addNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 'expert' }));
    });

    it('does not touch identity papers', async () => {
      mockPrisma.kycRecord.findMany.mockResolvedValueOnce([{ documentFrontUrl: 'doc-1' }]);
      await expect(service.shareDocument('user-1', 'doc-1', { sharedWith: 'expert' })).rejects.toThrow('not found');
      mockPrisma.kycRecord.findMany.mockResolvedValueOnce([{ documentFrontUrl: 'doc-1' }]);
      await expect(service.deleteDocument('user-1', 'doc-1')).rejects.toThrow('not found');
    });

    it('is ended by the owner only', async () => {
      mockPrisma.documentShare.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.unshareDocument('stranger', 'doc-1', 'expert')).rejects.toThrow('not shared');
      expect(mockPrisma.documentShare.deleteMany).toHaveBeenCalledWith({
        where: { documentId: 'doc-1', sharedWith: 'expert', document: { ownerId: 'stranger' } },
      });
    });
  });

  describe('profile pictures', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

    it('stores a picture, gives it back, and removes it', async () => {
      const url = await service.storeAvatar('u1', jpeg);
      expect(url).toMatch(/^\/users\/avatars\/[0-9a-f]{32}\.jpg$/);
      const name = url.split('/').pop()!;
      await expect(service.readAvatar(name)).resolves.toEqual({ mimeType: 'image/jpeg', buffer: jpeg });

      await service.removeFiles(service.avatarFiles(url));
      await expect(service.readAvatar(name)).rejects.toThrow();
    });

    it('refuses anything that is not a picture, and infected files', async () => {
      await expect(service.storeAvatar('u1', Buffer.from('<svg onload="x()"/>'))).rejects.toThrow('JPEG or PNG');
      mockScanner.scan.mockResolvedValue({ clean: false, virus: 'Eicar' });
      await expect(service.storeAvatar('u1', jpeg)).rejects.toThrow('virus');
      expect(existsSync(join(storageDir, 'avatars'))).toBe(false);
    });

    it('never reads or removes any other stored file', async () => {
      await expect(service.readAvatar('../u1/secret.pdf')).rejects.toThrow('not found');
      expect(service.avatarFiles('https://lh3.googleusercontent.com/a')).toEqual([]);
      expect(service.avatarFiles('/users/avatars/../u1/secret.pdf')).toEqual([]);
      expect(service.avatarFiles(null)).toEqual([]);
    });
  });
});
