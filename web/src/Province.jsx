import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { displayName, endpoint, levels, useResource } from './data.js';
import { communeLayer, schoolColors } from './communeLayer.js';
import { safeText, latLng } from './streetAtlas.js';
import './atlas.css';

const locationSources = {
  'MTNRA Geoportal, 2022': 'Géoportail du MTNRA, 2022',
  'Overture Maps / Meta, November 2026': 'Overture Maps / Meta, novembre 2026',
};
const clean = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

function ProvinceMap({ boundaries, commune, sites, unlocatedByCommune, selected, frame, onCommune, onSchool }) {
  const host=useRef(), instance=useRef();
  useEffect(() => {
    const map=L.map(host.current,{zoomControl:false,zoomSnap:.25,scrollWheelZoom:false});
    instance.current=map;
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('Limites communales © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Noms des communes fournis par le HCP');
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoom avant', zoomOutTitle: 'Zoom arrière' }).addTo(map);
    L.control.scale({imperial:false}).addTo(map);
    const resize=new ResizeObserver(()=>map.invalidateSize()); resize.observe(host.current);
    return ()=>{resize.disconnect();map.remove();};
  },[]);
  useEffect(()=>{
    const features=commune ? boundaries.features.filter(f=>f.id===commune) : boundaries.features;
    instance.current.fitBounds(L.geoJSON(features).getBounds(),{padding:[18,22],animate:false});
  },[boundaries, commune, frame]);
  useEffect(()=>communeLayer(instance.current,boundaries,{
    selected:commune, onSelect:onCommune, overview:true, unlocatedByCommune,
  }),[boundaries,commune,onCommune,unlocatedByCommune]);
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
  return <div className="province-map atlas-map-frame"><div className="atlas-map" ref={host} role="region" aria-label="Carte des communes et des établissements de Taounate"/></div>;
}

function Explorer({boundaries,directory,catalog}) {
  const [commune,setCommune]=useState(''), [level,setLevel]=useState(''), [query,setQuery]=useState(''), [selected,setSelected]=useState('');
  const [mappedOnly,setMappedOnly]=useState(false);
  const [frame,setFrame]=useState(0);
  const areas=useMemo(()=>new Map(catalog.areas.map(a=>[a.id,a.name])),[catalog]);
  const matches=useMemo(()=>{
    const mapped=new Map(catalog.schools.map(s=>[s.registry_id,s]));
    const registered=directory.schools.map(row=>{
      const site=mapped.get(row.id);
      return {...row, point:site?.point, mapId:site?.id, locationSource:site?.location_source, sourceUrl:site?.source_url};
    });
    // Unmatched OSM sites remain visible as independently sourced records.
    const extra=catalog.schools.filter(s=>!s.registry_id).map(s=>({...s,name:displayName(s.name),mapId:s.id,locationSource:s.location_source,sourceUrl:s.source_url}));
    return [...registered,...extra].filter(s=>(!commune||s.area_id===commune)&&(!level||s.level===level)
      &&clean([s.name,s.name_ar,s.address,s.id,s.mapId,levels[s.level]].join(' ')).includes(clean(query.trim()))).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  },[catalog,directory,commune,level,query]);
  const sites=useMemo(()=>matches.filter(r=>r.point),[matches]);
  const rows=mappedOnly ? sites : matches;
  const missing=matches.length-sites.length;
  const unlocatedByCommune=useMemo(()=>{
    const counts=new Map();
    if (!mappedOnly) for (const school of matches) {
      if (!school.point) counts.set(school.area_id,(counts.get(school.area_id)||0)+1);
    }
    return counts;
  },[mappedOnly,matches]);
  const current=rows.find(r=>r.id===selected);
  const locationSource=current && (locationSources[current.locationSource] || current.locationSource || 'OpenStreetMap');
  return <section className="atlas-workspace province-workspace">
    <aside className="route-side"><div className="route-title"><h2>Annuaire des établissements</h2></div><div className="school-filters">
      <div className="field wide"><label htmlFor="province-commune">Commune</label><select id="province-commune" value={commune} onChange={e=>setCommune(e.target.value)}>
        <option value="">Toutes les communes ({areas.size})</option>{catalog.areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div className="field wide"><label htmlFor="province-level">Cycle scolaire</label><select id="province-level" value={level} onChange={e=>setLevel(e.target.value)}>
        <option value="">Tous les cycles</option>{Object.entries(levels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></div>
      <div className="field wide"><label htmlFor="province-search">Rechercher un établissement</label><input id="province-search" type="search" value={query} placeholder="Nom ou adresse" onChange={e=>setQuery(e.target.value)}/></div>
      <label className="wide mapped-control"><input type="checkbox" checked={mappedOnly} onChange={e=>setMappedOnly(e.target.checked)}/> Établissements géolocalisés uniquement</label>
    </div><section className="ranked-schools" aria-label="Résultats de l’annuaire">
      <div className="ranked-heading"><h2>Établissements recensés</h2><span>{matches.length}</span></div>
      <p className="ranked-caption" role="status">{matches.filter(r=>r.source_row).length} fiches du ministère · {matches.filter(r=>!r.source_row).length} fiches cartographiques complémentaires<br/>{sites.length} avec coordonnées · {missing} sans coordonnées
        {mappedOnly && missing>0 && <><br/>Décochez le filtre de géolocalisation pour voir toutes les fiches.</>}</p>
      <ul className="directory-list">{rows.map(s=><li key={s.id}><button onClick={()=>{
        setSelected(s.id);
        if (!s.point) setCommune(s.area_id);
      }} aria-pressed={current?.id===s.id}>
        <strong dir="auto">{s.name}</strong><small>{levels[s.level]} · {areas.get(s.area_id)} · {s.point?'Géolocalisé':'Sans coordonnées'}</small></button></li>)}</ul>
      {!rows.length && <p className="ranked-empty">{missing ? 'Les établissements recensés pour cette recherche attendent une localisation précise.' : 'Aucun établissement ne correspond à ces critères.'}</p>}</section></aside>
    <div className="cartography"><ProvinceMap frame={frame} boundaries={boundaries} commune={commune} sites={sites} unlocatedByCommune={unlocatedByCommune} selected={current?.id} onSchool={setSelected} onCommune={setCommune}/>
      <div className="atlas-legend">{Object.entries(levels).map(([v,label])=><span key={v}><i className="dot" style={{background:schoolColors[v]}}/>{label}</span>)}
        {unlocatedByCommune.size>0 && <span><i className="unlocated-swatch"/>Commune avec établissement sans coordonnées</span>}
        {(commune||current) && <button className="secondary" onClick={()=>{setSelected('');setCommune('');setFrame(n=>n+1);}}>Afficher toute la province</button>}</div>
      <div className="province-detail" aria-live="polite">{current ? <><strong dir="auto">{current.name}</strong>
        <p>{areas.get(current.area_id)} · {levels[current.level]}{current.address && ' · '+current.address}</p>
        {current.point && <>
          <p>Coordonnées (latitude, longitude) · <span dir="ltr">{current.point[1].toFixed(6)}, {current.point[0].toFixed(6)}</span></p>
          <p>Source de la localisation · {current.sourceUrl ? <a href={current.sourceUrl} target="_blank" rel="noreferrer">{locationSource} ↗</a> : locationSource}</p>
        </>}
        {current.mapId ? <a href={'/?school='+encodeURIComponent(current.mapId)}>Afficher l’itinéraire à pied vers cet établissement →</a> :
        <p>Cet établissement figure dans le registre du ministère. Ses coordonnées sont nécessaires pour calculer un itinéraire.</p>}</> :
        <p>Sélectionnez une commune sur la carte ou un établissement dans l’annuaire.</p>}</div></div></section>;
}

export function Province() {
  const boundaries=useResource(endpoint('atlas/communes')), directory=useResource(endpoint('atlas/directory')), catalog=useResource(endpoint('atlas'));
  return <main className="atlas-shell" id="main"><div className="atlas-heading"><p>PROVINCE DE TAOUNATE <span>/</span> MAROC</p>
    <h1>Communes et établissements scolaires</h1><div>Explorez les limites des communes et le registre des établissements publics de juillet 2026.</div></div>
    {boundaries.data && directory.data && catalog.data ? <Explorer boundaries={boundaries.data} directory={directory.data} catalog={catalog.data}/> :
    <p role="status">{boundaries.error||directory.error||catalog.error||'Chargement de la carte de la province…'}</p>}
    <footer><span>Registre public du MENPS, juillet 2026. Coordonnées des établissements fournies par le MTNRA, Overture Maps / Meta, OpenStreetMap et Etenma. Limites communales issues d’OpenStreetMap (ODbL). Noms des communes fournis par le HCP.</span>
      <a href="https://docs.overturemaps.org/attribution/">Crédits Overture ↗</a>
      <a href="https://communes.pages.dev/fr/provinces/taounate/">Source des limites communales ↗</a>
      <a href="https://data.gov.ma/data/fr/group/education">Registres scolaires ↗</a></footer></main>;
}
