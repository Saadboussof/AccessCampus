# AccessCampus project journey

AccessCampus is a PFE prototype for studying access to schools in Taounate Province. Given a starting place, the map ranks the schools in the dataset by walking distance and draws the route to the selected school. The sector filter finds the closest school **within a selected sector**.

The project developed from a reproducible school-access demo into an interactive map with real geographic data. The **Route planner** uses mapped roads and schools from the local OpenStreetMap extract. **Demo analysis** uses fictional locations and straight-line distances to demonstrate sector-level comparisons. This guide follows the work in the order it was built. [Startup and sources](README.md) · [File-by-file structure](PROJECT_STRUCTURE.md).

## 1. Define the pilot and the questions

The initial brief focused on access to education and territorial comparisons. We selected Taounate for the prototype and documented four communes for the census study, covering Aïn Aïcha, Bni Oulid, Bouadel, and Aïn Mediouna. A **douar** is a rural settlement and can serve as a representative starting point. We designed one workflow to find schools from a starting point and another to compare access indicators across sectors. [Pilot scope](README.md#1-pilot-scope).

## 2. Collect and document the inputs

| Input | What was prepared | Where it is used |
| --- | --- | --- |
| HCP 2024 census | Extracted 119 rural records for the four pilot communes from the original workbook. Kept the source row, geographic code, population, household count, and file hashes. | Reference data for the pilot area. The extract supplies population and household figures. [Workbook](data/raw/hcp/douars_rgph2024.xlsx) · [Extract and provenance](data/reference/hcp_extract_manifest.json) |
| OpenStreetMap | Combined five local map extracts, preserved source IDs and hashes, and removed duplicate school representations. The snapshot contains 33 starting places, six school sites, and 113,658 eligible road segments. Two school sites are classified as lower secondary, one as upper secondary, and three have an unknown level. | The geographic catalog, offline basemap, and walking network. [Catalog](data/atlas/catalog.json) · [Ingestion code](pipeline/osm_extract.py) |
| Elevation tiles | Generated shaded relief for the terrain basemap from 12 public Mapzen elevation tiles. | The terrain background in the planner. Walking distances use horizontal road-network length. [Relief builder](pipeline/build_relief.py) |
| Synthetic fixtures | Generated fictional starting points, school records, and sector shapes with a fixed seed. The current demo has seven sectors, 105 origins, and 30 schools, of which 28 have coordinates. | The PostGIS demo, automated tests, and reproducible sector comparisons. [Demo manifest](data/synthetic/manifest.json) |

## 3. Build the first demo around PostGIS

The fixture generator writes GeoJSON for sectors, origins, and schools. The loader checks hashes, verifies that spatial records belong to their assigned sectors, and publishes the dataset in a PostGIS transaction. The batch ID, `demo-taounate-v2`, keeps searches and indicators tied to the same dataset version.

PostGIS measures geodesic distance between an origin and school using their coordinates. It aggregates results by sector and school cycle into school counts, density, median distance, and the number of origins beyond the illustrative **5 km** threshold. The dataset expanded from four demo sectors to seven by adding **Northwest**, **North-central**, and **Southeast**. [Fixture generator](scripts/generate_demo.py) · [Demo loader](pipeline/load_demo.py) · [PostGIS schema and indicators](sql/schema.sql).

## 4. Build the walking network and calculate routes

The atlas builder turns eligible OpenStreetMap road and path segments into a graph. Shared OpenStreetMap nodes connect the segments. The builder considers mapped walking access and pedestrian direction tags. It projects a starting place and school onto an eligible segment within **200 m**, then uses Dijkstra's algorithm to find the shortest connected path. For each origin and school pair, it stores the distance in metres and the line geometry, or an unavailable status when a route cannot be found.

The route distances cover the network between the matched road points. The planner shows the distance from each marker to its matched road point under **Coverage & method**. [Atlas builder](pipeline/build_atlas.py) · [Walking algorithm](pipeline/walking.py) · [Precomputed routes](data/atlas/routes.json.gz).

## 5. Connect the data, API, and map

The planner sends the starting place, school level, and school sector to FastAPI. FastAPI reads the ranked paths from the atlas and returns the eligible school IDs and routes. React joins the IDs to the school catalog for names and applies the distance and name filters. Leaflet draws the selected route. The demo uses API endpoints that query PostGIS. Switching between **Terrain** and **Street map** changes the background. **Show all routes** draws alternative walking routes from the current results. [API](api/atlas.py) · [Planner](web/src/RoutePlanner.jsx) · [Map](web/src/RouteMap.jsx).

```mermaid
flowchart LR
    OSM["OpenStreetMap extracts"] --> Graph["Python builds road graph and precomputes paths"]
    Graph --> Atlas["Geographic catalog and route files"] --> API["FastAPI"]
    Fixtures["Synthetic GeoJSON"] --> DB["PostGIS stores the demo and calculates distances"] --> API
    API --> UI["React school list and Leaflet map"]
```

## 6. Add ranking, comparisons, and named school sectors

The first map highlighted the nearest school. We expanded the search to list matching schools in walking-distance order and let the user select any result. The planner filters by school level, maximum distance, and school name or map ID. The demo gained separate **School explorer** and **Sector comparison** views.

The geographic planner now assigns each origin and school to its nearest named sector center. The seven sectors are **Aïn Aïcha, Aïn Maatouf, Aïn Mediouna, Bni Oulid, Bouadel, Bouhouda, and Taounate**. **Starting sector** narrows the starting-place list. **School sector** independently controls which destinations are eligible.

- **All sectors** considers matching schools throughout the mapped study area.
- **My sector** follows the starting place and ranks schools assigned to the same sector.
- **A named sector** keeps the chosen school sector even when the starting place changes.

When no school matches the filters, the planner shows an empty result and clears old routes. **Show all routes** follows the same filters as the school list. Sector scope applies to the school location, and the walking path can pass through other sectors. The current sector assignments use geographic proximity to named centers. Official school catchments require boundary data. [Current sector controls](web/src/RoutePlanner.jsx) · [API filtering logic](api/atlas.py).

## 7. Follow a result from start to finish

1. In **Route planner**, select **Douar Al Onsar** and keep the school level set to **All mapped schools**.
2. Set **School sector** to **All sectors**. The closest result is **Douar Broumyine** in Bouadel at **7.95 km**.
3. Choose **My sector · Taounate**. The closest eligible result is **Ecole Hay Elamal** in Taounate at **9.41 km**. Select a different row to draw that school's route.
4. Set **School sector** to **Bouadel** and **School level** to **Lower secondary**. The current atlas returns an empty result for that combination.

For this example, `GET /api/v1/atlas/nearby/node/2011143811?level=all&sector=same` returns the ranked list for Taounate. The singular `/route/` endpoint returns its closest result. [Route planner](http://127.0.0.1:8000/) · [Interactive API documentation](http://127.0.0.1:8000/docs).

To demonstrate sector indicators, open **Demo analysis**, choose a starting sector and point in **School explorer**, then open **Sector comparison** to compare two synthetic sectors for the same school cycle. [Demo analysis](http://127.0.0.1:8000/?view=demo).

## 8. Run, test, and publish

From the project root, with Docker Desktop running, start the database and application.

```powershell
docker compose up --build -d --wait
```

Docker Compose starts PostGIS, loads the demo batch, and serves the planner on port **8000**. It uses the bundled atlas files for geographic routing. The terrain map and route results work offline after the first build. [Docker Compose configuration](compose.yaml).

The test suite checks source and fixture integrity, database loading, route geometry and ranking, sector filtering, empty results, and the desktop and mobile map. The latest sector update passed **20 Python tests and six browser tests locally**. [Test commands](README.md#3-run-the-checks-and-manage-source-files).

The geographic planner, seven-sector demo, reference extracts, and original HCP workbook were published to the private GitHub repository. GitHub Actions passed on the published baseline. The later **School sector** feature was implemented and verified in the Desktop checkout. [Repository](https://github.com/Saadboussof/AccessCampus) · [Published CI run](https://github.com/Saadboussof/AccessCampus/actions/runs/44357532593).

## 9. Interpret the results

The map measures access within the study snapshot. The results depend on coverage of settlements, schools, paths, and entrances. Three of the six school sites still have an unknown level, and public status and school entrances require verification. Province-wide planning and official school assignment would require a verified school register, official catchment boundaries, and field-checked access points. The PostGIS demo illustrates the analytical workflow with synthetic data. [Data coverage and sources](README.md#2-pilot-locations-and-evidence).

## 10. Provincial commune map and public school registers · 1 December 2026

The atlas now uses the 49 named commune polygons for Taounate. Each geographic origin and mapped school gets its sector from the polygon containing its coordinates. Clicking a commune in the **Commune map** filters the school directory. The July 2026 ministry workbooks contribute 176 primary, 50 lower secondary and 28 upper secondary school records. Workbook rows without a matched campus point remain available by name, address and commune.

The walking planner uses the November 2026 Geofabrik road network with a buffer outside the provincial boundary. It ranks destinations by pedestrian network distance on demand. The sources of campus points are OpenStreetMap, the 2022 public-services geoportal and Overture Places. Reviewed matches and source identifiers are kept under `data/reference/`. The historical synthetic exercise is available under **Demo analysis**. The [structure guide](PROJECT_STRUCTURE.md) documents the build and file relationships.
