// The arrangement a person made by dragging blocks in the viewer. It lives next to the diagram
// (`auth-gate.logic.json` → `auth-gate.layout.json`), is written only by the viewer, and is
// optional: whatever it doesn't place, the automatic layout does.

export const LAYOUT_VERSION = '0.2';

export interface SavedPosition {
  x: number;
  y: number;
}

export interface LayoutFile {
  version: string;
  /**
   * One entry per view, keyed by the view key ("" is the top level, a group view its path joined
   * with "/", a block type's view `type:<T>`). Each maps a view node id to its position relative
   * to the frame that contains it.
   */
  levels: Record<string, Record<string, SavedPosition>>;
  /** The place of each view's frame on the page, keyed by view key. Absent in version 0.1 files. */
  frames: Record<string, SavedPosition>;
}

const DIAGRAM_SUFFIX = '.logic.json';

/** `subject.logic.json` → `subject.layout.json`. */
export function layoutFileName(diagram: string): string {
  const base = diagram.endsWith(DIAGRAM_SUFFIX) ? diagram.slice(0, -DIAGRAM_SUFFIX.length) : diagram;
  return `${base}.layout.json`;
}

/** The key of a level in `levels`. */
export function levelKey(path: readonly string[]): string {
  return path.join('/');
}

const MAX_COORD = 1e6;

/**
 * Checks and cleans a parsed layout file; null if it isn't one. Reads version 0.1 (no `frames`)
 * and 0.2, and always returns version 0.2. Unknown fields are dropped.
 */
export function parseLayout(value: unknown): LayoutFile | null {
  if (!isObject(value) || !isObject(value.levels)) return null;
  if (value.frames !== undefined && !isObject(value.frames)) return null;
  const levels: LayoutFile['levels'] = {};
  for (const [key, entries] of Object.entries(value.levels)) {
    const level = parsePositions(entries);
    if (!level) return null;
    if (Object.keys(level).length > 0) levels[key] = level;
  }
  const frames = parsePositions(value.frames ?? {});
  if (!frames) return null;
  return { version: LAYOUT_VERSION, levels, frames };
}

function parsePositions(value: unknown): Record<string, SavedPosition> | null {
  if (!isObject(value)) return null;
  const out: Record<string, SavedPosition> = {};
  for (const [id, pos] of Object.entries(value)) {
    if (!isObject(pos) || !isCoord(pos.x) || !isCoord(pos.y)) return null;
    out[id] = { x: Math.round(pos.x), y: Math.round(pos.y) };
  }
  return out;
}

/** Stable, diff-friendly text: sorted keys, one position per line, `frames` after `levels`. */
export function formatLayout(layout: LayoutFile): string {
  const levels = Object.keys(layout.levels)
    .sort()
    .map((key) => `    ${JSON.stringify(key)}: ${positionsBlock(layout.levels[key]!, '      ', '    ')}`);
  const levelsBody = levels.length ? `{\n${levels.join(',\n')}\n  }` : '{}';
  const framesBody = positionsBlock(layout.frames ?? {}, '    ', '  ');
  return `{\n  "version": ${JSON.stringify(LAYOUT_VERSION)},\n  "levels": ${levelsBody},\n  "frames": ${framesBody}\n}\n`;
}

function positionsBlock(positions: Record<string, SavedPosition>, indent: string, closeIndent: string): string {
  const rows = Object.keys(positions)
    .sort()
    .map((id) => `${indent}${JSON.stringify(id)}: { "x": ${positions[id]!.x}, "y": ${positions[id]!.y} }`);
  return rows.length ? `{\n${rows.join(',\n')}\n${closeIndent}}` : '{}';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORD;
}
