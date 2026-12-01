import { useEffect, useMemo, useState } from 'react';
import { colors, cycles, displayName, distance, endpoint, useResource } from '../data.js';
import { MapPanel } from '../MapPanel.jsx';
import { DistanceLimit, SchoolResults, withinLimit } from '../search/SchoolResults.jsx';
import { CompareSectors, SchoolComparison } from './Comparisons.jsx';
import { CycleSelect, Field, SectorSelect, Status } from './Controls.jsx';

const EMPTY = [];

function Explorer({ batch }) {
  const [startingSector, setStartingSector] = useState('');
  const [schoolSector, setSchoolSector] = useState('');
  const [originId, setOriginId] = useState('');
  const [cycle, setCycle] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState('');
  const [selection, setSelection] = useState('');
  const [pinned, setPinned] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [compare, setCompare] = useState(location.hash === '#compare');
  useEffect(() => {
    const onHash = () => setCompare(location.hash === '#compare');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const lot = batch.lot_id;
  const sectorsState = useResource(endpoint('territories', {lot_id: lot}));
  const sectors = useMemo(() => [...(sectorsState.data?.features ?? EMPTY)].sort((a,b) =>
    a.properties.name.localeCompare(b.properties.name, 'en', {numeric:true})), [sectorsState.data]);
  const sectorName = id => displayName(sectors.find(s => s.id === id)?.properties.name || id);
  const originsState = useResource(endpoint('origins', {lot_id:lot, commune_id:startingSector}));
  const origins = originsState.data?.features ?? EMPTY;
  const origin = origins.find(p => p.id === originId) || origins[0];
  const matches = useResource(origin ? endpoint('schools', {lot_id:lot, origin_id:origin.id, commune_id:schoolSector, cycle, q:query, limit:200}) : null);
  const schools = useMemo(() => (matches.data?.items || []).filter(item => withinLimit(item,limit)).map(item => ({
    ...item, title:displayName(item.name), subtitle:cycles[item.cycle] + ' · ' + sectorName(item.commune_id), unavailable:'Unmapped',
  })), [matches.data,limit,sectors]);
  const school = schools.find(s => s.id === selection) || schools[0];
  const isPinned = pinned.some(p => p.id === school?.id);
  function togglePin(site) {
    setPinned(prev => prev.some(p=>p.id===site.id) ? prev.filter(p=>p.id!==site.id) : [...prev,site].slice(-2));
  }
  const chooseOrigin = id => { setOriginId(id); setSelection(''); };
  const error = sectorsState.error || originsState.error || matches.error;
  return <>
    <nav className="demo-tabs" aria-label="Demo sections">
      <a href="#explore" aria-current={!compare ? 'page' : undefined}>School explorer</a>
      <a href="#compare" aria-current={compare ? 'page' : undefined}>Sector comparison</a>
      <span>{sectors.length} sectors · {batch.origin_count} origins · {batch.school_count} schools</span>
    </nav>
    {compare ? <><CompareSectors sectors={sectors} batchId={lot}/><SchoolComparison selected={pinned} togglePin={togglePin} sectorName={sectorName}/></> :
    <><section className="atlas-workspace demo-workspace" aria-label="Demo school explorer">
      <aside className="route-side">
        <div className="route-title"><h2>Find demo schools</h2></div>
        <div className="school-filters">
          <Field id="demo-sector" label="Starting sector"><SectorSelect id="demo-sector" value={startingSector} sectors={sectors} allowAll onChange={id=>{setStartingSector(id);chooseOrigin('');}}/></Field>
          <Field id="demo-origin" label="Starting point"><select id="demo-origin" value={origin?.id || ''} onChange={e=>chooseOrigin(e.target.value)}>
            {origins.map(p=><option key={p.id} value={p.id}>{displayName(p.properties.name)}</option>)}</select></Field>
          <Field id="demo-school-sector" label="School sector"><SectorSelect id="demo-school-sector" value={schoolSector} sectors={sectors} allowAll onChange={setSchoolSector}/></Field>
          <Field id="demo-cycle" label="School level"><CycleSelect id="demo-cycle" value={cycle} onChange={setCycle} allowAll/></Field>
          <Field id="demo-q" label="School search"><input id="demo-q" type="search" placeholder="Name or ID" value={query} onChange={e=>setQuery(e.target.value)} /></Field>
          <DistanceLimit id="demo-limit" value={limit} onChange={setLimit}/>
        </div>
        <SchoolResults rows={schools} selectedId={school?.id} onSelect={setSelection} measure="Straight-line distance" loading={!matches.data} error={error}/>
      </aside>
      <div className="cartography">
        <MapPanel sectors={sectors} origins={origins} schools={schools} sectorId={startingSector} origin={origin}
          school={school} showAll={showAll} focus={Boolean(selection)} onSelectOrigin={chooseOrigin} onSelectSchool={setSelection}/>
        <div className="atlas-legend"><span><i className="demo-line-swatch"/>Selected straight line</span>
          <span><i className="dot" style={{background:colors.college}}/>Lower secondary</span>
          <span><i className="dot" style={{background:colors.lycee}}/>Upper secondary</span>
          <label className="all-lines"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Show all links</label></div>
        {school ? <section className="selected-demo" aria-label="Selected demo school">
          <div><small>{school.distance_m == null ? 'Coordinates unavailable' : 'Straight-line distance'}</small>
            <strong>{school.distance_m == null ? 'Unmapped' : distance(school.distance_m)}</strong></div>
          <div><small>{displayName(origin.properties.name)} →</small><h3>{school.title}</h3>
            <p>{school.distance_m == null ? school.subtitle : (school.distance_m <= batch.threshold_m ? 'Within' : 'Beyond') + ' the ' + batch.threshold_m / 1000 + ' km demo threshold'}</p></div>
          <button className="secondary" aria-pressed={isPinned} onClick={()=>togglePin(school)}>{isPinned ? 'Unpin school' : 'Pin for comparison'}</button>
        </section> : <p className="atlas-status">Select a matching school to inspect its distance.</p>}
      </div>
    </section>
    <SchoolComparison selected={pinned} togglePin={togglePin} sectorName={sectorName}/>
    </>}
    <footer><span>{lot} · {batch.prepared_date}</span><a href="/docs">API documentation ↗</a></footer>
  </>;
}

export function DemoContent() {
  const batch = useResource(endpoint('batches/active'));
  return <main className="atlas-shell" id="main">
    <div className="atlas-heading"><p>TAOUNATE PROVINCE <span>/</span> SIMULATED DATA</p><h1>Sector analysis</h1>
      <div>Compare simulated school distances across seven scenario groups. The map shows the actual commune boundaries.</div></div>
    {batch.error ? <Status error={batch.error}/> : batch.data ? <Explorer batch={batch.data}/> : <Status>Loading the published demo…</Status>}
  </main>;
}
