import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { BackupMonitorService } from './backup-monitor.service';

describe('BackupMonitorService', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const good = () => ({
    ok: true, finishedAt: now(), lastSuccessAt: now(), intervalSeconds: 86400,
    failedStep: '', file: 'db_x.dump', sizeBytes: 10, tables: 40, offsite: 'ok',
  });
  let dir: string;
  let file: string;
  let env: Record<string, string>;
  const queueNotification = jest.fn();
  const findMany = jest.fn();
  const write = (status: object) => writeFile(file, JSON.stringify(status));
  const make = () =>
    new BackupMonitorService(
      { get: (key: string, fallback?: string) => env[key] ?? fallback } as any,
      { user: { findMany } } as any,
      { queueNotification } as any,
    );

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'backup-'));
    file = join(dir, 'status.json');
    env = { BACKUP_STATUS_FILE: file };
    queueNotification.mockReset().mockResolvedValue(undefined);
    findMany.mockReset().mockResolvedValue([{ id: 'admin-1' }]);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('is healthy after a recent backup and sends nothing', async () => {
    await write(good());
    const service = make();
    expect(await service.getHealth()).toMatchObject({ status: 'healthy', offsiteCopy: true });
    await service.checkBackups();
    expect(queueNotification).not.toHaveBeenCalled();
  });

  it('reports not_configured without a status file setting', async () => {
    env = {};
    expect(await make().getHealth()).toEqual({ status: 'not_configured' });
  });

  it('alerts the super admins once when the test restore failed', async () => {
    await write({ ...good(), ok: false, failedStep: 'restore-test' });
    const service = make();
    await service.checkBackups();
    await service.checkBackups();
    expect(queueNotification).toHaveBeenCalledTimes(1);
    expect(queueNotification.mock.calls[0][3]).toContain('could not be restored');
    expect(queueNotification.mock.calls[0][5]).toEqual(['in_app', 'email']);
  });

  it('alerts when backups silently stopped', async () => {
    await write({ ...good(), lastSuccessAt: now() - 3 * 86400 });
    await make().checkBackups();
    expect(queueNotification.mock.calls[0][3]).toContain('overdue');
  });

  it('alerts again for a new failure after a recovery', async () => {
    const service = make();
    await write({ ...good(), ok: false, failedStep: 'dump' });
    await service.checkBackups();
    await write(good());
    await service.checkBackups();
    await write({ ...good(), ok: false, failedStep: 'dump' });
    await service.checkBackups();
    expect(queueNotification).toHaveBeenCalledTimes(2);
  });

  it('gives a new server two hours for its first backup, then alerts', async () => {
    const service = make();
    await service.checkBackups();
    expect(queueNotification).not.toHaveBeenCalled();
    const later = Date.now() + 3 * 3600 * 1000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    await service.checkBackups();
    expect(queueNotification).toHaveBeenCalledTimes(1);
  });

  it('tries the alert again when it could not be sent', async () => {
    await write({ ...good(), ok: false, failedStep: 'dump' });
    const service = make();
    queueNotification.mockRejectedValueOnce(new Error('redis down'));
    await service.checkBackups();
    await service.checkBackups();
    expect(queueNotification).toHaveBeenCalledTimes(2);
  });

  it('does nothing in the worker', async () => {
    env.BACKUP_MONITOR_ENABLED = 'false';
    await write({ ...good(), ok: false, failedStep: 'dump' });
    await make().checkBackups();
    expect(queueNotification).not.toHaveBeenCalled();
  });
});
