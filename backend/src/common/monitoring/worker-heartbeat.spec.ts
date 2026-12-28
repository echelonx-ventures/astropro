import { existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { startHeartbeat } from './worker-heartbeat';

it('leaves a mark only while the worker reaches what it needs', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'heartbeat-'));
  const file = join(directory, 'alive');
  const log = jest.spyOn(console, 'error').mockImplementation();
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  try {
    const stopBad = startHeartbeat(async () => Promise.reject(new Error('Redis is away')), file, 60_000);
    await settle();
    stopBad();
    expect(existsSync(file)).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Redis is away'));

    const stop = startHeartbeat(async () => 'PONG', file, 60_000);
    await settle();
    stop();
    expect(existsSync(file)).toBe(true);
  } finally {
    log.mockRestore();
    rmSync(directory, { recursive: true });
  }
});
