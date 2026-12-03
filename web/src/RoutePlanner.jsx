import { useCallback, useMemo, useState } from 'react';
import { dateLabel, decimal, displayName, endpoint, levels, useResource } from './data.js';
import { RouteMap } from './RouteMap.jsx';
import { DistanceLimit, SchoolResults, withinLimit } from './search/SchoolResults.jsx';
import './atlas.css';

const clean = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim();

function Journey({ origin, school, closest }) {
  if (school.status !== 'ok') return <div className="no-walk"><h3>Aucun itinéraire à pied disponible</h3>
    <p>{school.reason === 'origin_off_network' ? 'Ce lieu se trouve à plus de 200 m du réseau cartographié.' : 'Le réseau cartographié ne permet pas de rejoindre cet établissement à pied.'}</p></div>;
  return <section className="journey selected-walk" aria-label="Itinéraire à pied sélectionné" aria-live="polite">
    <div><div className="metric-heading">Distance à pied</div><div className="walk-metric">{decimal(school.distance_m / 1000)} <span>km</span></div></div>
    <ol className="journey-stops"><li><i>A</i><div><small>Lieu de départ</small><strong dir="auto">{origin.name}</strong></div></li>
      <li><i>B</i><div><small>{closest ? 'Établissement le plus proche selon les critères' : 'Établissement sélectionné'}{school.sectorName && ` · ${school.sectorName}`}</small><a href={school.source_url || 'https://www.openstreetmap.org/' + school.id} target="_blank" rel="noreferrer" dir="auto">{school.name} ↗</a></div></li></ol>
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
  const emptyMessage = schoolSector && `Aucun établissement ne correspond à ces critères dans la commune de ${schoolSector}.`;
  const staleResults = resource.data?.items.some(item => !byId.has(item.school_id));
  const rows = useMemo(() => {
    const needle = clean(query);
    return (resource.data?.items || []).filter(item => byId.has(item.school_id) && withinLimit(item, limit))
      .map(item => {
        const site = byId.get(item.school_id);
        const sectorName = sectorNames.get(site.area_id);
        const subtitle = [levels[site.level], sectorName].filter(Boolean).join(' · ');
        return {...item, id:site.id, point:site.point, name:displayName(site.name), source_url:site.source_url, title:displayName(site.name), subtitle, sectorName, unavailable:'Aucun itinéraire'};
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
  const snapshot = dateLabel(catalog.snapshot);
  return <section className="atlas-workspace" aria-label="Calcul des itinéraires à pied">
    <div className="route-side">
      <div className="route-title"><h2>Rechercher un établissement</h2></div>
      <div className="school-filters">
        <div className="field"><label htmlFor="route-area">Commune de départ</label>
          <select id="route-area" value={area} onChange={e => {
            const id = e.target.value;
            setArea(id);
            if (id && origin.area_id !== id) { setOriginId(catalog.origins.find(p=>p.area_id===id).id); setSelected(''); }
          }}><option value="">Toutes les communes</option>{catalog.areas.filter(a=>catalog.origins.some(p=>p.area_id===a.id)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="field"><label htmlFor="route-origin">Lieu de départ</label>
          <select id="route-origin" value={originId} onChange={e => changeOrigin(e.target.value)}>
            {origins.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="field wide"><label htmlFor="school-sector">Commune de l’établissement</label>
          <select id="school-sector" value={sector} onChange={e => {setSector(e.target.value); setSelected('');}}>
            <option value="">Toutes les communes</option>
            <option value="same" disabled={!originSector}>Ma commune de départ{originSector && ` · ${originSector}`}</option>
            <optgroup label="Choisir une commune">
              {catalog.areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </optgroup>
          </select></div>
        <div className="field"><label htmlFor="route-level">Cycle scolaire</label>
          <select id="route-level" value={level} onChange={e => {setLevel(e.target.value); setSelected('');}}>
            <option value="all">Tous les établissements cartographiés</option>
            {['primary','college','lycee'].map(v => <option key={v} value={v}>{levels[v]}</option>)}</select></div>
        <DistanceLimit id="route-limit" value={limit} onChange={setLimit}/>
        <div className="field wide"><label htmlFor="atlas-query">Rechercher par nom ou identifiant</label>
          <input type="search" id="atlas-query" value={query} placeholder="Nom ou identifiant cartographique" onChange={e => setQuery(e.target.value)}/></div>
      </div>
      {staleResults && <p className="atlas-status" role="alert">Certaines fiches ont changé. Actualisez la page pour mettre à jour la liste des établissements.</p>}
      <SchoolResults rows={rows} selectedId={school?.id} onSelect={setSelected} loading={!resource.data}
        error={resource.error} measure="Distance à pied" emptyMessage={emptyMessage}/>
      <details className="coverage"><summary>Données et méthode</summary>
        <p>{catalog.origins.length} lieux de départ et {catalog.schools.length} établissements géolocalisés. Le réseau piéton date du {snapshot}. Chaque secteur correspond à une commune. La carte des communes recense aussi les établissements du ministère dont les coordonnées restent à préciser.</p>
        <p>Le filtre porte sur la commune de l’établissement. Un itinéraire peut traverser plusieurs communes. L’emplacement des entrées reste à vérifier sur le terrain.</p>
        {school?.status === 'ok' && <p>Le réseau piéton se trouve à {school.origin_offset_m} m du point de départ et à {school.school_offset_m} m de l’établissement.</p>}
      </details>
    </div>
    <div className="cartography">
      <RouteMap catalog={catalog} base={base.data} origin={origin} school={school} route={route} rows={rows} showAll={showAll}
        onSelectSchool={setSelected} onSelect={changeOrigin}/>
      <div className="atlas-legend"><span><i className="route-swatch"/>Itinéraire sélectionné</span><span><i className="dot" style={{background:"#147557"}}/>Primaire</span><span><i className="dot" style={{background:"#17609a"}}/>Collège</span><span><i className="dot" style={{background:"#ab5427"}}/>Lycée qualifiant</span><span><i className="dot" style={{background:"#68767c"}}/>Cycle non renseigné</span>
        <label className="all-lines"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Afficher tous les itinéraires</label></div>
      {detail.error && <p className="atlas-status" role="alert">{detail.error}</p>}
      {base.error && <p className="atlas-status" role="alert">Le fond de carte local est indisponible. Sélectionnez « Plan des rues » pour charger la carte en ligne.</p>}
      {school && <Journey origin={origin} school={school} closest={school === rows[0]}/>}
    </div>
  </section>;
}

export function RoutePlanner() {
  const catalog = useResource(endpoint('atlas'));
  return <main className="atlas-shell" id="main">
    <div className="atlas-heading"><p>PROVINCE DE TAOUNATE <span>/</span> MAROC</p><h1>Itinéraires scolaires à pied</h1>
      <div>Choisissez un lieu de départ, comparez les établissements à proximité et affichez un itinéraire à pied.</div></div>
    {catalog.data ? <Planner catalog={catalog.data}/> : <p className="atlas-status" role="status">{catalog.error || 'Chargement de l’atlas de Taounate…'}</p>}
  </main>;
}
