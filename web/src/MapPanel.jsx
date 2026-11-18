import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { colors, displayName, distance, endpoint, useResource } from './data.js';
import { createStreetAtlas, latLng, safeText } from './streetAtlas.js';

const palette = ['#296c61','#67549b','#986927','#547085','#ac5f51','#477f98','#738528'];
const pos = item => latLng(item.geometry.coordinates);

export function MapPanel({ sectors, origins, schools, sectorId, origin, school, showAll, focus, onSelectOrigin, onSelectSchool }) {
  const element = useRef(null), instance = useRef(null);
  const base = useResource(endpoint('atlas/basemap'));
  const overview = useRef(null);

  useEffect(() => {
    const map = L.map(element.current,{zoomControl:false,scrollWheelZoom:false,zoomSnap:0.25}).setView([34.52,-4.55],10);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
    L.control.zoom({position:'bottomright'}).addTo(map);
    L.control.scale({position:'bottomleft',imperial:false}).addTo(map);
    instance.current = map;
    const resize = new ResizeObserver(()=>map.invalidateSize()); resize.observe(element.current);
    return ()=>{resize.disconnect(); map.remove(); instance.current=null;};
  }, []);
  useEffect(()=>{
    if (!base.data) return;
    const layer=createStreetAtlas(base.data).addTo(instance.current);
    return ()=>layer.remove();
  },[base.data]);
  useEffect(()=>{
    const map=instance.current, layer=L.layerGroup().addTo(map);
    const visible=sectors.filter(s=>!sectorId || sectorId===s.id);
    sectors.forEach((sector,i)=>{
      const active=!sectorId || sector.id===sectorId;
      L.geoJSON(sector,{style:{color:palette[i%palette.length], weight:active?2:1, fillOpacity:active?0.13:0.025, dashArray:'6 4'}})
        .bindTooltip(safeText(displayName(sector.properties.name)),{permanent:active,direction:'center',className:'sector-label'}).addTo(layer);
    });
    overview.current=L.geoJSON(visible).getBounds();
    if (overview.current.isValid()) map.fitBounds(overview.current,{padding:[26,25],maxZoom:14,animate:false});
    return ()=>layer.remove();
  },[sectors,sectorId]);
  useEffect(()=>{
    const map=instance.current, layer=L.layerGroup().addTo(map);
    if (origin && showAll) {
      for(const s of schools) {
        if (!s.geometry || s.id===school?.id) continue;
        L.polyline([pos(origin),pos(s)],{className:'demo-alternative',color:'#667694',opacity:0.65,weight:2,dashArray:'3 5'})
          .on('click',()=>onSelectSchool(s.id)).addTo(layer);
      }
    }
    if (origin && school?.geometry) {
      const path=[pos(origin),pos(school)];
      L.polyline(path,{color:'#fff',weight:7,interactive:false}).addTo(layer);
      L.polyline(path,{className:'demo-selected-link',color:'#385abb',weight:3.5,dashArray:'7 4',interactive:false}).addTo(layer);
    }
    for (const p of origins) {
      const active=p.id===origin?.id;
      L.circleMarker(pos(p),{radius:active?7:3.3,color:active?'#fff':'#697a7a',weight:active?2.5:1,fillColor:active?'#20438b':'#92a5a4',fillOpacity:1})
        .bindTooltip(safeText(displayName(p.properties.name))).on('click',()=>onSelectOrigin(p.id)).addTo(layer);
    }
    for (const s of schools) {
      if (!s.geometry) continue;
      const active=s.id===school?.id;
      L.circleMarker(pos(s),{className:active?'demo-active-school':'demo-school',radius:active?8:5.5,color:active?'#16335f':'white',
        weight:active?3:1.8,fillColor:colors[s.cycle],fillOpacity:1})
        .bindTooltip(safeText(s.title+' · '+distance(s.distance_m))).on('click',()=>onSelectSchool(s.id)).addTo(layer);
    }
    return ()=>layer.remove();
  },[origin,origins,schools,school,showAll,onSelectOrigin,onSelectSchool]);
  useEffect(()=>{
    if (!origin) return;
    const endpoints=showAll ? schools.filter(s=>s.geometry) : school?.geometry ? [school] : [];
    if ((!focus && !showAll) || !endpoints.length) return;
    instance.current.fitBounds(L.latLngBounds([pos(origin),...endpoints.map(pos)]),{padding:[36,32],maxZoom:14,animate:false});
  },[origin,school,schools,focus,showAll]);
  return <div className="atlas-map-frame demo-map-frame">
    <div className="atlas-toolbar"><button className="fit-button" onClick={()=>{if (overview.current?.isValid()) instance.current.fitBounds(overview.current,{padding:[24,24],maxZoom:14});}}>Fit sectors</button></div>
    <div className="atlas-map demo-map" ref={element} role="region" aria-label="Map of simulated sectors and distances"/>
    {base.error && <p className="map-notice" role="status">Geographic background unavailable.</p>}
  </div>;
}
