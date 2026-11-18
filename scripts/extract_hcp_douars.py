"""Extract the four pilot communes from the official HCP RGPH 2024 XLSX."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'data' / 'raw' / 'hcp' / 'douars_rgph2024.xlsx'
OUT = ROOT / 'data' / 'reference'
SHEET = 'خصائص السكان'
PROVINCE = 'تاونات'
COMMUNES = {
    ('تيسة', 'عين عائشة'): 'PILOT-01',
    ('تاونات', 'بني وليد'): 'PILOT-02',
    ('تاونات', 'بوعادل'): 'PILOT-03',
    ('تاونات', 'عين مديونة'): 'PILOT-04',
}


def counts(value, row_number, label):
    if value is None or value == 'X':
        return None
    if type(value) is not int or value < 0:
        raise ValueError(f'Invalid {label} on Excel row {row_number}: {value!r}')
    return value


def extract():
    workbook = load_workbook(SOURCE, read_only=True, data_only=True)
    try:
        sheet = workbook[SHEET]
        columns = next(sheet.iter_rows(min_row=2, max_row=2, max_col=10, values_only=True))
        signatures = ['Code géographique du douar', 'Région', 'Province', 'Cercle',
                      'Commune rurale', 'Fraction', 'Douar', 'Type de douar',
                      'Nombre de ménages', 'Population']
        if any(label not in (header or '') for label, header in zip(signatures, columns)):
            raise ValueError('Unexpected HCP column layout. Review the source workbook.')

        records = []
        for number, row in enumerate(sheet.iter_rows(min_row=5, max_col=10, values_only=True), 5):
            code, region, province, cercle, commune, fraction, name, kind, households, population = row
            commune_id = COMMUNES.get((cercle, commune))
            if province != PROVINCE or not commune_id:
                continue
            code = str(code)
            if not re.fullmatch(r'[0-9]{13}', code):
                raise ValueError(f'Unexpected geographic code on Excel row {number}: {code}')
            records.append({
                'hcp_douar_code': code, 'commune_id': commune_id, 'region_ar': region,
                'province_ar': province, 'cercle_ar': cercle, 'commune_ar': commune,
                'fraction_ar': fraction, 'name_ar': name, 'type_ar': kind,
                'households_2024': counts(households, number, 'households'),
                'population_2024': counts(population, number, 'population'),
                'geometry': None, 'coordinate_status': 'not_available_in_source',
                'is_synthetic': False, 'source_id': 'HCP-DOUAR-2024',
                'source_sheet': SHEET, 'source_row': number,
            })
    finally:
        workbook.close()
    observed_communes = Counter(record['commune_id'] for record in records)
    if observed_communes.keys() != set(COMMUNES.values()):
        raise ValueError('At least one pilot commune did not match the source.')
    if len(records) != len({record['hcp_douar_code'] for record in records}):
        raise ValueError('Duplicate HCP douar geographic code.')
    return sorted(records, key=lambda r: (r['commune_id'], r['hcp_douar_code'])), observed_communes


def write_json(path, payload):
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    douars, counts_by_commune = extract()
    output = OUT / 'douars_hcp_2024.json'
    write_json(output, douars)
    write_json(OUT / 'hcp_extract_manifest.json', {
        'source_id': 'HCP-DOUAR-2024', 'publisher': 'Haut-Commissariat au Plan',
        'source_url': 'https://www.hcp.ma/file/245768/',
        'source_file': 'data/raw/hcp/douars_rgph2024.xlsx',
        'accessed_at': '2026-11-18', 'census_reference': '2024-09-01',
        'source_sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
        'sheet': SHEET, 'columns': 'A:J', 'region_scope': 'rural population excluding nomads',
        'reuse_status': 'Review source terms before public redistribution',
        'filter_province_ar': PROVINCE, 'counts_by_commune': dict(sorted(counts_by_commune.items())),
        'selected_records': len(douars), 'output_sha256': hashlib.sha256(output.read_bytes()).hexdigest(),
    })
    print(f'Extracted {len(douars)} HCP douars: {dict(sorted(counts_by_commune.items()))}')
