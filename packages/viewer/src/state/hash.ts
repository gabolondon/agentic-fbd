import { DETAILS, type Detail, type ViewMode, type ViewPath } from '@agentic-fbd/core';

// The current diagram, level and mode live in the URL hash:
// #/vaccines/other-vaccines?mode=before&file=other.logic.json&detail=flow

export interface Location {
  path: ViewPath;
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
  if (!raw) return { path: [], mode: 'after', explicit: false };
  const [pathPart = '', query = ''] = raw.split('?');
  const path = pathPart
    .split('/')
    .filter(Boolean)
    .map((s) => decodeURIComponent(s));
  const params = new URLSearchParams(query);
  const mode = params.get('mode') === 'before' ? 'before' : 'after';
  const detail = DETAILS.find((d) => d === params.get('detail'));
  return { path, mode, file: params.get('file') ?? undefined, detail, explicit: true };
}

export function writeHash(path: ViewPath, mode: ViewMode, file?: string, detail?: Detail): void {
  const params = new URLSearchParams();
  if (mode === 'before') params.set('mode', 'before');
  if (file) params.set('file', file);
  if (detail) params.set('detail', detail);
  const query = params.toString();
  const next = `#/${path.map(encodeURIComponent).join('/')}${query ? `?${query}` : ''}`;
  if (window.location.hash !== next) window.history.replaceState(null, '', next);
}
