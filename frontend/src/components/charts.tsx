'use client';

import type { WesternChart } from '@/lib/api/types';
import { GRAHA_SHORT, VEDIC_SIGNS, WESTERN_SIGNS } from '@/lib/astrology-names';
import { useT } from '@/lib/i18n/use-t';

/** The chart drawn in three ways: North Indian (fixed houses), South Indian (fixed signs) and the Western wheel. */

export interface VedicDrawing {
  title: string;
  /** Sign of the first house, 0 is Aries: the ascendant, or the sign of the Moon if the time of birth is unknown */
  firstSign: number;
  isAscendantKnown: boolean;
  /** Sign as the API names it: Mesha to Meena */
  planets: { name: string; sign: string; retrograde: boolean }[];
}

function usePlanetsIn({ planets }: VedicDrawing) {
  const t = useT();
  return (sign: number) =>
    planets
      .filter((planet) => planet.name in GRAHA_SHORT && planet.sign === VEDIC_SIGNS[sign])
      .map((planet) => t(GRAHA_SHORT[planet.name]) + (showsRetrograde(planet) ? '℞' : ''));
}

/** Not for the lunar nodes, which nearly always go backwards. */
export const showsRetrograde = ({ name, retrograde }: { name: string; retrograde: boolean }) => retrograde && name !== 'Rahu' && name !== 'Ketu';

/** Middle of each house, from the first at the top on against the clock. The narrow ones take two planets in a line. */
export const NORTH_INDIAN_HOUSES = [
  { x: 150, y: 80, inLine: 3 },
  { x: 80, y: 32, inLine: 3 },
  { x: 32, y: 80, inLine: 2 },
  { x: 80, y: 150, inLine: 3 },
  { x: 32, y: 220, inLine: 2 },
  { x: 80, y: 266, inLine: 3 },
  { x: 150, y: 220, inLine: 3 },
  { x: 220, y: 266, inLine: 3 },
  { x: 268, y: 220, inLine: 2 },
  { x: 220, y: 150, inLine: 3 },
  { x: 268, y: 80, inLine: 2 },
  { x: 220, y: 32, inLine: 3 },
];

export function NorthIndianChart(props: VedicDrawing) {
  const t = useT();
  const planetsIn = usePlanetsIn(props);
  return (
    <figure className="rounded-lg border bg-white p-4 text-stone-900" data-testid="north-indian-chart">
      <figcaption className="mb-2 text-sm font-semibold">{props.title}</figcaption>
      <svg viewBox="0 0 300 300" className="w-full max-w-md" role="img" aria-label={t('Chart drawing. The table below has the same details.')}>
        <g fill="none" stroke="#333" strokeWidth="1.2">
          <rect x="10" y="10" width="280" height="280" />
          <polygon points="150,10 290,150 150,290 10,150" />
          <path d="M10 10L290 290M290 10L10 290" />
        </g>
        {NORTH_INDIAN_HOUSES.map(({ x, y, inLine }, house) => {
          const sign = (props.firstSign + house) % 12;
          const planets = planetsIn(sign);
          const lines = Array.from({ length: Math.ceil(planets.length / inLine) }, (_, line) => planets.slice(line * inLine, (line + 1) * inLine).join(' '));
          const top = y - (lines.length * 12) / 2;
          return (
            <g key={house} textAnchor="middle" data-house={house + 1}>
              <text x={x} y={top + 3} fontSize="9" fill="#92400e">
                {sign + 1}
              </text>
              {lines.map((line, index) => (
                <text key={index} x={x} y={top + 15 + index * 12} fontSize="10.5" fill="#111">
                  {line}
                </text>
              ))}
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs text-stone-600">
        {t('The numbers are the signs: 1 is Mesha (Aries), 12 is Meena (Pisces).')}{' '}
        {props.isAscendantKnown ? t('The ascendant is in the upper middle.') : t('The Moon sign is in the upper middle.')}
      </p>
    </figure>
  );
}

/** Row and column of each sign, from Aries on. Pisces is in the corner at the top left. */
export const SOUTH_INDIAN_CELLS = [[1, 2], [1, 3], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [3, 1], [2, 1], [1, 1]];

export function SouthIndianChart(props: VedicDrawing) {
  const t = useT();
  const planetsIn = usePlanetsIn(props);
  return (
    <figure className="rounded-lg border bg-white p-4 text-stone-900" data-testid="south-indian-chart">
      <figcaption className="mb-2 text-sm font-semibold">{props.title}</figcaption>
      <div className="grid w-full max-w-md grid-cols-4 border-2 border-stone-800">
        {SOUTH_INDIAN_CELLS.map(([row, column], sign) => (
          <div key={sign} data-sign={sign + 1} className="min-h-20 min-w-0 border border-stone-800 p-1" style={{ gridRow: row, gridColumn: column }}>
            <div className="flex justify-between gap-1 text-[10px] text-amber-800">
              <span className="truncate">{t(VEDIC_SIGNS[sign])}</span>
              <span>{((sign - props.firstSign + 12) % 12) + 1}</span>
            </div>
            <div className="mt-1 text-xs leading-tight">
              {sign === props.firstSign && props.isAscendantKnown && <strong>{t('Asc')} </strong>}
              {planetsIn(sign).join(' ')}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-center border border-stone-800 bg-stone-50 text-xs text-stone-600" style={{ gridRow: '2 / 4', gridColumn: '2 / 4' }}>
          {t('Birth chart')}
        </div>
      </div>
      <p className="mt-2 text-xs text-stone-600">
        {props.isAscendantKnown ? t('The small numbers are the houses, counted from the ascendant.') : t('The small numbers are the houses, counted from the Moon.')}
      </p>
    </figure>
  );
}

const GLYPHS: Record<string, string> = {
  Sun: '☉', Moon: '☽', Mars: '♂', Mercury: '☿', Jupiter: '♃',
  Venus: '♀', Saturn: '♄', Uranus: '♅', Neptune: '♆', Pluto: '♇',
  Rahu: '☊', Ketu: '☋',
};
const ASPECT_COLORS: Record<string, string> = { conjunction: '#737373', sextile: '#16a34a', square: '#dc2626', trine: '#2563eb', opposition: '#9333ea' };

const [SIZE, OUTER, ZODIAC, INNER] = [360, 172, 148, 88];

/** The ascendant is on the left, and the signs follow against the clock. */
export function wheelPoint(longitude: number, ascendant: number, radius: number) {
  const angle = ((180 + longitude - ascendant) * Math.PI) / 180;
  return { x: SIZE / 2 + radius * Math.cos(angle), y: SIZE / 2 - radius * Math.sin(angle) };
}

export function WesternChartWheel({ chart }: { chart: WesternChart }) {
  const t = useT();
  const ascendant = chart.houses[0]?.cusp ?? 0;
  const line = (longitude: number, from: number, to: number) => {
    const [a, b] = [wheelPoint(longitude, ascendant, from), wheelPoint(longitude, ascendant, to)];
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };

  // Planets close to each other go on different rings, or they would cover each other.
  const rings: Record<string, number> = {};
  const sorted = [...chart.planets].sort((a, b) => a.longitude - b.longitude);
  sorted.forEach((planet, index) => {
    const before = sorted[index - 1];
    rings[planet.name] = before && planet.longitude - before.longitude < 9 ? (rings[before.name] + 1) % 3 : 0;
  });

  return (
    <figure className="rounded-lg border bg-white p-4 text-stone-900" data-testid="western-wheel">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full max-w-md" role="img" aria-label={t('Chart drawing. The table below has the same details.')}>
        <g fill="none" stroke="#333">
          {[OUTER, ZODIAC, INNER].map((radius) => (
            <circle key={radius} cx={SIZE / 2} cy={SIZE / 2} r={radius} />
          ))}
        </g>
        {WESTERN_SIGNS.map((sign, index) => {
          const middle = wheelPoint(index * 30 + 15, ascendant, (OUTER + ZODIAC) / 2);
          // Along the ring, and never upside down
          const angle = (((180 + index * 30 + 15 - ascendant) % 360) + 360) % 360;
          const turned = angle < 180 ? 90 - angle : 270 - angle;
          return (
            <g key={sign}>
              <line {...line(index * 30, OUTER, ZODIAC)} stroke="#333" />
              <text x={middle.x} y={middle.y} transform={`rotate(${turned} ${middle.x} ${middle.y})`} textAnchor="middle" dominantBaseline="central" fontSize="9" fill="#444">
                {t(sign)}
              </text>
            </g>
          );
        })}
        {chart.houses.map(({ houseNumber, cusp }) => (
          <line key={houseNumber} {...line(cusp, ZODIAC, INNER)} stroke="#888" strokeWidth={houseNumber % 3 === 1 ? 1.5 : 0.5} />
        ))}
        {chart.aspects.map(({ planet1, planet2, type }) => {
          const [a, b] = [planet1, planet2].map((name) => wheelPoint(chart.planets.find((planet) => planet.name === name)!.longitude, ascendant, INNER));
          return <line key={`${planet1} ${planet2}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ASPECT_COLORS[type]} strokeWidth="0.8" />;
        })}
        {chart.planets.map(({ name, longitude, retrograde }) => {
          const { x, y } = wheelPoint(longitude, ascendant, ZODIAC - 11 - rings[name] * 17);
          return (
            <text key={name} x={x} y={y + 4} textAnchor="middle" fontSize="13" fill="#111">
              {GLYPHS[name]}
              {retrograde && <tspan fontSize="8">℞</tspan>}
            </text>
          );
        })}
        {chart.houses.length > 0 && (
          <text x={SIZE / 2 - INNER + 4} y={SIZE / 2 + 3} fontSize="9" fontWeight="bold" fill="#92400e" stroke="#fff" strokeWidth="3" paintOrder="stroke">
            {t('Asc')}
          </text>
        )}
      </svg>
    </figure>
  );
}
