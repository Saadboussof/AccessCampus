import { useEffect, useMemo, useState } from 'react';
import { colors, cycles, dateLabel, displayName, distance, endpoint, useResource } from '../data.js';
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
    a.properties.name.localeCompare(b.properties.name, 'fr', {numeric:true})), [sectorsState.data]);
  const sectorName = id => displayName(sectors.find(s => s.id === id)?.properties.name || id);
  const originsState = useResource(endpoint('origins', {lot_id:lot, commune_id:startingSector}));
  const origins = originsState.data?.features ?? EMPTY;
  const origin = origins.find(p => p.id === originId) || origins[0];
  const matches = useResource(origin ? endpoint('schools', {lot_id:lot, origin_id:origin.id, commune_id:schoolSector, cycle, q:query, limit:200}) : null);
  const schools = useMemo(() => (matches.data?.items || []).filter(item => withinLimit(item,limit)).map(item => ({
    ...item, title:displayName(item.name), subtitle:cycles[item.cycle] + ' · ' + sectorName(item.commune_id), unavailable:'Sans coordonnées',
  })), [matches.data,limit,sectors]);
  const school = schools.find(s => s.id === selection) || schools[0];
  const isPinned = pinned.some(p => p.id === school?.id);
  function togglePin(site) {
    setPinned(prev => prev.some(p=>p.id===site.id) ? prev.filter(p=>p.id!==site.id) : [...prev,site].slice(-2));
  }
  const chooseOrigin = id => { setOriginId(id); setSelection(''); };
  const error = sectorsState.error || originsState.error || matches.error;
  return <>
    <nav className="demo-tabs" aria-label="Rubriques de la démonstration">
      <a href="#explore" aria-current={!compare ? 'page' : undefined}>Recherche d’établissements</a>
      <a href="#compare" aria-current={compare ? 'page' : undefined}>Comparaison des secteurs</a>
      <span>{sectors.length} secteurs · {batch.origin_count} points de départ · {batch.school_count} établissements</span>
    </nav>
    {compare ? <><CompareSectors sectors={sectors} batchId={lot}/><SchoolComparison selected={pinned} togglePin={togglePin} sectorName={sectorName}/></> :
    <><section className="atlas-workspace demo-workspace" aria-label="Recherche d’établissements de démonstration">
      <aside className="route-side">
        <div className="route-title"><h2>Rechercher un établissement de démonstration</h2></div>
        <div className="school-filters">
          <Field id="demo-sector" label="Secteur de départ"><SectorSelect id="demo-sector" value={startingSector} sectors={sectors} allowAll onChange={id=>{setStartingSector(id);chooseOrigin('');}}/></Field>
          <Field id="demo-origin" label="Point de départ"><select id="demo-origin" value={origin?.id || ''} onChange={e=>chooseOrigin(e.target.value)}>
            {origins.map(p=><option key={p.id} value={p.id}>{displayName(p.properties.name)}</option>)}</select></Field>
          <Field id="demo-school-sector" label="Secteur de l’établissement"><SectorSelect id="demo-school-sector" value={schoolSector} sectors={sectors} allowAll onChange={setSchoolSector}/></Field>
          <Field id="demo-cycle" label="Cycle scolaire"><CycleSelect id="demo-cycle" value={cycle} onChange={setCycle} allowAll/></Field>
          <Field id="demo-q" label="Rechercher par nom ou identifiant"><input id="demo-q" type="search" placeholder="Nom ou identifiant" value={query} onChange={e=>setQuery(e.target.value)} /></Field>
          <DistanceLimit id="demo-limit" value={limit} onChange={setLimit}/>
        </div>
        <SchoolResults rows={schools} selectedId={school?.id} onSelect={setSelection} measure="Distance à vol d’oiseau" loading={!matches.data} error={error}/>
      </aside>
      <div className="cartography">
        <MapPanel sectors={sectors} origins={origins} schools={schools} sectorId={startingSector} origin={origin}
          school={school} showAll={showAll} focus={Boolean(selection)} onSelectOrigin={chooseOrigin} onSelectSchool={setSelection}/>
        <div className="atlas-legend"><span><i className="demo-line-swatch"/>Liaison sélectionnée à vol d’oiseau</span>
          <span><i className="dot" style={{background:colors.college}}/>Collège</span>
          <span><i className="dot" style={{background:colors.lycee}}/>Lycée qualifiant</span>
          <label className="all-lines"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Afficher toutes les liaisons</label></div>
        {school ? <section className="selected-demo" aria-label="Établissement de démonstration sélectionné">
          <div><small>{school.distance_m == null ? 'Coordonnées indisponibles' : 'Distance à vol d’oiseau'}</small>
            <strong>{school.distance_m == null ? 'Sans coordonnées' : distance(school.distance_m)}</strong></div>
          <div><small>{displayName(origin.properties.name)} →</small><h3>{school.title}</h3>
            <p>{school.distance_m == null ? school.subtitle : (school.distance_m <= batch.threshold_m ? 'Distance inférieure ou égale au seuil de ' : 'Distance supérieure au seuil de ') + batch.threshold_m / 1000 + ' km de la simulation'}</p></div>
          <button className="secondary" aria-pressed={isPinned} onClick={()=>togglePin(school)}>{isPinned ? 'Désépingler' : 'Épingler pour comparer'}</button>
        </section> : <p className="atlas-status">Sélectionnez un établissement pour afficher sa distance au point de départ.</p>}
      </div>
    </section>
    <SchoolComparison selected={pinned} togglePin={togglePin} sectorName={sectorName}/>
    </>}
    <footer><span>{lot} · {dateLabel(batch.prepared_date)}</span><a href="/docs">Documentation de l’API ↗</a></footer>
  </>;
}

export function DemoContent() {
  const batch = useResource(endpoint('batches/active'));
  return <main className="atlas-shell" id="main">
    <div className="atlas-heading"><p>PROVINCE DE TAOUNATE <span>/</span> DONNÉES SIMULÉES</p><h1>Analyse par secteur</h1>
      <div>Comparez les distances jusqu’aux établissements dans sept secteurs de simulation. La carte affiche les limites réelles des communes.</div></div>
    {batch.error ? <Status error={batch.error}/> : batch.data ? <Explorer batch={batch.data}/> : <Status>Chargement de la démonstration…</Status>}
  </main>;
}
