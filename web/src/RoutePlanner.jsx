import { useCallback, useMemo, useState } from 'react';
import { endpoint, useResource } from './data.js';
import { RouteMap } from './RouteMap.jsx';
import { DistanceLimit, SchoolResults, withinLimit } from './search/SchoolResults.jsx';
import './atlas.css';

const levels = { all: 'All mapped schools', primary: 'Primary', college: 'Lower secondary', lycee: 'Upper secondary', unknown: 'Level unclassified' };
const clean = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim();

function Journey({ origin, school, closest }) {
  if (school.status !== 'ok') return <div className="no-walk"><h3>No mapped walking route</h3>
    <p>{school.reason === 'origin_off_network' ? 'This place is beyond the 200 m road matching limit.' : 'A connected walk to this school is unavailable.'}</p></div>;
  return <section className="journey selected-walk" aria-label="Selected walking route" aria-live="polite">
    <div><div className="metric-heading">Walking distance</div><div className="walk-metric">{(school.distance_m / 1000).toFixed(2)} <span>km</span></div></div>
    <ol className="journey-stops"><li><i>A</i><div><small>Starting place</small><strong dir="auto">{origin.name}</strong></div></li>
      <li><i>B</i><div><small>{closest ? 'Nearest matching school' : 'Selected school'}{school.sectorName && ` · ${school.sectorName}`}</small><a href={school.source_url || 'https://www.openstreetmap.org/' + school.id} target="_blank" rel="noreferrer" dir="auto">{school.name} ↗</a></div></li></ol>
  </section>;
}

function Planner({ catalog }) {
  const requestedSchool = catalog.schools.find(s => s.id === new URLSearchParams(location.search).get('school'));
  const [originId, setOriginId] = useState(() => {
    if (!requestedSchool) return catalog.default_origin;
    const distance = p => Math.hypot((p.point[0]-requestedSchool.point[0])*.824, p.point[1]-requestedSchool.point[1]);
    return [...catalog.origins].sort((a,b)=>distance(a)-distance(b))[0].id;
  });
  const [area, setArea] = useState('');
  const [sector, setSector] = useState('');
  const [level, setLevel] = useState('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState('');
  const [selectedId, setSelected] = useState(requestedSchool?.id || '');
  const [showAll, setShowAll] = useState(false);
  const origin = catalog.origins.find(p => p.id === originId);
  const origins = catalog.origins.filter(p => !area || p.area_id === area);
  const base = useResource(endpoint('atlas/basemap'));
  const resource = useResource(endpoint('atlas/nearby/' + origin.id, {level, sector, geometry:showAll}));
  const byId = useMemo(() => new Map(catalog.schools.map(s => [s.id,s])), [catalog]);
  const sectorNames = useMemo(() => new Map(catalog.areas.map(a => [a.id, a.name])), [catalog]);
  const originSector = sectorNames.get(origin.area_id);
  const schoolSector = sector === 'same' ? originSector : sectorNames.get(sector);
  const emptyMessage = schoolSector && `No schools in ${schoolSector} match these filters.`;
  const staleResults = resource.data?.items.some(item => !byId.has(item.school_id));
  const rows = useMemo(() => {
    const needle = clean(query);
    return (resource.data?.items || []).filter(item => byId.has(item.school_id) && withinLimit(item, limit))
      .map(item => {
        const site = byId.get(item.school_id);
        const sectorName = sectorNames.get(site.area_id);
        const subtitle = [levels[site.level], sectorName].filter(Boolean).join(' · ');
        return {...item, id:site.id, point:site.point, name:site.name, source_url:site.source_url, title:site.name, subtitle, sectorName, unavailable:'No route'};
      }).filter(row => clean(row.name + ' ' + row.id).includes(needle));
  }, [resource.data, query, limit, byId, sectorNames]);
  const school = rows.find(row => row.id === selectedId) || rows[0];
  const detail = useResource(!showAll && school?.status === 'ok' ? endpoint('atlas/nearby/'+origin.id, {school_id:school.id}) : null);
  const route = showAll ? school : detail.data?.items[0];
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
        <div className="field"><label htmlFor="route-area">Starting sector</label>
          <select id="route-area" value={area} onChange={e => {
            const id = e.target.value;
            setArea(id);
            if (id && origin.area_id !== id) { setOriginId(catalog.origins.find(p=>p.area_id===id).id); setSelected(''); }
          }}><option value="">All sectors</option>{catalog.areas.filter(a=>catalog.origins.some(p=>p.area_id===a.id)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="field"><label htmlFor="route-origin">Starting place</label>
          <select id="route-origin" value={originId} onChange={e => changeOrigin(e.target.value)}>
            {origins.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="field wide"><label htmlFor="school-sector">School sector</label>
          <select id="school-sector" value={sector} onChange={e => {setSector(e.target.value); setSelected('');}}>
            <option value="">All sectors</option>
            <option value="same" disabled={!originSector}>My sector{originSector && ` · ${originSector}`}</option>
            <optgroup label="Named sectors">
              {catalog.areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </optgroup>
          </select></div>
        <div className="field"><label htmlFor="route-level">School level</label>
          <select id="route-level" value={level} onChange={e => {setLevel(e.target.value); setSelected('');}}>
            {['all','primary','college','lycee'].map(v => <option key={v} value={v}>{levels[v]}</option>)}</select></div>
        <DistanceLimit id="route-limit" value={limit} onChange={setLimit}/>
        <div className="field wide"><label htmlFor="atlas-query">School search</label>
          <input type="search" id="atlas-query" value={query} placeholder="Name or map ID" onChange={e => setQuery(e.target.value)}/></div>
      </div>
      {staleResults && <p className="atlas-status" role="alert">Some school records changed. Reload this page to refresh the school list.</p>}
      <SchoolResults rows={rows} selectedId={school?.id} onSelect={setSelected} loading={!resource.data}
        error={resource.error} measure="Walking distance" emptyMessage={emptyMessage}/>
      <details className="coverage"><summary>Coverage &amp; method</summary>
        <p>{catalog.origins.length} starting places and {catalog.schools.length} mapped school sites. The walking network dates to {snapshot}. Each sector follows its mapped commune boundary. The commune map also lists ministry schools awaiting coordinates.</p>
        <p>The sector filter applies to the school location. Walking routes may cross commune boundaries. School entrances need field confirmation.</p>
        {school?.status === 'ok' && <p>Road access points lie {school.origin_offset_m} m from the origin marker and {school.school_offset_m} m from the school marker.</p>}
      </details>
    </div>
    <div className="cartography">
      <RouteMap catalog={catalog} base={base.data} origin={origin} school={school} route={route} rows={rows} showAll={showAll}
        onSelectSchool={setSelected} onSelect={changeOrigin}/>
      <div className="atlas-legend"><span><i className="route-swatch"/>Selected walk</span><span><i className="dot" style={{background:"#147557"}}/>Primary</span><span><i className="dot" style={{background:"#17609a"}}/>Lower secondary</span><span><i className="dot" style={{background:"#ab5427"}}/>Upper secondary</span><span><i className="dot" style={{background:"#68767c"}}/>Unclassified</span>
        <label className="all-lines"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Show all routes</label></div>
      {detail.error && <p className="atlas-status" role="alert">{detail.error}</p>}
      {base.error && <p className="atlas-status" role="alert">Local basemap unavailable. Select Street map to load online tiles.</p>}
      {school && <Journey origin={origin} school={school} closest={school === rows[0]}/>}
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
