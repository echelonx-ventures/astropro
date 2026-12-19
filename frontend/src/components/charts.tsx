'use client';

/**
 * Chart rendering components for the astrology engine:
 *  - NorthIndianChart (diamond style, fixed houses)
 *  - SouthIndianChart (square style, fixed signs)
 *  - WesternChartWheel (tropical zodiac wheel with aspects)
 */

import type { WesternChart } from '@/lib/api/types';

const SIGN_SHORT = [
  'Ari', 'Tau', 'Gem', 'Can', 'Leo', 'Vir',
  'Lib', 'Sco', 'Sag', 'Cap', 'Aqr', 'Pis',
];

const SIGN_COLOR: Record<string, string> = {
  Aries: 'text-red-600',
  Taurus: 'text-green-600',
  Gemini: 'text-yellow-600',
  Cancer: 'text-blue-600',
  Leo: 'text-orange-600',
  Virgo: 'text-emerald-600',
  Libra: 'text-pink-600',
  Scorpio: 'text-red-700',
  Sagittarius: 'text-purple-600',
  Capricorn: 'text-stone-600',
  Aquarius: 'text-cyan-600',
  Pisces: 'text-indigo-600',
};

interface ChartInput {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface NorthIndianChartProps {
  input: ChartInput;
  /** Ascendant sign index (0..11) in sidereal zodiac */
  ascendantSign: number;
  /** Planet placements: sign index (0..11) -> planet short names */
  houses: string[][];
  title?: string;
}

export interface SouthIndianChartProps {
  input: ChartInput;
  ascendantSign: number;
  houses: string[][];
  title?: string;
}

export interface WesternWheelProps {
  chart: WesternChart;
  size?: number;
}

/**
 * North Indian style chart: fixed diamond grid (house 1 is the top centre
 * diamond; the other houses follow counter-clockwise). Signs are fixed,
 * houses rotate with the ascendant.
 */
export function NorthIndianChart({ ascendantSign, houses, title }: NorthIndianChartProps) {
  const signAt = (idx: number) => (ascendantSign + idx) % 12;

  return (
    <div className="rounded-lg border bg-white p-4" data-testid="north-indian-chart">
      {title && <h3 className="mb-2 text-sm font-semibold">{title}</h3>}
      <svg viewBox="0 0 300 300" className="w-full max-w-md">
        {/* Outer square */}
        <rect x="10" y="10" width="280" height="280" fill="none" stroke="#333" strokeWidth="1.5" />
        {/* Inner diamond (rotated square) */}
        <polygon points="150,10 290,150 150,290 10,150" fill="none" stroke="#333" strokeWidth="1.5" />
        {/* Diagonals */}
        <line x1="10" y1="10" x2="290" y2="290" stroke="#333" strokeWidth="0.75" />
        <line x1="290" y1="10" x2="10" y2="290" stroke="#333" strokeWidth="0.75" />

        {/* House labels — positions follow the fixed house order */}
        {houseCells().map((cell, i) => {
          const signIdx = signAt(i);
          const planets = houses[signIdx] ?? [];
          return (
            <g key={i}>
              <text x={cell.x} y={cell.y} textAnchor="middle" fontSize="9" fill="#666">
                {SIGN_SHORT[signIdx]}
              </text>
              <text x={cell.x} y={cell.y + 11} textAnchor="middle" fontSize="10" fill="#111">
                {planets.join(' ')}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** North Indian house cell centres (house 1 = top diamond). */
function houseCells(): { x: number; y: number }[] {
  return [
    { x: 150, y: 60 },   // H1  top diamond
    { x: 90, y: 85 },    // H2  top-left triangle
    { x: 150, y: 150 },  // H3  centre
    { x: 210, y: 85 },   // H4  top-right triangle
    { x: 40, y: 150 },   // H5  left triangle
    { x: 90, y: 215 },   // H6  bottom-left
    { x: 150, y: 250 },  // H7  bottom diamond
    { x: 210, y: 215 },  // H8  bottom-right
    { x: 260, y: 150 },  // H9  right triangle
    { x: 40, y: 40 },    // H10 top-left corner
    { x: 260, y: 40 },   // H11 top-right corner
    { x: 150, y: 105 },  // H12 upper centre
  ];
}

/**
 * South Indian style chart: fixed square grid where signs never move —
 * Aries is always the top-left cell; houses rotate with the ascendant.
 */
export function SouthIndianChart({ ascendantSign, houses, title }: SouthIndianChartProps) {
  // Grid: 4x4 with the centre 2x2 removed (standard South Indian layout).
  const cells = [
    // [row, col] for the 12 cells, reading order
    [0, 0], [0, 1], [0, 2], [0, 3],
    [1, 3], [2, 3],
    [3, 3], [3, 2], [3, 1], [3, 0],
    [2, 0], [1, 0],
  ];

  return (
    <div className="rounded-lg border bg-white p-4" data-testid="south-indian-chart">
      {title && <h3 className="mb-2 text-sm font-semibold">{title}</h3>}
      <div className="grid w-full max-w-md grid-cols-4 border-2 border-stone-800">
        {cells.map(([row, col], i) => {
          // Cell i holds sign i (fixed signs), houses rotate with ascendant.
          const signIdx = i;
          const houseNo = ((signIdx - ascendantSign + 12) % 12) + 1;
          const planets = houses[signIdx] ?? [];
          return (
            <div
              key={i}
              className="relative h-20 border border-stone-800 p-1"
              style={{ gridColumnStart: col + 1, gridRowStart: row + 1 }}
            >
              <span className={`text-[9px] font-semibold ${SIGN_COLOR[SIGN_SHORT[signIdx]] ? '' : ''}`}>
                {SIGN_SHORT[signIdx]}
              </span>
              <span className="absolute bottom-0.5 right-1 text-[8px] text-stone-400">H{houseNo}</span>
              <div className="mt-1 text-[10px] leading-tight">{planets.join(' ')}</div>
            </div>
          );
        })}
        {/* Centre block (2x2) */}
        <div
          className="flex items-center justify-center border border-stone-800 bg-stone-50 text-[9px] text-stone-500"
          style={{ gridColumnStart: 2, gridColumnEnd: 4, gridRowStart: 2, gridRowEnd: 4 }}
        >
          <div className="text-center">
            <div className="font-semibold">Rashi</div>
            <div>Chakra</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Western chart wheel: tropical zodiac ring with planets placed by
 * longitude, house cusps as spokes, and aspect lines in the inner circle.
 */
export function WesternChartWheel({ chart, size = 360 }: WesternWheelProps) {
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.48;
  const rZodiac = size * 0.42;
  const rHouse = size * 0.36;
  const rAspect = size * 0.3;

  // Polar helper: longitude 0 (Aries) at the left (9 o'clock), counter-clockwise.
  const polar = (lon: number, radius: number) => {
    const rad = ((180 - lon) * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy - radius * Math.sin(rad) };
  };

  const aspectColors: Record<string, string> = {
    conjunction: '#999',
    sextile: '#4ade80',
    square: '#f87171',
    trine: '#60a5fa',
    opposition: '#c084fc',
  };

  return (
    <div className="rounded-lg border bg-white p-4" data-testid="western-wheel">
      <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size }}>
        {/* Zodiac ring */}
        <circle cx={cx} cy={cy} r={rOuter} fill="none" stroke="#333" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={rZodiac} fill="none" stroke="#333" strokeWidth="1" />
        {SIGN_SHORT.map((s, i) => {
          const a = polar(i * 30, rOuter);
          const b = polar(i * 30, rZodiac);
          const mid = polar(i * 30 + 15, (rOuter + rZodiac) / 2);
          return (
            <g key={i}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#333" strokeWidth="0.75" />
              <text x={mid.x} y={mid.y} textAnchor="middle" fontSize="8" fill="#555">{s}</text>
            </g>
          );
        })}

        {/* House spokes */}
        <circle cx={cx} cy={cy} r={rHouse} fill="none" stroke="#888" strokeWidth="0.75" />
        {chart.houses.map((h) => {
          const a = polar(h.cusp, rHouse);
          const b = polar(h.cusp, rZodiac);
          return <line key={h.houseNumber} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#888" strokeWidth="0.5" />;
        })}

        {/* Aspect lines */}
        <circle cx={cx} cy={cy} r={rAspect} fill="none" stroke="#ddd" strokeWidth="0.5" />
        {chart.aspects.map((asp, i) => {
          const p1 = chart.planets.find(p => p.name === asp.planet1);
          const p2 = chart.planets.find(p => p.name === asp.planet2);
          if (!p1 || !p2) return null;
          const a = polar(p1.longitude, rAspect);
          const b = polar(p2.longitude, rAspect);
          return (
            <line
              key={i}
              x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={aspectColors[asp.type] ?? '#999'}
              strokeWidth="0.75"
              opacity="0.7"
            />
          );
        })}

        {/* Planets */}
        {chart.planets.map((p) => {
          const pos = polar(p.longitude, rZodiac - 8);
          return (
            <text
              key={p.name}
              x={pos.x}
              y={pos.y}
              textAnchor="middle"
              fontSize="9"
              fill="#111"
            >
              {planetGlyph(p.name)}
              {p.retrograde ? '℞' : ''}
            </text>
          );
        })}

        {/* Ascendant marker */}
        {chart.houses[0] && (() => {
          const pos = polar(chart.houses[0].cusp, rHouse);
          return (
            <text x={pos.x} y={pos.y - 3} textAnchor="middle" fontSize="8" fill="#b45309" fontWeight="bold">
              ASC
            </text>
          );
        })()}
      </svg>
    </div>
  );
}

function planetGlyph(name: string): string {
  const glyphs: Record<string, string> = {
    Sun: '☉', Moon: '☽', Mars: '♂', Mercury: '☿', Jupiter: '♃',
    Venus: '♀', Saturn: '♄', Uranus: '♅', Neptune: '♆', Pluto: '♇',
    Rahu: '☊', Ketu: '☋',
  };
  return glyphs[name] ?? name.slice(0, 2);
}