import { timezones, weeklyHoursProblem } from './weekly-hours';

const hours = (dayOfWeek: number, startTime: string, endTime: string) => ({ dayOfWeek, startTime, endTime });

describe('weeklyHoursProblem', () => {
  it('accepts several blocks a day, in any order', () => {
    expect(weeklyHoursProblem([hours(1, '14:00', '18:00'), hours(1, '09:00', '14:00'), hours(2, '09:00', '10:00')])).toBeNull();
  });

  it.each([
    ['an end before the start', [hours(1, '10:00', '09:00')], 'Monday: the end must be after the start'],
    ['a missing time', [hours(0, '', '09:00')], 'Sunday: fill in both times'],
    ['blocks that overlap', [hours(5, '09:00', '12:00'), hours(5, '11:00', '13:00')], 'Friday: the hours overlap'],
  ])('refuses %s', (_, windows, problem) => {
    expect(weeklyHoursProblem(windows)).toBe(problem);
  });
});

it('keeps a timezone the browser does not list', () => {
  expect(timezones('Asia/Calcutta')).toContain('Asia/Calcutta');
});
