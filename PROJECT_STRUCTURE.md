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

| Producer | Stored output or input | Consumer |
| --- | --- | --- |
| [osm_extract.py](pipeline/osm_extract.py) | Five OSM XML map windows in a local cache. Checks coverage, records source URLs and hashes, and merges duplicate OSM IDs across windows. | [build_atlas.py](pipeline/build_atlas.py) reads coordinates, ways, tags, named places and school footprints. |
| [build_atlas.py](pipeline/build_atlas.py) | [catalog.json](data/atlas/catalog.json) contains original OSM IDs, points, school levels, seven named sector centers, source metadata and snapshot date. Each origin and school carries its closest center's `area_id`. [basemap.json.gz](data/atlas/basemap.json.gz) contains roads, water, buildings and land cover. | [atlas.py](api/atlas.py) serves both files. [streetAtlas.js](web/src/streetAtlas.js) renders vector features and place labels into Leaflet tiles. |
| [walking.py](pipeline/walking.py) | Places and schools attach to eligible road segments within 200 m. Dijkstra's algorithm finds paths over shared road nodes. [routes.json.gz](data/atlas/routes.json.gz) records an ordered result per school for every origin, including an explicit status when disconnected. | [atlas.py](api/atlas.py) returns all eligible results at `/api/v1/atlas/nearby/node/{id}`. The existing `/api/v1/atlas/route/node/{id}` returns the nearest result for a level. |
| [build_relief.py](pipeline/build_relief.py) | [relief.png](data/atlas/relief.png) contains the hillshade generated from 12 public Mapzen elevation tiles. NumPy and Pillow are required only for terrain regeneration. | [RouteMap.jsx](web/src/RouteMap.jsx) places it over the georeferenced basemap. Street map mode loads online OSM tiles; if they fail the map returns to local terrain. |

For example, Zrizer has OSM ID `node/1811027592`. Selecting **Lower secondary** requests `/api/v1/atlas/nearby/node/1811027592?level=college`. The results include Lycée Collégial Al Wahda at 6.84 km and Collége Ennahda at 7.57 km. The UI joins each result's `school_id` to the catalog and draws the geometry belonging to the selected row.

To rebuild the atlas, run the following commands from the project root. Empty cache directories cause fresh downloads. For exact historical reproduction use the XML files matching the hashes in the catalog.

~~~powershell
python -m pipeline.build_atlas data/raw/osm
python -m pip install numpy Pillow
python -m pipeline.build_relief data/raw/elevation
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

