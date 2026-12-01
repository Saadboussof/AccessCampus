import { Province } from './Province.jsx';
import { RoutePlanner } from './RoutePlanner.jsx';
import { DemoContent } from './demo/DemoWorkspace.jsx';

export function App() {
  const view = new URLSearchParams(location.search).get('view');
  const demo = view === 'simulation' || ['#explore', '#compare'].includes(location.hash);
  const province = !demo && ['sectors','demo'].includes(view);
  return <>
    <a className="skip-link" href="#main">Skip to map workspace</a>
    <header className="atlas-header"><div className="atlas-shell atlas-header-inner">
      <a href="/" className="atlas-brand"><i className="brand-tile" aria-hidden="true"><b /></i>AccessCampus</a>
      <nav aria-label="Workspace"><a href="/" aria-current={!demo && !province ? 'page' : undefined}>Route planner</a>
        <a href="/?view=sectors" aria-current={province ? 'page' : undefined}>Commune map</a>
        <a href="/?view=simulation" aria-current={demo ? 'page' : undefined}>Demo analysis</a>
        <a className="api-link" href="/docs">API ↗</a></nav>
    </div></header>
    {demo ? <DemoContent /> : province ? <Province /> : <RoutePlanner />}
  </>;
}
