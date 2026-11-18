import { distance } from '../data.js';

export function DistanceLimit({ id, value, onChange }) {
  return <div className="field"><label htmlFor={id}>Maximum distance</label>
    <select id={id} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">Any distance</option>
      {[2, 5, 10, 20].map(km => <option value={km * 1000} key={km}>{km} km</option>)}
    </select></div>;
}

export function withinLimit(row, limit) {
  return !limit || (row.distance_m != null && row.distance_m <= Number(limit));
}

export function SchoolResults({ rows, selectedId, onSelect, loading, error, measure, emptyMessage = 'No schools match these filters.' }) {
  return <section className="ranked-schools" aria-label="Nearby schools">
    <div className="ranked-heading"><h2>Nearby schools</h2><span>{rows.length}</span></div>
    <p className="ranked-caption">{measure} · Nearest first</p>
    {error ? <p className="ranked-empty" role="alert">{error}</p>
      : loading ? <p className="ranked-empty" role="status">Loading schools…</p>
      : !rows.length ? <p className="ranked-empty" role="status">{emptyMessage}</p>
      : <ol className="ranked-list">{rows.map((school, index) =>
          <li key={school.id}><button type="button" aria-pressed={selectedId === school.id} onClick={() => onSelect(school.id)}>
            <span className="rank-index" aria-hidden="true">{school.distance_m == null ? '–' : index + 1}</span>
            <span className="rank-name"><strong dir="auto">{school.title}</strong><small>{school.subtitle}</small></span>
            <span className="rank-distance">{school.distance_m == null ? school.unavailable : distance(school.distance_m)}</span>
          </button></li>)}</ol>}
  </section>;
}
