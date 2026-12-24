import { MOST_MS, stopInTime } from './stop-in-time';

it('ends a process that cannot close, but only after it was asked to stop', () => {
  jest.useFakeTimers();
  const error = jest.spyOn(console, 'error').mockImplementation();
  const on = jest.spyOn(process, 'on').mockReturnThis();
  const exit = jest.fn();
  stopInTime(exit);
  const ask = Object.fromEntries(on.mock.calls as unknown as Array<[string, () => void]>);
  jest.advanceTimersByTime(MOST_MS * 2);
  expect(exit).not.toHaveBeenCalled();

  ask.SIGTERM();
  ask.SIGINT(); // Impatient people ask twice.
  jest.advanceTimersByTime(MOST_MS - 1);
  expect(exit).not.toHaveBeenCalled();
  jest.advanceTimersByTime(MOST_MS);
  expect(exit.mock.calls).toEqual([[1]]);
  expect(error).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
  jest.restoreAllMocks();
});
