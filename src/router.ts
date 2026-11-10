/** Hash-based routing that works under any Vite `base` (including `./`).
 * Paths: `#` / empty → picker; `#luban6` → that toy.
 */
import { findEntry, type CatalogEntry } from './data/catalog';

export type Route =
  | { kind: 'picker' }
  | { kind: 'game'; id: string; entry: CatalogEntry };

export function parseHash(hash = ''): Route {
  const raw = (hash.startsWith('#') ? hash.slice(1) : hash).trim();
  const id = raw.replace(/^\/+/, '').split(/[/?&]/)[0] || '';
  if (!id) return { kind: 'picker' };
  const entry = findEntry(id);
  if (!entry || entry.status !== 'playable') return { kind: 'picker' };
  return { kind: 'game', id: entry.id, entry };
}

/** Navigate to a toy (or null for the picker). Uses location.hash so it works under any sub-path. */
export function navigate(id: string | null): void {
  if (typeof location === 'undefined') return;
  const next = id ? `#${id}` : '#';
  if ((location.hash || '#') === next) return;
  location.hash = id ?? '';
}

export function onRouteChange(fn: () => void): () => void {
  const handler = () => fn();
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
}
