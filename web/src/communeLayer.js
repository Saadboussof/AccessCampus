import L from 'leaflet';
import { safeText } from './streetAtlas.js';

const swatches = ['#9cc4cb','#b4ca9d','#a1c1dc','#d7c49b','#94c8b7','#bcb8d0','#d2b2a6'];
export const schoolColors = {primary:'#147557', college:'#17609a', lycee:'#ab5427', unknown:'#68767c'};

export function communeLayer(map, collection, {selected, onSelect, overview=false} = {}) {
  const shapes = L.geoJSON(collection, {
    style: f => {
      const active = f.id === selected;
      return {className:'commune-shape', color:active?'#104b58':'#536f78', weight:active?3:1,
        fillColor:active?'#5cafba':swatches[f.properties.color_index], fillOpacity:overview?(active ? .83 : .7):.10};
    },
    onEachFeature(f, layer) {
      layer.bindTooltip(safeText(f.properties.name_fr), {sticky:true, direction:'top'});
      if (onSelect) layer.on('click', () => onSelect(f.id));
    },
  }).addTo(map);
  shapes.bringToBack();
  const labels = L.layerGroup().addTo(map);
  function drawLabels() {
    labels.clearLayers();
    const occupied = [];
    const visible = map.getBounds();
    const sorted = [...collection.features].sort((a,b) => Number(b.id===selected)-Number(a.id===selected) || Number(b.properties.name_fr==='Taounate')-Number(a.properties.name_fr==='Taounate') || b.properties.size-a.properties.size);
    for (const f of sorted) {
      const [lon,lat] = f.properties.label_point;
      if (!visible.contains([lat,lon])) continue;
      const name = f.properties.name_fr, width = name.length*6+10;
      const pt = map.latLngToContainerPoint([lat,lon]);
      const box = L.bounds([pt.x-width/2,pt.y-9],[pt.x+width/2,pt.y+9]);
      if (occupied.some(b => b.intersects(box))) continue;
      occupied.push(box);
      L.marker([lat,lon], {interactive:false, keyboard:false, icon:L.divIcon({className:'commune-name',
        html:safeText(name), iconSize:[width,18],iconAnchor:[width/2,9]})}).addTo(labels);
    }
  }
  if (overview) { drawLabels(); map.on('zoomend moveend resize',drawLabels); }
  return () => { map.off('zoomend moveend resize',drawLabels); labels.remove(); shapes.remove(); };
}

