import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { buildPage, buildView, type LogicDoc, type Page } from '@agentic-fbd/core';
import { buildLayers, type LayerRow } from '../src/state/layers.ts';

const repoRoot = resolve(import.meta.dirname, '../../..');
const readDoc = (path: string) => JSON.parse(readFileSync(join(repoRoot, path), 'utf8')) as LogicDoc;

const landing = readDoc('logic/landing-page.logic.json');
const otherFreeText = readDoc('skills/agentic-fbd/examples/other-free-text.logic.json');
const authGate = readDoc('skills/agentic-fbd/examples/auth-gate.logic.json');
const phase = readDoc('logic/phase-2d-2e.logic.json');

function allRows(rows: LayerRow[]): LayerRow[] {
  return rows.flatMap((r) => [r, ...allRows(r.children)]);
}
const child = (row: LayerRow, node: string) => row.children.find((r) => r.node === node);

test('a closed group is a view row inside its parent, an inline group a plain row', () => {
  const layers = buildLayers(buildPage(landing, 'after', { detail: 'full' }));
  expect(layers.map((r) => r.key)).toEqual(['view:']);
  const top = layers[0]!;
  expect(top).toMatchObject({ kind: 'view', viewKey: '', label: landing.subject.title });

  // `controls` is a closed box inside the inline `hero` group: its view row sits there, in its place.
  const hero = child(top, 'hero')!;
  expect(hero).toMatchObject({ kind: 'group', key: 'hero', viewKey: '' });
  const heroKeys = hero.children.map((r) => r.key);
  expect(heroKeys).toContain('view:controls');
  expect(heroKeys).not.toContain('controls');
  const controls = hero.children.find((r) => r.key === 'view:controls')!;
  expect(controls).toMatchObject({ kind: 'view', viewKey: 'controls', label: 'Play controls' });
  expect(controls.children.map((r) => r.node)).toEqual(['toggle', 'track-play', 'playing', 'on-error', 'failed', 'r-button']);
  // A view row's blocks carry their own view key and a canvas-wide key.
  expect(controls.children[0]).toMatchObject({ key: 'controls/toggle', viewKey: 'controls', node: 'toggle', kind: 'function', ref: { scope: '', id: 'toggle' } });

  // The top-level closed boxes are view rows in box order; blocks keep `view.nodes` order.
  expect(top.children.map((r) => r.key)).toEqual([
    'language',
    'hero',
    't-load',
    't-lang',
    't-nav',
    't-github',
    't-copy',
    't-toggle',
    'view:navigation',
    'view:install',
    'r-text',
  ]);
  // The `hold` group, inline inside `hero`, nests there.
  expect(child(hero, 'hold')!.children.map((r) => r.node)).toEqual(['check-hold', 'hold-timer', 'resume']);

  const design = buildLayers(buildPage(otherFreeText, 'after', { detail: 'full' }));
  const wizard = child(design[0]!, 'wizard')!;
  const vaccines = child(wizard, 'vaccines')!;
  expect(vaccines).toMatchObject({ kind: 'group', key: 'vaccines', viewKey: '' });
  expect(vaccines.children.map((r) => r.node)).toEqual(['t-select', 't-other', 'other-vaccines']);
});

test('type views come after the top view, unexplored groups are marked, pins and flags are left out', () => {
  const page = buildPage(otherFreeText, 'after', { detail: 'story' });
  const layers = buildLayers(page);
  expect(layers.map((r) => r.key)).toEqual(['view:', 'view:type:OtherOption']);
  const type = layers[1]!;
  expect(type).toMatchObject({ kind: 'view', viewKey: 'type:OtherOption', label: 'Other option' });
  // The block type's ports (in-sel, in-txt, out) are not layers.
  expect(type.children.map((r) => r.node)).toEqual(['dec', 'mkText', 'mkOpt']);

  // Story: wizard and vaccines are views nested in their parents; conditions stays unexplored.
  const wizard = layers[0]!.children.find((r) => r.key === 'view:wizard')!;
  expect(wizard.children.map((r) => r.key)).toEqual(['view:vaccines', 'wizard/conditions']);
  expect(wizard.children[1]).toMatchObject({ unexplored: true, kind: 'group', children: [] });
  // Boundary pins (`pin:out:save`) are left out everywhere.
  for (const row of allRows(layers)) expect(row.node?.startsWith('pin:') ?? false, row.key).toBe(false);

  // Connector flags are left out. Flags appear once the layout draws hard wires as flags, so
  // the views here are built with every wire of the view drawn as a pair of flags.
  let flagCount = 0;
  for (const [doc, base] of [
    [phase, buildPage(phase, 'after')],
    [landing, buildPage(landing, 'after', { detail: 'full' })],
  ] as const) {
    const p: Page = {
      ...base,
      views: base.views.map((v) => {
        const labelEdges = new Set(v.view.edges.map((e) => e.id));
        return { ...v, view: buildView(doc, v.path, base.mode, { labelEdges, detail: base.detail }) };
      }),
    };
    const rows = allRows(buildLayers(p));
    for (const v of p.views) {
      for (const n of v.view.nodes) {
        const listed = rows.some((r) => r.viewKey === v.key && r.node === n.id);
        const opens = p.views.some((o) => o.parent === v.key && o.opener === n.id);
        if (n.type === 'connector') flagCount++;
        expect(listed, `${v.key}/${n.id}`).toBe(!opens && n.type !== 'connector' && n.type !== 'pin' && n.kind !== 'pin');
      }
    }
  }
  expect(flagCount).toBeGreaterThan(0);
});

test('risks and change marks reach the rows, and a view row holds the risks inside it', () => {
  const layers = buildLayers(buildPage(otherFreeText, 'after', { detail: 'story' }));
  const rows = allRows(layers);
  // `review` has an open risk, `other-vaccines` (in the vaccines view) too.
  expect(rows.find((r) => r.key === 'review')!.risk).toBe(true);
  expect(rows.find((r) => r.key === 'vaccines/other-vaccines')!.risk).toBe(true);
  expect(rows.find((r) => r.key === 'view:vaccines')!.risk).toBe(true);
  expect(rows.find((r) => r.key === 'view:wizard')!.risk).toBe(true);
  expect(rows.find((r) => r.key === 'view:')!.risk).toBe(true);
  expect(rows.find((r) => r.key === 'save')!.risk).toBeFalsy();
  // Marks are the view nodes' marks.
  const page = buildPage(otherFreeText, 'after', { detail: 'story' });
  for (const v of page.views) {
    for (const n of v.view.nodes) {
      const row = rows.find((r) => r.viewKey === v.key && r.node === n.id);
      if (row) expect(row.mark, n.id).toBe(n.mark);
    }
  }
  expect(rows.some((r) => r.mark !== undefined)).toBe(true);

  // An unexplored group with a risk is a marked leaf.
  const gate = allRows(buildLayers(buildPage(authGate, 'after')));
  expect(gate.find((r) => r.key === 'authz')).toMatchObject({ unexplored: true, risk: true, children: [] });
});

test('the rows mirror the group hierarchy, with blocks under the view or group that draws them', () => {
  // The cases the old Structure tree covered, on the same design example.
  const full = buildLayers(buildPage(otherFreeText, 'after', { detail: 'full' }));
  const top = full[0]!;
  expect(top.children.map((r) => r.label)).toEqual(['Wizard', 'Save answer', 'answers (store)', 'Review', 'POST /questionnaire', 'Answer saved']);
  expect(child(top, 'wizard')!.children.map((r) => r.label)).toEqual(['Step: Vaccinations', 'Step: Known conditions']);
  // A leaf names its view and the node it selects; a block type body node keeps its scope.
  const rows = allRows(full);
  expect(rows.find((r) => r.label === 'Click option')).toMatchObject({ viewKey: '', node: 't-select', ref: { scope: '', id: 't-select' }, children: [] });
  expect(rows.find((r) => r.label === 'Has text?')).toMatchObject({ viewKey: 'type:OtherOption', ref: { scope: 'OtherOption', id: 'dec' } });
  // The instance that uses the block type is a block row; the type's view is its own row.
  expect(rows.find((r) => r.label === 'Other: add vaccine')).toMatchObject({ kind: 'instance', node: 'other-vaccines' });
  expect(full[1]).toMatchObject({ kind: 'view', viewKey: 'type:OtherOption' });
  // Unexplored groups, change marks and risks.
  expect(rows.find((r) => r.label === 'Step: Known conditions')).toMatchObject({ unexplored: true, children: [] });
  expect(rows.find((r) => r.label === "Type in 'Other'")!.mark).toBe('new');
  expect(rows.find((r) => r.label === 'Review')).toMatchObject({ mark: 'modified', risk: true });
  // Pins are not rows.
  expect(rows.find((r) => r.label === 'selected')).toBeUndefined();
});
