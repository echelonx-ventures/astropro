'use client';

import { useEffect, useState } from 'react';
import { astrologyApi, type BirthInput } from '@/lib/api/astrology';
import type { WesternChart, BaZiChart, TarotReading, PhysiognomyReading } from '@/lib/api/types';
import { NorthIndianChart, SouthIndianChart, WesternChartWheel } from '@/components/charts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';

type ChartStyle = 'north' | 'south' | 'western';

const PLANET_ORDER = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];

export default function AstrologyPage() {
  const [style, setStyle] = useState<ChartStyle>('north');
  const [birth, setBirth] = useState<BirthInput>({
    year: 1990, month: 1, day: 1, hour: 12, minute: 0,
    latitude: 28.6139, longitude: 77.209,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [western, setWestern] = useState<WesternChart | null>(null);
  const [bazi, setBazi] = useState<BaZiChart | null>(null);
  const [tarot, setTarot] = useState<TarotReading | null>(null);
  const [tarotQuestion, setTarotQuestion] = useState('');
  const [face, setFace] = useState<PhysiognomyReading | null>(null);

  const compute = async () => {
    setLoading(true);
    setError(null);
    try {
      const [w, b] = await Promise.all([
        astrologyApi.westernChart(birth),
        astrologyApi.bazi(birth),
      ]);
      setWestern(w);
      setBazi(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to compute charts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    compute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawTarot = async () => {
    setLoading(true);
    setError(null);
    try {
      const seed = `user-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const reading = await astrologyApi.tarotDraw('three-card', seed, tarotQuestion || undefined);
      setTarot(reading);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tarot draw failed');
    } finally {
      setLoading(false);
    }
  };

  const readFace = async () => {
    setLoading(true);
    setError(null);
    try {
      const reading = await astrologyApi.faceReading({
        faceShape: 'oval',
        foreheadHeight: 'high',
        eyeShape: 'almond',
        noseShape: 'straight',
        lipShape: 'full',
        chinShape: 'rounded',
        earSize: 'medium',
        skinTone: 'golden',
      });
      setFace(reading);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Face reading failed');
    } finally {
      setLoading(false);
    }
  };

  // Build the sign-indexed house arrays the chart components expect.
  const housesBySign = (chart: WesternChart | null): string[][] => {
    const result: string[][] = Array.from({ length: 12 }, () => []);
    if (!chart) return result;
    for (const p of chart.planets) {
      const signIdx = PLANET_ORDER.indexOf(p.name) >= 0 ? signIndex(p.sign) : signIndex(p.sign);
      if (signIdx >= 0) result[signIdx].push(glyph(p.name));
    }
    return result;
  };

  const signIndex = (sign: string): number => {
    const names = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
    return names.indexOf(sign);
  };

  const glyph = (name: string): string => {
    const g: Record<string, string> = {
      Sun: 'Su', Moon: 'Mo', Mars: 'Ma', Mercury: 'Me', Jupiter: 'Ju',
      Venus: 'Ve', Saturn: 'Sa', Uranus: 'Ur', Neptune: 'Ne', Pluto: 'Pl',
    };
    return g[name] ?? name.slice(0, 2);
  };

  const ascSign = western ? signIndex(western.ascendantSign) : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold">Astrology Engine</h1>
        <p className="text-sm text-muted-foreground">
          Vedic, Western, Chinese (BaZi), Tarot and face reading — all engines in one place.
        </p>
      </header>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Birth Details</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {(['year', 'month', 'day', 'hour', 'minute'] as const).map((field) => (
              <div key={field}>
                <Label htmlFor={field} className="capitalize">{field}</Label>
                <Input
                  id={field}
                  type="number"
                  value={birth[field]}
                  onChange={(e) => setBirth({ ...birth, [field]: Number(e.target.value) })}
                />
              </div>
            ))}
            <Button onClick={compute} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Compute
            </Button>
          </div>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </CardContent>
      </Card>

      <Tabs defaultValue="charts" className="space-y-4">
        <TabsList>
          <TabsTrigger value="charts">Charts</TabsTrigger>
          <TabsTrigger value="bazi">BaZi (Chinese)</TabsTrigger>
          <TabsTrigger value="tarot">Tarot</TabsTrigger>
          <TabsTrigger value="face">Face Reading</TabsTrigger>
        </TabsList>

        <TabsContent value="charts" className="space-y-4">
          <div className="flex gap-2">
            {(['north', 'south', 'western'] as ChartStyle[]).map((s) => (
              <Button
                key={s}
                variant={style === s ? 'default' : 'outline'}
                size="sm"
                onClick={() => setStyle(s)}
              >
                {s === 'north' ? 'North Indian' : s === 'south' ? 'South Indian' : 'Western Wheel'}
              </Button>
            ))}
          </div>

          {western && style === 'north' && (
            <NorthIndianChart
              input={birth}
              ascendantSign={ascSign}
              houses={housesBySign(western)}
              title="North Indian (D1)"
            />
          )}
          {western && style === 'south' && (
            <SouthIndianChart
              input={birth}
              ascendantSign={ascSign}
              houses={housesBySign(western)}
              title="South Indian (Rashi)"
            />
          )}
          {western && style === 'western' && (
            <WesternChartWheel chart={western} />
          )}

          {western && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs text-muted-foreground">Sun Sign (tropical)</div>
                  <div className="text-lg font-semibold">{western.sunSign}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs text-muted-foreground">Moon Sign (tropical)</div>
                  <div className="text-lg font-semibold">{western.moonSign}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs text-muted-foreground">Ascendant</div>
                  <div className="text-lg font-semibold">{western.ascendantSign}</div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        <TabsContent value="bazi" className="space-y-4">
          {bazi && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(['year', 'month', 'day', 'hour'] as const).map((p) => (
                  <Card key={p}>
                    <CardContent className="pt-4 text-center">
                      <div className="text-xs uppercase text-muted-foreground">{p} pillar</div>
                      <div className="mt-1 text-xl font-bold">
                        {bazi[p].stem} {bazi[p].branch}
                      </div>
                      <Badge variant="outline" className="mt-1">{bazi[p].element}</Badge>
                      <div className="mt-1 text-xs text-muted-foreground">{bazi[p].animal}</div>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <Card>
                <CardContent className="pt-4">
                  <div className="text-sm">
                    <span className="font-semibold">Day Master:</span> {bazi.dayMaster.stem} ({bazi.dayMaster.element}, {bazi.dayMaster.polarity})
                    {' · '}
                    <span className="font-semibold">Zodiac:</span> {bazi.zodiacAnimal}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="tarot" className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="Ask a question (optional)"
              value={tarotQuestion}
              onChange={(e) => setTarotQuestion(e.target.value)}
            />
            <Button onClick={drawTarot} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Draw
            </Button>
          </div>
          {tarot && (
            <div className="grid gap-3 sm:grid-cols-3">
              {tarot.cards.map((drawn) => (
                <Card key={drawn.index}>
                  <CardContent className="pt-4">
                    <div className="text-xs uppercase text-muted-foreground">{drawn.position}</div>
                    <div className="mt-1 font-semibold">{drawn.card.name}</div>
                    <Badge variant={drawn.orientation === 'reversed' ? 'destructive' : 'secondary'}>
                      {drawn.orientation}
                    </Badge>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {drawn.orientation === 'reversed' ? drawn.card.reversed : drawn.card.upright}
                    </p>
                  </CardContent>
                </Card>
              ))}
              <p className="col-span-full text-sm text-muted-foreground">{tarot.synthesis}</p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="face" className="space-y-4">
          <Button onClick={readFace} disabled={loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Read Face (sample features)
          </Button>
          {face && (
            <Card>
              <CardContent className="space-y-3 pt-4">
                <p className="text-sm">{face.summary}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(face.traitScores).map(([trait, score]) => (
                    <div key={trait} className="flex items-center gap-2">
                      <span className="w-32 text-xs capitalize">{trait}</span>
                      <div className="h-2 flex-1 rounded bg-stone-100">
                        <div
                          className="h-2 rounded bg-primary"
                          style={{ width: `${score}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-xs">{score}</span>
                    </div>
                  ))}
                </div>
                <div className="text-xs">
                  <span className="font-semibold">Strengths:</span> {face.strengths.join(' ')}
                </div>
                <div className="text-xs">
                  <span className="font-semibold">Cautions:</span> {face.cautions.join(' ')}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}