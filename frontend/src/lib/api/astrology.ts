import { API_URL } from '@/lib/api-url';
import { api } from './client';
import type { NatalChart, WesternChart, BaZiChart, TarotReading, TarotDeck, PhysiognomyReading, PalmistryReading, ChineseCompatibility, AstrologyConfig } from './types';

export interface BirthInput {
  year: number;
  month: number;
  day: number;
  /** Left out if the time of birth is unknown */
  hour?: number;
  minute?: number;
  latitude: number;
  longitude: number;
  timeZone: string;
}

export interface Place {
  name: string;
  state: string;
  /** Two letters */
  country: string;
  latitude: number;
  longitude: number;
  timeZone: string;
}

export interface FaceFeatures {
  faceShape: string;
  foreheadHeight: string;
  eyeShape: string;
  noseShape: string;
  lipShape: string;
  chinShape: string;
  earSize: string;
  skinTone: string;
}

export interface FacePhotoResult {
  extracted: FaceFeatures;
  reading: PhysiognomyReading;
}

export interface PalmFeatures {
  handShape: string;
  palmThickness: string;
  fingerLength: string;
  thumbFlexibility: string;
  lifeLine: string;
  headLine: string;
  heartLine: string;
  fateLine: string;
}

export interface PalmPhotoResult {
  extracted: PalmFeatures;
  reading: PalmistryReading;
}

export const astrologyApi = {
  async places(q: string): Promise<Place[]> {
    return api.post('/astrology/places', { q });
  },

  async natalChart(input: BirthInput): Promise<NatalChart> {
    return api.post('/astrology/natal-chart', input);
  },

  async westernChart(input: BirthInput): Promise<WesternChart> {
    return api.post('/astrology/western-chart', input);
  },

  async bazi(input: BirthInput): Promise<BaZiChart> {
    return api.post('/astrology/bazi', input);
  },

  async chineseZodiac(year: number): Promise<{ animal: string }> {
    return api.post('/astrology/chinese-zodiac', { year });
  },

  async chineseCompatibility(
    chartA: BirthInput,
    chartB: BirthInput,
  ): Promise<ChineseCompatibility> {
    return api.post('/astrology/chinese-compatibility', { chartA, chartB });
  },

  async tarotDraw(
    spread: string,
    seed: string,
    question?: string,
  ): Promise<TarotReading> {
    return api.post('/astrology/tarot-draw', { spread, seed, question });
  },

  async tarotDeck(): Promise<TarotDeck> {
    return api.get('/astrology/tarot-deck');
  },

  async faceReading(features: FaceFeatures): Promise<PhysiognomyReading> {
    return api.post('/astrology/face-reading', features);
  },

  async palmReading(features: PalmFeatures): Promise<PalmistryReading> {
    return api.post('/astrology/palm-reading', features);
  },

  async config(): Promise<AstrologyConfig> {
    return api.get('/astrology/config');
  },

  async overrideConfig(settings: Record<string, unknown>): Promise<AstrologyConfig> {
    return api.post('/astrology/config/override', settings);
  },

  async resetConfig(): Promise<AstrologyConfig> {
    return api.post('/astrology/config/reset', {});
  },
};

/**
 * Uploads a face photo (or a still frame extracted from a video) for AI
 * face reading. Uses raw fetch with FormData so the browser sets the
 * multipart boundary itself; no Content-Type header is forced.
 */
export async function faceReadingPhoto(file: Blob, filename = 'photo.jpg'): Promise<FacePhotoResult> {
  return uploadPhoto<FacePhotoResult>('/astrology/face-reading/photo', file, filename);
}

/**
 * Uploads a palm photo (or a still frame extracted from a video) for AI
 * palm reading.
 */
export async function palmReadingPhoto(file: Blob, filename = 'palm.jpg'): Promise<PalmPhotoResult> {
  return uploadPhoto<PalmPhotoResult>('/astrology/palm-reading/photo', file, filename);
}

/** Shared multipart upload: raw fetch with FormData, unwraps the {data} envelope. */
async function uploadPhoto<T>(path: string, file: Blob, filename: string): Promise<T> {
  const form = new FormData();
  form.append('file', file, filename);

  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    body: form,
    credentials: 'include',
  });

  let data: { data?: T; message?: string } | null = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON error body handled below.
  }

  if (!response.ok) {
    const message =
      data?.message || `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return (data as { data: T }).data;
}