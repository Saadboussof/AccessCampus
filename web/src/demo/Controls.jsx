import { cycles, displayName } from '../data.js';

const cycleOptions = Object.entries(cycles);

export function Field({ id, label, children }) {
  return <div className="field"><label htmlFor={id}>{label}</label>{children}</div>;
}

export function CycleSelect({ id, value, onChange, allowAll = false }) {
  return <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
    {allowAll && <option value="">Tous les cycles</option>}
    {cycleOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select>;
}

export function SectorSelect({ id, value, onChange, sectors, allowAll = false }) {
  return <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
    {allowAll && <option value="">Tous les secteurs</option>}
    {sectors.map((item) => <option key={item.id} value={item.id}>{displayName(item.properties.name)}</option>)}
  </select>;
}

export function Status({ error, children }) {
  return <p className={error ? 'message error' : 'message'} role={error ? 'alert' : 'status'}>
    {error || children}
  </p>;
}
