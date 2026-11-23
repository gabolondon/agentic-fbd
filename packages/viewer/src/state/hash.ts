import { DETAILS, type Detail, type ViewMode, type ViewPath } from '@agentic-fbd/core';

// The current diagram, view and mode live in the URL hash:
//   #/                 the whole page
//   #/.                the top-level view
//   #/vaccines/other   the view at that path
// followed by ?mode=before&file=other.logic.json&detail=flow

export interface Location {
  /** The view to show; null for the whole page. */
  path: ViewPath | null;
  mode: ViewMode;
  /** A sibling diagram by name; undefined means the file `open` was started with. */
  file?: string;
  /** The level the dial asks for; undefined means the file's own level. */
  detail?: Detail;
  /** false when the hash was empty, so the app may start at subject.focus. */
  explicit: boolean;
}

export function readHash(hash: string = window.location.hash): Location {
  const raw = hash.replace(/^#/, '');
  if (!raw) return { path: null, mode: 'after', explicit: false };
  const [pathPart = '', query = ''] = raw.split('?');
  const parts = pathPart
    .split('/')
    .filter(Boolean)
    .map((s) => decodeURIComponent(s));
  const path = parts.length === 0 ? null : parts.length === 1 && parts[0] === '.' ? [] : parts;
  const params = new URLSearchParams(query);
  const mode = params.get('mode') === 'before' ? 'before' : 'after';
  const detail = DETAILS.find((d) => d === params.get('detail'));
  return { path, mode, file: params.get('file') ?? undefined, detail, explicit: true };
}

/** Writes the address: null is the whole page, [] the top-level view. */
export function writeHash(path: ViewPath | null, mode: ViewMode, file?: string, detail?: Detail): void {
  const params = new URLSearchParams();
  if (mode === 'before') params.set('mode', 'before');
  if (file) params.set('file', file);
  if (detail) params.set('detail', detail);
  const query = params.toString();
  const where = path === null ? '' : path.length === 0 ? '.' : path.map(encodeURIComponent).join('/');
  const next = `#/${where}${query ? `?${query}` : ''}`;
  if (window.location.hash !== next) window.history.replaceState(null, '', next);
}
