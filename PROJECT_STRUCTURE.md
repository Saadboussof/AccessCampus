# AccessCampus project structure

AccessCampus answers two related questions. **Route planner** shows how far someone can walk from a mapped settlement to each mapped school through the Taounate road network. **Demo analysis** lets a planner vary sectors, origins, and school levels in a controlled synthetic scenario. Open either workspace from the top navigation. [Startup, sources and test commands](README.md).

## Follow a search

| Step | Route planner | Demo analysis |
| --- | --- | --- |
| Choose the spot | Pick a starting sector and settlement or click a place label on the terrain map. The seven sector centers group the 33 origins and six schools by geographic proximity. | Choose a starting sector and one of its sample points or click a point on the map. A separate school-sector filter allows cross-sector searches. |
| Find nearby schools | The API reads the precomputed walks and filters by school level and destination sector. **My sector** follows the starting place. The UI also filters by name, OSM ID, and maximum walking distance. | PostGIS computes spheroidal distances from the selected origin to matching school points in the same batch. The UI applies the maximum straight-line distance. |
| Inspect the map | Reachable schools appear in walking-distance order. Select a row or marker for its solid blue road route. **Show all routes** draws the other matching walks as dashed lines. | Measured schools appear in straight-line distance order. Select a row or marker to highlight its link. **Show all links** adds links to the other mapped results. **Fit sectors** restores the overview. |
| Inspect coverage | Any distance includes sites with no known route at the end of the list. They have no line. Distances exclude marker-to-road offsets. | Any distance includes unlocated catalog records at the end. They can be pinned for comparison. **Sector comparison** compares counts, density, median distance and the illustrative 5 km threshold. |

An empty search clears old lines. A finite distance limit includes only schools with a measured distance within the limit. The geographic planner uses nearest-center sectors. Official school catchments require separate data, and walking routes may cross sectors.

## Directory map

~~~text
AccessCampus/
├── api/                  HTTP endpoints, database connection and dashboard hosting
├── pipeline/             OSM ingestion, network routing, terrain and demo batch loading
├── scripts/              Generate fixtures, extract census data and validate inputs
├── sql/                  Versioned PostGIS tables, spatial queries and indicators
├── data/
│   ├── atlas/            Geographic catalog, vector map, relief and walking results
│   ├── synthetic/        Generated seven-sector demo and integrity manifest
│   ├── reference/        Official population extract and sourced place names
│   └── raw/              Local source cache and bundled original HCP workbook
├── web/
│   ├── src/
│   │   ├── App.jsx       Workspace navigation
│   │   ├── demo/         Demo exploration, controls and comparisons
│   │   └── search/       Ranked results and distance filtering shared by both pages
│   └── e2e/              Browser tests for both workspaces
├── tests/                Python unit, API and database tests
└── .github/workflows/    Continuous integration
~~~

## Geographic data and routes

| Producer | Stored output | Consumer |
| --- | --- | --- |
| [province_sources.py](pipeline/province_sources.py) selects Taounate from the three MENPS workbooks, the regional boundary layer and the Geofabrik Morocco extract. | The local preparation cache holds school and place records, barriers and pedestrian ways. | [build_province.py](pipeline/build_province.py) joins the source records using HCP commune codes and the [reviewed school matches](data/reference/school_matches.json). It also validates [Overture campus points](data/reference/overture_school_points.json) against the register and each municipal polygon. |
| The provincial builder assigns each mapped point to its containing commune and preserves each ministry record with its source row. | [Commune shapes](data/atlas/communes.geojson), [public school directory](data/atlas/directory.json), [mapped catalog](data/atlas/catalog.json). | [Province.jsx](web/src/Province.jsx) displays the directory and calls [communeLayer.js](web/src/communeLayer.js) to draw, label and select polygons. |
| [province_network.py](pipeline/province_network.py) splits accessible ways at intersections and pedestrian access points. | [Routing graph](data/atlas/routes.json.gz) stores directional arcs, distances, shapes and matched locations. | [atlas_network.py](api/atlas_network.py) finds shortest walking paths. [atlas.py](api/atlas.py) serves rankings and optional geometry to [RoutePlanner.jsx](web/src/RoutePlanner.jsx). |
| The original pilot terrain and new provincial road lines share one offline basemap. | [Vector map](data/atlas/basemap.json.gz) and [local hillshade](data/atlas/relief.png). | [RouteMap.jsx](web/src/RouteMap.jsx) renders the selected walk, alternate routes, boundaries and terrain. |

To reproduce the provincial build, use Python 3.12+ with `osmium`, `shapely` and `openpyxl`. In a cache directory, save the three workbooks under their published filenames, the regional layer as `03.geojson`, the MTNRA public-services point workbook as `geoportail.xlsx`, and the dated Morocco extract as `morocco.osm.pbf`. URLs and SHA-256 digests are recorded in the bundled catalog and directory. The supplied basemap contains the original town-scale background.

~~~powershell
python -m pipeline.province_sources data/raw/province
python -m pipeline.build_province data/raw/province
docker compose up --build -d --wait
~~~

## Synthetic demo and PostGIS

The current batch is `demo-taounate-v2`. It includes seven fictional sectors, 105 starting points and 30 catalog schools, including two without coordinates. Sectors 5–7 are Northwest, North-central and Southeast. Each adds 15 origins and four mapped schools. The original IDs in sectors 1–4 remain stable across batches.

| Files | Responsibilities and relationships |
| --- | --- |
| [generate_demo.py](scripts/generate_demo.py) | A fixed seed produces [territories](data/synthetic/territories.geojson), [origins](data/synthetic/origins.geojson) and [schools](data/synthetic/schools.geojson). It also writes 210 offline Haversine [proximity results](data/synthetic/proximity_demo.json), 14 [sector indicators](data/synthetic/indicators_demo.json), [quality cases](data/synthetic/quality_cases.json), and the [batch manifest](data/synthetic/manifest.json). |
| [fixtures.py](pipeline/fixtures.py), [integrity.py](scripts/integrity.py), [validate_data.py](scripts/validate_data.py) | Validate hashes, batch provenance, dimensions, ID relationships and fixture counts. The offline validator also checks census provenance. |
| [load_demo.py](pipeline/load_demo.py), [schema.sql](sql/schema.sql), [calculate_proximity.sql](sql/calculate_proximity.sql) | Create the schema, load one batch, check spatial containment, calculate each origin's nearest school by cycle and publish the active batch in a transaction. Stored indicators use these nearest-school distances. |
| [db.py](api/db.py), [main.py](api/main.py) | Open database connections and serve the versioned demo catalog, geographies, proximity and indicators. Passing `origin_id` to the school catalog returns distances to **all** matching sites, ordered by distance then school ID, with unlocated records last. The API also serves the compiled web app. |

A demo join always includes `lot_id`. Within a batch, a point's `commune_id` joins to a sector's `id`, and a proximity row joins `origin_id` and `school_id` to their respective features. For example, `/api/v1/schools?origin_id=SYN-ORI-001&cycle=college&lot_id=demo-taounate-v2` returns the school list behind the demo search. The first mapped result is Demo school 003 at about 2.12 km. Selecting a different school changes the line and distance.

## Official references

| Files | Relationship |
| --- | --- |
| [communes_pilot.json](data/reference/communes_pilot.json) and [douars_seed.json](data/reference/douars_seed.json) | Four sourced commune records and ten candidate place names connected by `commune_id`. The three new synthetic sector IDs are independent of the census. |
| [extract_hcp_douars.py](scripts/extract_hcp_douars.py) | Reads the bundled census workbook `data/raw/hcp/douars_rgph2024.xlsx` and writes the [119 census rows](data/reference/douars_hcp_2024.json) and their [extraction manifest](data/reference/hcp_extract_manifest.json). Each row retains its HCP code and source sheet/row. For example, the candidate Ferricha row uses code `5310901202010` in source row 7753. Geographic matching requires review. |

## Frontend, runtime and tests

| Files | Role |
| --- | --- |
| [index.html](web/index.html), [main.jsx](web/src/main.jsx), [App.jsx](web/src/App.jsx) | Load the application, mount React, and navigate between the geographic planner at `/` and the demo at `/?view=demo`. |
| [RoutePlanner.jsx](web/src/RoutePlanner.jsx), [RouteMap.jsx](web/src/RouteMap.jsx) | Own the live search filters, selected destination, map layers and walking route. [data.js](web/src/data.js) formats labels, builds endpoint URLs and prevents stale fetch responses. |
| [SchoolResults.jsx](web/src/search/SchoolResults.jsx) | Renders the ranked list and maximum-distance control for both workspaces. Each workspace supplies distances and handles selection. |
| [DemoWorkspace.jsx](web/src/demo/DemoWorkspace.jsx), [Controls.jsx](web/src/demo/Controls.jsx), [MapPanel.jsx](web/src/MapPanel.jsx) | Coordinate the demo's origin, school filters, selected straight-line link and map controls. [Comparisons.jsx](web/src/demo/Comparisons.jsx) renders the sector comparison and pinned schools. |
| [styles.css](web/src/styles.css), [atlas.css](web/src/atlas.css) | Base styles, responsive search, cartography, results, legends and comparison layouts. |
| [package.json](web/package.json), [package-lock.json](web/package-lock.json), [build.mjs](web/build.mjs) | Define and lock web dependencies and compile the app into `web/dist`. |
| [Dockerfile](Dockerfile), [compose.yaml](compose.yaml), [.dockerignore](.dockerignore), [.gitignore](.gitignore) | Build the frontend and API, start PostGIS and the local application, and exclude caches and configure how raw inputs are handled. [.gitkeep](data/raw/.gitkeep) retains the raw folder in Git. |
| [requirements.txt](requirements.txt), [requirements-dev.txt](requirements-dev.txt), [pyproject.toml](pyproject.toml), [conftest.py](tests/conftest.py) | Runtime and development dependencies, pytest configuration and isolated database schemas for tests. |
| [test_atlas.py](tests/test_atlas.py), [test_api.py](tests/test_api.py), [test_pipeline.py](tests/test_pipeline.py), [test_fixtures.py](tests/test_fixtures.py) | Validate network distances, access restrictions, school ranking, disconnected cases, fixtures, batch loading and HTTP responses. |
| [playwright.config.js](web/playwright.config.js), [routes.spec.js](web/e2e/routes.spec.js), [dashboard.spec.js](web/e2e/dashboard.spec.js), [CI workflow](.github/workflows/ci.yml) | Run desktop and mobile workflows, including filtering, selecting alternate lines, online tile fallback and comparing the added sectors. |

