/**
 * Closing waits for others: the job queues (BullMQ) say goodbye to Redis, and
 * while Redis is away they wait until it is back. Docker kills whatever still
 * runs after 10 seconds, so this ends it a little earlier, with a reason.
 */
export const MOST_MS = 8_000;

export function stopInTime(exit: (code: number) => void = (code) => process.exit(code)): void {
  let isStopping = false;
  const start = () => {
    if (isStopping) return;
    isStopping = true;
    setTimeout(() => {
      console.error(`Still not closed after ${MOST_MS / 1000} seconds, so this process ends now. Is Redis away?`);
      exit(1);
    }, MOST_MS).unref(); // It must not keep a process that has closed.
  };
  process.on('SIGTERM', start);
  process.on('SIGINT', start);
}
