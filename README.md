# AccessCampus | Taounate pilot

**Project starter kit · 18 November 2026 · ENSA Al Hoceïma**

AccessCampus helps guidance counselors and territorial planners answer two questions. Which public lower or upper secondary school is the closest observed option for a settlement? Where do differences in proximity warrant a closer look?

A **douar** is a rural settlement and serves as a potential starting point for a distance calculation. A **commune** is the administrative unit used to group and compare results. For example, an origin in Bni Oulid may be closer to an eligible school across the commune boundary. The search area therefore includes neighboring schools when relevant.

For the complete directory tree, file-by-file responsibilities, joins, and worked examples, open the [Project Structure and Data Flow guide](PROJECT_STRUCTURE.md).

## 1. Pilot scope

The [AccessCampus requirements, v1.0](../AccessCampus_Cahier_des_Charges.pdf) proposed Al Hoceïma as an initial assumption. This starter kit uses **Taounate Province in Fès-Meknès**. The supplied Business Model Canvas informs the audiences and use cases, including guidance services, local governments, education authorities, and planners.

- **Proposed pilot communes** · Ain Aicha, Bni Oulid, Bouadel, and Ain Mediouna. These four communes support an initial feasibility review. The selection is a practical pilot, with no claim of statistical representation for the province.
- **Education levels** · public lower secondary schools (`college`) and public upper secondary schools (`lycee`). Evaluate the two cycles separately.
- **Core prototype** · synchronized map and school list, school details, search by name, side-by-side school and commune comparisons, school density, and distance to the closest observed eligible school.
- **Acceptance scenario** · use 5 km as a demonstration and test threshold. Agree on any threshold used for real decisions with the project supervisor and domain stakeholders.
- **Possible extensions** · road distance and travel time, exports for institutional users, documented priorities for field verification, and exploratory comparison across a larger sample. Enrollment, school assignment, and individual student records are outside the pilot scope.

The current folder contains the project design, source data, and scripts for extracting, generating, and validating the starter datasets. The database, API, and web interface are planned components.

## 2. Pilot locations and evidence

| Project key | Commune | District (cercle) | Commune population, 2024 | Commune households, 2024 | Rural HCP records | Selected place names |
| --- | --- | --- | ---: | ---: | ---: | --- |
| PILOT-01 | Ain Aicha | Tissa | 24,723 | 5,192 | 46 | Ferricha |
| PILOT-02 | Bni Oulid | Taounate | 8,967 | 2,525 | 21 | Bin Lswar, Smamda, Timdghas Soufla |
| PILOT-03 | Bouadel | Taounate | 11,564 | 2,957 | 20 | Broumyene, Amlalou |
| PILOT-04 | Ain Mediouna | Taounate | 15,115 | 3,779 | 32 | Karia Haut, Ain Ghmari, Ain Mediouna El Markaz, Sidi Bouknadel |

Commune population and household totals come from the HCP's 2024 census. The `PILOT-xx` keys belong to AccessCampus. Confirm official administrative codes and boundaries before building a real map. [HCP regional yearbook, Table 2.12, printed page 44](https://www.hcp.ma/region-fes/attachment/2927742/#page=44).

The selected place names come from public infrastructure and planning documents. These names provide candidates for field verification and geocoding. Some refer to sub-settlements or have alternate spellings. Review each proposed match against its commune and census unit. [AREP Fès-Meknès project list for Taounate](https://arepfm.ma/p.php?v=Taounate) and [Ain Mediouna development plan, Section B.I](https://www.autt.org.ma/services/DocumentsAUT/DocumentsUrbanisme/AINMEDIOUNA/NOTE_PA_AIN-MEDIOUNA_2025.pdf).

The HCP workbook extract contains **119 rural records**, with the original geographical code, Arabic name, fraction (administrative grouping), household and population counts, and source row. Rural population totals in the extract are 16,620 for Ain Aicha, 8,966 for Bni Oulid, 11,564 for Bouadel, and 15,115 for Ain Mediouna. Ain Aicha's commune total includes 8,103 residents of its urban center. Bni Oulid's one-person difference still needs reconciliation. Use the correct geographic level when choosing a denominator. [HCP RGPH 2024 population and households by douar](https://www.hcp.ma/Population-et-menages-par-douars-selon-les-resultats-du-recensement-general-de-la-population-et-de-l-habitat-de-2024_a4208.html).

| Input | Source and current status | Work needed for the real batch |
| --- | --- | --- |
| Public school inventory | Resources identified on Morocco's Open Data portal. [Lower secondary schools](https://data.gov.ma/data/fr/dataset/liste-de-etablissements-publics-collegial), [July 2026 lower secondary resource](https://www.data.gov.ma/data/fr/dataset/liste-de-etablissements-publics-collegial/resource/e13f4f7f-054e-4186-8197-bccf1bb251d2), and [public school lists including upper secondary](https://data.gov.ma/data/fr/dataset/listes-des-etablissements-scolaires-publics). | Obtain both cycles and check school year, public status, stable site codes, location precision, and coverage. Cross-check with the regional academy or provincial education authority. |
| Administrative boundaries | Official commune polygons still needed. The demo provides four fictional rectangles. | Obtain a dated layer and check geometry, codes, reuse rights, and agreement with the census geography. |
| Population | Commune totals verified. The [HCP census workbook](https://www.hcp.ma/file/245768/) was downloaded and filtered to the four communes. | Confirm public reuse terms and validate links between settlement names and census units. |
| Origins for distance calculations | Place names and census records are available. Verified origin coordinates are still needed. | Use a reliable GIS reference, cross-checked OpenStreetMap point, or field check. Adopt a consistent rule such as the center of the inhabited area. Record coordinate precision, method, and evidence. |
| Roads | Optional source. [Geofabrik OpenStreetMap extract for Morocco](https://download.geofabrik.de/africa/morocco.html). | Freeze the extract date. Check road connectivity, direction, and access by mode. Keep the [OpenStreetMap attribution and ODbL terms](https://www.openstreetmap.org/copyright). |
| Public transport and school capacity | Candidate local sources to identify if these features are needed. | Obtain dated, reliable stops, schedules, frequencies, or capacity figures. |

## 3. Run the current project

Open PowerShell in the project folder. The data files are already included. You can inspect them immediately or run these commands with Python 3.

```powershell
python scripts/validate_data.py
python scripts/generate_demo.py
python scripts/validate_data.py
```

The generator uses the Python standard library and recreates the synthetic files from a fixed seed. Open the GeoJSON files in QGIS to view the demo points and polygons. Use [indicators_demo.json](data/synthetic/indicators_demo.json) to compare the two school cycles.

To rebuild the census extract from the included workbook, install `openpyxl` in your project's Python environment and run the extractor.

```powershell
python -m pip install openpyxl
python scripts/extract_hcp_douars.py
python scripts/validate_data.py
```

| Dataset | Contents |
| --- | --- |
| [Commune reference](data/reference/communes_pilot.json) | Four commune records with real population and household counts and their source. |
| [Seed place names](data/reference/douars_seed.json) | Ten sourced names to investigate and match. |
| [Official census extract](data/reference/douars_hcp_2024.json) | 119 census rows. Coordinates are unavailable in the source. |
| [Demo manifest](data/synthetic/manifest.json) | 60 fictional origins, 18 fictional school records (16 with mapped points), 4 fictional territories, 120 proximity records, and 8 indicator rows. Includes output fingerprints. |

Display **Demonstration — simulated data** in every map, comparison, or export based on `demo-taounate-v1`. Rates per real census population remain unavailable for the fictional school catalog.

## 4. Planned architecture

```mermaid
flowchart LR
    A["Census, school, and GIS sources"] --> B["Raw files and source manifest"]
    B --> C["Python ETL: standardize, validate, and match"]
    C --> Q["Validation report and rejected records"]
    C --> D["PostgreSQL / PostGIS: versioned data and metrics"]
    D --> E["Views for the published batch"]
    E --> F["FastAPI: JSON and GeoJSON"]
    F --> G["React + Leaflet + Plotly"]
```

The data pipeline reads source files and prepares clean records. PostGIS stores versioned territories, school sites, origins, and measurements. The API reads precomputed results, and the web interface displays them. Start with an end-to-end demo that serves one school list and one indicator, then implement the full import and publication process. Docker Compose is the proposed local setup for PostgreSQL/PostGIS.

| Planned table | What one row represents |
| --- | --- |
| `batch`, `source_version` | A versioned publication with a configuration, date, coverage, and status, or a source snapshot with its URL, date, license, and SHA-256 hash. |
| `territory` | One territory per batch and ID, with its level, parent, official code if available, polygon in EPSG:4326, and area. |
| `school`, `school_cycle` | One physical school site per batch, plus its associated cycles. The site record preserves the original name, normalized search name, commune, sector, location, and precision. |
| `origin` | One starting point per batch and ID, with commune, coordinates if available, location convention, precision, and an optional documented population weight. |
| `proximity` | One origin × cycle × method × scenario per batch, with the selected school, distance, threshold, and status. |
| `commune_indicator` | One commune × cycle × method × scenario per batch, with metrics, denominators, and coverage. |
| `quarantine` | One recorded issue against a source row or validation rule, with the reason and review decision. |

Include `lot_id` in relationships between versioned tables. Index the batch, commune, and cycle filters and use a spatial GiST index for geometries. Preserve Arabic and French names where available. Match by a verified code first and use normalized names to find candidates for review.

## 5. Build the real data pipeline

1. **Acquire.** Keep original files with source, download date, census or school year, reuse terms, SHA-256 hash, row count, and geographic coverage. Use `Get-FileHash -Algorithm SHA256` in PowerShell to calculate the fingerprint.
2. **Normalize.** Convert to UTF-8, keep IDs as strings, standardize school cycles, and map source commune codes to the project reference. Record which rows were accepted, merged, rejected, or excluded from the scope.
3. **Validate geography.** Use EPSG:4326 and longitude followed by latitude in GeoJSON. Check invalid points, swapped coordinates, inconsistent dates, and points that conflict with the recorded commune. A valid school record without a point stays in the school list and is excluded from the distance calculation.
4. **Calculate.** Search all eligible schools of the same cycle in a documented area. Include relevant neighboring communes and cover at least the distance threshold around every origin. Check catalog completeness separately from the share of schools with coordinates. The requirements propose a 90% geolocation rate as a review threshold for commune × cycle groups with at least one recorded school.
5. **Publish.** Review differences and exclusions, then switch the active batch in one database transaction. Verify that a failed import leaves the previous batch available and that the same inputs reproduce the same results. Display the batch ID in results and exports.

## 6. Metrics and interpretation

| Metric | Calculation and interpretation |
| --- | --- |
| Schools recorded | Count unique schools in the commune and cycle. A record without a point still counts if its commune is verified. Distinguish zero recorded schools from an unavailable inventory. |
| Geolocation rate | Schools with a verified point divided by eligible schools in the deduplicated catalog. Show both counts. |
| School density | Recorded schools × 100 ÷ commune area in km². For real polygons, calculate the area in square meters and divide by 1,000,000. Missing or zero area gives an unavailable density. [PostGIS ST_Area](https://postgis.net/docs/ST_Area.html). |
| Distance to closest observed school | Choose the minimum geodesic distance in meters among eligible sites and break ties by stable school ID. The demo uses Haversine distance. The real calculation uses the WGS84 spheroid. [PostGIS ST_Distance](https://postgis.net/docs/ST_Distance.html). |
| Calculation coverage | Origins with a calculated distance divided by planned origins for the cycle. Report missing origin points, missing destinations, and unknown coverage separately. |
| Threshold and share beyond | Compare before rounding. Exactly 5,000 m is within the demo threshold. Publishing a result beyond the threshold requires sufficient coverage. For an aggregate share, divide origins confirmed beyond the threshold by origins with a known classification and report the unknown cases. |
| Schools per 10,000 residents | Multiply the recorded school count by 10,000 and divide by the verified commune population for a compatible reference year. An unavailable or zero denominator yields `null`. |

For example, if a verified origin has two eligible schools at 4,999 m and 6,300 m, keep the first school's ID, distance, cycle, and batch. If the closest observed school is 5,001 m away and inventory coverage is unknown, keep the measured distance and mark the real access classification as indeterminate. Use `null` with a reason for unavailable values.

For optional routing, record the transport mode, graph version, maximum distance from the point to the network, and assumptions about access and speed. Treat a disconnected route and an origin that could not be matched to the network as separate cases. [OSRM API documentation](https://project-osrm.org/docs/v5.24.0/api/).

## 7. Planned API and website

The route names below follow the starter design. All routes are proposed.

| Route | Expected response |
| --- | --- |
| `GET /api/v1/lots/actif` | Active batch ID, type, reference dates, coverage, methods, and provenance. |
| `GET /api/v1/etablissements` | Paginated school list with batch, geography, cycle, and text filters. |
| `GET /api/v1/etablissements/carte` | GeoJSON points using the same batch and filters, with geographic and size limits. |
| `GET /api/v1/etablissements/{id}` | School details and coordinate status, or 404 if missing. |
| `GET /api/v1/proximites` | Proximity record for an origin and cycle, including the threshold and status. |
| `GET /api/v1/indicateurs` | Comparable commune indicators with units, denominators, and coverage. |

The website should show a filterable map and list together, including the number of records without coordinates. Add school name search, side-by-side school details, and a commune comparison table and chart. Keep the same batch throughout a comparison. Provide a keyboard-accessible list, validate filters in the API, and use a read-only database role for API requests.

## 8. Delivery plan and acceptance checks

| Milestone | Work | Evidence |
| --- | --- | --- |
| J1 · Weeks 1–2 | Confirm pilot scope, cycles, acceptance threshold, and geographic method. Audit sources and reuse terms. | Source register, coverage gaps, and scope decision. |
| J2 · Weeks 3–5 | Model PostGIS and implement one complete flow with the demo. | One batch imported, one origin measured, and one matching API response. |
| J3 · Weeks 6–8 | Build the map, filters, search, details, comparison, and quality states. Try a real batch once its inputs are verified. | Tested user scenarios and documented data gaps. |
| J4 · Weeks 9–10 | Test repeatability, performance, accessibility, publication failures, and restoration. Prepare the report and presentation. | Acceptance evidence, versioned code, and a reproducible demo. |

The ten-week schedule is a planning assumption. Split responsibilities across source collection and quality, spatial modeling, API and interface, and acceptance testing. The main Data Engineering deliverable is a repeatable pipeline that traces an indicator back to its source rows.

- **T01–T06** · reconcile imported rows, compare map and list filters, test name collisions and missing points, verify a known WGS84 distance, check 4,999 / 5,000 / 5,001 m, include a valid destination across the province boundary, and recalculate sample commune metrics by hand.
- **T11–T15** · reproduce and restore a batch, test an interrupted publication, try the two main workflows with users, measure latency, check read-only access, and test keyboard navigation, contrast, and screen sizes.
- **T07–T10** · if optional features are implemented, check road routing, score inputs, grouping stability, and export behavior.

Record the code version, batch ID, inputs, expected result, actual result, and evidence for each test. The delivered validation script covers the starter files. Application acceptance tests belong in the implementation phase.

