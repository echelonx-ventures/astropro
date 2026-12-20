import { api } from './client';
import type { WesternChart, BaZiChart, TarotReading, TarotDeck, PhysiognomyReading, ChineseCompatibility, AstrologyConfig } from './types';

export interface BirthInput {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  latitude?: number;
  longitude?: number;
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

export const astrologyApi = {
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
    personA: BirthInput,
    personB: BirthInput,
  ): Promise<ChineseCompatibility> {
    return api.post('/astrology/chinese-compatibility', { personA, personB });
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

  async config(): Promise<AstrologyConfig> {
    return api.get('/astrology/config');
  },
};

/**
 * Uploads a face photo (or a still frame extracted from a video) for AI
 * face reading. Uses raw fetch with FormData so the browser sets the
 * multipart boundary itself; no Content-Type header is forced.
 */
export async function faceReadingPhoto(file: Blob, filename = 'photo.jpg'): Promise<FacePhotoResult> {
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
  const form = new FormData();
  form.append('file', file, filename);

  const response = await fetch(`${API_URL}/astrology/face-reading/photo`, {
    method: 'POST',
    body: form,
    credentials: 'include',
  });

  let data: { data?: FacePhotoResult; message?: string } | null = null;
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

  return (data as { data: FacePhotoResult }).data;
}