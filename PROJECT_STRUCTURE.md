# AccessCampus | Project structure and data flow

Start with the [README](README.md) for the pilot scope, sources, metrics, and implementation plan. This guide explains the files you can use today and where the database, API, and website will fit.

## 1. What works today

The project has two working data flows. The first extracts official rural population records for four communes from Morocco's 2024 census. The second creates a fictional map and calculates sample school proximity and density. The two flows use the same project commune IDs so they can follow a common data model. The generated origins, schools, boundaries, and measures are a separate scenario.

| What you want to do | Where to start |
| --- | --- |
| See the official population and household counts | [Commune totals](data/reference/communes_pilot.json) and [census counts by douar](data/reference/douars_hcp_2024.json) |
| Inspect the demo map layers | [Origins](data/synthetic/origins.geojson), [schools](data/synthetic/schools.geojson), and [territories](data/synthetic/territories.geojson) in QGIS |
| Find the closest school for a demo origin | [Proximity results](data/synthetic/proximity_demo.json) |
| Compare demo sectors by school cycle | [Indicators](data/synthetic/indicators_demo.json) |
| Trace a result or reproduce a file | [File relationships](#3-what-each-file-does) and [how-to commands](#6-inspect-regenerate-and-validate) |
| Start implementing the application | [Planned components](#7-how-the-application-will-work) |

## 2. Complete directory tree

```text
AccessCampus/
├── README.md                         Scope, research, metrics, and build plan
├── PROJECT_STRUCTURE.md              This file-by-file guide
├── .gitignore                        Excludes raw sources and local tooling files
├── data/
│   ├── raw/
│   │   ├── .gitkeep                  Keeps the raw folder in Git
│   │   └── hcp/
│   │       └── douars_rgph2024.xlsx   Original national census workbook
│   ├── reference/
│   │   ├── communes_pilot.json        Four sourced commune records
│   │   ├── douars_seed.json           Ten named places to match or locate
│   │   ├── douars_hcp_2024.json        119 extracted census rows
│   │   └── hcp_extract_manifest.json  Workbook and extract provenance
│   └── synthetic/
│       ├── territories.geojson       Four fictional sector polygons
│       ├── origins.geojson            60 fictional starting locations
│       ├── schools.geojson            18 fictional school records
│       ├── proximity_demo.json       120 distance results
│       ├── indicators_demo.json      Eight sector × cycle summaries
│       ├── quality_cases.json        Sample inputs and expected outcomes
│       └── manifest.json             Demo version, counts, and fingerprints
├── scripts/
│   ├── extract_hcp_douars.py          XLSX → official pilot extract and manifest
│   ├── generate_demo.py              Fixed seed → synthetic data and manifest
│   └── validate_data.py              Checks delivered inputs and outputs
├── sql/                             Planned PostgreSQL/PostGIS schema and queries
├── pipeline/                        Planned import and publication workflow
├── api/                             Planned FastAPI service
├── web/                             Planned website and map
└── tests/                           Planned automated application tests
```

The final five directories are scaffolding for future implementation. Plain JSON holds tabular records and metadata. GeoJSON wraps geometries and attributes for mapping tools. A manifest records which inputs or outputs belong to a particular version and fingerprints them with SHA-256.

## 3. What each file does

| File | What it contains | What reads it or what it produces |
| --- | --- | --- |
| [README.md](README.md) | Project scope, sources, metric definitions, architecture, and milestones. | Links here for file relationships. Also points to the [original requirements PDF](../AccessCampus_Cahier_des_Charges.pdf) in the parent folder. |
| [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) | Directory tree, file contracts, joins, and examples. | Use alongside the README when inspecting, running, or extending the project. |
| [.gitignore](.gitignore) | Excludes contents of `data/raw/` except the placeholder, along with local environments, caches, and Node dependencies. | Git interprets these patterns. The local raw workbook remains available to the extractor. |
| [data/raw/.gitkeep](data/raw/.gitkeep) | Empty placeholder file. | Lets a Git copy retain the raw directory. |
| [douars_rgph2024.xlsx](data/raw/hcp/douars_rgph2024.xlsx) | HCP's national workbook for rural settlements. The relevant tab is `خصائص السكان` and the extractor reads columns A through J. | Input to `extract_hcp_douars.py`. Its hash is recorded in the HCP manifest and checked by the validator when the workbook is present. |
| [communes_pilot.json](data/reference/communes_pilot.json) | Four real communes with internal IDs, population and household counts, and source references. | The validator uses its IDs to verify the keys in the demo and the seed place names. Use `id` to look up a reference commune from a `commune_id`. |
| [douars_seed.json](data/reference/douars_seed.json) | Ten real place names found in local public documents. Coordinates and population are unset. | Input for manual matching and field review. The validator checks the commune references and that the missing values remain explicit. |
| [douars_hcp_2024.json](data/reference/douars_hcp_2024.json) | 119 census records with `hcp_douar_code`, `commune_id`, Arabic names, counts, and workbook row numbers. | Produced by `extract_hcp_douars.py`. The validator checks the hash, keys, counts, and source flags. Use it to match reviewed place names and look up official population. |
| [hcp_extract_manifest.json](data/reference/hcp_extract_manifest.json) | Source URL, workbook path, sheet, range, census date, source and output hashes, and counts by commune. | Produced with the census extract. The validator uses it to verify that the workbook and extract match the recorded fingerprints. |
| [territories.geojson](data/synthetic/territories.geojson) | Four fictional rectangular sectors with IDs and areas. | Generated by `generate_demo.py`. Supplies the polygon layer and the denominator for demo school density. The validator checks that mapped points sit inside their assigned sectors. |
| [origins.geojson](data/synthetic/origins.geojson) | 60 fictional points and optional simulated population values. | Generated by `generate_demo.py`. Provides the origins for the distance calculation and their sector membership for grouping results. |
| [schools.geojson](data/synthetic/schools.geojson) | 18 school records with IDs and cycles, including two with `geometry: null`. | Generated by `generate_demo.py`. All 18 can be used for catalog counts. Only the 16 with points are distance candidates and map markers. |
| [proximity_demo.json](data/synthetic/proximity_demo.json) | 120 rows containing an origin, school cycle, closest school ID, distance in meters, and threshold status. | Generated from the in-memory origin and school records. Its rows contribute to the demo summaries and can drive an origin detail panel. |
| [indicators_demo.json](data/synthetic/indicators_demo.json) | Eight summaries for four sectors × two cycles, with school counts, density, median distance, and threshold counts. | Generated from territories, schools, origins, and proximity records. Designed to feed comparison tables and charts. |
| [quality_cases.json](data/synthetic/quality_cases.json) | Examples for future tests, including duplicate IDs, swapped coordinate axes, exactly 5,000 m, and absent destinations. | Generated alongside the demo. The validator checks its hash through the manifest. Implemented tests will run the scenarios against application logic. |
| [manifest.json](data/synthetic/manifest.json) | Demo batch ID, random seed, record counts, and hashes of the six demo payload files. | Generated after the demo data. The validator verifies the fingerprints and declared counts. |
| [extract_hcp_douars.py](scripts/extract_hcp_douars.py) | A local extractor using `openpyxl`. Checks the source headers, filters by province and district/commune, and preserves IDs as text. | Reads the workbook. Writes the census JSON and its manifest. It embeds the four pilot ID mappings in the script. |
| [generate_demo.py](scripts/generate_demo.py) | A standard-library Python script with a fixed random seed and four fictional sector anchors. | Generates all seven synthetic files. It calculates from the records it creates in memory and takes no HCP input. |
| [validate_data.py](scripts/validate_data.py) | Read-only checks for hashes, counts, IDs, geometry assignment, cycle links, threshold flags, and census metadata. | Reads both manifests and the delivered data. Prints a pass or raises an error. Geometry checks apply to the demo polygons and points. |

## 4. How the records connect

```mermaid
flowchart TD
    XLSX["Raw HCP workbook"] --> EX["extract_hcp_douars.py"]
    EX --> HCP["119 HCP records + extract manifest"]
    REF["Four commune IDs + seed place names"] --> V["validate_data.py"]
    HCP --> V
    GEN["generate_demo.py + fixed seed"] --> GEO["Fictional sectors, origins, schools"]
    GEO --> PROX["Closest school by origin and cycle"]
    PROX --> IND["Indicators by sector and cycle"]
    GEO --> IND
    GEO --> M["Demo manifest"]
    PROX --> M
    IND --> M
    QA["Generated quality cases"] --> M
    M --> V
```

A **join** matches records using a shared key. In a GeoJSON FeatureCollection, the matching IDs live under `features[].properties`. Coordinates live under `features[].geometry`, in longitude–latitude order.

| To connect | Match these fields |
| --- | --- |
| A census or seed record to its commune | `record.commune_id` → `communes_pilot[].id` |
| A demo point to its sector polygon | `point.properties.commune_id` → `territory.properties.id` within the same `lot_id` |
| A distance result to the origin | `measure.origin_id` → `origin.properties.id` within the same `lot_id` |
| A distance result to the destination school | `measure.school_id` → `school.properties.id` within the same `lot_id`. The school cycle must also match. |
| A distance result to a sector summary | Find the origin's sector, then match `lot_id`, `commune_id`, and `cycle` to an indicator row. |
| A census row back to its source | Use `source_sheet` and `source_row` with the workbook identified in the HCP manifest. |
| A named seed place to a census row | Review spelling and commune, then record the approved `hcp_douar_code` in a future match table. The seed ID and HCP code are separate identifiers. |

The demo uses one measure per `lot_id + origin_id + cycle` and one indicator per `lot_id + commune_id + cycle`. The planned database adds method and scenario to both keys so multiple calculations can coexist. A shared `PILOT-01` key identifies a pilot group. The corresponding demo rectangle is fictional, and real census population is excluded from demo rates.

## 5. Follow two records

### Demo example · From an origin to the map and dashboard

1. Open [origins.geojson](data/synthetic/origins.geojson) and find `SYN-ORI-001`. It belongs to sector `PILOT-01` and has point `[-4.619504, 34.51381]`.
2. Look up `SYN-ORI-001` in [proximity_demo.json](data/synthetic/proximity_demo.json). The closest lower secondary school is `SYN-SCH-003` at about **2,119 m**, inside the 5,000 m demo threshold. The closest upper secondary school is `SYN-SCH-004` at about **5,058 m**, outside the demo threshold.
3. Use either school ID in [schools.geojson](data/synthetic/schools.geojson) to find its label, geometry, cycle, and coordinate status. Use the origin's sector ID in [territories.geojson](data/synthetic/territories.geojson) to find the polygon.
4. Open [indicators_demo.json](data/synthetic/indicators_demo.json) and find `PILOT-01` with cycle `college`. The sector has **4 school records**, of which **3 have points**. The summary includes **15 origins**, a median distance of about **2,216 m**, and a density of **6.46 schools per 100 km²**.
5. The future website can render the polygons and points as map layers, populate the school card from the school record, and display the indicator row in a comparison chart. All results in this example belong to `demo-taounate-v1`.

A missing school point affects proximity and map markers but can still contribute to the catalog count. The closest school can lie in a different sector. For example, `PILOT-04` has zero upper secondary schools recorded in the demo and still has an upper secondary proximity result for each origin.

### Census example · From a place name to an official source row

1. Find **Ferricha** in [douars_seed.json](data/reference/douars_seed.json). Its recorded commune is `PILOT-01`, Ain Aicha.
2. A candidate in the [official extract](data/reference/douars_hcp_2024.json) is `الفريشة` with code `5310901202010`, **857 residents**, and **180 households**. The evidence points to row **7753** of the workbook's `خصائص السكان` tab.
3. Confirm that the place name and census unit refer to the same settlement and that any field coordinates match the unit. A future match record should preserve the seed ID, the HCP code, the evidence, and the review status. The current extract has `geometry: null`.

## 6. Inspect, regenerate, and validate

Run commands from the project folder in PowerShell. Start with the files already delivered.

```powershell
python scripts/validate_data.py
```

Expected output begins with `PASS: demo hashes`. If validation fails, inspect the affected input, output, or hash before regenerating. Use the following command to recreate the demo after changing its scenario or seed. The generator writes to `data/synthetic/`, so keep any experiments you want to preserve in a different folder.

```powershell
python scripts/generate_demo.py
python scripts/validate_data.py
```

To rerun the official extract, keep the workbook at `data/raw/hcp/douars_rgph2024.xlsx` and run the following in your Python environment. The current input yields 46, 21, 20, and 32 rural records for the four pilot communes.

```powershell
python -m pip install openpyxl
python scripts/extract_hcp_douars.py
python scripts/validate_data.py
```

For visual inspection, add the three GeoJSON layers to QGIS and open the attribute tables. Use the JSON school catalog to inspect the two records with no geometry since they have no markers.

## 7. How the application will work

```text
Source files → Python pipeline → PostgreSQL with PostGIS → FastAPI → React
                                 Stores validated data                 Map: Leaflet
                                 and computed results                  Charts: Plotly
```

| Planned directory | What to put there | How it connects |
| --- | --- | --- |
| `sql/` | Schema migrations, spatial indexes, and queries for distance and density. | Creates the tables the pipeline loads and the published views the API reads. |
| `pipeline/` | Source adapters, normalization rules, match review, geometry validation, and batch publication. | Reads raw or synthetic files, writes validated tables, calculates metrics, and records rejected rows with reasons. |
| `api/` | FastAPI routes for batch metadata, school catalogs, GeoJSON points, proximity, and indicators. | Queries published PostGIS views and returns JSON/GeoJSON for one selected batch and filter set. |
| `web/` | React screens, Leaflet layers, and Plotly charts. | Calls FastAPI. Region, commune, and cycle filters apply to the map, list, and charts together. |
| `tests/` | Unit tests, pipeline fixtures, API integration tests, and user acceptance scenarios. | Turns examples such as the exact threshold and missing-point cases into executable checks. |

Build one complete path first. Load the demo into PostGIS with its batch ID, expose one origin's proximity and one sector's indicators through the API, and connect both to the web interface. Use the worked demo example as a reference during that first implementation. Then add filtering, search, and comparison.

For the first real batch, obtain vetted public school records and coordinates, representative origin points, and official boundaries. Use the HCP extract as demographic reference. Attach a dated source record and data quality report to the published batch so each result can be traced back to its inputs.

