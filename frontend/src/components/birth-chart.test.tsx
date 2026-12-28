import { act, fireEvent, render, screen } from '@testing-library/react';
import { BirthForm } from './birth-form';
import { NORTH_INDIAN_HOUSES, NorthIndianChart, SOUTH_INDIAN_CELLS, SouthIndianChart, wheelPoint } from './charts';
import { clockOffset, degrees } from './vedic-chart';
import { astrologyApi } from '@/lib/api/astrology';

const DELHI = { name: 'Delhi', state: 'Delhi', country: 'IN', latitude: 28.65, longitude: 77.23, timeZone: 'Asia/Kolkata' };
// Independence of India: ascendant Vrishabha
const drawing = {
  title: 'Chart',
  firstSign: 1,
  isAscendantKnown: true,
  planets: [
    { name: 'Moon', sign: 'Karka', retrograde: false },
    { name: 'Saturn', sign: 'Karka', retrograde: true },
    { name: 'Rahu', sign: 'Vrishabha', retrograde: true },
    { name: 'Pluto', sign: 'Karka', retrograde: false },
  ],
};

describe('the drawn charts', () => {
  it('has the North Indian houses against the clock, the first at the top', () => {
    const angles = NORTH_INDIAN_HOUSES.map(({ x, y }) => ((Math.atan2(150 - y, x - 150) * 180) / Math.PI + 270) % 360);
    expect(angles[0]).toBe(0);
    angles.slice(1).forEach((angle, index) => expect(angle).toBeGreaterThan(angles[index]));
  });

  it('puts signs and planets into the right North Indian houses', () => {
    const { container } = render(<NorthIndianChart {...drawing} />);
    const house = (number: number) => [...container.querySelectorAll(`[data-house="${number}"] text`)].map((text) => text.textContent);
    expect(house(1)).toEqual(['2', 'Ra']);
    expect(house(3)).toEqual(['4', 'Mo Sa℞']);
    expect(house(12)).toEqual(['1']);
  });

  it('has the South Indian signs clockwise, with Pisces in the first corner', () => {
    expect(SOUTH_INDIAN_CELLS[11]).toEqual([1, 1]);
    expect(SOUTH_INDIAN_CELLS[0]).toEqual([1, 2]);
    expect(new Set(SOUTH_INDIAN_CELLS.map(String)).size).toBe(12);
    const { container } = render(<SouthIndianChart {...drawing} />);
    expect(container.querySelector('[data-sign="2"]')!.textContent).toBe('Vrishabha1Asc Ra');
    expect(container.querySelector('[data-sign="4"]')!.textContent).toBe('Karka3Mo Sa℞');
  });

  it('has the ascendant of the wheel on the left and the next signs below', () => {
    expect(wheelPoint(100, 100, 50).x).toBeCloseTo(130);
    expect(wheelPoint(130, 100, 50).y).toBeGreaterThan(180);
  });

  it('writes offsets and degrees', () => {
    expect([330, -210, 0, 321.17].map(clockOffset)).toEqual(['+5:30', '-3:30', '+0:00', '+5:21']);
    expect([15.5, 0.05, 29.9999].map(degrees)).toEqual(['15°30′', '0°03′', '29°59′']);
  });
});

describe('the birth form', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  const choosePlace = async () => {
    fireEvent.change(screen.getByLabelText('Place of birth'), { target: { value: 'Del' } });
    await act(() => jest.advanceTimersByTimeAsync(300));
    fireEvent.click(screen.getByRole('option', { name: 'Delhi, India' }));
  };

  it('asks for what is missing instead of guessing it', () => {
    const onSubmit = jest.fn();
    render(<BirthForm onSubmit={onSubmit} loading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show my chart' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Please choose the place from the list')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Date of birth'));
  });

  it('sends date, time and the chosen place', async () => {
    jest.spyOn(astrologyApi, 'places').mockResolvedValue([DELHI]);
    const onSubmit = jest.fn();
    render(<BirthForm onSubmit={onSubmit} loading={false} />);
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1990-01-31' } });
    fireEvent.change(screen.getByLabelText('Time of birth'), { target: { value: '00:05' } });
    await choosePlace();
    fireEvent.click(screen.getByRole('button', { name: 'Show my chart' }));
    const { latitude, longitude, timeZone } = DELHI;
    expect(onSubmit).toHaveBeenLastCalledWith({ name: '', place: DELHI, birth: { year: 1990, month: 1, day: 31, hour: 0, minute: 5, latitude, longitude, timeZone } });

    fireEvent.click(screen.getByLabelText("I don't know my birth time"));
    fireEvent.click(screen.getByRole('button', { name: 'Show my chart' }));
    expect(onSubmit.mock.lastCall[0].birth).toEqual({ year: 1990, month: 1, day: 31, latitude, longitude, timeZone });
  });

  it('forgets the place when its text is changed', async () => {
    jest.spyOn(astrologyApi, 'places').mockResolvedValue([DELHI]);
    const onSubmit = jest.fn();
    render(<BirthForm onSubmit={onSubmit} loading={false} />);
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1990-01-31' } });
    fireEvent.click(screen.getByLabelText("I don't know my birth time"));
    await choosePlace();
    fireEvent.change(screen.getByLabelText('Place of birth'), { target: { value: 'Delhi, Ind' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show my chart' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
