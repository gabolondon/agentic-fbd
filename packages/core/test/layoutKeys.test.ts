import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildPage, normalizeLayout, parseLayout, type LayoutFile, type LogicDoc } from '../src/index.ts';
import { examplesDir, readJson, repoRoot } from './helpers.ts';

const phase = readJson(join(repoRoot, 'logic/phase-2d-2e.logic.json')) as LogicDoc;
const otherFreeText = readJson(join(examplesDir, 'other-free-text.logic.json')) as LogicDoc;

const A = { a: { x: 1, y: 2 } };
const B = { b: { x: 3, y: 4 } };
const C = { c: { x: 5, y: 6 } };

const layoutOf = (levels: LayoutFile['levels'], frames: LayoutFile['frames'] = {}): LayoutFile => ({ version: '0.2', levels, frames });

/** Two root instances of one block type with a body, and a group inside that body (a view at Story). */
const twoInstances: LogicDoc = {
  version: '0.2',
  subject: { id: 't', title: 'Two checks', intent: 'Runs one check twice', mode: 'understand', detail: 'story' },
  blockTypes: {
    T: {
      label: 'Check',
      inputs: { value: 'any' },
      outputs: { ok: 'any' },
      body: {
        nodes: [
          { id: 'steps', kind: 'group', label: 'Steps' },
          { id: 'read', kind: 'function', label: 'Read', parent: 'steps' },
          { id: 'test', kind: 'function', label: 'Test', parent: 'steps' },
        ],
        wires: [{ id: 'w1', from: 'read', to: 'test' }],
      },
    },
  },
  nodes: [
    { id: 'i1', kind: 'instance', of: 'T', label: 'First check' },
    { id: 'i2', kind: 'instance', of: 'T', label: 'Second check' },
  ],
  wires: [{ id: 'w', from: 'i1', to: 'i2' }],
};

/**
 * A design where group g is drawn inline in After but is a closed box in Before: in Before, 21
 * blocks move from h2 into h1, which comes first and opens, so g no longer fits the node budget.
 */
const moved = Array.from({ length: 21 }, (_, i) => `x${i + 1}`);
const groupOnlyBefore: LogicDoc = {
  version: '0.2',
  subject: { id: 'd', title: 'Regroup', intent: 'Moves steps from one group to another', mode: 'design' },
  nodes: [
    { id: 'h1', kind: 'group', label: 'First stage' },
    { id: 'g', kind: 'group', label: 'Checks' },
    { id: 'h2', kind: 'group', label: 'Second stage' },
    { id: 'z', kind: 'function', label: 'Start', parent: 'h1' },
    { id: 'k1', kind: 'function', label: 'Check 1', parent: 'g' },
    { id: 'k2', kind: 'function', label: 'Check 2', parent: 'g' },
    { id: 'k3', kind: 'function', label: 'Check 3', parent: 'g' },
    { id: 'y', kind: 'function', label: 'Finish', parent: 'h2' },
    ...moved.map((id) => ({ id, kind: 'function' as const, label: `Step ${id}`, parent: 'h2', change: 'modified' as const, before: { parent: 'h1' } })),
  ],
  wires: [],
};

test("keeps the repo's only layout file as it is", () => {
  const layout = parseLayout(JSON.parse(readFileSync(join(repoRoot, 'logic/phase-2d-2e.layout.json'), 'utf8')))!;
  const normalized = normalizeLayout(layout, phase);
  expect(Object.keys(layout.levels['g-edit']!)).toHaveLength(19);
  expect(normalized.levels['g-edit']).toEqual(layout.levels['g-edit']);
  expect(normalized).toEqual(layout);
});

test('instance entries become one type entry; the first instance in the file wins', () => {
  expect(buildPage(twoInstances).views.map((v) => v.key)).toEqual(['', 'type:T', 'type:T/steps']);
  expect(normalizeLayout(layoutOf({ i1: A, i2: B }), twoInstances).levels).toEqual({ 'type:T': A });
  expect(normalizeLayout(layoutOf({ i2: B, i1: A }), twoInstances).levels).toEqual({ 'type:T': A });
  // A group inside the body follows the same rule.
  expect(normalizeLayout(layoutOf({ 'i2/steps': B, 'i1/steps': A }), twoInstances).levels).toEqual({ 'type:T/steps': A });
});

test('a key that is already a view key wins over renamed ones', () => {
  expect(normalizeLayout(layoutOf({ i1: A, 'type:T': C }), twoInstances).levels).toEqual({ 'type:T': C });
});

test('an entry for a level that is no longer a view is dropped', () => {
  // At its own level (full) other-free-text draws `vaccines` inline.
  expect(buildPage(otherFreeText).views.map((v) => v.key)).not.toContain('vaccines');
  expect(normalizeLayout(layoutOf({ vaccines: A }), otherFreeText).levels).toEqual({});
  // A path that does not resolve in full is dropped too, not read as its valid prefix.
  expect(normalizeLayout(layoutOf({ gone: A, 'i1/gone': B }), twoInstances).levels).toEqual({});
});

test('a key that is a view only in Before is kept', () => {
  expect(buildPage(groupOnlyBefore, 'after').views.map((v) => v.key)).not.toContain('g');
  expect(buildPage(groupOnlyBefore, 'before').views.map((v) => v.key)).toContain('g');
  const normalized = normalizeLayout(layoutOf({ g: A }, { g: { x: 0, y: 300 } }), groupOnlyBefore);
  expect(normalized).toEqual(layoutOf({ g: A }, { g: { x: 0, y: 300 } }));
});

test('frames that are not views are dropped, never renamed', () => {
  const frames = { '': { x: 0, y: 0 }, 'type:T': { x: 0, y: 400 }, i1: { x: 9, y: 9 }, gone: { x: 1, y: 1 } };
  expect(normalizeLayout(layoutOf({}, frames), twoInstances).frames).toEqual({ '': { x: 0, y: 0 }, 'type:T': { x: 0, y: 400 } });
});
