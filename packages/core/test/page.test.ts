import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  buildPage,
  DETAILS,
  detailOf,
  effectiveScope,
  findOnPage,
  normalizeLayout,
  refKey,
  viewForPath,
  validate,
  viewKeyOf,
  type LogicDoc,
  type ViewMode,
} from '../src/index.ts';
import { baseName, examplesDir, listJson, readJson, repoRoot } from './helpers.ts';

const landing = readJson(join(repoRoot, 'logic/landing-page.logic.json')) as LogicDoc;
const phase = readJson(join(repoRoot, 'logic/phase-2d-2e.logic.json')) as LogicDoc;
const otherFreeText = readJson(join(examplesDir, 'other-free-text.logic.json')) as LogicDoc;
const firstOtherOptionInstanceId = 'other-vaccines';

/** Every diagram in the repo, with every level up to its own and every mode it has. */
const cases = [join(repoRoot, 'logic'), examplesDir, join(repoRoot, 'site/demo')]
  .flatMap((dir) => listJson(dir).filter((f) => f.endsWith('.logic.json')))
  .flatMap((file) => {
    const doc = readJson(file) as LogicDoc;
    const details = DETAILS.slice(0, DETAILS.indexOf(detailOf(doc)) + 1);
    const modes: ViewMode[] = doc.subject.mode === 'design' ? ['after', 'before'] : ['after'];
    return details.flatMap((detail) => modes.map((mode) => ({ name: `${baseName(file)} ${detail} ${mode}`, doc, detail, mode })));
  });

/** A block type whose body holds an instance of itself, used twice at the top level. */
const recursive: LogicDoc = {
  version: '0.2',
  subject: { id: 'r', title: 'Tree walk', intent: 'Walks a tree', mode: 'understand' },
  blockTypes: {
    Node: {
      label: 'Node',
      inputs: { tree: 'any' },
      outputs: { sum: 'any' },
      body: {
        nodes: [
          { id: 'visit', kind: 'function', label: 'Visit' },
          { id: 'child', kind: 'instance', of: 'Node', label: 'Child' },
        ],
        wires: [{ id: 'w1', from: 'visit', to: 'child' }],
      },
    },
  },
  nodes: [
    { id: 'left', kind: 'instance', of: 'Node', label: 'Left' },
    { id: 'right', kind: 'instance', of: 'Node', label: 'Right' },
  ],
  wires: [],
};

test('the landing page has 4 views at Full and 7 at Story', () => {
  expect(buildPage(landing, 'after', { detail: 'full' }).views.map((v) => v.key)).toEqual(['', 'controls', 'navigation', 'install']);
  expect(buildPage(landing, 'after', { detail: 'story' }).views.map((v) => v.key)).toEqual(['', 'language', 'hero', 'hold', 'controls', 'navigation', 'install']);
});

test('phase 2d + 2e has 3 views in After and 1 in Before', () => {
  expect(buildPage(phase, 'after').views.map((v) => v.key)).toEqual(['', 'g-edit', 'g-server']);
  expect(buildPage(phase, 'before').views.map((v) => v.key)).toEqual(['']);
});

test('a reusable block has one view, after the group views, keyed by its type', () => {
  const page = buildPage(otherFreeText, 'after', { detail: 'story' });
  expect(page.views.map((v) => v.key)).toEqual(['', 'wizard', 'vaccines', 'type:OtherOption']);
  const t = page.views.at(-1)!;
  expect(t).toMatchObject({ kind: 'type', parent: null, opener: null, typeName: 'OtherOption', back: expect.any(String) });
});

test('every closed box opens exactly one view, and every view but the top and types has its opener', () => {
  for (const { name, doc, detail, mode } of cases) {
    const page = buildPage(doc, mode, { detail });
    const keys = page.views.map((v) => v.key);
    expect(new Set(keys).size, name).toBe(keys.length);
    const byKey = new Map(page.views.map((v) => [v.key, v]));
    for (const v of page.views) {
      if (v.kind === 'group') {
        const opener = byKey.get(v.parent!)?.view.nodes.find((n) => n.id === v.opener);
        expect(opener?.type, `${name}: opener of ${v.key}`).toBe('box');
      } else {
        expect([v.parent, v.opener], name).toEqual([null, null]);
      }
      for (const n of v.view.nodes) {
        if (n.type === 'box' && n.enterable && !n.unexplored) {
          const opened = page.views.filter((c) => c.parent === v.key && c.opener === n.id);
          expect(opened.length, `${name}: box ${n.id} in ${v.key}`).toBe(1);
        }
        if (n.kind === 'instance' && n.enterable) {
          const of = effectiveScope(doc, v.view.scope, mode).byId.get(n.id)?.node.of;
          expect(page.views.filter((c) => c.kind === 'type' && c.typeName === of).length, `${name}: type of ${n.id}`).toBe(1);
        }
      }
    }
  }
});

test('a group drawn inline is a layer, not a view', () => {
  const page = buildPage(otherFreeText, 'after', { detail: 'full' });
  expect(page.views.map((v) => v.key)).not.toContain('vaccines');
  expect(viewForPath(page, otherFreeText, ['vaccines'])).toEqual({ view: '', inline: 'vaccines' });
});

test('one view per type, also when a type uses itself', () => {
  expect(buildPage(recursive).views.filter((v) => v.kind === 'type').map((v) => v.key)).toEqual(['type:Node']);
});

test('viewKeyOf names group, type and nested views', () => {
  expect(viewKeyOf(phase, ['g-edit'])).toBe('g-edit');
  expect(viewKeyOf(otherFreeText, [firstOtherOptionInstanceId])).toBe('type:OtherOption');
  expect(viewKeyOf(otherFreeText, [])).toBe('');
});

test('viewForPath falls back to the top level for paths that are no view', () => {
  const page = buildPage(phase, 'after');
  expect(viewForPath(page, phase, ['g-edit'])).toEqual({ view: 'g-edit' });
  expect(viewForPath(page, phase, ['no-such-group'])).toEqual({ view: '' });
  expect(viewForPath(buildPage(phase, 'before'), phase, ['g-edit'])).toEqual({ view: '' });
});

test('findOnPage finds every node that some view shows', () => {
  for (const { name, doc, detail, mode } of cases) {
    const page = buildPage(doc, mode, { detail });
    const shown = new Set(page.views.map((v) => v.view.scope));
    for (const scope of shown) {
      const eff = effectiveScope(doc, scope, mode);
      const unexplored = new Set(eff.nodes.filter((n) => n.kind === 'group' && n.node.explored === false).map((n) => n.id));
      // A node whose parent is missing in this mode (a group new in After, seen in Before) is in no view.
      const reachesTop = (id: string): boolean => {
        const parent = eff.byId.get(id)?.parent;
        return parent === undefined || (eff.byId.has(parent) && reachesTop(parent));
      };
      for (const n of eff.nodes) {
        if (n.kind === 'pin' || (n.parent !== undefined && unexplored.has(n.parent)) || !reachesTop(n.id)) continue;
        const found = findOnPage(page, doc, scope, n.id);
        expect(found, `${name}: ${refKey(scope, n.id)}`).toBeDefined();
        const view = page.views.find((v) => v.key === found!.view)!;
        expect(view.view.nodes.some((vn) => vn.id === found!.node), `${name}: ${refKey(scope, n.id)}`).toBe(true);
      }
    }
  }
});

test('refKey matches the form of risk refs', () => {
  expect(refKey('', 'save')).toBe('save');
  expect(refKey('OtherOption', 'save')).toBe('OtherOption/save');
});

test('an empty group is drawn but opens no view, in both modes', () => {
  // A design where every child of `g` moves out of it in After: `g` is empty there, full in Before.
  const emptied: LogicDoc = {
    version: '0.2',
    subject: { id: 'e', title: 'Flatten', intent: 'Moves two steps out of a group', mode: 'design', detail: 'story' },
    nodes: [
      { id: 'g', kind: 'group', label: 'Old steps' },
      { id: 'a', kind: 'function', label: 'Step A', change: 'modified', before: { parent: 'g' } },
      { id: 'b', kind: 'function', label: 'Step B', change: 'modified', before: { parent: 'g' } },
    ],
    wires: [{ id: 'w', from: 'a', to: 'b' }],
  };
  expect(validate(emptied).issues.filter((i) => i.level === 'error')).toEqual([]);
  const after = buildPage(emptied, 'after');
  expect(after.views[0]!.view.nodes.some((n) => n.id === 'g' && n.type === 'box')).toBe(true);
  expect(after.views.map((v) => v.key)).toEqual(['']);
  expect(buildPage(emptied, 'before').views.map((v) => v.key)).toEqual(['', 'g']);
  expect(normalizeLayout({ version: '0.2', levels: { g: { a: { x: 1, y: 2 } } }, frames: {} }, emptied).levels).toEqual({ g: { a: { x: 1, y: 2 } } });
});
