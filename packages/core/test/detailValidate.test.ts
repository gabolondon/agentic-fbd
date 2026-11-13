import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyEdit, copyReference, dataBox, validate, type Detail, type LogicDoc, type LogicNode, type Wire } from '../src/index.ts';
import { readJson, repoRoot, storyDoc } from './helpers.ts';

const at = (d: LogicDoc, detail: Detail): LogicDoc => ({ ...d, subject: { ...d.subject, detail } });
const codes = (d: LogicDoc): string[] => validate(d).issues.map((i) => i.code);
const withNodes = (d: LogicDoc, nodes: LogicNode[], wires: Wire[] = []): LogicDoc => ({
  ...d,
  nodes: [...d.nodes, ...nodes],
  wires: [...d.wires, ...wires],
});
const edit = (d: LogicDoc, id: string, change: (n: LogicNode) => LogicNode): LogicDoc => ({
  ...d,
  nodes: d.nodes.map((n) => (n.id === id ? change(n) : n)),
});

const NEW_CODES = ['wire-on-explored-group', 'untyped-port', 'too-many-blocks', 'above-detail', 'missing-code'];

describe('validation per detail level', () => {
  it('a story file with block-to-block wires has no issues', () => {
    expect(validate(storyDoc()).issues).toEqual([]);
  });

  it('raising it to flow asks for logic, with a fix line', () => {
    const issues = validate(at(storyDoc(), 'flow')).issues;
    expect(issues.map((i) => i.code)).toEqual(['missing-logic']);
    expect(issues[0]!.hint).toBeTruthy();
  });

  it('raising it to full reports every bare end as missing-port, and the any ports', () => {
    const result = validate(at(storyDoc(), 'full'));
    const ports = result.issues.filter((i) => i.code === 'missing-port');
    expect(ports).toHaveLength(8); // w1 both ends, w2.to, w3.to, w4 both ends, w5 both ends
    expect(ports.every((i) => i.level === 'error' && i.hint)).toBe(true);
    expect(result.issues.some((i) => i.code === 'untyped-port' && i.message.includes('check.yes'))).toBe(true);
    expect(result.valid).toBe(false);
  });

  it('a wire may not end on a group with children', () => {
    const explored = edit(storyDoc(), 'mail', ({ explored: _explored, ...rest }) => rest);
    const doc = withNodes(explored, [{ id: 'inner', kind: 'function', label: 'Send', desc: 'd', parent: 'mail', code: { file: 'a.ts' } }]);
    for (const detail of ['story', 'flow', 'full'] as const) {
      const issues = validate(at(doc, detail)).issues;
      const onGroup = issues.filter((i) => i.code === 'wire-on-explored-group');
      expect(onGroup.map((i) => i.path), detail).toEqual(['w4', 'w5']);
      expect(onGroup.every((i) => i.level === 'error' && i.hint?.includes('inner')), detail).toBe(true);
      expect(issues.some((i) => i.code === 'missing-port' && i.message.includes('"mail"')), detail).toBe(false);
    }
  });

  it('story: more than 12 blocks on a level', () => {
    const results: LogicNode[] = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `r${n}`, kind: 'result', label: `R${n}`, desc: 'd' }));
    const fromSave: Wire[] = results.map((r) => ({ id: `w-${r.id}`, from: 'save', to: r.id }));
    const top = validate(withNodes(storyDoc(), results, fromSave)).issues.filter((i) => i.code === 'too-many-blocks');
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ level: 'notice', path: '' });
    expect(top[0]!.hint).toBeTruthy();

    const more: LogicNode[] = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `m${n}`, kind: 'result', label: `M${n}`, desc: 'd' }));
    const children = [...results, ...more].map((n) => ({ ...n, parent: 'mail' }));
    const explored = edit(storyDoc(), 'mail', ({ explored: _explored, ...rest }) => rest);
    const base: LogicDoc = {
      ...explored,
      wires: explored.wires.map((w) => (w.id === 'w4' ? { ...w, to: 'r1' } : w.id === 'w5' ? { ...w, from: 'r1' } : w)),
    };
    const inner = withNodes(base, children, [...fromSave, ...more.map((m) => ({ id: `w-${m.id}`, from: 'save', to: m.id }))]);
    const notices = validate(inner).issues.filter((i) => i.code === 'too-many-blocks');
    expect(notices.map((i) => i.path)).toEqual(['mail']);
  });

  it('story: content above the level', () => {
    const above = (d: LogicDoc) => validate(d).issues.filter((i) => i.code === 'above-detail');
    expect(above({ ...storyDoc(), types: { Email: 'string' } })).toHaveLength(1);
    const outputs = above(edit(storyDoc(), 'save', (n) => ({ ...n, outputs: { ok: 'any' } })));
    expect(outputs).toHaveLength(1);
    expect(outputs[0]!.message).toContain('save');
    expect(outputs[0]!.hint).toBeTruthy();
    expect(above(edit(storyDoc(), 'check', (n) => ({ ...n, inputs: { email: 'any' } })))).toHaveLength(1);
    expect(above(storyDoc())).toEqual([]);
  });

  it('story: missing code', () => {
    let doc = edit(storyDoc(), 'save', ({ code: _code, ...rest }) => rest);
    doc = edit(doc, 'mail', ({ ref: _ref, ...rest }) => rest);
    doc = withNodes(doc, [{ id: 'mailer', kind: 'external', label: 'Mail service', desc: 'Sends mail.' }], [{ id: 'w6', from: 'mail', to: 'mailer' }]);
    const missing = validate(doc).issues.filter((i) => i.code === 'missing-code');
    expect(missing).toHaveLength(1);
    expect(missing[0]!.level).toBe('notice');
    expect(missing[0]!.hint).toBeTruthy();
    for (const id of ['save', 'mail', 'mailer']) expect(missing[0]!.message).toContain(id);
    for (const id of ['start', 'check', 'done']) expect(missing[0]!.message).not.toContain(id);
  });

  it('flow: types are checked only where both ends have one', () => {
    const typeCodes = new Set(['type-mismatch', 'type-meaning']);
    const build = (x: string, wire: Wire): LogicDoc =>
      withNodes(
        at(storyDoc(), 'flow'),
        [
          { id: 'a', kind: 'function', label: 'A', desc: 'd', outputs: { x } },
          { id: 'b', kind: 'function', label: 'B', desc: 'd', inputs: { y: 'number' } },
        ],
        [wire],
      );
    const typed = (d: LogicDoc) => codes(d).filter((c) => typeCodes.has(c));
    expect(typed(build('string', { id: 'wab', from: 'a.x', to: 'b.y' }))).toEqual(['type-mismatch']);
    expect(typed(build('any', { id: 'wab', from: 'a.x', to: 'b.y' }))).toEqual([]);
    expect(typed(build('string', { id: 'wab', from: 'a', to: 'b' }))).toEqual([]);
  });

  it('story: no type notices', () => {
    const doc = edit(storyDoc(), 'check', (n) => ({ ...n, outputs: { yes: 'Unknown', no: 'any' } }));
    expect(codes(doc)).not.toContain('undefined-type');
  });

  it('the checks that raising relies on carry a fix line', () => {
    const doc: LogicDoc = {
      version: '0.2',
      subject: { id: 's', title: 'S', intent: 'I', mode: 'design', detail: 'full' },
      types: { OptionId: 'number' },
      nodes: [
        { id: 'a', kind: 'function', label: 'A', desc: 'd', outputs: { s: 'string', n: 'number', m: 'Mystery' } },
        { id: 'b', kind: 'function', label: 'B', desc: 'd', logic: ['step'], inputs: { n: 'number', id: 'OptionId', m: 'Mystery' } },
        { id: 'cart', kind: 'state', label: 'Cart', desc: 'd', valueType: 'string' },
      ],
      wires: [
        { id: 'w1', from: 'a.s', to: 'b.n' },
        { id: 'w2', from: 'a.n', to: 'b.id' },
        { id: 'w3', from: 'a.s', to: 'cart', op: 'write' },
        { id: 'w4', from: 'a.m', to: 'b.m' },
      ],
    };
    const issues = validate(doc).issues;
    for (const code of ['missing-store', 'missing-logic', 'type-mismatch', 'type-meaning', 'undefined-type']) {
      const found = issues.filter((i) => i.code === code);
      expect(found.length, code).toBeGreaterThan(0);
      for (const issue of found) expect(issue.hint, code).toBeTruthy();
    }
  });

  it('bare wires survive the data box, edits and references', () => {
    const doc = storyDoc();
    for (const n of doc.nodes) expect(() => dataBox(doc, '', n.id, 'after'), n.id).not.toThrow();
    expect(applyEdit(doc, { op: 'remove', at: { scope: '', id: 'save' } }).ok).toBe(true);
    expect(copyReference(doc, 'logic/s.logic.json', [{ scope: '', id: 'w1' }]).split('\n').at(-1)).toBe('- wire w1: start → check');
  });

  it("the repo's own diagrams still validate", () => {
    for (const name of ['landing-page.logic.json', 'phase-2d-2e.logic.json']) {
      const issues = validate(readJson(join(repoRoot, 'logic', name))).issues;
      expect(issues.filter((i) => i.level === 'error'), name).toEqual([]);
      expect(issues.filter((i) => NEW_CODES.includes(i.code)), name).toEqual([]);
    }
  });
});
