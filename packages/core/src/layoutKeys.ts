import { detailOf } from './detail.ts';
import type { LogicDoc } from './format.ts';
import { LAYOUT_VERSION, type LayoutFile, type SavedPosition } from './layoutFile.ts';
import type { ViewMode } from './viewModel/effective.ts';
import { resolvePath } from './viewModel/index.ts';
import { buildPage, viewKeyOf } from './viewModel/page.ts';

// Brings a saved layout in line with the views a diagram has now (design spec §5.8): version 0.1
// keys that went through an instance become the block type's view key, and entries for levels
// that are no longer views are dropped. Only the viewer calls this; the server stays doc-agnostic.

/** The layout with every key a view key of `doc` at its own level, in After (and Before for a design). */
export function normalizeLayout(layout: LayoutFile, doc: LogicDoc): LayoutFile {
  const modes: ViewMode[] = doc.subject.mode === 'design' ? ['after', 'before'] : ['after'];
  const detail = detailOf(doc);
  const valid = new Set(modes.flatMap((mode) => buildPage(doc, mode, { detail }).views.map((v) => v.key)));

  const levels: LayoutFile['levels'] = {};
  // Old keys renamed to a view key, with the rank that decides between several of them.
  const renamed = new Map<string, { rank: number[]; positions: Record<string, SavedPosition> }>();
  const order = instanceOrder(doc);

  for (const [key, positions] of Object.entries(layout.levels)) {
    if (valid.has(key)) {
      levels[key] = positions;
      continue;
    }
    const target = renameOldKey(doc, key, modes, valid, order);
    if (!target) continue;
    const held = renamed.get(target.key);
    if (!held || compareRanks(target.rank, held.rank) < 0) renamed.set(target.key, { rank: target.rank, positions });
  }
  // A key that is already a view key wins over renamed ones.
  for (const [key, { positions }] of renamed) if (!(key in levels)) levels[key] = positions;

  const frames: LayoutFile['frames'] = {};
  for (const [key, pos] of Object.entries(layout.frames ?? {})) if (valid.has(key)) frames[key] = pos;

  return { version: LAYOUT_VERSION, levels, frames };
}

/**
 * Reads a key as a version 0.1 level path and returns the view key it names now, with its rank:
 * the file position of the last instance on the path, then of the ones before it. Undefined when
 * the path does not resolve in full in any mode, or names no view.
 */
function renameOldKey(
  doc: LogicDoc,
  key: string,
  modes: readonly ViewMode[],
  valid: ReadonlySet<string>,
  order: ReadonlyMap<string, number>,
): { key: string; rank: number[] } | undefined {
  const parts = key.split('/');
  for (const mode of modes) {
    const resolved = resolvePath(doc, parts, mode);
    if (resolved.path.length !== parts.length) continue;
    const viewKey = viewKeyOf(doc, parts, mode);
    if (!valid.has(viewKey)) continue;
    return { key: viewKey, rank: instanceRank(doc, parts, mode, order) };
  }
  return undefined;
}

/** The positions of the instances on a path, the last one first; Infinity for one not found. */
function instanceRank(doc: LogicDoc, parts: readonly string[], mode: ViewMode, order: ReadonlyMap<string, number>): number[] {
  const rank: number[] = [];
  for (let i = 0; i < parts.length; i++) {
    const scope = resolvePath(doc, parts.slice(0, i), mode).scope;
    const pos = order.get(`${scope}\u0000${parts[i]}`);
    if (pos !== undefined) rank.unshift(pos);
  }
  return rank;
}

/** Each instance's position in the file: `doc.nodes` first, then each block type body in key order. */
function instanceOrder(doc: LogicDoc): Map<string, number> {
  const order = new Map<string, number>();
  const add = (scope: string, nodes: readonly { id: string; kind: string }[]): void => {
    for (const n of nodes) if (n.kind === 'instance' && !order.has(`${scope}\u0000${n.id}`)) order.set(`${scope}\u0000${n.id}`, order.size);
  };
  add('', doc.nodes);
  for (const name of Object.keys(doc.blockTypes ?? {}).sort()) add(name, doc.blockTypes![name]!.body?.nodes ?? []);
  return order;
}

function compareRanks(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? Infinity) - (b[i] ?? Infinity);
    if (d !== 0 && !Number.isNaN(d)) return d;
  }
  return 0;
}
