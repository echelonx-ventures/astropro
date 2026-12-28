'use client';

import { useEffect, useState } from 'react';
import { astrologyApi } from '@/lib/api/astrology';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Loader2, Settings, RotateCcw } from 'lucide-react';

interface ConfigField {
  key: string;
  label: string;
  type: 'select' | 'number' | 'boolean' | 'text';
  options?: string[];
  /** What the options mean, where they are only letters */
  names?: Record<string, string>;
  description: string;
  min?: number;
  max?: number;
}

const CONFIG_FIELDS: ConfigField[] = [
  { key: 'ayanamsa', label: 'Ayanamsa', type: 'select', options: ['Lahiri', 'Krishnamurti', 'Raman', 'Fagan', 'None'], description: 'Where the Indian zodiac starts. Lahiri is the official one in India.' },
  { key: 'lunarNode', label: 'Rahu and Ketu', type: 'select', options: ['True', 'Mean'], description: 'True or average position of the lunar nodes' },
  { key: 'houseSystem', label: 'House System', type: 'select', options: ['P', 'K', 'W', 'E', 'R'], names: { P: 'Placidus', K: 'Koch', W: 'Whole sign', E: 'Equal', R: 'Regiomontanus' }, description: 'Houses of the Western chart. Indian charts always use whole signs.' },
  { key: 'zodiacSystem', label: 'Zodiac System', type: 'select', options: ['Tropical', 'Sidereal', 'Constellation'], description: 'Zodiac type for Western chart' },
  { key: 'chineseCalendar', label: 'Chinese Calendar', type: 'select', options: ['Standard', 'Solar', 'Lunar'], description: 'When the year begins. Solar: about 4 February. Lunar: Chinese New Year. Standard: pillars solar, animal lunar.' },
  { key: 'horoscopeLimit', label: 'Horoscope Limit', type: 'number', description: 'Max daily/weekly readings', min: 1, max: 31 },
  { key: 'muhurtaWindows', label: 'Muhurta Windows', type: 'number', description: 'Number of auspicious time windows', min: 1, max: 100 },
  { key: 'westernIncludeNodes', label: 'Include Nodes (Western)', type: 'boolean', description: 'Show Rahu/Ketu in Western chart' },
  { key: 'tarotDeck', label: 'Tarot Deck', type: 'select', options: ['Marseille', 'Rider-Waite', 'Thoth'], description: 'Which tarot deck to use' },
  { key: 'tarotReversedChance', label: 'Reversed Chance', type: 'number', description: 'Probability of reversed cards (0–1)', min: 0, max: 1 },
  { key: 'physiognomySchool', label: 'Physiognomy School', type: 'select', options: ['Samudrika', 'Chinese', 'Western'], description: 'Face reading tradition' },
  { key: 'palmistrySchool', label: 'Palmistry School', type: 'select', options: ['Hast Rekha', 'Chinese', 'Western'], description: 'Palm reading tradition' },
  { key: 'westernAspectOrbs', label: 'Western Aspect Orbs', type: 'text', description: 'JSON object of aspect orbs (e.g. {"conjunction":8})' },
  { key: 'chineseElementCycle', label: 'Chinese Element Cycle', type: 'select', options: ['generative', 'destructive'], description: 'How element cycles score in compatibility' },
];

export function EngineConfigPanel() {
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localEdits, setLocalEdits] = useState<Record<string, unknown>>({});

  useEffect(() => {
    loadConfig();
  }, []);

  async function loadConfig() {
    try {
      const res = await astrologyApi.config();
      setSettings(res.settings);
      setLocalEdits({});
    } catch {
      // Use defaults if API fails (not authenticated)
      setSettings({});
    } finally {
      setLoading(false);
    }
  }

  function getValue(key: string): unknown {
    if (key in localEdits) return localEdits[key];
    return settings[key];
  }

  function setValue(key: string, value: unknown) {
    setLocalEdits((prev) => ({ ...prev, [key]: value }));
  }

  const hasChanges = Object.keys(localEdits).length > 0;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const orbs = localEdits.westernAspectOrbs;
      const res = await astrologyApi.overrideConfig(typeof orbs === 'string' ? { ...localEdits, westernAspectOrbs: JSON.parse(orbs) } : localEdits);
      setSettings(res.settings);
      setLocalEdits({});
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    setError(null);
    try {
      const res = await astrologyApi.resetConfig();
      setSettings(res.settings);
      setLocalEdits({});
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to reset settings');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Engine Configuration
          </CardTitle>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={handleReset} disabled={saving}>
              <RotateCcw className="mr-1 h-3 w-3" />
              Reset Defaults
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving || !hasChanges}>
              {saving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </div>
        {hasChanges && (
          <Badge variant="secondary">
            {Object.keys(localEdits).length} unsaved change{Object.keys(localEdits).length !== 1 ? 's' : ''}
          </Badge>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CONFIG_FIELDS.map((field) => {
            const value = getValue(field.key);
            return (
              <div key={field.key} className="space-y-1">
                <Label htmlFor={field.key} className="text-sm font-medium">
                  {field.label}
                </Label>
                {field.description && (
                  <p className="text-xs text-muted-foreground">{field.description}</p>
                )}
                {field.type === 'select' && field.options && (
                  <select
                    id={field.key}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                    value={String(value ?? '')}
                    onChange={(e) => setValue(field.key, e.target.value)}
                  >
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>{field.names?.[opt] ?? opt}</option>
                    ))}
                  </select>
                )}
                {field.type === 'boolean' && (
                  <select
                    id={field.key}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                    value={String(value ?? false)}
                    onChange={(e) => setValue(field.key, e.target.value === 'true')}
                  >
                    <option value="false">False</option>
                    <option value="true">True</option>
                  </select>
                )}
                {field.type === 'number' && (
                  <Input
                    id={field.key}
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.max === 1 ? '0.01' : '1'}
                    value={String(value ?? '')}
                    onChange={(e) => {
                      const num = field.max === 1 ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
                      setValue(field.key, isNaN(num) ? e.target.value : num);
                    }}
                  />
                )}
                {field.type === 'text' && (
                  <Input
                    id={field.key}
                    value={typeof value === 'object' && value ? JSON.stringify(value) : String(value ?? '')}
                    onChange={(e) => setValue(field.key, e.target.value)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}