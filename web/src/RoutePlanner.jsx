import { useCallback, useMemo, useState } from 'react';
import { endpoint, useResource } from './data.js';
import { RouteMap } from './RouteMap.jsx';
import { DistanceLimit, SchoolResults, withinLimit } from './search/SchoolResults.jsx';
import './atlas.css';

const levels = { all: 'All mapped schools', primary: 'Primary', college: 'Lower secondary', lycee: 'Upper secondary', unknown: 'Level unclassified' };
const clean = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim();

function Journey({ route, origin, school, closest, reason }) {
  if (!school || route?.status !== 'ok') return <div className="no-walk"><h3>No mapped walking route</h3>
    <p>{reason === 'origin_off_network' ? 'This place is beyond the 200 m road matching limit.' : school ? 'A connected walk to this school is unavailable.' : 'Try another school level, distance or search term.'}</p></div>;
  return <section className="journey selected-walk" aria-label="Selected walking route" aria-live="polite">
    <div><div className="metric-heading">Walking distance</div><div className="walk-metric">{(route.distance_m / 1000).toFixed(2)} <span>km</span></div></div>
    <ol className="journey-stops"><li><i>A</i><div><small>Starting place</small><strong dir="auto">{origin.name}</strong></div></li>
      <li><i>B</i><div><small>{closest ? 'Nearest matching school' : 'Selected school'}</small><a href={'https://www.openstreetmap.org/' + school.id} target="_blank" rel="noreferrer" dir="auto">{school.name} ↗</a></div></li></ol>
  </section>;
}

function Planner({ catalog }) {
  const [originId, setOriginId] = useState(catalog.default_origin);
  const [area, setArea] = useState('');
  const [level, setLevel] = useState('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState('');
  const [selectedId, setSelected] = useState('');
  const [showAll, setShowAll] = useState(false);
  const origin = catalog.origins.find(p => p.id === originId);
  const origins = catalog.origins.filter(p => !area || p.area_id === area);
  const base = useResource(endpoint('atlas/basemap'));
  const resource = useResource(endpoint('atlas/nearby/' + origin.id, {level}));
  const byId = useMemo(() => new Map(catalog.schools.map(s => [s.id,s])), [catalog]);
  const rows = useMemo(() => {
    const needle = clean(query);
    return (resource.data?.items || []).filter(item => withinLimit(item, limit))
      .map(item => {
        const site = byId.get(item.school_id);
        return {...item, id:site.id, point:site.point, name:site.name, title:site.name, subtitle:levels[site.level], unavailable:'No route'};
      }).filter(row => clean(row.name + ' ' + row.id).includes(needle));
  }, [resource.data, query, limit, byId]);
  const school = rows.find(row => row.id === selectedId) || rows[0];
  const changeOrigin = useCallback(id => {
    const next = catalog.origins.find(p => p.id === id);
    setArea(current => current && current !== next.area_id ? next.area_id : current);
    setOriginId(id); setSelected('');
  }, [catalog]);
  const snapshot = new Date(catalog.snapshot + 'T12:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
  return <section className="atlas-workspace" aria-label="Walking route planner">
    <div className="route-side">
      <div className="route-title"><h2>Find schools</h2></div>
      <div className="school-filters">
        <div className="field"><label htmlFor="route-area">Starting area</label>
          <select id="route-area" value={area} onChange={e => {
            const id = e.target.value;
            setArea(id);
            if (id && origin.area_id !== id) { setOriginId(id); setSelected(''); }
          }}><option value="">All areas</option>{catalog.areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="field"><label htmlFor="route-origin">Starting place</label>
          <select id="route-origin" value={originId} onChange={e => changeOrigin(e.target.value)}>
            {origins.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="field"><label htmlFor="route-level">School level</label>
          <select id="route-level" value={level} onChange={e => {setLevel(e.target.value); setSelected('');}}>
            {['all','primary','college','lycee'].map(v => <option key={v} value={v}>{levels[v]}</option>)}</select></div>
        <DistanceLimit id="route-limit" value={limit} onChange={setLimit}/>
        <div className="field wide"><label htmlFor="atlas-query">School search</label>
          <input type="search" id="atlas-query" value={query} placeholder="Name or map ID" onChange={e => setQuery(e.target.value)}/></div>
      </div>
      <SchoolResults rows={rows} selectedId={school?.id} onSelect={setSelected} loading={!resource.data} error={resource.error} measure="Walking distance"/>
      <details className="coverage"><summary>Coverage &amp; method</summary>
        <p>{catalog.origins.length} starting places and {catalog.schools.length} school sites in the local OSM extract of {snapshot}. Starting areas group places by the nearest named center. Walking distances follow connected roads between road access points. School levels and entrances need field confirmation.</p>
        {school?.status === 'ok' && <p>Road access points lie {school.origin_offset_m} m from the origin marker and {school.school_offset_m} m from the school marker.</p>}
      </details>
    </div>
    <div className="cartography">
      <RouteMap catalog={catalog} base={base.data} origin={origin} school={school} route={school} rows={rows} showAll={showAll}
        onSelectSchool={setSelected} onSelect={changeOrigin}/>
      <div className="atlas-legend"><span><i className="route-swatch"/>Selected walk</span><span><i className="school-swatch"/>School</span>
        <label className="all-lines"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Show all routes</label></div>
      {base.error && <p className="atlas-status" role="alert">Local basemap unavailable. Select Street map to load online tiles.</p>}
      {resource.data && <Journey route={school} origin={origin} school={school} closest={school === rows[0]} reason={resource.data.reason}/>}
    </div>
  </section>;
}

export function RoutePlanner() {
  const catalog = useResource(endpoint('atlas'));
  return <main className="atlas-shell" id="main">
    <div className="atlas-heading"><p>TAOUNATE PROVINCE <span>/</span> MOROCCO</p><h1>School route planner</h1>
      <div>Choose a starting place, compare nearby schools, and select a walk on the map.</div></div>
    {catalog.data ? <Planner catalog={catalog.data}/> : <p className="atlas-status" role="status">{catalog.error || 'Loading the Taounate atlas…'}</p>}
  </main>;
}
