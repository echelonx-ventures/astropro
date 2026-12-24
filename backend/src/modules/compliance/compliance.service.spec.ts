import { BadRequestException } from '@nestjs/common';
import { ComplianceService } from './compliance.service';

/** A stand-in for Prisma: any model, any method; the answers that matter are set per test. */
function fakeDb(user: object, upcoming = 0, otherAdmins = 0) {
  const models: Record<string, Record<string, jest.Mock>> = {};
  const db: any = new Proxy(
    {},
    {
      get: (_, model: string) => {
        if (model === '$transaction') return (run: (tx: unknown) => unknown) => run(db);
        if (model === '$executeRaw') return async () => 0;
        return (models[model] ??= new Proxy({} as Record<string, jest.Mock>, {
          get: (methods, name: string) => (methods[name] ??= jest.fn().mockResolvedValue({ count: 0 })),
        }));
      },
    },
  );
  db.user.findUniqueOrThrow.mockResolvedValue({ email: 'me@mail.test', ...user });
  db.user.count.mockResolvedValue(otherAdmins);
  db.appointment.count.mockResolvedValue(upcoming);
  db.document.findMany.mockResolvedValue([{ storageKey: 'me/file.pdf' }]);
  db.tenantMember.findMany.mockResolvedValue([]);
  db.tenantMember.count.mockResolvedValue(0);
  return db;
}

describe('ComplianceService.deleteOwnAccount', () => {
  const auth = { confirmIdentity: jest.fn() };
  const documents = { removeFiles: jest.fn(), avatarFiles: jest.fn() };
  const earnings = { getBalances: jest.fn() };
  const service = (db: any) => new ComplianceService(db, auth as any, documents as any, earnings as any);
  const customer = { role: 'USER', consultant: null };

  beforeEach(() => {
    jest.resetAllMocks();
    earnings.getBalances.mockResolvedValue([]);
    documents.avatarFiles.mockReturnValue(['avatars/me.jpg']);
  });

  it('erases the person and their files, and keeps payments and appointments', async () => {
    const db = fakeDb(customer);
    await service(db).deleteOwnAccount('me', { password: 'secret' });

    expect(auth.confirmIdentity).toHaveBeenCalledWith('me', 'secret', undefined);
    const { data } = db.user.update.mock.calls[0][0];
    expect(data).toMatchObject({ firstName: 'Deleted', phone: null, passwordHash: null, status: 'DELETED' });
    expect(documents.removeFiles).toHaveBeenCalledWith(['me/file.pdf', 'avatars/me.jpg']);
    expect(db.payment.deleteMany).not.toHaveBeenCalled();
    expect(db.appointment.deleteMany).not.toHaveBeenCalled();
    expect(db.consultantPayout.deleteMany).not.toHaveBeenCalled();
  });

  it('changes nothing when the password is wrong', async () => {
    const db = fakeDb(customer);
    auth.confirmIdentity.mockRejectedValue(new BadRequestException('Your password is not correct'));
    await expect(service(db).deleteOwnAccount('me', {})).rejects.toThrow('password');
    expect(db.user.update).not.toHaveBeenCalled();
    expect(documents.removeFiles).not.toHaveBeenCalled();
  });

  it('waits for appointments and for money still owed', async () => {
    await expect(service(fakeDb(customer, 2)).deleteOwnAccount('me', {})).rejects.toThrow('upcoming appointments first (2)');
    earnings.getBalances.mockResolvedValue([{ available: 40, inPayout: 0, upcoming: 0 }]);
    const consultant = { role: 'CONSULTANT', consultant: { id: 'c1' } };
    await expect(service(fakeDb(consultant)).deleteOwnAccount('me', {})).rejects.toThrow('not paid out');
  });

  it('keeps the last owner of a tenant that is in use', async () => {
    const db = fakeDb(customer);
    db.tenantMember.findMany.mockResolvedValue([{ tenantId: 't1', tenant: { name: 'Acme' } }]);
    await expect(service(db).deleteOwnAccount('me', {})).rejects.toThrow('"Acme" needs another Owner first');
    expect(db.user.update).not.toHaveBeenCalled();
    expect(documents.removeFiles).not.toHaveBeenCalled();
  });

  it('keeps the last super admin', async () => {
    const admin = { role: 'SUPER_ADMIN', consultant: null };
    await expect(service(fakeDb(admin)).deleteOwnAccount('me', {})).rejects.toThrow('only super admin');
    await expect(service(fakeDb(admin, 0, 1)).deleteOwnAccount('me', {})).resolves.toBeUndefined();
  });
});

describe('ComplianceService.exportUserData', () => {
  it('never asks for secrets, storage paths or bank details', async () => {
    const db = fakeDb({ email: 'me@mail.test', refreshTokens: [], chatSessions: [] });
    const service = new ComplianceService(db, {} as any, {} as any, {} as any);
    await expect(service.exportUserData('me')).resolves.toMatchObject({ email: 'me@mail.test', signIns: [] });

    const { where, select } = db.user.findUniqueOrThrow.mock.calls[0][0];
    expect(where).toEqual({ id: 'me' });
    expect(JSON.stringify(select)).not.toMatch(/hash|secret|backupCodes|storageKey|accessToken|bankDetails|gateway|consultantNotes/i);
  });
});
