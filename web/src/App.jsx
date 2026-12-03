import { Province } from './Province.jsx';
import { RoutePlanner } from './RoutePlanner.jsx';
import { DemoContent } from './demo/DemoWorkspace.jsx';

export function App() {
  const view = new URLSearchParams(location.search).get('view');
  const demo = view === 'simulation' || ['#explore', '#compare'].includes(location.hash);
  const province = !demo && ['sectors','demo'].includes(view);
  return <>
    <a className="skip-link" href="#main">Accéder à la carte</a>
    <header className="atlas-header"><div className="atlas-shell atlas-header-inner">
      <a href="/" className="atlas-brand"><i className="brand-tile" aria-hidden="true"><b /></i>AccessCampus</a>
      <nav aria-label="Navigation principale"><a href="/" aria-current={!demo && !province ? 'page' : undefined}>Itinéraires</a>
        <a href="/?view=sectors" aria-current={province ? 'page' : undefined}>Carte des communes</a>
        <a href="/?view=simulation" aria-current={demo ? 'page' : undefined}>Analyse de démonstration</a>
        <a className="api-link" href="/docs">API ↗</a></nav>
    </div></header>
    {demo ? <DemoContent /> : province ? <Province /> : <RoutePlanner />}
  </>;
}
