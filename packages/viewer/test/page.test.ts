import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import {
  buildPage,
  buildView,
  DETAILS,
  detailOf,
  normalizeLayout,
  parseLayout,
  type LogicDoc,
  type Page,
  type PageView,
  type ViewMode,
} from '@agentic-fbd/core';
import { layoutReadable, type Box } from '../src/layout/elk.ts';
import {
  canvasId,
  FRAME_GAP_X,
  FRAME_GAP_Y,
  frameId,
  layoutPage,
  placeFrames,
  toPageFlow,
  ViewLayoutCache,
  VIEW_PADDING,
  type FrameBox,
  type LaidView,
  type PageFlow,
} from '../src/layout/page.ts';
import { buildLayers, type LayerRow } from '../src/state/layers.ts';
import type { ViewFlowNode } from '../src/components/nodes.tsx';

// Count the layouts the cache asks for, with the real engine behind the spy.
vi.mock('../src/layout/elk.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/layout/elk.ts')>();
  return { ...real, layoutReadable: vi.fn(real.layoutReadable) };
});

const repoRoot = resolve(import.meta.dirname, '../../..');
const readDoc = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as LogicDoc;

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const rebuildFor = (doc: LogicDoc) => (v: PageView, labelEdges: ReadonlySet<string>) =>
  buildView(doc, v.path, v.view.mode, { labelEdges, detail: v.view.detail });

const framesOf = (laid: LaidView[], page: Page): FrameBox[] =>
  page.views.map((v) => {
    const l = laid.find((x) => x.key === v.key)!;
    return { key: v.key, parent: v.parent, kind: v.kind, width: l.width, height: l.height };
  });

function viewRows(rows: LayerRow[]): string[] {
  return rows.flatMap((r) => [...(r.kind === 'view' ? [r.viewKey] : []), ...viewRows(r.children)]);
}

function allRows(rows: LayerRow[]): LayerRow[] {
  return rows.flatMap((r) => [r, ...allRows(r.children)]);
}

/** Every diagram in the repo, with every level up to its own and every mode it has. */
const cases = ['logic', 'skills/agentic-fbd/examples', 'site/demo']
  .flatMap((dir) =>
    readdirSync(join(repoRoot, dir))
      .filter((f) => f.endsWith('.logic.json'))
      .sort()
      .map((f) => join(repoRoot, dir, f)),
  )
  .flatMap((file) => {
    const doc = readDoc(file);
    const details = DETAILS.slice(0, DETAILS.indexOf(detailOf(doc)) + 1);
    const modes: ViewMode[] = doc.subject.mode === 'design' ? ['after', 'before'] : ['after'];
    const name = file.split('/').pop()!;
    return details.flatMap((detail) => modes.map((mode) => ({ name: `${name} ${detail} ${mode}`, doc, detail, mode })));
  });

describe('the whole page, for every diagram, level and mode', () => {
  const results: { name: string; page: Page; flow: PageFlow }[] = [];
  let elapsed = 0;

  beforeAll(async () => {
    const started = Date.now();
    const cache = new ViewLayoutCache();
    for (const c of cases) {
      const page = buildPage(c.doc, c.mode, { detail: c.detail });
      const laid = await layoutPage(page, rebuildFor(c.doc), null, cache);
      const flow = toPageFlow(page, laid, placeFrames(framesOf(laid, page), {}), 'x', 1);
      results.push({ name: c.name, page, flow });
    }
    elapsed = Date.now() - started;
    console.log(`laid out ${cases.length} pages in ${elapsed} ms`);
  }, 120_000);

  test('every view row in Layers has a frame on the canvas, and the reverse', () => {
    expect(results.length).toBe(cases.length);
    for (const { name, page, flow } of results) {
      const layers = buildLayers(page);
      const frames = flow.nodes.filter((n) => n.type === 'view').map((n) => (n as ViewFlowNode).data.pageView.key);
      expect(viewRows(layers).sort(), name).toEqual([...frames].sort());
      expect(frames.sort(), name).toEqual(page.views.map((v) => v.key).sort());
      const ids = new Set(flow.nodes.map((n) => n.id));
      for (const row of allRows(layers)) {
        if (row.node !== undefined) expect(ids.has(canvasId(row.viewKey, row.node)), `${name}: ${row.key}`).toBe(true);
      }
    }
  });

  test('canvas ids are unique across the whole page', () => {
    for (const { name, flow } of results) {
      const nodeIds = flow.nodes.map((n) => n.id);
      const edgeIds = flow.edges.map((e) => e.id);
      expect(new Set(nodeIds).size, name).toBe(nodeIds.length);
      expect(new Set(edgeIds).size, name).toBe(edgeIds.length);
      // Every edge joins nodes that exist, and every child names a parent that exists.
      const ids = new Set(nodeIds);
      for (const e of flow.edges) {
        expect(ids.has(e.source), `${name}: ${e.id} source`).toBe(true);
        expect(ids.has(e.target), `${name}: ${e.id} target`).toBe(true);
      }
      for (const n of flow.nodes) if (n.parentId) expect(ids.has(n.parentId), `${name}: ${n.id} parent`).toBe(true);
    }
  });

  test('frames never overlap, and each frame holds its whole view', () => {
    for (const { name, flow } of results) {
      const boxes = [...flow.frames.values()];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i]!, boxes[j]!), name).toBe(false);
      }
      for (const n of flow.nodes) {
        if (n.type === 'view' || !n.parentId?.startsWith('/')) continue;
        const frame = flow.frames.get(n.parentId.slice(1))!;
        expect(n.position.x, `${name}: ${n.id}`).toBeGreaterThanOrEqual(0);
        expect(n.position.y, `${name}: ${n.id}`).toBeGreaterThanOrEqual(0);
        expect(n.position.x + (n.width ?? 0), `${name}: ${n.id}`).toBeLessThanOrEqual(frame.width + 0.5);
        expect(n.position.y + (n.height ?? 0), `${name}: ${n.id}`).toBeLessThanOrEqual(frame.height + 0.5);
      }
    }
  });
});

describe('placeFrames', () => {
  const fixture: FrameBox[] = [
    { key: '', parent: null, kind: 'top', width: 400, height: 300 },
    { key: 'a', parent: '', kind: 'group', width: 200, height: 100 },
    { key: 'b', parent: '', kind: 'group', width: 200, height: 100 },
    { key: 'type:T', parent: null, kind: 'type', width: 300, height: 200 },
  ];
  const boxOf = (placed: Map<string, { x: number; y: number }>, key: string): Box => {
    const f = fixture.find((x) => x.key === key)!;
    return { ...placed.get(key)!, width: f.width, height: f.height };
  };
  const noOverlaps = (placed: Map<string, { x: number; y: number }>) => {
    const keys = fixture.map((f) => f.key);
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        expect(overlaps(boxOf(placed, keys[i]!), boxOf(placed, keys[j]!)), `${keys[i]} / ${keys[j]}`).toBe(false);
      }
    }
  };

  test('puts children below their parent, siblings left to right, types in a row at the end', () => {
    const placed = placeFrames(fixture, {});
    const top = placed.get('')!;
    const a = placed.get('a')!;
    const b = placed.get('b')!;
    const t = placed.get('type:T')!;
    expect(a.y).toBeGreaterThanOrEqual(top.y + 300 + FRAME_GAP_Y);
    expect(a.x).toBe(top.x);
    expect(b.x).toBeGreaterThanOrEqual(a.x + 200 + FRAME_GAP_X);
    expect(a.y).toBe(b.y);
    expect(t.y).toBeGreaterThanOrEqual(Math.max(top.y + 300, a.y + 100, b.y + 100) + FRAME_GAP_Y);
    noOverlaps(placed);
  });

  test('keeps a saved frame and flows the others around it', () => {
    const where = placeFrames(fixture, {}).get('b')!;
    const placed = placeFrames(fixture, { a: { x: where.x, y: where.y } });
    expect(placed.get('a')).toEqual(where);
    expect(placed.get('b')).not.toEqual(where);
    noOverlaps(placed);
  });

  test('of two saved frames that now overlap (a view grew), the later one moves down', () => {
    const placed = placeFrames(fixture, { '': { x: 0, y: 0 }, a: { x: 100, y: 200 } });
    expect(placed.get('')).toEqual({ x: 0, y: 0 });
    expect(placed.get('a')!.x).toBe(100);
    expect(placed.get('a')!.y).toBeGreaterThanOrEqual(300);
    noOverlaps(placed);
  });

  test('a saved frame dropped on the top frame keeps its place too', () => {
    const placed = placeFrames(fixture, { 'type:T': { x: 50, y: 50 } });
    expect(placed.get('type:T')).toEqual({ x: 50, y: 50 });
    noOverlaps(placed);
  });
});

describe('the phase 2d + 2e arrangement', () => {
  test('keeps its hand arrangement inside the g-edit frame', async () => {
    const doc = readDoc(join(repoRoot, 'logic/phase-2d-2e.logic.json'));
    const layout = normalizeLayout(parseLayout(JSON.parse(readFileSync(join(repoRoot, 'logic/phase-2d-2e.layout.json'), 'utf8')))!, doc);
    const saved = layout.levels['g-edit']!;
    expect(Object.keys(saved)).toHaveLength(19);

    const page = buildPage(doc, 'after', { detail: detailOf(doc) });
    const laid = await layoutPage(page, rebuildFor(doc), layout, new ViewLayoutCache());
    const edit = laid.find((l) => l.key === 'g-edit')!;
    const nodes = new Map(edit.view.nodes.map((n) => [n.id, n]));

    // One shared offset per parent frame: the view's padding shift for top-level blocks.
    const offsets = new Map<string, { x: number; y: number }>();
    for (const [id, pos] of Object.entries(saved)) {
      const node = nodes.get(id);
      expect(node, id).toBeDefined();
      const box = edit.layout.boxes.get(id)!;
      const offset = { x: box.x - pos.x, y: box.y - pos.y };
      const parent = node!.parentFrame ?? '';
      const seen = offsets.get(parent);
      if (seen) expect(offset, id).toEqual(seen);
      else offsets.set(parent, offset);
    }
    // The content starts at the padding.
    const top = edit.view.nodes.filter((n) => !n.parentFrame).map((n) => edit.layout.boxes.get(n.id)!);
    expect(Math.min(...top.map((b) => b.x))).toBe(VIEW_PADDING.left);
    expect(Math.min(...top.map((b) => b.y))).toBe(VIEW_PADDING.top);
  });
});

describe('ViewLayoutCache', () => {
  test('the cache lays out only views that changed', async () => {
    const doc = readDoc(join(repoRoot, 'logic/phase-2d-2e.logic.json'));
    const spy = vi.mocked(layoutReadable);
    const cache = new ViewLayoutCache();
    const page = buildPage(doc, 'after');
    expect(page.views.length).toBeGreaterThan(1);

    spy.mockClear();
    await layoutPage(page, rebuildFor(doc), null, cache);
    expect(spy).toHaveBeenCalledTimes(page.views.length);

    spy.mockClear();
    await layoutPage(buildPage(doc, 'after'), rebuildFor(doc), null, cache);
    expect(spy).toHaveBeenCalledTimes(0);

    // A new label on one block of g-edit, a block no wire leaves the group from.
    const edited = structuredClone(doc);
    const block = edited.nodes.find((n) => n.id === 'e-summary')!;
    block.label = `${block.label} (edited)`;
    spy.mockClear();
    const editedPage = buildPage(edited, 'after');
    await layoutPage(editedPage, rebuildFor(edited), null, cache);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0].nodes.some((n) => n.label.endsWith('(edited)'))).toBe(true);
  });
});

describe('toPageFlow', () => {
  test('shifts routes by the frame place and joins each closed box to its view', async () => {
    const doc = readDoc(join(repoRoot, 'logic/phase-2d-2e.logic.json'));
    const page = buildPage(doc, 'after');
    const laid = await layoutPage(page, rebuildFor(doc), null, new ViewLayoutCache());
    const positions = placeFrames(framesOf(laid, page), {});
    const flow = toPageFlow(page, laid, positions, 'phase.logic.json', 7);
    expect(flow.key).toBe('phase.logic.json|after|full');
    expect(flow.stamp).toBe(7);

    const edit = laid.find((l) => l.key === 'g-edit')!;
    const at = positions.get('g-edit')!;
    expect(flow.frames.get('g-edit')).toEqual({ x: at.x, y: at.y, width: edit.width, height: edit.height });
    const [id, route] = [...edit.layout.routes].find(([, r]) => r.length >= 2)!;
    const edge = flow.edges.find((e) => e.id === canvasId('g-edit', id))!;
    expect((edge.data as { route?: { x: number; y: number }[] }).route![0]).toEqual({ x: route[0]!.x + at.x, y: route[0]!.y + at.y });

    const opens = flow.edges.find((e) => e.id === 'opens:g-edit')!;
    const view = page.views.find((v) => v.key === 'g-edit')!;
    expect(opens).toMatchObject({ type: 'opens', source: canvasId('', view.opener!), sourceHandle: 'opens', target: frameId('g-edit'), targetHandle: 'opens' });

    const frame = flow.nodes.find((n) => n.id === frameId(''))!;
    expect(frame).toMatchObject({ type: 'view', dragHandle: '.lb-view-name', zIndex: -1 });
    // Parents come before their children.
    const index = new Map(flow.nodes.map((n, i) => [n.id, i]));
    for (const n of flow.nodes) if (n.parentId) expect(index.get(n.parentId)!).toBeLessThan(index.get(n.id)!);
  });
});
