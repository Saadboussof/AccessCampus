"""Generate deterministic, explicitly fictional AccessCampus demonstration data.

Python standard library only. Run from any directory; never touches real seed data.
"""
import hashlib
import json
import math
import random
from statistics import median
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data' / 'synthetic'
SEED = 20261118
LOT = 'demo-taounate-v2'


def save(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def distance(a, b):
    # Spherical approximation only. Production uses WGS84 ellipsoidal geography.
    x1, y1, x2, y2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    h = math.sin((y2-y1)/2)**2 + math.cos(y1)*math.cos(y2)*math.sin((x2-x1)/2)**2
    return 6371008.8 * 2 * math.asin(math.sqrt(min(1, h)))


def feature(fid, commune, name, xy, **extra):
    return {'type': 'Feature', 'geometry': None if xy is None else {'type': 'Point', 'coordinates': xy},
            'properties': {'id': fid, 'commune_id': commune, 'name': name, 'lot_id': LOT,
                           'is_synthetic': True, 'coordinate_status': 'synthetic' if xy else 'missing',
                           'source_id': 'GEN-DEMO', **extra}}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rng = random.Random(SEED)
    # Arbitrary scenario anchors in the Taounate area: no real administrative centroids.
    anchors = [('PILOT-01', [-4.65, 34.49]), ('PILOT-02', [-4.45, 34.59]),
               ('PILOT-03', [-4.47, 34.51]), ('PILOT-04', [-4.56, 34.43]),
               ('DEMO-05', [-4.71, 34.58]), ('DEMO-06', [-4.57, 34.59]),
               ('DEMO-07', [-4.38, 34.44])]
    sector_labels = ['West', 'Northeast', 'East', 'South', 'Northwest', 'North-central', 'Southeast']
    origins, schools, territories = [], [], []
    for ci, (cid, center) in enumerate(anchors):
        west, east = [round(center[0] + dx, 6) for dx in (-0.040, 0.040)]
        south, north = [round(center[1] + dy, 6) for dy in (-0.038, 0.038)]
        ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
        # Spherical rectangle area for demonstration only.
        area = (6371.0088 ** 2 * math.radians(east - west)
                * (math.sin(math.radians(north)) - math.sin(math.radians(south))))
        territories.append({
            'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [ring]},
            'properties': {'id': cid, 'name': f'Sector {ci + 1} · {sector_labels[ci]}',
                           'lot_id': LOT, 'is_synthetic': True, 'source_id': 'GEN-DEMO',
                           'area_km2': area, 'boundary_status': 'synthetic_rectangle'},
        })
        for i in range(15):
            xy = [round(center[0] + rng.uniform(-0.038, 0.038), 6),
                  round(center[1] + rng.uniform(-0.036, 0.036), 6)]
            origins.append(feature(f'SYN-ORI-{ci*15+i+1:03}', cid,
                                   f'Origine fictive {ci*15+i+1:03}', xy,
                                   population_synthetic=rng.randint(80, 900), population_year=None,
                                   population_status='synthetic_scenario_not_rgph'))
        for i in range(4):
            xy = [round(center[0] + rng.uniform(-0.025, 0.025), 6),
                  round(center[1] + rng.uniform(-0.025, 0.025), 6)]
            cycle = 'college' if i < 3 or ci == 3 else 'lycee'
            # IDs 017 and 018 belong to the original unlocated records.
            number = ci * 4 + i + 1 + (2 if ci >= 4 else 0)
            schools.append(feature(f'SYN-SCH-{number:03}', cid,
                                   f'Etablissement fictif {number:03}', xy, cycle=cycle,
                                   sector='public_synthetic'))
    # Valid catalog records without usable locations, one per cycle.
    schools.extend([feature('SYN-SCH-017', 'PILOT-01', 'College fictif sans position', None,
                            cycle='college', sector='public_synthetic'),
                    feature('SYN-SCH-018', 'PILOT-02', 'Lycee fictif sans position', None,
                            cycle='lycee', sector='public_synthetic')])
    save('origins.geojson', {'type': 'FeatureCollection', 'features': origins})
    save('schools.geojson', {'type': 'FeatureCollection', 'features': schools})
    save('territories.geojson', {'type': 'FeatureCollection', 'features': territories})
    measures = []
    for origin in origins:
        for cycle in ['college', 'lycee']:
            candidates = [s for s in schools if s['geometry'] and s['properties']['cycle'] == cycle]
            nearest = min(candidates, key=lambda s: (distance(origin['geometry']['coordinates'],
                          s['geometry']['coordinates']), s['properties']['id']))
            d = distance(origin['geometry']['coordinates'], nearest['geometry']['coordinates'])
            measures.append({'lot_id': LOT, 'origin_id': origin['properties']['id'], 'cycle': cycle,
                             'school_id': nearest['properties']['id'], 'distance_m': d,
                             'threshold_m': 5000, 'within_threshold_demo': d <= 5000,
                             'method': 'haversine_sphere_demo', 'is_synthetic': True,
                             'coverage_status': 'synthetic_scenario_only',
                             'territorial_decision_status': 'indeterminate_real_world'})
    save('proximity_demo.json', measures)
    aggregates = []
    for territory in territories:
        cid = territory['properties']['id']
        area = territory['properties']['area_km2']
        group_origins = [f['properties']['id'] for f in origins
                         if f['properties']['commune_id'] == cid]
        for cycle in ('college', 'lycee'):
            sites = [f for f in schools if f['properties']['commune_id'] == cid
                     and f['properties']['cycle'] == cycle]
            group = [m for m in measures if m['origin_id'] in group_origins and m['cycle'] == cycle]
            aggregates.append({
                'lot_id': LOT, 'commune_id': cid, 'cycle': cycle, 'is_synthetic': True,
                'threshold_m': 5000, 'coverage_status': 'synthetic_scenario_only',
                'site_count': len(sites), 'located_site_count': sum(f['geometry'] is not None for f in sites),
                'area_km2': area, 'sites_per_100_km2': 100 * len(sites) / area,
                'origin_count': len(group), 'median_distance_m': median(m['distance_m'] for m in group),
                'beyond_threshold_count_demo': sum(not m['within_threshold_demo'] for m in group),
                'indeterminate_real_world_count': len(group), 'sites_per_10000_inhabitants': None,
            })
    save('indicators_demo.json', aggregates)
    save('quality_cases.json', [
        {'case': 'duplicate_source_id', 'input_ids': ['X1', 'X1'], 'expected': 'quarantine_or_review'},
        {'case': 'invalid_latitude', 'coordinates': [-4.5, 134.5], 'expected': 'quarantine_point'},
        {'case': 'swapped_axes', 'coordinates': [34.5, -4.5], 'expected': 'outside_pilot_review'},
        {'case': 'unknown_commune', 'commune_id': 'UNKNOWN', 'expected': 'quarantine_relation'},
        {'case': 'threshold', 'distance_m': 4999, 'expected_within': True},
        {'case': 'threshold', 'distance_m': 5000, 'expected_within': True},
        {'case': 'threshold', 'distance_m': 5001, 'expected_within': False},
        {'case': 'no_destination', 'cycle': 'university', 'expected': 'no_observed_destination'},
        {'case': 'incomplete_inventory', 'expected': 'indeterminate'},
        {'case': 'zero_population', 'expected_ratio': None},
        {'case': 'outside_province_destination', 'expected': 'include_if_eligible_in_search_extent'},
    ])
    hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(OUT.iterdir())
              if p.suffix in ['.json', '.geojson'] and p.name != 'manifest.json'}
    save('manifest.json', {'lot_id': LOT, 'seed': SEED, 'generated_for': '2026-11-18',
                           'is_synthetic': True, 'origin_count': len(origins),
                           'school_count': len(schools), 'territory_count': len(territories),
                           'located_school_count': sum(s['geometry'] is not None for s in schools),
                           'measure_count': len(measures), 'indicator_count': len(aggregates),
                           'sha256': hashes,
                           'warning': 'Fictional demonstration. No evidence of actual educational coverage.'})
    print(f'Generated {len(origins)} origins, {len(schools)} schools, {len(measures)} measures in {OUT}')


if __name__ == '__main__':
    main()
