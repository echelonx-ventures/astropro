import { writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const EVERY_MS = 15_000;

/** The health check in the Dockerfile looks at how old this file is. */
export const HEARTBEAT_FILE = join(tmpdir(), 'worker-alive');

/**
 * The worker has no address that could be asked whether it is well. So it leaves
 * a mark as long as it can reach what it needs.
 */
export function startHeartbeat(check: () => Promise<unknown>, file = HEARTBEAT_FILE, everyMs = EVERY_MS): () => void {
  const beat = () =>
    check().then(
      () => writeFileSync(file, new Date().toISOString()),
      (error: Error) => console.error(`The worker is not well: ${error.message}`),
    );
  void beat();
  const timer = setInterval(() => void beat(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
