#!/usr/bin/env python3
"""Makes src/modules/astrology/data/places.tsv.gz, the list for the birthplace search.

    python3 scripts/make-places.py cities1000.txt admin1CodesASCII.txt

Both files are from https://download.geonames.org/export/dump/ (unpack the first),
licence CC BY 4.0: the website has to name GeoNames. One line per place, the biggest first:
names to search for, name, name of the state, country code, latitude, longitude, time zone.
"""
import gzip, os, re, sys, unicodedata

LATIN = re.compile(r"^[a-z0-9 .'()-]{2,}$")
HINDI = re.compile(r'^[\u0900-\u097f \-]{2,}$')

SOUTH_ASIA = ('IN', 'PK', 'BD', 'NP', 'LK', 'BT', 'MM', 'AF', 'MV')


def plain(text):
    """Like plainName() in places.service.ts."""
    text = unicodedata.normalize('NFKD', text)
    return ''.join(c for c in text if not 0x300 <= ord(c) <= 0x36f).lower().replace('|', ' ').strip()


def main(cities, states):
    with open(states, encoding='utf-8') as file:
        state_of = dict(line.split('\t')[:2] for line in file)
    places = []
    with open(cities, encoding='utf-8') as file:
        for line in file:
            row = line.rstrip('\n').split('\t')
            # PPLX: part of a town. PPLH, PPLQ, PPLW: no longer there. Without a time zone it is of no use.
            if row[7] in ('PPLX', 'PPLH', 'PPLQ', 'PPLW') or not row[17]:
                continue
            names = [plain(row[1]), plain(row[2])]
            # Other spellings of far-away villages would only make the file big.
            if row[8] in SOUTH_ASIA or int(row[14] or 0) >= 15000:
                names += [n for n in map(plain, row[3].split(',')) if LATIN.match(n) or HINDI.match(n)]
            names = list(dict.fromkeys(n for n in names if n))
            places.append((-int(row[14] or 0), '\t'.join(
                ['|' + '|'.join(names), row[1], state_of.get(f'{row[8]}.{row[10]}', ''), row[8], f'{float(row[4]):.4f}', f'{float(row[5]):.4f}', row[17]])))
    places.sort()
    target = os.path.join(os.path.dirname(__file__), '../src/modules/astrology/data/places.tsv.gz')
    with open(target, 'wb') as raw, gzip.GzipFile(fileobj=raw, mode='wb', compresslevel=9, mtime=0, filename='') as out:
        out.write('\n'.join(line for _, line in places).encode())
    print(len(places), 'places,', os.path.getsize(target), 'bytes')


main(*sys.argv[1:3])
