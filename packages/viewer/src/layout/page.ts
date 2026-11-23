import type { Edge } from '@xyflow/react';
import type { LayoutFile, Page, PageView, PageViewKind, SavedPosition, ViewModel } from '@agentic-fbd/core';
import { flowType, type LogicFlowNode, type ViewFlowNode } from '../components/nodes.tsx';
import type { LogicFlowEdge } from '../components/TypedEdge.tsx';
import { applySaved } from './arrange.ts';
import { layoutReadable, type Box, type Layout, type Point } from './elk.ts';
import { nodeSize } from './sizes.ts';

// The page (design spec §5.2): every view of a file laid out alone with today's engine, then
// placed as a frame in a tidy tree on one canvas.

/** Space between sibling frames, and between a frame and the row of its child views. */
export const FRAME_GAP_X = 80;
export const FRAME_GAP_Y = 120;
/** Step used to push a frame down until it is clear of the others. */
export const PLACE_STEP = 24;
/** Room at the top of the top-level frame for the subject's intent and scope. */
export const TOP_HEADER_HEIGHT = 64;
/** Space between a frame's edge and its content. */
export const VIEW_PADDING = { top: 24, left: 24, right: 24, bottom: 24 };
/** Views laid out at most kept by a ViewLayoutCache. */
const CACHE_SIZE = 64;

/** The canvas id of node `id` of view `viewKey` (node ids never contain `/`). */
export function canvasId(viewKey: string, id: string): string {
  return viewKey ? `${viewKey}/${id}` : id;
}

/** The canvas id of a view's frame. */
export function frameId(viewKey: string): string {
  return `/${viewKey}`;
}

export interface FrameBox {
  key: string;
  parent: string | null;
  kind: PageViewKind;
  width: number;
  height: number;
}

/**
 * Places the frames of a page (plan "Frame placement"): a left-aligned tidy tree, each view at the
 * left edge of its subtree with its child views in a row below it; the views of block types in a
 * row below everything, each with its own subtree. A saved frame keeps its saved place; the others
 * are placed in order and pushed down until they are clear of every frame already placed.
 */
export function placeFrames(frames: FrameBox[], saved: Record<string, SavedPosition>): Map<string, Point> {
  const byKey = new Map(frames.map((f) => [f.key, f]));
  const children = new Map<string, FrameBox[]>();
  const roots: FrameBox[] = [];
  for (const f of frames) {
    if (f.parent !== null && byKey.has(f.parent) && f.parent !== f.key) children.set(f.parent, [...(children.get(f.parent) ?? []), f]);
    else roots.push(f);
  }

  // Width of each subtree, guarded against a parent loop.
  const widths = new Map<string, number>();
  const subtreeWidth = (f: FrameBox, seen: Set<string>): number => {
    const known = widths.get(f.key);
    if (known !== undefined) return known;
    seen.add(f.key);
    const kids = (children.get(f.key) ?? []).filter((k) => !seen.has(k.key));
    const row = kids.reduce((sum, k) => sum + subtreeWidth(k, seen), 0) + FRAME_GAP_X * Math.max(0, kids.length - 1);
    const width = Math.max(f.width, row);
    widths.set(f.key, width);
    return width;
  };

  const ideal = new Map<string, Point>();
  const place = (f: FrameBox, x: number, y: number): void => {
    if (ideal.has(f.key)) return;
    ideal.set(f.key, { x, y });
    let cx = x;
    for (const k of children.get(f.key) ?? []) {
      if (ideal.has(k.key)) continue;
      place(k, cx, y + f.height + FRAME_GAP_Y);
      cx += subtreeWidth(k, new Set()) + FRAME_GAP_X;
    }
  };
  const row = (list: FrameBox[], y: number): void => {
    let x = 0;
    for (const f of list) {
      place(f, x, y);
      x += subtreeWidth(f, new Set()) + FRAME_GAP_X;
    }
  };
  row(roots.filter((f) => f.kind !== 'type'), 0);
  const bottom = Math.max(0, ...[...ideal].map(([key, p]) => p.y + byKey.get(key)!.height));
  row(roots.filter((f) => f.kind === 'type'), ideal.size ? bottom + FRAME_GAP_Y : 0);
  // A frame left out by a parent loop still gets a place.
  for (const f of frames) if (!ideal.has(f.key)) place(f, 0, 0);

  const out = new Map<string, Point>();
  const placed: Box[] = [];
  // Saved frames first, exactly where they were put; one that now covers another saved frame
  // (its view grew) moves down, since frames never overlap.
  for (const f of frames) {
    const pos = saved[f.key];
    if (!pos) continue;
    const box = { x: pos.x, y: pos.y, width: f.width, height: f.height };
    while (placed.some((p) => overlaps(box, p))) box.y += PLACE_STEP;
    out.set(f.key, { x: box.x, y: box.y });
    placed.push(box);
  }
  for (const f of frames) {
    if (out.has(f.key)) continue;
    const at = ideal.get(f.key)!;
    const box = { x: at.x, y: at.y, width: f.width, height: f.height };
    while (placed.some((p) => crowds(box, p))) box.y += PLACE_STEP;
    out.set(f.key, { x: box.x, y: box.y });
    placed.push(box);
  }
  return out;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Whether two frames come closer than the gaps of the tidy tree (room for the frame name). */
function crowds(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width + FRAME_GAP_X &&
    b.x < a.x + a.width + FRAME_GAP_X &&
    a.y < b.y + b.height + FRAME_GAP_Y &&
    b.y < a.y + a.height + FRAME_GAP_Y
  );
}

/** A view laid out alone: boxes and routes relative to its frame, padding included. */
export interface LaidView {
  key: string;
  view: ViewModel;
  layout: Layout;
  width: number;
  height: number;
}

type Laid = { view: ViewModel; layout: Layout };

/**
 * Remembers the automatic layout of each view, keyed by the view key and its whole model, so a
 * reload or a switch back lays out only the views whose model changed. Holds CACHE_SIZE views.
 */
export class ViewLayoutCache {
  private entries = new Map<string, Promise<Laid>>();

  get(key: string, view: ViewModel, rebuild: (labelEdges: ReadonlySet<string>) => ViewModel): Promise<Laid> {
    const id = `${key}|${JSON.stringify(view)}`;
    const hit = this.entries.get(id);
    if (hit) {
      // Most recently used last.
      this.entries.delete(id);
      this.entries.set(id, hit);
      return hit;
    }
    const laid = layoutReadable(view, rebuild);
    this.entries.set(id, laid);
    laid.catch(() => this.entries.delete(id));
    while (this.entries.size > CACHE_SIZE) this.entries.delete(this.entries.keys().next().value!);
    return laid;
  }
}

/**
 * Lays out every view of a page: the automatic layout (cached), the saved arrangement when
 * `saved` is given (the caller passes null below the file's own level), then shifted so the
 * content starts at VIEW_PADDING (below TOP_HEADER_HEIGHT in the top-level view).
 */
export function layoutPage(
  page: Page,
  rebuild: (v: PageView, labelEdges: ReadonlySet<string>) => ViewModel,
  saved: LayoutFile | null,
  cache: ViewLayoutCache,
): Promise<LaidView[]> {
  return Promise.all(
    page.views.map(async (v): Promise<LaidView> => {
      const auto = await cache.get(v.key, v.view, (labelEdges) => rebuild(v, labelEdges));
      const layout = saved ? applySaved(auto.view, auto.layout, saved.levels[v.key]) : auto.layout;
      return { key: v.key, view: auto.view, ...padded(auto.view, layout, v.kind === 'top', layout === auto.layout) };
    }),
  );
}

/** Moves a view's content to the padding and measures its frame. New maps; the input is kept. */
function padded(view: ViewModel, layout: Layout, top: boolean, withRoutes: boolean): { layout: Layout; width: number; height: number } {
  const topLevel = view.nodes.filter((n) => !n.parentFrame && layout.boxes.has(n.id)).map((n) => layout.boxes.get(n.id)!);
  const corners: Point[] = topLevel.flatMap((b) => [
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
  ]);
  // Automatic routes can loop around the blocks; saved positions leave them stale, so not then.
  if (withRoutes) for (const route of layout.routes.values()) corners.push(...route);
  const minX = corners.length ? Math.min(...corners.map((p) => p.x)) : 0;
  const minY = corners.length ? Math.min(...corners.map((p) => p.y)) : 0;
  const maxX = corners.length ? Math.max(...corners.map((p) => p.x)) : 0;
  const maxY = corners.length ? Math.max(...corners.map((p) => p.y)) : 0;
  const dx = VIEW_PADDING.left - minX;
  const dy = VIEW_PADDING.top + (top ? TOP_HEADER_HEIGHT : 0) - minY;

  const boxes = new Map<string, Box>();
  const parents = new Map(view.nodes.map((n) => [n.id, n.parentFrame]));
  for (const [id, box] of layout.boxes) boxes.set(id, parents.get(id) ? { ...box } : { ...box, x: box.x + dx, y: box.y + dy });
  const routes = new Map<string, Point[]>();
  for (const [id, route] of layout.routes) routes.set(id, route.map((p) => ({ x: p.x + dx, y: p.y + dy })));
  return {
    layout: { boxes, routes },
    width: Math.ceil(maxX + dx + VIEW_PADDING.right),
    height: Math.ceil(maxY + dy + VIEW_PADDING.bottom),
  };
}

export type PageFlowNode = LogicFlowNode | ViewFlowNode;
export type OpensFlowEdge = Edge<Record<string, never>, 'opens'>;
export type PageFlowEdge = LogicFlowEdge | OpensFlowEdge;

export interface PageFlow {
  /** `${file}|${mode}|${detail}`: the camera is fitted again only when this changes. */
  key: string;
  /** Changes on every new layout, not while blocks are dragged. */
  stamp: number;
  page: Page;
  nodes: PageFlowNode[];
  edges: PageFlowEdge[];
  /** Each frame's box on the page, keyed by view key. */
  frames: Map<string, Box>;
}

/**
 * The React Flow nodes and edges of a whole page: one `view` node per frame, every view node with
 * a canvas-wide id under its frame, routes moved to page coordinates, and an `opens` line from
 * each closed box to the frame of its view.
 */
export function toPageFlow(page: Page, laid: LaidView[], positions: Map<string, Point>, file: string, stamp: number): PageFlow {
  const byKey = new Map(laid.map((l) => [l.key, l]));
  const nodes: PageFlowNode[] = [];
  const edges: PageFlowEdge[] = [];
  const frames = new Map<string, Box>();

  for (const pv of page.views) {
    const l = byKey.get(pv.key);
    if (!l) continue;
    const key = pv.key;
    const at = positions.get(key) ?? { x: 0, y: 0 };
    frames.set(key, { x: at.x, y: at.y, width: l.width, height: l.height });
    const frame: ViewFlowNode = {
      id: frameId(key),
      type: 'view',
      position: { x: at.x, y: at.y },
      width: l.width,
      height: l.height,
      style: { width: l.width, height: l.height },
      dragHandle: '.lb-view-name',
      zIndex: -1,
      data: { pageView: pv, current: false },
    };
    nodes.push(frame);

    for (const v of l.view.nodes) {
      const box = l.layout.boxes.get(v.id);
      const size = v.type === 'frame' ? { width: box?.width ?? 200, height: box?.height ?? 120 } : nodeSize(v);
      nodes.push({
        id: canvasId(key, v.id),
        type: flowType(v),
        position: { x: box?.x ?? 0, y: box?.y ?? 0 },
        parentId: v.parentFrame ? canvasId(key, v.parentFrame) : frameId(key),
        width: size.width,
        height: size.height,
        // A frame is dragged by its label; the rest of it lets clicks and pans through.
        style: { width: size.width, height: size.height, ...(v.type === 'frame' ? { pointerEvents: 'none' as const } : {}) },
        dragHandle: v.type === 'frame' ? '.lb-frame-label' : undefined,
        zIndex: v.type === 'frame' ? 0 : 2,
        data: { view: v, selected: false, highlighted: false, showChanges: false, viewKey: key },
      });
    }
    for (const e of l.view.edges) {
      const route = l.layout.routes.get(e.id);
      edges.push({
        id: canvasId(key, e.id),
        source: canvasId(key, e.source),
        target: canvasId(key, e.target),
        sourceHandle: `out:${e.sourceHandle}`,
        targetHandle: `in:${e.targetHandle}`,
        type: 'typed',
        zIndex: 1,
        selectable: false,
        data: { view: e, route: route?.map((p) => ({ x: p.x + at.x, y: p.y + at.y })), highlighted: false, hovered: false, showChanges: false },
      });
    }
  }

  for (const pv of page.views) {
    if (pv.parent === null || pv.opener === null || !byKey.has(pv.key) || !byKey.has(pv.parent)) continue;
    edges.push({
      id: `opens:${pv.key}`,
      source: canvasId(pv.parent, pv.opener),
      sourceHandle: 'opens',
      target: frameId(pv.key),
      targetHandle: 'opens',
      type: 'opens',
      zIndex: 0,
      selectable: false,
      focusable: false,
    });
  }

  return { key: `${file}|${page.mode}|${page.detail}`, stamp, page, nodes, edges, frames };
}
