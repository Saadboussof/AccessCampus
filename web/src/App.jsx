import { RoutePlanner } from './RoutePlanner.jsx';
import { DemoContent } from './demo/DemoWorkspace.jsx';

export function App() {
  const demo = new URLSearchParams(location.search).get('view') === 'demo' || ['#explore', '#compare'].includes(location.hash);
  return <>
    <a className="skip-link" href="#main">Skip to map workspace</a>
    <header className="atlas-header"><div className="atlas-shell atlas-header-inner">
      <a href="/" className="atlas-brand"><i className="brand-tile" aria-hidden="true"><b /></i>AccessCampus</a>
      <nav aria-label="Workspace"><a href="/" aria-current={!demo ? 'page' : undefined}>Route planner</a>
        <a href="/?view=demo" aria-current={demo ? 'page' : undefined}>Demo analysis</a>
        <a className="api-link" href="/docs">API ↗</a></nav>
    </div></header>
    {demo ? <DemoContent /> : <RoutePlanner />}
  </>;
}
