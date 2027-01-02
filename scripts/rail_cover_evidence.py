"""Supplement the OSM-only audit with documented whole station pairs.
Run after audit_rail_cover.py, or alone with --write on the shipped packs.
"""
import csv
import gzip
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
CITIES = ROOT / 'client/public/world2/cities'
SOURCES = Path(__file__).with_suffix('.csv')


def apply_evidence(region, pack):
    with SOURCES.open() as f:
        for row in csv.DictReader(f):
            if row['region'] != region:
                continue
            pair, line, code = row['pair'], row['line'], row['cover']
            old = pack['trackCover'][pair][line]
            primary, path = pack['connections'][pair]
            if primary != line:
                path = pack['parallelConnections'][pair][line]
            # A station can have mixed grades. Require the exact service,
            # a uniform documented section and corroborating mapped edges.
            if (code not in ('B', 'U') or not row['source'].startswith('https://')
                    or code not in old or len(path) != len(old) + 1
                    or set(old) - {code, '?'}):
                raise ValueError(f'Review conflicting evidence for {region} {line} {pair}')
            pack['trackCover'][pair][line] = old.replace('?', code)


if __name__ == '__main__':
    files = {}
    count = missing = 0
    for region in 'gz sz dg fs zh zs jm hz zq hk mo'.split():
        file = CITIES / ('shenzhen-metro-access.json.gz' if region == 'sz' else f'transit/{region}-rail.json.gz')
        data = json.loads(gzip.decompress(file.read_bytes()))
        before = json.dumps(data['trackCover'])
        apply_evidence(region, data)
        for lines in data['trackCover'].values():
            for edges in lines.values():
                count += 1
                missing += '?' in edges
        if before != json.dumps(data['trackCover']):
            raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
            files[file] = gzip.compress(raw, mtime=0)
    print(f'{count} station pairs, {missing} partially unknown, {len(files)} packs to update')
    if '--write' in sys.argv:
        for file, compressed in files.items():
            file.write_bytes(compressed)
