'use client';

import { useEffect, useRef, useState } from 'react';
import { astrologyApi, faceReadingPhoto, palmReadingPhoto, type BirthInput } from '@/lib/api/astrology';
import type { WesternChart, BaZiChart, TarotReading, PhysiognomyReading, PalmistryReading } from '@/lib/api/types';
import { NorthIndianChart, SouthIndianChart, WesternChartWheel } from '@/components/charts';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { useAuth } from '@/components/providers/auth-provider';
import { EngineConfigPanel } from '@/components/engine-config-panel';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';
import { useT } from '@/lib/i18n/use-t';
import { humanize } from '@/lib/utils/format';

type ChartStyle = 'north' | 'south' | 'western';

const PLANET_ORDER = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];

export default function AstrologyPage() {
  const t = useT();
  const { user } = useAuth();
  const isStaff = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN'; // Only they can change it.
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
  const [faceExtracted, setFaceExtracted] = useState<string | null>(null);
  const [palm, setPalm] = useState<PalmistryReading | null>(null);
  const [palmExtracted, setPalmExtracted] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Stop the camera stream when the page unmounts.
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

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
      setError(t.message(e instanceof Error ? e.message : 'Failed to compute charts'));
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
      setError(t.message(e instanceof Error ? e.message : 'Tarot draw failed'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Turns any uploaded file into a JPEG still: images pass through
   * (canvas-normalised so webp/heic/etc. become jpeg), videos get their
   * first visible frame extracted after metadata loads.
   */
  const fileToJpeg = (file: File): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const done = (blob: Blob) => {
        URL.revokeObjectURL(objectUrl);
        resolve(blob);
      };
      const fail = (msg: string) => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(msg));
      };

      const draw = (source: HTMLImageElement | HTMLVideoElement, w: number, h: number) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return fail(t('Canvas is not supported in this browser'));
        ctx.drawImage(source, 0, 0, w, h);
        canvas.toBlob(
          (blob) => (blob ? done(blob) : fail(t('Could not convert the file to an image'))),
          'image/jpeg',
          0.9,
        );
      };

      if (file.type.startsWith('image/')) {
        // Pass jpeg through untouched; convert other image types via canvas.
        if (file.type === 'image/jpeg') {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        const img = new Image();
        img.onload = () => draw(img, img.naturalWidth, img.naturalHeight);
        img.onerror = () => fail(t('Could not read the image file'));
        img.src = objectUrl;
        return;
      }

      if (file.type.startsWith('video/')) {
        const video = document.createElement('video');
        video.muted = true;
        video.preload = 'auto';
        video.onloadeddata = () => {
          video.currentTime = Math.min(0.1, video.duration / 2 || 0);
        };
        video.onseeked = () => draw(video, video.videoWidth, video.videoHeight);
        video.onerror = () => fail(t('Could not read the video file'));
        video.src = objectUrl;
        return;
      }

      fail(t('Unsupported file type. Choose an image or a video.'));
    });

  const analyzeFile = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const jpeg = await fileToJpeg(file);
      const result = await faceReadingPhoto(jpeg, 'face.jpg');
      setFace(result.reading);
      setFaceExtracted(
        Object.entries(result.extracted)
          .map(([k, v]) => `${k}: ${v}`)
          .join(', '),
      );
    } catch (e) {
      setError(t.message(e instanceof Error ? e.message : 'Face photo reading failed'));
    } finally {
      setLoading(false);
    }
  };

  const analyzePalmFile = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const jpeg = await fileToJpeg(file);
      const result = await palmReadingPhoto(jpeg, 'palm.jpg');
      setPalm(result.reading);
      setPalmExtracted(
        Object.entries(result.extracted)
          .map(([k, v]) => `${k}: ${v}`)
          .join(', '),
      );
    } catch (e) {
      setError(t.message(e instanceof Error ? e.message : 'Palm photo reading failed'));
    } finally {
      setLoading(false);
    }
  };

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      setCameraActive(true);
      // Attach after the <video> element renders.
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 0);
    } catch {
      setError(t('Camera access was denied or is not available.'));
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setError(t('Camera is not ready yet'));
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      async (blob) => {
        if (blob) await analyzeFile(new File([blob], 'camera.jpg', { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9,
    );
    stopCamera();
  };

  const capturePalmFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setError(t('Camera is not ready yet'));
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      async (blob) => {
        if (blob) await analyzePalmFile(new File([blob], 'camera.jpg', { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9,
    );
    stopCamera();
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
      setError(t.message(e instanceof Error ? e.message : 'Face reading failed'));
    } finally {
      setLoading(false);
    }
  };

  const readPalm = async () => {
    setLoading(true);
    setError(null);
    try {
      const reading = await astrologyApi.palmReading({
        handShape: 'earth',
        palmThickness: 'medium',
        fingerLength: 'long',
        thumbFlexibility: 'strong',
        lifeLine: 'long-deep',
        headLine: 'straight',
        heartLine: 'curved',
        fateLine: 'clear',
      });
      setPalm(reading);
    } catch (e) {
      setError(t.message(e instanceof Error ? e.message : 'Palm reading failed'));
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
    <div className="flex min-h-screen flex-col">
    <SiteHeader />
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{t('Astrology')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('Free Vedic, Western and Chinese (BaZi) charts, tarot, face and palm readings.')}
        </p>
      </header>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t('Birth Details')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {(['year', 'month', 'day', 'hour', 'minute'] as const).map((field) => (
              <div key={field}>
                <Label htmlFor={field}>{t(humanize(field))}</Label>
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
              {t('Compute')}
            </Button>
          </div>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </CardContent>
      </Card>

      <Tabs defaultValue="charts" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="charts">{t('Charts')}</TabsTrigger>
          <TabsTrigger value="bazi">{t('BaZi (Chinese)')}</TabsTrigger>
          <TabsTrigger value="tarot">{t('Tarot')}</TabsTrigger>
          <TabsTrigger value="face">{t('Face Reading')}</TabsTrigger>
          <TabsTrigger value="palm">{t('Palm Reading')}</TabsTrigger>
          {isStaff && <TabsTrigger value="config">{t('Settings')}</TabsTrigger>}
        </TabsList>

        <TabsContent value="charts" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['north', 'south', 'western'] as ChartStyle[]).map((s) => (
              <Button
                key={s}
                variant={style === s ? 'default' : 'outline'}
                size="sm"
                onClick={() => setStyle(s)}
              >
                {s === 'north' ? t('North Indian') : s === 'south' ? t('South Indian') : t('Western Wheel')}
              </Button>
            ))}
          </div>

          {western && style === 'north' && (
            <NorthIndianChart
              input={birth}
              ascendantSign={ascSign}
              houses={housesBySign(western)}
              title={t('North Indian (D1)')}
            />
          )}
          {western && style === 'south' && (
            <SouthIndianChart
              input={birth}
              ascendantSign={ascSign}
              houses={housesBySign(western)}
              title={t('South Indian (Rashi)')}
            />
          )}
          {western && style === 'western' && (
            <WesternChartWheel chart={western} />
          )}

          {western && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs text-muted-foreground">{t('Sun Sign (tropical)')}</div>
                  <div className="text-lg font-semibold">{western.sunSign}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs text-muted-foreground">{t('Moon Sign (tropical)')}</div>
                  <div className="text-lg font-semibold">{western.moonSign}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs text-muted-foreground">{t('Ascendant')}</div>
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
                      <div className="text-xs uppercase text-muted-foreground">{t('{name} pillar', { name: t(humanize(p)) })}</div>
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
                    <span className="font-semibold">{t('Day Master:')}</span> {bazi.dayMaster.stem} ({bazi.dayMaster.element}, {bazi.dayMaster.polarity})
                    {' · '}
                    <span className="font-semibold">{t('Zodiac:')}</span> {bazi.zodiacAnimal}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="tarot" className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder={t('Ask a question (optional)')}
              value={tarotQuestion}
              onChange={(e) => setTarotQuestion(e.target.value)}
            />
            <Button onClick={drawTarot} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('Draw')}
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
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer">
              <input
                type="file"
                accept="image/*,video/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void analyzeFile(file);
                }}
              />
              <span className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('Upload image or video')}
              </span>
            </label>
            {cameraActive ? (
              <Button onClick={captureFrame} disabled={loading}>
                {t('Capture frame')}
              </Button>
            ) : (
              <Button variant="outline" onClick={startCamera}>
                {t('Use camera')}
              </Button>
            )}
            {cameraActive && (
              <Button variant="outline" onClick={stopCamera}>
                {t('Stop camera')}
              </Button>
            )}
            <Button onClick={readFace} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('Read Face (sample features)')}
            </Button>
          </div>
          {cameraActive && (
            <video ref={videoRef} autoPlay playsInline muted className="max-h-72 w-full rounded-md border" />
          )}
          {faceExtracted && (
            <p className="text-xs text-muted-foreground">{t('Detected features — {faceExtracted}', { faceExtracted })}</p>
          )}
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
                  <span className="font-semibold">{t('Strengths:')}</span> {face.strengths.join(' ')}
                </div>
                <div className="text-xs">
                  <span className="font-semibold">{t('Cautions:')}</span> {face.cautions.join(' ')}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="palm" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer">
              <input
                type="file"
                accept="image/*,video/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void analyzePalmFile(file);
                }}
              />
              <span className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('Upload palm image or video')}
              </span>
            </label>
            {cameraActive ? (
              <Button onClick={capturePalmFrame} disabled={loading}>
                {t('Capture frame')}
              </Button>
            ) : (
              <Button variant="outline" onClick={startCamera}>
                {t('Use camera')}
              </Button>
            )}
            {cameraActive && (
              <Button variant="outline" onClick={stopCamera}>
                {t('Stop camera')}
              </Button>
            )}
            <Button onClick={readPalm} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('Read Palm (sample features)')}
            </Button>
          </div>
          {cameraActive && (
            <video ref={videoRef} autoPlay playsInline muted className="max-h-72 w-full rounded-md border" />
          )}
          {palmExtracted && (
            <p className="text-xs text-muted-foreground">{t('Detected features — {palmExtracted}', { palmExtracted })}</p>
          )}
          {palm && (
            <Card>
              <CardContent className="space-y-3 pt-4">
                <p className="text-sm">{palm.summary}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(palm.traitScores).map(([trait, score]) => (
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
                  <span className="font-semibold">{t('Strengths:')}</span> {palm.strengths.join(' ')}
                </div>
                <div className="text-xs">
                  <span className="font-semibold">{t('Cautions:')}</span> {palm.cautions.join(' ')}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {isStaff && (
          <TabsContent value="config" className="space-y-4">
            <EngineConfigPanel />
          </TabsContent>
        )}
      </Tabs>
    </div>
    <SiteFooter />
    </div>
  );
}