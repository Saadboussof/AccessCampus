import L from 'leaflet';

const fills = {
  forest: '#b6cda8', wood: '#b6cda8', scrub: '#cfdbbc', orchard: '#d8e1bd',
  farmland: '#e8e3c9', meadow: '#dfe6c8', grass: '#d2dfbc', residential: '#eae5dd',
  industrial: '#e1dce0', cemetery: '#cbdbca', water: '#a8cfda', building: '#d3cabe',
};
const trunk = new Set(['primary', 'secondary', 'trunk', 'motorway', 'primary_link', 'secondary_link']);
const streets = new Set(['tertiary', 'residential', 'unclassified', 'living_street', 'road', 'tertiary_link']);

function category(key) {
  if (key === 'building') return 2;
  if (key === 'waterway') return 1;
  if (!key.startsWith('road:')) return 0;
  const road = key.slice(5);
  return trunk.has(road) ? 5 : streets.has(road) ? 4 : 3;
}

// Project once at zoom zero. Leaflet asks for only the tiles visible on screen.
export function createStreetAtlas(rows) {
  const features = rows.map(([sourceKind, name, coords]) => {
    const kind = sourceKind.replace(/^province:/, 'road:');
    const bounds = new L.Bounds();
    const points = coords.map(([lon, lat]) => {
      const point = L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lon), 0);
      bounds.extend(point);
      return point;
    });
    return { kind, name, points, bounds, order: category(kind) };
  }).sort((a, b) => a.order - b.order);

  const Atlas = L.GridLayer.extend({
    createTile({ x, y, z }) {
      const tile = document.createElement('canvas');
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      tile.width = tile.height = 256 * pixelRatio;
      const ctx = tile.getContext('2d');
      ctx.scale(pixelRatio, pixelRatio);
      ctx.fillStyle = '#f3efe1';
      ctx.fillRect(0, 0, 256, 256);
      const scale = 2 ** z, left = x * 256, top = y * 256;
      const extent = L.bounds([(left-8)/scale, (top-8)/scale], [(left+264)/scale, (top+264)/scale]);
      ctx.lineJoin = ctx.lineCap = 'round';
      for (const feature of features) {
        const { points, order, kind } = feature;
        if (!extent.intersects(feature.bounds) || (order === 2 && z < 14) || (order === 3 && z < 12)) continue;
        ctx.beginPath();
        points.forEach((p, i) => {
          const px = p.x * scale - left, py = p.y * scale - top;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.setLineDash([]);
        if (order === 0 || order === 2) {
          ctx.fillStyle = fills[kind] || '#dce3cf';
          ctx.fill();
          if (order === 2 && z >= 16) { ctx.strokeStyle = '#bcb1a3'; ctx.lineWidth = 0.6; ctx.stroke(); }
        } else if (order === 1 || order === 3) {
          ctx.strokeStyle = order === 1 ? '#8ebac7' : '#b5ab95';
          ctx.lineWidth = z >= 15 ? 1.8 : 1;
          if (order === 3) ctx.setLineDash([3, 2]);
          ctx.stroke();
        } else {
          const weight = Math.max(1.6, (z - 10) * (order === 5 ? 1.18 : 0.84));
          ctx.lineWidth = weight + 1.5;
          ctx.strokeStyle = order === 5 ? '#c39f62' : '#c8c1b3'; ctx.stroke();
          ctx.lineWidth = weight;
          ctx.strokeStyle = order === 5 ? '#ffdc92' : '#fffdf5'; ctx.stroke();
        }
      }
      return tile;
    },
  });
  return new Atlas({ zIndex: 1, noWrap: true });
}

export function safeText(value) {
  const node = document.createElement('span');
  node.textContent = value;
  return node;
}

export const latLng = ([lon, lat]) => [lat, lon];

// Cull overlapping labels after pan or zoom. Marker text is always an escaped DOM node.
export function addPlaceLabels(map, places, base, origin, onSelect) {
  const group = L.layerGroup().addTo(map);
  const rank = { town: 0, village: 1, suburb: 2, hamlet: 3 };
  const sorted = [...places].sort((a, b) => (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4));
  const numberedRoads = (base || []).filter(([kind, ref]) => kind.startsWith('road:') && /^[NPR]\s?\d{1,4}$/.test(ref));
  function redraw() {
    group.clearLayers();
    const occupied = [];
    const bounds = map.getBounds().pad(0.1);
    for (const item of sorted) {
      if (item.id === origin?.id) continue;
      const pos = latLng(item.point);
      if (!bounds.contains(pos)) continue;
      const { x, y } = map.latLngToContainerPoint(pos);
      const width = Math.min(195, item.name.length * 7) + 20;
      const box = L.bounds([x - width/2, y-11], [x + width/2, y+11]);
      if (occupied.some((other) => other.intersects(box))) continue;
      occupied.push(box);
      const label = safeText(item.name);
      const icon = L.divIcon({ className: 'atlas-place ' + item.kind, html: label, iconSize: [width, 22], iconAnchor: [width/2, 11] });
      L.marker(pos, { icon, keyboard: false, interactive: true, title: item.name })
        .on('click', () => onSelect(item.id)).addTo(group);
    }
    const shields = [];
    for (const [, ref, points] of numberedRoads) {
      const pos = latLng(points[Math.floor(points.length / 2)]);
      if (!bounds.contains(pos)) continue;
      const center = map.latLngToContainerPoint(pos);
      if (shields.some((s) => s.ref === ref && s.center.distanceTo(center) < 190)) continue;
      const box = L.bounds(center.subtract([22,12]), center.add([22,12]));
      if (occupied.some((other) => other.intersects(box))) continue;
      shields.push({ref, center}); occupied.push(box);
      const icon = L.divIcon({className:'atlas-road-ref', html:safeText(ref), iconSize:[38,16], iconAnchor:[19,8]});
      L.marker(pos, {icon, keyboard:false, interactive:false, zIndexOffset:-50}).addTo(group);
    }
  }
  redraw(); map.on('moveend zoomend', redraw);
  return () => { map.off('moveend zoomend', redraw); group.remove(); };
}
