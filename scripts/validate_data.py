"""Validate delivered data integrity; this does not validate real-world coverage."""
import json
from collections import Counter
from pathlib import Path

if __package__:
    from .integrity import matches_sha256
else:
    from integrity import matches_sha256

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads((ROOT / path).read_text(encoding='utf-8'))


def main():
    manifest = read('data/synthetic/manifest.json')
    for name, digest in manifest['sha256'].items():
        assert matches_sha256((ROOT/'data/synthetic'/name).read_bytes(), digest, text=True), name
    origins = read('data/synthetic/origins.geojson')['features']
    schools = read('data/synthetic/schools.geojson')['features']
    communes = {c['id'] for c in read('data/reference/communes_pilot.json')}
    assert len(origins) == manifest['origin_count']
    assert len(schools) == manifest['school_count']
    assert sum(s['geometry'] is not None for s in schools) == manifest['located_school_count']
    territories = read('data/synthetic/territories.geojson')['features']
    sector_ids = {f['properties']['id'] for f in territories}
    assert len(sector_ids) == len(territories) == manifest['territory_count']
    assert communes <= sector_ids
    bounds = {
        f['properties']['id']: (f['geometry']['coordinates'][0][0], f['geometry']['coordinates'][0][2])
        for f in territories
    }
    for items in [origins, schools]:
        ids = [f['properties']['id'] for f in items]
        assert len(ids) == len(set(ids))
        for f in items:
            assert f['properties']['is_synthetic'] is True
            assert f['properties']['commune_id'] in sector_ids
            if f['geometry']:
                lon, lat = f['geometry']['coordinates']
                (west, south), (east, north) = bounds[f['properties']['commune_id']]
                assert west <= lon <= east and south <= lat <= north
    oi = {f['properties']['id'] for f in origins}
    school_cycles = {f['properties']['id']: f['properties']['cycle'] for f in schools if f['geometry']}
    measures = read('data/synthetic/proximity_demo.json')
    assert len(measures) == manifest['measure_count'] == len(origins)*2
    assert len({(m['origin_id'], m['cycle']) for m in measures}) == len(measures)
    for m in measures:
        assert m['origin_id'] in oi and school_cycles[m['school_id']] == m['cycle']
        assert m['distance_m'] >= 0
        assert m['within_threshold_demo'] == (m['distance_m'] <= m['threshold_m'])
        assert m['territorial_decision_status'] == 'indeterminate_real_world'
    for d in read('data/reference/douars_seed.json'):
        assert d['commune_id'] in communes
        assert d['geometry'] is None and d['population'] is None
    aggregates = read('data/synthetic/indicators_demo.json')
    assert len(aggregates) == manifest['indicator_count'] == len(sector_ids)*2
    observed_site_counts = Counter((s['properties']['commune_id'], s['properties']['cycle']) for s in schools)
    for row in aggregates:
        assert row['site_count'] == observed_site_counts[row['commune_id'], row['cycle']]
        assert row['sites_per_10000_inhabitants'] is None
    hcp = read('data/reference/hcp_extract_manifest.json')
    extract = ROOT/'data/reference/douars_hcp_2024.json'
    assert matches_sha256(extract.read_bytes(), hcp['output_sha256'], text=True)
    records = read('data/reference/douars_hcp_2024.json')
    assert len({d['hcp_douar_code'] for d in records}) == len(records) == hcp['selected_records']
    assert dict(Counter(d['commune_id'] for d in records)) == hcp['counts_by_commune']
    for record in records:
        assert record['is_synthetic'] is False and record['geometry'] is None
    raw = ROOT / hcp['source_file']
    if raw.is_file():
        assert matches_sha256(raw.read_bytes(), hcp['source_sha256'])
    print('PASS: demo hashes, unique IDs, spatial fit, cycle links, thresholds, counts, HCP extract.')
    print('Synthetic checks complete. Province geometry, directory and routing are tested in tests/test_province.py.')


if __name__ == '__main__':
    main()
