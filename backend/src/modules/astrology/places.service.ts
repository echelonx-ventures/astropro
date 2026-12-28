import { Injectable } from '@nestjs/common';
import { readFile } from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import { gunzip } from 'zlib';

export interface Place {
  name: string;
  /** Such as Kerala. Empty where there is none. */
  state: string;
  /** Two letters */
  country: string;
  latitude: number;
  longitude: number;
  timeZone: string;
}

const MOST = 8;

/** Without accents and capital letters. scripts/make-places.py does the same. */
export const plainName = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[|\t\n]/g, ' ')
    .trim();

/**
 * Finds places of birth in a list of our own, so nobody's birth details go to
 * another company. The list is from GeoNames (CC BY 4.0), the biggest places first.
 */
@Injectable()
export class PlacesService {
  private list?: Promise<string>;

  private async load(): Promise<string> {
    const file = await readFile(path.join(__dirname, 'data/places.tsv.gz'));
    return `\n${(await promisify(gunzip)(file)).toString('utf8')}\n`;
  }

  async find(text: string): Promise<Place[]> {
    // "Puri, Odisha" also works.
    const [name, ...rest] = text.split(',').map(plainName);
    const area = rest.join(' ').trim();
    if (name.length < 2) return [];
    this.list ??= this.load();
    const list = await this.list.catch((error) => {
      this.list = undefined;
      throw error;
    });

    const [exact, others]: [Place[], Place[]] = [[], []];
    // Names start with a bar. One long text takes far less memory than 160,000 objects.
    for (let at = list.indexOf(`|${name}`); at !== -1 && exact.length < MOST; ) {
      const start = list.lastIndexOf('\n', at) + 1;
      const end = list.indexOf('\n', at);
      const [names, title, state, country, latitude, longitude, timeZone] = list.slice(start, end).split('\t');
      const isExact = `${names}|`.includes(`|${name}|`);
      if ((!area || plainName(`${state} ${country}`).includes(area)) && (isExact || others.length < MOST)) {
        (isExact ? exact : others).push({ name: title, state, country, latitude: Number(latitude), longitude: Number(longitude), timeZone });
      }
      at = list.indexOf(`|${name}`, end);
    }
    return [...exact, ...others].slice(0, MOST);
  }
}
