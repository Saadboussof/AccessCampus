import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { endpoint, useResource } from './data.js';
import { communeLayer, schoolColors } from './communeLayer.js';
import { safeText, latLng } from './streetAtlas.js';
import './atlas.css';

const levels = {primary:'Primary', college:'Lower secondary', lycee:'Upper secondary', unknown:'Level unclassified'};
const clean = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

function ProvinceMap({ boundaries, commune, sites, selected, frame, onCommune, onSchool }) {
  const host=useRef(), instance=useRef();
  useEffect(() => {
    const map=L.map(host.current,{zoomControl:false,zoomSnap:.25,scrollWheelZoom:false});
    instance.current=map;
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('Boundaries © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Names: HCP');
    L.control.zoom({position:'bottomright'}).addTo(map);
    L.control.scale({imperial:false}).addTo(map);
    const resize=new ResizeObserver(()=>map.invalidateSize()); resize.observe(host.current);
    return ()=>{resize.disconnect();map.remove();};
  },[]);
  useEffect(()=>{
    const features=commune ? boundaries.features.filter(f=>f.id===commune) : boundaries.features;
    instance.current.fitBounds(L.geoJSON(features).getBounds(),{padding:[18,22],animate:false});
    return communeLayer(instance.current,boundaries,{selected:commune,onSelect:onCommune,overview:true});
  },[boundaries, commune, onCommune, frame]);
  useEffect(()=>{
    const map=instance.current, group=L.layerGroup().addTo(map);
    for(const site of sites) {
      const active=site.id===selected;
      const marker=L.circleMarker(latLng(site.point),{className:'province-school',radius:active?8:4,weight:active?3:1.4,
        color:active?'#142c39':'#fff',fillColor:schoolColors[site.level],fillOpacity:1}).addTo(group)
        .bindTooltip(safeText(site.name)).on('click',()=>onSchool(site.id));
      if(active){map.setView(marker.getLatLng(),Math.max(12,map.getZoom()));marker.openTooltip();}
    }
    return ()=>group.remove();
  },[sites,selected,onSchool]);
  return <div className="province-map atlas-map-frame"><div className="atlas-map" ref={host} role="region" aria-label="Map of Taounate communes and schools"/></div>;
}

function Explorer({boundaries,directory,catalog}) {
  const [commune,setCommune]=useState(''), [level,setLevel]=useState(''), [query,setQuery]=useState(''), [selected,setSelected]=useState('');
  const [mappedOnly,setMappedOnly]=useState(false);
  const [frame,setFrame]=useState(0);
  const areas=useMemo(()=>new Map(catalog.areas.map(a=>[a.id,a.name])),[catalog]);
  const rows=useMemo(()=>{
    const mapped=new Map(catalog.schools.map(s=>[s.registry_id,s]));
    const registered=directory.schools.map(row=>({...row, point:mapped.get(row.id)?.point, mapId:mapped.get(row.id)?.id, locationSource:mapped.get(row.id)?.location_source}));
    // Unmatched OSM sites remain visible as independently sourced records.
    const extra=catalog.schools.filter(s=>!s.registry_id).map(s=>({...s,mapId:s.id}));
    return [...registered,...extra].filter(s=>(!commune||s.area_id===commune)&&(!level||s.level===level)&&(!mappedOnly||s.point)
      &&clean([s.name,s.name_ar,s.address,s.id,s.mapId].join(' ')).includes(clean(query))).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  },[catalog,directory,commune,level,query,mappedOnly]);
  const sites=useMemo(()=>rows.filter(r=>r.point),[rows]);
  const current=rows.find(r=>r.id===selected);
  return <section className="atlas-workspace province-workspace">
    <aside className="route-side"><div className="route-title"><h2>School directory</h2></div><div className="school-filters">
      <div className="field wide"><label htmlFor="province-commune">Commune</label><select id="province-commune" value={commune} onChange={e=>setCommune(e.target.value)}>
        <option value="">All {areas.size} communes</option>{catalog.areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div className="field wide"><label htmlFor="province-level">School level</label><select id="province-level" value={level} onChange={e=>setLevel(e.target.value)}>
        <option value="">All school levels</option>{Object.entries(levels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></div>
      <div className="field wide"><label htmlFor="province-search">School search</label><input id="province-search" type="search" value={query} placeholder="Name or address" onChange={e=>setQuery(e.target.value)}/></div>
      <label className="wide mapped-control"><input type="checkbox" checked={mappedOnly} onChange={e=>setMappedOnly(e.target.checked)}/> Mapped locations only</label>
    </div><section className="ranked-schools" aria-label="School directory results">
      <div className="ranked-heading"><h2>School records</h2><span>{rows.length}</span></div><p className="ranked-caption">{rows.filter(r=>r.source_row).length} ministry records · {rows.filter(r=>!r.source_row).length} additional map records<br/>{sites.length} with a mapped location</p>
      <ul className="directory-list">{rows.map(s=><li key={s.id}><button onClick={()=>setSelected(s.id)} aria-pressed={current?.id===s.id}>
        <strong dir="auto">{s.name}</strong><small>{levels[s.level]} · {areas.get(s.area_id)}</small></button></li>)}</ul>
      {!rows.length && <p className="ranked-empty">No schools match these filters.</p>}</section></aside>
    <div className="cartography"><ProvinceMap frame={frame} boundaries={boundaries} commune={commune} sites={sites} selected={current?.id} onSchool={setSelected} onCommune={setCommune}/>
      <div className="atlas-legend">{Object.entries(levels).map(([v,label])=><span key={v}><i className="dot" style={{background:schoolColors[v]}}/>{label}</span>)}
        {(commune||current) && <button className="secondary" onClick={()=>{setSelected('');setCommune('');setFrame(n=>n+1);}}>Show province</button>}</div>
      <div className="province-detail" aria-live="polite">{current ? <><strong dir="auto">{current.name}</strong>
        <p>{areas.get(current.area_id)} · {levels[current.level]}{current.address && ' · '+current.address}</p>
        {current.mapId && <p>Location · {current.locationSource || "OpenStreetMap"}</p>}
        {current.mapId ? <a href={'/?school='+encodeURIComponent(current.mapId)}>Find a walking route to this school →</a> :
        <p>Listed by the ministry. A precise campus location is still needed for routing.</p>}</> :
        <p>Select a commune on the map or a school in the directory.</p>}</div></div></section>;
}

export function Province() {
  const boundaries=useResource(endpoint('atlas/communes')), directory=useResource(endpoint('atlas/directory')), catalog=useResource(endpoint('atlas'));
  return <main className="atlas-shell" id="main"><div className="atlas-heading"><p>TAOUNATE PROVINCE <span>/</span> MOROCCO</p>
    <h1>Communes and schools</h1><div>Explore municipal boundaries and the public school register for July 2026.</div></div>
    {boundaries.data && directory.data && catalog.data ? <Explorer boundaries={boundaries.data} directory={directory.data} catalog={catalog.data}/> :
    <p role="status">{boundaries.error||directory.error||catalog.error||'Loading the province…'}</p>}
    <footer><span>Public register · MENPS, July 2026. Campus points · MTNRA, Overture Maps / Meta and OpenStreetMap. Commune outlines · OpenStreetMap, ODbL. Commune names · HCP.</span>
      <a href="https://docs.overturemaps.org/attribution/">Overture attribution ↗</a>
      <a href="https://communes.pages.dev/fr/provinces/taounate/">Boundary source ↗</a>
      <a href="https://data.gov.ma/data/fr/group/education">School registers ↗</a></footer></main>;
}
