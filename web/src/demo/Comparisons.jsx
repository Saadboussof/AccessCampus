import { useState } from 'react';
import { count, cycles, decimal, displayName, distance, endpoint, useResource } from '../data.js';
import { Field, CycleSelect, SectorSelect, Status } from './Controls.jsx';

export function CompareSectors({ sectors, batchId }) {
  const [first, setFirst] = useState('PILOT-01');
  const [second, setSecond] = useState('PILOT-04');
  const [cycle, setCycle] = useState('lycee');
  const resource = useResource(endpoint('indicators', { lot_id: batchId, cycle }));
  const rows = [first, second].map((id) => resource.data?.items.find((row) => row.commune_id === id));
  const name = (id) => {
    const sector = sectors.find((item) => item.id === id);
    return sector ? displayName(sector.properties.name) : id;
  };
  const metrics = [
    ['Établissements recensés', (row) => count(row.site_count)],
    ['Établissements géolocalisés', (row) => count(row.located_site_count)],
    ['Établissements pour 100 km²', (row) => decimal(row.sites_per_100_km2)],
    ['Distance médiane', (row) => distance(row.median_distance_m)],
    ['Points de départ avec une distance calculée', (row) => `${row.measured_origin_count} / ${row.origin_count}`],
    ['Points de départ à plus de 5 km dans la simulation', (row) => count(row.beyond_threshold_count_demo)],
  ];
  const chartMaximum = Math.max(5000, ...rows.map((row) => row?.median_distance_m ?? 0));

  return <section className="panel comparison" id="compare" aria-labelledby="compare-heading">
    <div className="panel-heading">
      <div><h2 id="compare-heading">Comparer deux secteurs</h2><p>Comparez le nombre d’établissements et leur proximité pour un même cycle scolaire.</p></div>
    </div>
    <div className="compare-controls">
      <Field id="first-sector" label="Secteur A">
        <SectorSelect id="first-sector" value={first} onChange={setFirst} sectors={sectors} />
      </Field>
      <Field id="second-sector" label="Secteur B">
        <SectorSelect id="second-sector" value={second} onChange={setSecond} sectors={sectors} />
      </Field>
      <Field id="comparison-cycle" label="Cycle scolaire">
        <CycleSelect id="comparison-cycle" value={cycle} onChange={setCycle} />
      </Field>
    </div>
    {resource.error ? <Status error={resource.error} /> : rows.every(Boolean)
      ? <><figure className="comparison-chart">
          <figcaption>Distance médiane jusqu’à l’établissement le plus proche</figcaption>
          {rows.map((row, index) => <div className="bar-row" key={index}>
            <span>{name(row.commune_id)}</span>
            <div className="bar-track" aria-hidden="true"><i style={{
              width: `${100 * (row.median_distance_m ?? 0) / chartMaximum}%`,
              background: index === 0 ? '#248676' : '#52679c',
            }} /></div>
            <strong>{distance(row.median_distance_m)}</strong>
          </div>)}
        </figure><div className="table-wrap"><table>
          <thead><tr><th scope="col">Indicateur</th><th scope="col">{name(first)}</th><th scope="col">{name(second)}</th></tr></thead>
          <tbody>{metrics.map(([label, value]) => <tr key={label}>
            <th scope="row">{label}</th>{rows.map((row, index) => <td key={index}>{value(row)}</td>)}
          </tr>)}</tbody>
        </table></div></>
      : <Status>Chargement des indicateurs par secteur…</Status>}
  </section>;
}

export function SchoolComparison({ selected, togglePin, sectorName }) {
  if (!selected.length) return null;
  return <section className="panel comparison" aria-labelledby="school-compare-heading">
    <div className="panel-heading"><div>
      <h2 id="school-compare-heading">Comparer les établissements</h2>
      <p>Épinglez jusqu’à deux établissements à partir de leur fiche pour les comparer.</p>
    </div></div>
    <div className="school-compare-grid">
      {selected.map((school) => <article key={school.id} className="compare-record">
        <h3>{displayName(school.name)}</h3>
        <p>{cycles[school.cycle]} · {sectorName(school.commune_id)}</p>
        <p>{school.geometry ? 'Établissement géolocalisé' : 'Coordonnées indisponibles'}</p>
        <button type="button" className="secondary" onClick={() => togglePin(school)}>Retirer {school.id}</button>
      </article>)}
    </div>
  </section>;
}
