import type { Mark, NodeKind, Page, PageView, ViewNode } from '@agentic-fbd/core';
import { canvasId } from '../layout/page.ts';

// The Layers tree (design spec §5.5), built from the same page as the frames on the canvas, so
// the two cannot disagree: views, and inside each view its blocks and inline groups.

export interface LayerRow {
  /** Unique: `view:${viewKey}` for views, canvasId(viewKey, node) for blocks and inline groups. */
  key: string;
  label: string;
  kind: 'view' | NodeKind;
  viewKey: string;
  /** The view node id (blocks and inline groups). */
  node?: string;
  ref?: { scope: string; id: string };
  unexplored?: boolean;
  mark?: Mark;
  risk?: boolean;
  children: LayerRow[];
}

/**
 * One row per view in page order, a group view's row inside its parent's row in place of the
 * closed box that opens it, the views of block types as top-level rows after the top view.
 */
export function buildLayers(page: Page): LayerRow[] {
  const openedBy = new Map<string, PageView>();
  for (const v of page.views) if (v.parent !== null && v.opener !== null) openedBy.set(`${v.parent}\u0000${v.opener}`, v);
  const done = new Set<string>();

  const viewRow = (pv: PageView, mark?: Mark): LayerRow => {
    done.add(pv.key);
    const nodes = pv.view.nodes;
    const kids = new Map<string, ViewNode[]>();
    for (const n of nodes) kids.set(n.parentFrame ?? '', [...(kids.get(n.parentFrame ?? '') ?? []), n]);

    const rowsOf = (frame: string): LayerRow[] =>
      (kids.get(frame) ?? []).flatMap((n): LayerRow[] => {
        // Boundary pins, block type ports and connector flags are not layers.
        if (n.type === 'pin' || n.type === 'connector' || n.kind === 'pin') return [];
        const opened = n.type === 'box' ? openedBy.get(`${pv.key}\u0000${n.id}`) : undefined;
        if (opened && !done.has(opened.key)) return [viewRow(opened, n.mark)];
        const children = n.type === 'frame' ? rowsOf(n.id) : [];
        const row: LayerRow = { key: canvasId(pv.key, n.id), label: n.label, kind: n.kind, viewKey: pv.key, node: n.id, children };
        if (n.ref) row.ref = { ...n.ref };
        if (n.unexplored) row.unexplored = true;
        if (n.mark) row.mark = n.mark;
        if (n.openRisk || children.some((c) => c.risk)) row.risk = true;
        return [row];
      });

    const children = rowsOf('');
    const row: LayerRow = { key: `view:${pv.key}`, label: pv.label, kind: 'view', viewKey: pv.key, children };
    if (mark) row.mark = mark;
    if (children.some((c) => c.risk)) row.risk = true;
    return row;
  };

  const rows: LayerRow[] = [];
  const top = page.views.find((v) => v.kind === 'top');
  if (top) rows.push(viewRow(top));
  for (const v of page.views) if (v.kind === 'type' && !done.has(v.key)) rows.push(viewRow(v));
  // A view whose opener was not found still gets a row, so every view is listed.
  for (const v of page.views) if (!done.has(v.key)) rows.push(viewRow(v));
  return rows;
}
