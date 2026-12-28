'use client';

import type { ReactNode } from 'react';
import { NorthIndianChart, showsRetrograde, SouthIndianChart } from '@/components/charts';
import { usePlaceName } from '@/components/place-search';
import type { BirthDetails } from '@/components/birth-form';
import { Card, CardContent } from '@/components/ui/card';
import type { NatalChart } from '@/lib/api/types';
import { GRAHA_SHORT, VEDIC_SIGNS, WESTERN_SIGNS } from '@/lib/astrology-names';
import { useT } from '@/lib/i18n/use-t';

/** Such as +5:30 */
export function clockOffset(minutes: number): string {
  const size = Math.abs(minutes);
  const whole = Math.floor(size / 60);
  // Before time zones, towns had their own time, such as +5:21:10.
  return `${minutes < 0 ? '-' : '+'}${whole}:${String(Math.floor(size % 60)).padStart(2, '0')}`;
}

/** Such as 15°20′ */
export function degrees(value: number): string {
  const minutes = Math.floor(value * 60);
  return `${Math.floor(minutes / 60)}°${String(minutes % 60).padStart(2, '0')}′`;
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card>
      <CardContent className="pt-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-lg font-semibold">{children}</div>
      </CardContent>
    </Card>
  );
}

/** What was calculated with, so that a wrong entry is noticed. */
export function BirthSummary({ details, chart, isWestern }: { details: BirthDetails; chart: NatalChart; isWestern: boolean }) {
  const t = useT();
  const nameOf = usePlaceName();
  const { year, month, day, hour, minute } = details.birth;
  const at = new Date(Date.UTC(year, month - 1, day, hour ?? 12, minute ?? 0));
  const format = new Intl.DateTimeFormat(t.language, { dateStyle: 'long', ...(chart.birth.isTimeKnown ? { timeStyle: 'short' as const } : {}), timeZone: 'UTC' });
  return (
    <div className="space-y-1 text-sm">
      <p>
        {details.name && <strong>{details.name}: </strong>}
        {t('{date}, {place}. Clocks there: UTC {offset}.', { date: format.format(at), place: nameOf(details.place), offset: clockOffset(chart.birth.offsetMinutes) })}
      </p>
      {chart.birth.isAmbiguous && <p>{t('Clocks were set back that night, so this time came twice. The first one is used.')}</p>}
      {!chart.birth.isTimeKnown && (
        <p>
          {isWestern ? t('Without the time of birth there is no ascendant and there are no houses.') : `${t('Without the time of birth there is no ascendant and there are no planetary periods.')} ${t('The houses are counted from the Moon.')}`}{' '}
          {isWestern
            ? null
            : chart.isMoonSignUncertain
            ? t('The Moon changed its sign on that day, so the Moon sign and nakshatra can be wrong.')
            : chart.isMoonNakshatraUncertain && t('The Moon changed its nakshatra on that day, so the nakshatra can be wrong.')}
        </p>
      )}
    </div>
  );
}

export function VedicChart({ chart, style, timeZone }: { chart: NatalChart; style: 'north' | 'south'; timeZone: string }) {
  const t = useT();
  const planets = chart.planets.filter((planet) => planet.name in GRAHA_SHORT);
  const Drawing = style === 'north' ? NorthIndianChart : SouthIndianChart;
  /** In English with the western name, which more people know. */
  const signName = (sign: string) => {
    const [own, western] = [t(sign), t(WESTERN_SIGNS[VEDIC_SIGNS.indexOf(sign)])];
    return own === western ? own : `${own} (${western})`;
  };
  const date = new Intl.DateTimeFormat(t.language, { dateStyle: 'medium', timeZone });

  const dasha = chart.vimshottariDasha;
  // One line for each main period.
  const mains = (dasha?.periods ?? []).reduce<{ planet: string; from: string; to: string }[]>((lines, { mahadasha, startDate, endDate }) => {
    const last = lines[lines.length - 1];
    if (last?.planet === mahadasha) last.to = endDate;
    else lines.push({ planet: mahadasha, from: startDate, to: endDate });
    return lines;
  }, []);
  const now = new Date().toISOString();

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label={t('Ascendant (Lagna)')}>{chart.ascendantSign ? `${signName(chart.ascendantSign)} ${degrees(chart.ascendant! % 30)}` : t('Unknown')}</Fact>
        <Fact label={t('Moon sign (Rashi)')}>{signName(chart.moonSign)}</Fact>
        <Fact label={t('Nakshatra')}>{t('{name}, pada {pada}', { name: t(chart.moonNakshatra), pada: chart.moonPada })}</Fact>
        <Fact label={t('Current period (Dasha)')}>
          {dasha?.currentMahadasha ? t('{planet} – {sub}', { planet: t(dasha.currentMahadasha), sub: t(dasha.currentAntardasha!) }) : t('Unknown')}
          {dasha?.currentPeriodEnd && <span className="block text-xs font-normal text-muted-foreground">{t('until {date}', { date: date.format(new Date(dasha.currentPeriodEnd)) })}</span>}
        </Fact>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Drawing
          title={style === 'north' ? t('North Indian (D1)') : t('South Indian (Rashi)')}
          firstSign={VEDIC_SIGNS.indexOf(chart.ascendantSign ?? chart.moonSign)}
          isAscendantKnown={chart.ascendantSign !== null}
          planets={planets}
        />
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">{t('Positions of the planets')}</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="p-2">{t('Planet')}</th>
                <th scope="col" className="p-2">{t('Sign')}</th>
                <th scope="col" className="p-2">{t('Degree')}</th>
                <th scope="col" className="p-2">{t('House')}</th>
                <th scope="col" className="p-2">{t('Nakshatra')}</th>
              </tr>
            </thead>
            <tbody>
              {planets.map((planet) => (
                <tr key={planet.name} className="border-b last:border-0">
                  <th scope="row" className="whitespace-nowrap p-2 text-left font-medium">
                    {t(planet.name)}
                    {showsRetrograde(planet) && (
                      <abbr className="ml-1 no-underline" title={t('Retrograde')}>
                        ℞
                      </abbr>
                    )}
                  </th>
                  <td className="p-2">{t(planet.sign)}</td>
                  <td className="p-2 tabular-nums">{degrees(planet.degreeInSign)}</td>
                  <td className="p-2 tabular-nums">{planet.house}</td>
                  <td className="p-2">
                    {t(planet.nakshatra)} {planet.pada}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {mains.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="p-2 text-left font-semibold">{t('Planetary periods (Vimshottari Dasha)')}</caption>
            <tbody>
              {mains.map(({ planet, from, to }) => {
                const isNow = from <= now && now < to;
                return (
                  <tr key={from} className={`border-t ${isNow ? 'bg-accent font-semibold text-accent-foreground' : ''}`}>
                    <th scope="row" className="p-2 text-left font-medium">
                      {t(planet)} {isNow && <span className="text-xs">({t('now')})</span>}
                    </th>
                    <td className="p-2 tabular-nums">
                      {date.format(new Date(from))} – {date.format(new Date(to))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
