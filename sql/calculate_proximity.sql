-- The closest eligible school may be across a sector boundary.
-- A lateral left join retains each origin and cycle even without any candidate.
INSERT INTO proximity (lot_id, origin_id, cycle, school_id, distance_m)
SELECT o.lot_id, o.id, c.cycle, nearest.id, nearest.distance_m
FROM origin o
CROSS JOIN (VALUES ('college'), ('lycee')) AS c(cycle)
LEFT JOIN LATERAL (
    SELECT s.id, ST_Distance(o.geom::geography, s.geom::geography, true) AS distance_m
    FROM school s
    WHERE s.lot_id = o.lot_id AND s.cycle = c.cycle AND s.geom IS NOT NULL
    ORDER BY distance_m, s.id
    LIMIT 1
) AS nearest ON true
WHERE o.lot_id = %s;
