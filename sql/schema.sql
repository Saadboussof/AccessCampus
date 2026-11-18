CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;

CREATE TABLE IF NOT EXISTS batch (
    lot_id text PRIMARY KEY,
    fingerprint text NOT NULL,
    source_kind text NOT NULL CHECK (source_kind = 'synthetic'),
    method text NOT NULL,
    threshold_m integer NOT NULL CHECK (threshold_m > 0),
    manifest jsonb NOT NULL,
    published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS active_batch (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    lot_id text NOT NULL REFERENCES batch(lot_id)
);

CREATE TABLE IF NOT EXISTS territory (
    lot_id text NOT NULL REFERENCES batch(lot_id),
    id text NOT NULL,
    name text NOT NULL,
    geom geometry(MultiPolygon, 4326) NOT NULL CHECK (ST_IsValid(geom)),
    PRIMARY KEY (lot_id, id)
);

CREATE TABLE IF NOT EXISTS origin (
    lot_id text NOT NULL,
    id text NOT NULL,
    commune_id text NOT NULL,
    name text NOT NULL,
    geom geometry(Point, 4326) NOT NULL,
    PRIMARY KEY (lot_id, id),
    FOREIGN KEY (lot_id, commune_id) REFERENCES territory(lot_id, id)
);

CREATE TABLE IF NOT EXISTS school (
    lot_id text NOT NULL,
    id text NOT NULL,
    commune_id text NOT NULL,
    name text NOT NULL,
    cycle text NOT NULL CHECK (cycle IN ('college', 'lycee')),
    geom geometry(Point, 4326),
    PRIMARY KEY (lot_id, id),
    UNIQUE (lot_id, id, cycle),
    FOREIGN KEY (lot_id, commune_id) REFERENCES territory(lot_id, id)
);

CREATE TABLE IF NOT EXISTS proximity (
    lot_id text NOT NULL,
    origin_id text NOT NULL,
    cycle text NOT NULL CHECK (cycle IN ('college', 'lycee')),
    school_id text,
    distance_m double precision CHECK (distance_m >= 0),
    PRIMARY KEY (lot_id, origin_id, cycle),
    FOREIGN KEY (lot_id, origin_id) REFERENCES origin(lot_id, id),
    FOREIGN KEY (lot_id, school_id, cycle) REFERENCES school(lot_id, id, cycle),
    CHECK ((school_id IS NULL) = (distance_m IS NULL))
);

CREATE INDEX IF NOT EXISTS school_catalog_idx ON school(lot_id, cycle, commune_id);
CREATE INDEX IF NOT EXISTS origin_commune_idx ON origin(lot_id, commune_id);
CREATE INDEX IF NOT EXISTS territory_geom_idx ON territory USING gist (geom);
CREATE INDEX IF NOT EXISTS school_geom_idx ON school USING gist (geom);

CREATE OR REPLACE VIEW commune_indicator AS
WITH cycles(cycle) AS (VALUES ('college'::text), ('lycee')),
site_counts AS (
    SELECT lot_id, commune_id, cycle, count(*) AS site_count,
           count(geom) AS located_site_count
    FROM school
    GROUP BY lot_id, commune_id, cycle
),
origin_stats AS (
    SELECT p.lot_id, o.commune_id, p.cycle,
           count(*) AS origin_count,
           count(p.distance_m) AS measured_origin_count,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY p.distance_m) AS median_distance_m,
           count(*) FILTER (WHERE p.distance_m > b.threshold_m) AS beyond_threshold_count_demo
    FROM proximity p
    JOIN origin o ON (o.lot_id, o.id) = (p.lot_id, p.origin_id)
    JOIN batch b ON b.lot_id = p.lot_id
    GROUP BY p.lot_id, o.commune_id, p.cycle
)
SELECT t.lot_id, t.id AS commune_id, c.cycle,
       coalesce(s.site_count, 0) AS site_count,
       coalesce(s.located_site_count, 0) AS located_site_count,
       ST_Area(t.geom::geography) / 1000000.0 AS area_km2,
       100.0 * coalesce(s.site_count, 0) / nullif(ST_Area(t.geom::geography) / 1000000.0, 0)
           AS sites_per_100_km2,
       coalesce(m.origin_count, 0) AS origin_count,
       coalesce(m.measured_origin_count, 0) AS measured_origin_count,
       m.median_distance_m,
       coalesce(m.beyond_threshold_count_demo, 0) AS beyond_threshold_count_demo,
       coalesce(m.origin_count, 0) AS indeterminate_real_world_count,
       NULL::double precision AS sites_per_10000_inhabitants
FROM territory t
CROSS JOIN cycles c
LEFT JOIN site_counts s ON (s.lot_id, s.commune_id, s.cycle) = (t.lot_id, t.id, c.cycle)
LEFT JOIN origin_stats m ON (m.lot_id, m.commune_id, m.cycle) = (t.lot_id, t.id, c.cycle);
