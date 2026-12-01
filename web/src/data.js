import { useEffect, useState } from 'react';

export const cycles = { college: 'Lower secondary', lycee: 'Upper secondary' };
export const colors = { college: '#007c71', lycee: '#ad4a28' };
export const count = (value) => new Intl.NumberFormat('en').format(value);
export const distance = (value) => value == null ? 'Unavailable' : `${(value / 1000).toFixed(2)} km`;
export const decimal = (value) => value == null ? 'Unavailable' : value.toFixed(2);

export function displayName(name) {
  return name
    .replace(/^Secteur fictif /, 'Sector ')
    .replace(/^Origine fictive /, 'Demo origin ')
    .replace(/^Etablissement fictif /, 'Demo school ')
    .replace('College fictif sans position', 'Lower secondary school without coordinates')
    .replace('Lycee fictif sans position', 'Upper secondary school without coordinates');
}

export function endpoint(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value != null && value !== ''));
  return `/api/v1/${path}${query.size ? '?' + query : ''}`;
}

export function useResource(url) {
  const [state, setState] = useState({ url: null });
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
        if (!response.ok) throw new Error(`Request failed (HTTP ${response.status})`);
        setState({ url, data: await response.json() });
      } catch (error) {
        if (!controller.signal.aborted) setState({ url, error: error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [url]);
  return url && state.url === url ? state : {};
}
