import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildView, type LogicDoc, type ViewModel } from '../src/index.ts';
import { examplesDir, readJson, repoRoot, storyDoc } from './helpers.ts';

const authGate = readJson(join(examplesDir, 'auth-gate.logic.json')) as LogicDoc;
const design = readJson(join(examplesDir, 'other-free-text.logic.json')) as LogicDoc;
const landing = readJson(join(repoRoot, 'logic/landing-page.logic.json')) as LogicDoc;
const node = (v: ViewModel, id: string) => v.nodes.find((n) => n.id === id)!;

it('draws block-to-block wires on in and out handles', () => {
  const v = buildView(storyDoc(), []);
  expect(v.detail).toBe('story');
  const w1 = v.edges.find((e) => e.wireIds.includes('w1'))!;
  expect([w1.sourceHandle, w1.targetHandle]).toEqual(['out', 'in']);
  expect(node(v, 'start').outputs).toEqual([{ id: 'out', label: '' }]);
  expect(node(v, 'check').inputs).toEqual([{ id: 'in', label: '' }]);
  expect(node(v, 'check').outputs.map((p) => p.label)).toEqual(['yes', 'no']);
  expect(node(v, 'check').outputs.every((p) => p.type === undefined)).toBe(true);
});

it('a declared port named out is not duplicated by a bare end', () => {
  const d = storyDoc();
  d.subject.detail = 'flow';
  d.nodes.find((n) => n.id === 'save')!.outputs = { out: 'any' };
  expect(node(buildView(d, []), 'save').outputs.map((p) => p.id)).toEqual(['out']);
});

it('never shows a level above the file', () => {
  expect(buildView(storyDoc(), [], 'after', { detail: 'full' }).detail).toBe('story');
});

for (const [name, doc] of [['auth-gate', authGate], ['other-free-text', design]] as const) {
  it(`${name}: Full is unchanged`, () => {
    const { detail, ...shown } = buildView(doc, [], 'after', { detail: 'full' });
    const { detail: _, ...plain } = buildView(doc, []);
    expect(detail).toBe('full');
    expect(shown).toEqual(plain);
  });

  it(`${name}: Flow keeps the blocks and hides the types`, () => {
    const flow = buildView(doc, [], 'after', { detail: 'flow' });
    const full = buildView(doc, []);
    expect(flow.nodes.map((n) => n.id)).toEqual(full.nodes.map((n) => n.id));
    expect(flow.edges.map((e) => e.id)).toEqual(full.edges.map((e) => e.id));
    expect(flow.edges.every((e) => e.type === undefined && e.compat === 'none')).toBe(true);
    expect(flow.nodes.every((n) => [...n.inputs, ...n.outputs].every((p) => p.type === undefined))).toBe(true);
  });

  it(`${name}: Story closes the groups and hides the ports`, () => {
    const v = buildView(doc, [], 'after', { detail: 'story' });
    expect(v.nodes.filter((n) => n.type === 'frame')).toEqual([]);
    for (const n of v.nodes.filter((x) => x.type === 'block' || x.type === 'box')) {
      expect(n.inputs.length).toBeLessThanOrEqual(1);
      expect(n.inputs.every((p) => p.label === '')).toBe(true);
      if (n.kind !== 'decision') expect(n.outputs.every((p) => p.label === '') && n.outputs.length <= 1).toBe(true);
    }
    const pairs = v.edges.filter((e) => node(v, e.source).kind !== 'decision').map((e) => `${e.source}>${e.target}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });
}

it("auth-gate at Story keeps the decision's branch names", () => {
  // The decision sits inside the `auth` group, which is closed at Story: open that group's view.
  const declared = Object.keys(authGate.nodes.find((n) => n.id === 'signed-in')!.outputs!);
  const v = buildView(authGate, ['auth'], 'after', { detail: 'story' });
  const decision = node(v, 'signed-in');
  expect(decision.kind).toBe('decision');
  expect(decision.outputs.map((p) => p.label)).toEqual(declared);
  expect(decision.outputs.map((p) => p.id)).toEqual(declared);
  expect(decision.inputs).toEqual([{ id: 'in', label: '' }]);
});

it('the landing page at Story has 12 blocks or fewer per view', () => {
  const groups = landing.nodes.filter((g) => g.kind === 'group' && landing.nodes.some((n) => n.parent === g.id));
  expect(groups.length).toBeGreaterThan(0);
  for (const path of [[], ...groups.map((g) => [g.id])]) {
    const v = buildView(landing, path, 'after', { detail: 'story' });
    expect(v.path, path.join('/')).toEqual(path);
    expect(v.nodes.filter((n) => n.type === 'block' || n.type === 'box').length, path.join('/')).toBeLessThanOrEqual(12);
    for (const n of v.nodes.filter((x) => x.kind !== 'decision')) {
      expect([...n.inputs, ...n.outputs].every((p) => p.label === ''), `${path.join('/')} ${n.id}`).toBe(true);
    }
  }
});

it('a boundary pin at Story stands for the outside block', () => {
  const v = buildView(authGate, ['auth'], 'after', { detail: 'story' });
  const pins = v.nodes.filter((n) => n.type === 'pin');
  expect(pins.length).toBeGreaterThan(0);
  for (const p of pins) {
    expect(p.id).toMatch(/^pin:(in|out):[^.]+$/);
    expect(p.label).toBe(authGate.nodes.find((n) => n.id === p.outsideRef)!.label);
  }
});

it('an any port shows no type at Full', () => {
  const doc: LogicDoc = {
    version: '0.2',
    subject: { id: 'a', title: 'Any', intent: 'Test', mode: 'understand' },
    nodes: [
      { id: 'a', kind: 'function', label: 'A', outputs: { x: 'any' } },
      { id: 'b', kind: 'function', label: 'B', inputs: { y: 'string' } },
    ],
    wires: [{ id: 'w1', from: 'a.x', to: 'b.y' }],
  };
  const v = buildView(doc, []);
  expect(v.detail).toBe('full');
  expect(node(v, 'a').outputs.find((p) => p.id === 'x')!.type).toBeUndefined();
  expect(node(v, 'b').inputs.find((p) => p.id === 'y')!.type).toBe('string');
  const e = v.edges.find((x) => x.wireIds.includes('w1'))!;
  expect(e.type).toBeUndefined();
  expect(e.compat).toBe('none');
});

it('a removed bare wire is a ghost in After', () => {
  const d = storyDoc();
  d.subject.mode = 'design';
  d.wires.find((w) => w.id === 'w4')!.change = 'removed';
  const v = buildView(d, [], 'after');
  const e = v.edges.find((x) => x.wireIds.includes('w4'))!;
  expect(e.ghost).toBe(true);
  expect([e.sourceHandle, e.targetHandle]).toEqual(['out', 'in']);
});
