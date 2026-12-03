import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { communeLayer, schoolColors } from './communeLayer.js';
import { endpoint, useResource } from './data.js';
import { addPlaceLabels, createStreetAtlas, latLng, safeText } from './streetAtlas.js';

function pin(position, letter, name, group) {
  const icon = L.divIcon({ className: 'journey-pin pin-' + letter, html: letter, iconSize: [30, 30], iconAnchor: [15, 29] });
  return L.marker(position, { icon, title: name, alt: name, zIndexOffset: 600 })
    .bindTooltip(safeText(name), { direction: 'auto', offset: [14,-14], permanent:true, className:'route-end-name' }).addTo(group);
}

export function RouteMap({ catalog, base, origin, school, route, rows, showAll, onSelectSchool, onSelect }) {
  const element = useRef(null), mapRef = useRef(null), extent = useRef(null);
  const [mode, setMode] = useState('terrain');
  const [tileError, setTileError] = useState(false);
  const [w, s, e, n] = catalog.bounds;
  const [rw, rs, re, rn] = catalog.relief_bounds;
  const boundaries = useResource(endpoint('atlas/communes'));
  useEffect(() => {
    if (boundaries.data && mapRef.current) return communeLayer(mapRef.current,boundaries.data,{selected:origin?.area_id});
  },[boundaries.data, origin?.area_id]);

  function frame(map, bounds) {
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16, animate: false });
  }

  useEffect(() => {
    const map = L.map(element.current, { zoomControl: false, minZoom: 8, maxZoom: 18,
      maxBounds: [[s-0.07, w-0.1], [n+0.07, e+0.1]], maxBoundsViscosity: 0.95,
      scrollWheelZoom: false }).setView([34.53, -4.62], 13);
    mapRef.current = map;
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">les contributeurs d’OpenStreetMap</a>');
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoom avant', zoomOutTitle: 'Zoom arrière' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 100 }).addTo(map);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(element.current);
    return () => { observer.disconnect(); map.remove(); mapRef.current = null; };
  }, [w, s, e, n]);

  useEffect(() => {
    const map = mapRef.current;
    if (!base) return;
    const layer = createStreetAtlas(base).addTo(map);
    return () => layer.remove();
  }, [base]);

  useEffect(() => {
    const map = mapRef.current;
    if (mode === 'terrain') {
      // The image is georeferenced to the exact Web Mercator study bounds.
      const shade = L.imageOverlay('/api/v1/atlas/relief', [[rs,rw],[rn,re]], {
        pane: 'tilePane', zIndex: 2, opacity: 0.48, className: 'atlas-relief', interactive: false,
      }).addTo(map);
      const attribution = '<a href="https://registry.opendata.aws/terrain-tiles/">Relief · Mapzen / USGS</a>';
      map.attributionControl.addAttribution(attribution);
      return () => { shade.remove(); map.attributionControl.removeAttribution(attribution); };
    }
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, zIndex: 3 });
    let alive = true;
    tiles.on('tileerror', () => { if (alive) { setTileError(true); setMode('terrain'); } });
    tiles.addTo(map);
    return () => { alive = false; tiles.remove(); };
  }, [mode, rw, rs, re, rn]);

  useEffect(() => {
    if (mode === 'terrain') return addPlaceLabels(mapRef.current, catalog.origins, base, origin, onSelect);
  }, [mode, catalog, base, origin, onSelect]);

  useEffect(() => {
    const layer = L.layerGroup().addTo(mapRef.current);
    const allPoints = [];
    for (const item of rows) {
      if (showAll && item.status === 'ok') {
        const coords = item.geometry.coordinates.map(latLng);
        for (const coordinate of coords) allPoints.push(coordinate);
        if (item.id !== school?.id) {
          L.polyline(coords, {className:'alternate-walk', color:'#637ba2', weight:3.3, opacity:0.8, dashArray:'7 5'})
            .bindTooltip(safeText(item.name)).on('click', () => onSelectSchool(item.id)).addTo(layer);
        }
      }
      if (item.id === school?.id) continue;
      L.circleMarker(latLng(item.point), { radius: 4, color: '#fff', weight: 1.5,
        fillColor: schoolColors[item.level], fillOpacity: 1 }).bindTooltip(safeText(item.name)).on('click', () => onSelectSchool(item.id)).addTo(layer);
    }
    if (origin) pin(latLng(origin.point), 'A', origin.name, layer);
    if (school) pin(latLng(school.point), 'B', school.name, layer);
    if (route?.status === 'ok') {
      const points = route.geometry.coordinates.map(latLng);
      L.polyline(points, { color: '#fff', weight: 8, opacity: 0.95, interactive: false }).addTo(layer);
      L.polyline(points, { className: 'walking-path', color: '#1954ce', weight: 4.8, opacity: 1,
        interactive: false, lineJoin: 'round', lineCap: 'round' }).addTo(layer);
      for (const p of [points[0], points.at(-1)]) {
        L.circleMarker(p, { radius: 3.8, color: '#fff', weight: 1.5, fillColor: '#1954ce', fillOpacity: 1 }).addTo(layer);
      }
      extent.current = L.latLngBounds([...points, ...allPoints, latLng(origin.point), latLng(school.point)]);
      frame(mapRef.current, extent.current);
    } else if (origin && (!school || school.status !== 'ok')) {
      extent.current = L.latLngBounds([latLng(origin.point)]);
      if (school) extent.current.extend(latLng(school.point));
      if (showAll) for (const pos of allPoints) extent.current.extend(pos);
      frame(mapRef.current, extent.current);
    }
    return () => layer.remove();
  }, [origin, school, route, rows, showAll, onSelectSchool]);

  return <div className="atlas-map-frame">
    <div className="atlas-toolbar"><div className="base-modes" role="group" aria-label="Fond de carte">
      <button aria-pressed={mode === 'terrain'} onClick={() => { setMode('terrain'); setTileError(false); }}>Relief</button>
      <button aria-pressed={mode === 'streets'} onClick={() => { setMode('streets'); setTileError(false); }}>Plan des rues</button>
    </div><button className="fit-button" onClick={() => frame(mapRef.current, extent.current)} title="Cadrer l’itinéraire sélectionné">⊙ <span>Cadrer l’itinéraire</span></button></div>
    <div className="atlas-map" ref={element} role="region" aria-label="Carte des itinéraires à pied dans la province de Taounate" />
    {tileError && <p className="map-notice" role="status">Le plan des rues est indisponible. La carte du relief local s’affiche.</p>}
  </div>;
}
