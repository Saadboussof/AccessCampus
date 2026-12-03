import { useEffect, useState } from 'react';

export const cycles = { college: 'Collège', lycee: 'Lycée qualifiant' };
export const levels = { primary: 'Primaire', ...cycles, unknown: 'Cycle non renseigné' };
export const colors = { college: '#007c71', lycee: '#ad4a28' };
const integerFormat = new Intl.NumberFormat('fr-FR');
const decimalFormat = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const count = value => integerFormat.format(value);
export const decimal = value => value == null ? 'Indisponible' : decimalFormat.format(value);
export const distance = value => value == null ? 'Indisponible' : `${decimal(value / 1000)} km`;
export const dateLabel = value => dateFormat.format(new Date(value + 'T12:00:00Z'));

const directions = { West: 'Ouest', Northeast: 'Nord-est', East: 'Est', South: 'Sud', Northwest: 'Nord-ouest', 'North-central': 'Centre-nord', Southeast: 'Sud-est' };

export function displayName(name) {
  return name
    .replace(/^Sector (\d+) · (.+)$/, (_, number, direction) => `Secteur ${number} · ${directions[direction] || direction}`)
    .replace(/^Secteur fictif /, 'Secteur ')
    .replace(/^Origine fictive /, 'Point de départ ')
    .replace(/^Etablissement fictif /, 'Établissement de démonstration ')
    .replace('College fictif sans position', 'Collège sans coordonnées')
    .replace('Lycee fictif sans position', 'Lycée sans coordonnées')
    .replace(/^Unnamed school \((\d+)\)$/, 'Établissement sans nom ($1)');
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
        if (!response.ok) throw new Error(`Échec du chargement (HTTP ${response.status})`);
        setState({ url, data: await response.json() });
      } catch (error) {
        if (!controller.signal.aborted) setState({ url, error: error instanceof TypeError ? 'Impossible de joindre le serveur.' : error instanceof SyntaxError ? 'Réponse du serveur illisible.' : error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [url]);
  return url && state.url === url ? state : {};
}
