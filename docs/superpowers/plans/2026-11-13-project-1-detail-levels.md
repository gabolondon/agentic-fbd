# Detail Levels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A diagram is written at one of three detail levels (`story`, `flow`, `full`), the skill picks the lowest one that answers the request, and a dial in the viewer lowers the detail on screen or asks the agent for more.

**Architecture:** The level lives in the file as `subject.detail` (absent means `full`). Core gates validation by level, accepts block-to-block wires and the `any` type, and `buildView` takes the level to show. The CLI writes a starter per level. The viewer adds a dial that only passes a level to `buildView`. The skill gets a short path for `story` requests.

**Tech Stack:** TypeScript, npm workspaces, Vitest, Playwright, React 18, `@xyflow/react`, `elkjs`, Ajv (JSON Schema 2020-12).

**Spec:** `docs/superpowers/specs/2026-11-13-detail-levels-and-canvas-design.md`, Part A (§4), §6, §7 criteria 1 to 4. Part B (the canvas) is a separate plan.

**Execution:** implementer subagents run on Opus at medium effort (`model: "opus"`, `effort: "medium"`). The session model orchestrates: one task per implementer, review of each diff, tests run before the next task.

## Global Constraints

- Everything written is in English: code, comments, UI text, docs, examples, commit messages.
- The repo is public. No client or company names. Examples are written from scratch and generic.
- A file without `subject.detail` is `full`. Every existing `*.logic.json` in the repo must validate and render as before. The examples `auth-gate.logic.json` and `other-free-text.logic.json` are not edited.
- The level names are exactly `story`, `flow`, `full`. The dial labels are exactly `Story`, `Flow`, `Full`.
- The request text that raises a file is exactly `Raise <file path> to <level> detail`.
- `SKILL.md` stays under 4096 bytes. A `story` request loads at most 12,000 bytes of skill files. The `flow` and `full` paths keep the 30,000-byte budget.
- Viewer styles use theme tokens only: no color literals, no blurred shadows (`packages/viewer/test/theme.test.ts`). No UI text says "Claude".
- Work on branch `feat/detail-levels`. Commits follow the repo style (`feat(core): …`, `fix(viewer): …`, `docs: …`). Stage paths by name, never `git add -A`. Never `git push`.
- Do not change version numbers (`versions.yaml`, `package.json`, `CHANGELOG.md`): releases are cut separately.
- `dist/` is committed only in Task 7. End-to-end tests need `npm run build` first; after running them in Tasks 1 to 6, run `git restore dist && git clean -fdq dist`.
- Commands: `npm test` (Vitest, all packages), `npx vitest run <file>`, `npm run typecheck`, `npm run build`, `npm run test:e2e`.

## Review Focus

1. A `story` file whose `subject.detail` is set to `full` by hand and nothing else: `validate` reports each bare wire end as `missing-port` with a `fix:` line and does not crash. (Task 2)
2. A block with a declared port named `out` (or `in`) that also has a block-level wire on that side: the view shows one handle, not two. (Task 3)
3. An address with `detail=full` opened on a `story` file (a stale or shared link): the viewer shows the file's level and the dial shows Story. (Task 5)
4. The dial is lowered while the selected block stops being on screen (a child of a group that closes at Story): the side panel closes and nothing errors. (Task 5)
5. The agent raises the file from `story` to `flow` while the viewer is open with no dial choice in the address: the dial follows the file to Flow. (Task 5)

---

## Before Task 1

- [ ] Create the branch and commit the design and this plan:

```bash
git switch -c feat/detail-levels
git add docs/superpowers/specs/2026-11-13-detail-levels-and-canvas-design.md docs/superpowers/plans/2026-11-13-project-1-detail-levels.md
git commit -m "docs: design for detail levels and the canvas, and the plan for detail levels"
```

## File Structure

| File | Responsibility |
|---|---|
| `packages/core/src/detail.ts` (new) | Level constants and helpers: `detailOf`, `clampDetail`, `raiseRequest` |
| `packages/core/src/validate/detail.ts` (new) | The level notices: `untyped-port`, `too-many-blocks`, `above-detail`, `missing-code` |
| `packages/core/src/validate/integrity.ts` | Bare wire ends, `wire-on-explored-group`, gating of existing checks, missing `fix:` lines |
| `packages/core/src/viewModel/index.ts` | Bare wire handles; `BuildOptions.detail`; what Story and Flow hide |
| `packages/cli/src/starter.ts`, `main.ts`, `report.ts` | `new --detail`, starters per level, the level in the report |
| `packages/viewer/src/components/DetailDial.tsx` (new) | The dial and its "ask the agent" popover |
| `packages/viewer/src/state/hash.ts`, `App.tsx`, `components/SidePanel.tsx`, `components/Tooltip.tsx` | The dial in the address, passed to `buildView`, and gating of panel and tooltip |
| `skills/agentic-fbd/references/workflow-story.md`, `story.md`, `examples/newsletter-signup.logic.json` (new) | The short `story` path |

---

### Task 1: The level in the format, and the `any` type

**Files:**
- Create: `packages/core/src/detail.ts`, `packages/core/test/detail.test.ts`
- Modify: `packages/core/src/format.ts` (`Subject`), `packages/core/src/schema.ts` (`FORMAT_VERSION`), `packages/core/src/index.ts`, `packages/core/src/types/parse.ts`, `packages/core/src/types/compat.ts`, `skills/agentic-fbd/references/logic.schema.json`, `docs/blocks.md`
- Test: `packages/core/test/detail.test.ts`, `packages/core/test/types.test.ts`, `packages/core/test/schema.test.ts`

**Interfaces:**
- Produces (all exported from `@agentic-fbd/core`):
  - `type Detail = 'story' | 'flow' | 'full'`, and `Subject.detail?: Detail`
  - `const DETAILS: readonly Detail[]` = `['story', 'flow', 'full']`
  - `const STORY_MAX_BLOCKS = 12`
  - `detailOf(doc: LogicDoc): Detail` (`subject.detail ?? 'full'`)
  - `clampDetail(wanted: Detail | undefined, file: Detail): Detail` (`wanted` when set and not above `file`, else `file`)
  - `raiseRequest(filePath: string, to: Detail): string`
  - `isAny(expr: TypeExpr): boolean` (true only when the whole expression is `any`)
  - `Primitive` gains `'any'`; `FORMAT_VERSION` is `'0.2'`

- [ ] **Step 1: Write the failing tests**

`packages/core/test/detail.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DETAILS, STORY_MAX_BLOCKS, clampDetail, compat, detailOf, isAny, raiseRequest, validate, type LogicDoc } from '../src/index.ts';

const doc = (detail?: 'story' | 'flow' | 'full', version = '0.2'): LogicDoc => ({
  version,
  subject: { id: 's', title: 'S', intent: 'I', mode: 'understand', ...(detail ? { detail } : {}) },
  nodes: [],
  wires: [],
});

describe('detail', () => {
  it('orders the levels and reads a file without one as full', () => {
    expect(DETAILS).toEqual(['story', 'flow', 'full']);
    expect(STORY_MAX_BLOCKS).toBe(12);
    expect(detailOf(doc())).toBe('full');
    expect(detailOf(doc('story'))).toBe('story');
  });

  it('clamps a wanted level to the file', () => {
    expect(clampDetail(undefined, 'flow')).toBe('flow');
    expect(clampDetail('story', 'flow')).toBe('story');
    expect(clampDetail('full', 'story')).toBe('story');
  });

  it('writes the request that raises a file', () => {
    expect(raiseRequest('logic/signup.logic.json', 'flow')).toBe('Raise logic/signup.logic.json to flow detail');
  });

  it('accepts versions 0.1 and 0.2, and rejects an unknown level', () => {
    expect(validate(doc(undefined, '0.1')).valid).toBe(true);
    expect(validate(doc('story')).valid).toBe(true);
    expect(validate(doc(undefined, '0.3')).valid).toBe(false);
    expect(validate({ ...doc(), subject: { ...doc().subject, detail: 'deep' } }).valid).toBe(false);
  });

  it('any fits every type both ways, also nested', () => {
    expect(compat('any', 'number')).toBe('ok');
    expect(compat('OptionId', 'any', { OptionId: 'number' })).toBe('ok');
    expect(compat('any[]', 'string[]')).toBe('ok');
    expect(isAny('any')).toBe(true);
    expect(isAny(' any ')).toBe(true);
    expect(isAny('any[]')).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run packages/core/test/detail.test.ts`
Expected: FAIL, `DETAILS` is not exported.

- [ ] **Step 3: Implement**

- `format.ts`: add `Detail` and `Subject.detail`.
- `detail.ts`: the constants and helpers above.
- `logic.schema.json`: `version` becomes `{ "enum": ["0.1", "0.2"] }`; `subject.properties.detail` is `{ "enum": ["story", "flow", "full"] }` with a one-line `description`.
- `parse.ts`: `any` is a primitive. `compat.ts`: `any` on either side gives `ok` at every depth; add `isAny`.
- `docs/blocks.md`: add one sentence that names `` `detail` `` (the docs test requires every schema property; Task 7 writes the full section).

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck`
Expected: PASS. No existing test changes.

- [ ] **Step 5: Commit**

```bash
git add packages/core skills/agentic-fbd/references/logic.schema.json docs/blocks.md
git commit -m "feat(core): detail level in the format, and the any type"
```

---

### Task 2: Validation per level

**Files:**
- Create: `packages/core/src/validate/detail.ts`, `packages/core/test/detailValidate.test.ts`, `tests/fixtures/invalid/integrity-wire-on-explored-group.logic.json`
- Modify: `packages/core/src/validate/integrity.ts`, `packages/core/test/helpers.ts`, `packages/cli/src/report.ts` (`CODE_ORDER`), `docs/cli.md`
- Verify, and change only if a test fails: `packages/core/src/data/dataBox.ts`, `packages/core/src/edit/applyEdit.ts`, `packages/core/src/edit/summary.ts`, `packages/core/src/edit/reference.ts`

**Interfaces:**
- Consumes: `detailOf`, `STORY_MAX_BLOCKS`, `isAny` (Task 1).
- Produces:
  - `checkDetail(doc: LogicDoc): Issue[]` in `validate/detail.ts`, called from `checkIntegrity`.
  - `storyDoc(): LogicDoc` in `packages/core/test/helpers.ts`, used by Tasks 3 and 5.
  - Issue codes: `wire-on-explored-group` (error), `untyped-port`, `too-many-blocks`, `above-detail`, `missing-code` (notices).

**Rules** (spec §4.2, §4.3):

| Check | `story` | `flow` | `full` |
|---|---|---|---|
| A bare wire end on a node that is not a state | allowed | allowed | `missing-port` error (today's) |
| A bare wire end on a group that has children | `wire-on-explored-group` error | same | same (reported instead of `missing-port`) |
| `missing-logic`, `missing-store` | off | on | on |
| `type-mismatch`, `type-meaning`, `undefined-type` | off | on | on |
| `untyped-port`: a port whose type is `any` | off | off | one notice listing the ports as `node.port` |
| `too-many-blocks`: a level (top level, or the children of one group) with more than 12 blocks, pins excluded | one notice per level, `path` is the group id or `''` | off | off |
| `above-detail`: non-empty `types`, `typeInfo` or `blockTypes`; any `inputs`; any `outputs` on a node that is not a decision | one notice | off | off |
| `missing-code`: a `function`, `group` or `external` with no `code` and no `ref` | one notice listing the ids | off | off |

A bare end has no type, so its wire is not type-checked. Every new issue has a `hint`. `missing-store`, `missing-logic`, `type-mismatch`, `type-meaning` and `undefined-type` get a `hint` too. The `wire-on-explored-group` hint names the group's children.

- [ ] **Step 1: Add the shared fixture to `packages/core/test/helpers.ts`**

```ts
export function storyDoc(): LogicDoc {
  return {
    version: '0.2',
    subject: { id: 's', title: 'Sign-up', intent: 'How a visitor signs up', mode: 'understand', detail: 'story' },
    nodes: [
      { id: 'start', kind: 'trigger', source: 'user', label: 'Submit the form', desc: 'The visitor sends the form.' },
      { id: 'check', kind: 'decision', label: 'Valid email?', desc: 'Checks the address.', outputs: { yes: 'any', no: 'any' } },
      { id: 'save', kind: 'function', label: 'Save subscriber', desc: 'Stores the address.', code: { file: 'src/subscribe.ts' } },
      { id: 'mail', kind: 'group', label: 'Welcome email', desc: 'Sends the first email.', explored: false, ref: 'src/mail/' },
      { id: 'done', kind: 'result', label: 'Thank-you message', desc: 'The page confirms.' },
      { id: 'error', kind: 'result', label: 'Error under the field', desc: 'The page asks for a valid address.' },
    ],
    wires: [
      { id: 'w1', from: 'start', to: 'check' },
      { id: 'w2', from: 'check.yes', to: 'save' },
      { id: 'w3', from: 'check.no', to: 'error' },
      { id: 'w4', from: 'save', to: 'mail' },
      { id: 'w5', from: 'mail', to: 'done' },
    ],
  };
}
```

- [ ] **Step 2: Write the failing tests in `packages/core/test/detailValidate.test.ts`**

Each test builds on `storyDoc()` with one change, and reads `validate(doc).issues`. `codes(doc)` is the list of issue codes.

```ts
const at = (d: LogicDoc, detail: Detail): LogicDoc => ({ ...d, subject: { ...d.subject, detail } });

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
```

Further tests, one `it` each, same style:

- `a wire may not end on a group with children`: add `{ id: 'inner', kind: 'function', label: 'Send', desc: 'd', parent: 'mail', code: { file: 'a.ts' } }` and drop `explored` from `mail`. Expect two `wire-on-explored-group` errors (`w4`, `w5`), each hint containing `inner`. Same result with `detail: 'flow'` and with `detail: 'full'` (and no `missing-port` for those two ends).
- `story: more than 12 blocks on a level`: add 7 results `r1`…`r7` each wired from `save`. Expect one `too-many-blocks` notice with `path === ''`. Then give the 7 results and 6 more `parent: 'mail'` (13 children, `mail` explored, wires to `mail` moved to a child): expect a notice with `path === 'mail'`.
- `story: content above the level`: with `types: { Email: 'string' }` expect `above-detail`; with `outputs: { ok: 'any' }` on `save` expect `above-detail` naming `save`; with `inputs: { email: 'any' }` on `check` expect `above-detail`; `storyDoc()` itself has none.
- `story: missing code`: remove `code` from `save` and `ref` from `mail`, add an `external` with neither. Expect one `missing-code` notice whose message contains `save`, `mail` and the external's id, and not `start`, `check`, `done`.
- `flow: types are checked only where both ends have one`: nodes `a` (`outputs: { x: 'string' }`) and `b` (`inputs: { y: 'number' }`), wire `a.x` to `b.y` gives `type-mismatch`; with `x: 'any'` no type issue; with the wire written `a` to `b` no type issue.
- `story: no type notices`: a decision output typed `Unknown` gives no `undefined-type`.
- `the checks that raising relies on carry a fix line`: build one `full` doc that triggers `missing-store`, `missing-logic`, `type-mismatch`, `type-meaning` and `undefined-type`; every one of those issues has a non-empty `hint`.
- `bare wires survive the data box, edits and references`: on `storyDoc()`, `dataBox(doc, '', n.id, 'after')` does not throw for any node; `applyEdit(doc, { op: 'remove', at: { scope: '', id: 'save' } })` returns `ok: true`; `copyReference(doc, 'logic/s.logic.json', [{ scope: '', id: 'w1' }])` ends with the line `- wire w1: start → check`.
- `the repo's own diagrams still validate`: `logic/landing-page.logic.json` and `logic/phase-2d-2e.logic.json` have no error and no issue with any of the five new codes.

Also create `tests/fixtures/invalid/integrity-wire-on-explored-group.logic.json` (a `story` file with a bare wire into a group that has one child). The existing loop in `packages/core/test/validate.test.ts` picks it up by file name.

- [ ] **Step 3: Run to verify they fail**

Run: `npx vitest run packages/core/test/detailValidate.test.ts packages/core/test/validate.test.ts`
Expected: FAIL (bare ends are `missing-port` today).

- [ ] **Step 4: Implement**

- `integrity.ts`: `checkIntegrity` reads `detailOf(doc)` once and passes it down. `resolveEnd` applies the first two rows of the table. `checkStores`, `checkExplanations`, `checkWire` and `checkTypeNames` apply the gating rows. Add the five hints.
- `validate/detail.ts`: `checkDetail` with the four notices. Each list of ids uses the same "first six, and N more" form as `missing-store`.
- `report.ts`: add `'wire-on-explored-group'` to `CODE_ORDER` right after `'missing-port'`.
- `docs/cli.md`: add the five new codes to the issue table (the docs test requires every code), one line each.

- [ ] **Step 5: Run the tests**

Run: `npm test && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/core packages/cli/src/report.ts tests/fixtures/invalid docs/cli.md
git commit -m "feat(core): validate by detail level, with block-to-block wires"
```

---

### Task 3: The view model shows a level

**Files:**
- Modify: `packages/core/src/viewModel/index.ts`
- Create: `packages/core/test/viewDetail.test.ts`
- Modify: `packages/viewer/test/layout.test.ts`

**Interfaces:**
- Consumes: `Detail`, `detailOf`, `clampDetail`, `isAny` (Task 1); `storyDoc()` (Task 2).
- Produces:
  - `BuildOptions.detail?: Detail`: the level to show. Clamped to the file's level.
  - `ViewModel.detail: Detail`: the level actually shown.

**Rules** (spec §4.2, §4.7):

1. **Bare ends, at every level.** A wire end with no port on a node that is not a state attaches to handle `out` (source) or `in` (target), the ids states already use. The node gets a port with that id and an empty label, placed first, unless it already declares a port with that id.
2. **`any`, at every level.** A port or edge whose type is `any` has `type: undefined`, and such an edge has `compat: 'none'`.
3. **Flow view.** Same nodes, ports and edges as Full. Every `ViewPort.type` and `ViewEdge.type` is `undefined` and every `compat` is `'none'`.
4. **Story view.** Everything in rule 3, and:
   - no group opens inline: every group with children is a closed `box`;
   - every wire end attaches to `in` or `out`, except an output of a `decision`, which keeps its port;
   - a block shows no other port: one unlabeled `in` if a wire enters it, one unlabeled `out` if a wire leaves it; a decision shows its outputs with their names; a closed box and an unexplored group get the same single `in` and `out`;
   - wires that now share both ends merge into one edge (the existing merge by handle key does this);
   - a boundary pin stands for the outside block, not one of its ports: its id is `pin:in:<node>` or `pin:out:<node>` and its label is the block's label.
5. Change marks, risk dots, `see` and notes are the same at every level.

- [ ] **Step 1: Write the failing tests in `packages/core/test/viewDetail.test.ts`**

```ts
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
```

Further tests, one `it` each:

- `auth-gate at Story keeps the decision's branch names`: the decision node of `auth-gate` has outputs labelled exactly as its declared outputs.
- `the landing page at Story has 12 blocks or fewer per view` (spec criterion 4): for `[]` and for `[g.id]` of every group of `landing` that has children, `buildView(landing, path, 'after', { detail: 'story' })` has at most 12 nodes of type `block` or `box`, and no port label on a node that is not a decision.
- `a boundary pin at Story stands for the outside block`: `buildView(authGate, [<a group with wires to outside>], 'after', { detail: 'story' })` has pins whose ids match `/^pin:(in|out):[^.]+$/`.
- `an any port shows no type at Full`: a `full` doc with `a.x: 'any'` wired to `b.y: 'string'` has `type: undefined` on port `x` and `compat: 'none'` on the edge.
- `a removed bare wire is a ghost in After`: `storyDoc()` in `mode: 'design'` with `change: 'removed'` on `w4`; the edge for `w4` has `ghost: true`.

In `packages/viewer/test/layout.test.ts`, add to the loop over examples: `layoutView(buildView(doc, [], 'after', { detail: 'story' }))` has no overlapping boxes (reuse the file's existing overlap helper).

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run packages/core/test/viewDetail.test.ts`
Expected: FAIL, `detail` is not a property of the view.

- [ ] **Step 3: Implement the five rules in `buildView`**

Keep it in `viewModel/index.ts`. The decision of which port an end uses belongs in one small function (`handleOf(node, port, side)`) that `locate`, `boxPort`, `pinFor` and the port lists all call, so Story has one place that says "no ports except a decision's outputs".

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck`
Expected: PASS, including every existing `viewModel.test.ts` and `layout.test.ts` test unchanged.

- [ ] **Step 5: Commit**

```bash
git add packages/core packages/viewer/test/layout.test.ts
git commit -m "feat(core): buildView shows a diagram at story, flow or full detail"
```

---

### Task 4: `new --detail`, and the level in the report

**Files:**
- Modify: `packages/cli/src/starter.ts`, `packages/cli/src/main.ts`, `packages/cli/src/report.ts`
- Test: `packages/cli/test/new.test.ts`, `packages/cli/test/report.test.ts`, `tests/e2e/open.spec.ts`

**Interfaces:**
- Consumes: `Detail`, `DETAILS`, `detailOf` (Task 1); the validation rules (Task 2).
- Produces:
  - `starterDoc(shape: 'understand' | 'overview', id = 'subject', detail: Detail = 'full'): LogicDoc`. `'overview'` is always `story`, whatever `detail` says.
  - `FileReport.detail?: Detail`, set when the file parsed.
  - CLI: `new <file> [--detail story|flow|full] [--overview]`.

**Starters.** Every text still starts with `TODO`. Every starter has `"version": "0.2"` and an explicit `subject.detail`.

| Starter | Content |
|---|---|
| `understand`, `story` | `start` (trigger), `step` (function with `code: { file: 'TODO: path of the file this step lives in' }`), `done` (result). No ports. Wires `start` → `step` → `done`, block to block. |
| `understand`, `flow` | Today's starter, with every port typed `any`. |
| `understand`, `full` | Today's starter. |
| `overview` | `start`, two unexplored groups `system-a` and `system-b` with `ref: 'TODO: its folder, for example apps/api/'` and no ports, `done`. Block-to-block wires. |

- [ ] **Step 1: Write the failing tests**

In `packages/cli/test/new.test.ts`:

```ts
for (const detail of ['story', 'flow', 'full'] as const) {
  it(`understand at ${detail}: valid, wired, and it says its level`, () => {
    const doc = starterDoc('understand', 'checkout', detail);
    expect(doc.version).toBe('0.2');
    expect(doc.subject.detail).toBe(detail);
    const result = validate(doc);
    expect(result.valid).toBe(true);
    expect(result.issues.map((i) => i.code)).not.toContain('unwired-block');
  });
}

it('the story starter has no ports and block-to-block wires', () => {
  const doc = starterDoc('understand', 's', 'story');
  expect(doc.nodes.every((n) => !n.inputs && !n.outputs)).toBe(true);
  expect(doc.wires.map((w) => [w.from, w.to])).toEqual([['start', 'step'], ['step', 'done']]);
  expect(validate(doc).issues.map((i) => i.code)).not.toContain('missing-code');
});

it('overview is a story starter: unexplored groups with a ref and no ports', () => {
  const doc = starterDoc('overview');
  expect(doc.subject.detail).toBe('story');
  const groups = doc.nodes.filter((n) => n.kind === 'group');
  expect(groups.map((g) => g.id)).toEqual(['system-a', 'system-b']);
  for (const g of groups) {
    expect(g.explored).toBe(false);
    expect(g.inputs ?? g.outputs).toBeUndefined();
    expect(g.ref).toMatch(/^TODO/);
  }
});

it('new --detail writes that level; a wrong value is a usage error', async () => {
  const file = join(tmp(), 'a.logic.json');
  expect((await cli('new', file, '--detail', 'story')).code).toBe(0);
  expect(JSON.parse(readFileSync(file, 'utf8')).subject.detail).toBe('story');
  const bad = await cli('new', join(tmp(), 'b.logic.json'), '--detail', 'deep');
  expect(bad.code).toBe(2);
  expect(bad.err).toContain('--detail must be story, flow or full');
  const clash = await cli('new', join(tmp(), 'c.logic.json'), '--overview', '--detail', 'full');
  expect(clash.code).toBe(2);
  expect(clash.err).toContain('--overview is always story detail');
});
```

Replace the existing test `overview has two unexplored groups with ports` with the overview test above. In `packages/cli/test/report.test.ts` add:

```ts
it('names the level next to the file', () => {
  expect(formatReport({ file: 'a.logic.json', valid: true, issues: [], detail: 'story' })).toEqual(['ok   a.logic.json (story): no issues']);
});
```

The existing expectation `'ok   a.logic.json: no issues'` (a report with no `detail`) stays as it is.

In `tests/e2e/open.spec.ts`, extend the `new + open shows the … starter` loop so it also runs `new --detail story` and `new --detail flow`, with the same assertions (rendered, no error banner).

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run packages/cli/test`
Expected: FAIL, `starterDoc` ignores its third argument.

- [ ] **Step 3: Implement**

- `starter.ts`: the four starters.
- `main.ts`: `new` takes `valued: ['detail']`, with the two usage errors (exit code 2). `validateFile` sets `detail` from the parsed doc. `USAGE` shows `new <file.logic.json> [--detail story|flow|full] [--overview]`.
- `report.ts`: the first line is `` `${status} ${name} (${detail}): ${summary}` `` when `detail` is set. `--json` output carries `detail`.

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck && npm run build && npm run test:e2e && git restore dist && git clean -fdq dist`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli tests/e2e/open.spec.ts
git commit -m "feat(cli): new --detail writes a starter per level; validate names the level"
```

---

### Task 5: The dial in the viewer

**Files:**
- Create: `packages/viewer/src/components/DetailDial.tsx`, `packages/viewer/test/hash.test.ts`
- Modify: `packages/viewer/src/state/hash.ts`, `packages/viewer/src/App.tsx`, `packages/viewer/src/components/SidePanel.tsx`, `packages/viewer/src/components/Tooltip.tsx`, `packages/viewer/src/styles.css`
- Test: `packages/viewer/test/hash.test.ts`, `tests/e2e/open.spec.ts`

**Interfaces:**
- Consumes: `Detail`, `DETAILS`, `detailOf`, `clampDetail`, `raiseRequest` (Task 1); `BuildOptions.detail`, `ViewModel.detail` (Task 3).
- Produces:
  - `Location.detail?: Detail` in `hash.ts`; `readHash` reads `detail=story|flow|full` (anything else is `undefined`); `writeHash(path, mode, file?, detail?)` writes `detail` only when it is set.
  - `DetailDial(props: { fileDetail: Detail; value: Detail; filePath: string; onChange: (d: Detail) => void })`.
  - `SidePanel` and `EdgeTooltip` take a `detail: Detail` prop.

**Behavior** (spec §4.7):

- The dial sits in the top bar before Before/After: a `role="group"` with `aria-label="Detail"` and three buttons `Story`, `Flow`, `Full`. The shown level has class `lb-on` and `aria-pressed="true"`. Reuse the `lb-segmented` styles.
- The shown level is `clampDetail(loc.detail, detailOf(doc))`. Both `buildView` calls in `App.tsx` receive it (the view memo and the `layoutReadable` callback).
- Clicking a level at or below the file's sets `loc.detail`, closes the side panel and clears the selection and highlights.
- Clicking a level above the file's changes nothing on the canvas. It opens a popover (`role="dialog"`, `aria-label="Ask for more detail"`) anchored under the dial with:
  - the sentence `This diagram was written at <Story|Flow> detail. Ask the agent to add more:`
  - `<code class="lb-request">` holding `raiseRequest(filePath, level)`, where `filePath` is the same `state.path` the unexplored-group panel uses;
  - a `Copy for agent` button that copies it and reads `Copied` for 1.6 s, as the unexplored-group panel does.
  It closes on Esc, on a click outside, and on a second click on the same button.
- Opening another diagram clears `loc.detail`.
- **Arranging by hand:** saved positions are applied (`applySaved`) and written (`saveLayout`) only when the shown level equals the file's level. Below it, dragging works and nothing is written. The **Auto layout** button is shown only at the file's level.
- **Side panel**, by shown level:

  | Section | Story | Flow | Full |
  |---|---|---|---|
  | Kind, name, What it does, link to another diagram, Code, What changes, Instances, Risks, Note, Remove | yes | yes | yes |
  | How it works, trigger Context | no | yes | yes |
  | Port names (`Inputs`, `Outputs`, names only) and a state's `store` | no | yes | in the Data box |
  | Data box | no | no | yes |
  | Unexplored group: `Inputs` and `Outputs` | no | names only | with types (today's) |
  | Wire: `Carries` | no | no | yes |

- **Wire tooltip** below Full: no type name and no shape line, no compatibility line. It keeps the read/write line, the removed line and `from → to`.

- [ ] **Step 1: Write the failing unit test `packages/viewer/test/hash.test.ts`**

```ts
import { expect, test } from 'vitest';
import { readHash } from '../src/state/hash.ts';

test('reads the detail from the address, and ignores a wrong one', () => {
  expect(readHash('#/g?detail=story').detail).toBe('story');
  expect(readHash('#/g?mode=before&detail=flow')).toMatchObject({ mode: 'before', detail: 'flow', path: ['g'] });
  expect(readHash('#/g?detail=deep').detail).toBeUndefined();
  expect(readHash('#/g').detail).toBeUndefined();
});
```

- [ ] **Step 2: Write the failing end-to-end tests in `tests/e2e/open.spec.ts`**

Use the file's helpers (`open`, `rendered`, `settle`, `trackErrors`). `STORY` is `JSON.stringify` of the same document as `storyDoc()` in `packages/core/test/helpers.ts`, inlined in the spec file. `dial(page)` is `page.getByRole('group', { name: 'Detail' })`.

1. `the Detail dial lowers what is on screen` (on `auth-gate.logic.json`):
   - `Full` has `aria-pressed="true"`; `.lb-frame` count is greater than 0.
   - Click `Story`: the URL matches `/detail=story/`; `.lb-frame` count is 0; every visible `.lb-port-label` text is a branch name of the example's decision.
   - Reload: `Story` is still pressed.
   - Click `Full`: `.lb-frame` count is greater than 0 again. No console errors.
2. `a level above the file's asks the agent` (on `STORY`, with clipboard permissions granted as in the existing copy tests):
   - `Story` is pressed. Click `Flow`: a dialog named `Ask for more detail` shows `written at Story detail`, and `.lb-request` has the text `Raise ` + the file path + ` to flow detail`.
   - Click `Copy for agent`: the clipboard holds that same text.
   - `Story` is still pressed and the block count did not change. Esc closes the dialog.
3. `a stale address cannot show more than the file has` (Review Focus 3): open `STORY` at `url + '#/?detail=full'`. `Story` is pressed, blocks are rendered, no error banner, no console errors.
4. `lowering the dial closes the panel of a block that leaves the screen` (Review Focus 4): on `auth-gate.logic.json`, click `Read session cookie` (a child of an inline group), the side panel opens; click `Story`; `.lb-panel-open` count is 0; no console errors.
5. `the dial follows the file when it is raised` (Review Focus 5): open `STORY`; rewrite the file with `"detail": "flow"` and a `logic` array on `check` and `save`; `Flow` becomes pressed without a reload.
6. `an arrangement is saved only at the file's level`: on `auth-gate.logic.json` at `Story`, drag a block as the existing drag test does, wait 600 ms, and `subject.layout.json` does not exist next to the file; no `Auto layout` button. At `Full`, the same drag creates the file.
7. `Story and Flow hide the types`: on `other-free-text.logic.json`, click a function block at `Flow`: the panel shows `How it works` and no `.lb-data`; at `Story` it shows neither. Hover a wire at `Flow`: `.lb-tooltip` has no `.lb-tooltip-title`.

- [ ] **Step 3: Run to verify they fail**

Run: `npx vitest run packages/viewer/test/hash.test.ts`
Expected: FAIL, `detail` is undefined for `#/g?detail=story`.

- [ ] **Step 4: Implement**

`hash.ts`, then `DetailDial.tsx`, then the wiring in `App.tsx`, then the gating in `SidePanel.tsx` and `Tooltip.tsx`, then the popover styles in `styles.css` (tokens only).

- [ ] **Step 5: Run the tests**

Run: `npm test && npm run typecheck && npm run build && npm run test:e2e && git restore dist && git clean -fdq dist`
Expected: PASS, including every existing end-to-end test unchanged.

- [ ] **Step 6: Commit**

```bash
git add packages/viewer tests/e2e/open.spec.ts
git commit -m "feat(viewer): a Detail dial that lowers the view or asks the agent for more"
```

---

### Task 6: The skill picks a level

**Files:**
- Create: `skills/agentic-fbd/references/workflow-story.md`, `skills/agentic-fbd/references/story.md`, `skills/agentic-fbd/examples/newsletter-signup.logic.json`
- Modify: `skills/agentic-fbd/SKILL.md`, `references/workflow-overview.md`, `references/workflow-understand.md`, `references/workflow-design.md`, `references/format.md`, `references/checklist.md`, `tests/skill.test.ts`

**Interfaces:**
- Consumes: the format and the validator (Tasks 1, 2), `new --detail` (Task 4).
- Produces: the skill files that Task 7's docs describe.

**Content decisions:**

- **`SKILL.md` description** (frontmatter, exact text):

  > Explains or designs software logic as a function block diagram (blocks and wires, in layers) shown in a live local viewer, at three levels of detail: a quick story of a simple feature, the flow with its decisions and state, or the full typed data. Use it without asking when the user explicitly asks to explain, map, diagram or visualize how something works, for a high-level overview of a repo, to design a feature or change as a logic diagram, or to express their own idea as a diagram; also when they ask to explain a block of an existing logic diagram, to raise a diagram's detail, or paste a request copied from the viewer. For a feature or change with non-trivial logic that the user did not ask to diagram, offer this skill in one line and wait for a yes. Do not offer it for simple tasks, and never start it on your own.

- **`SKILL.md` step 2** becomes two short tables: pick the level, then pick the file to read.

  | The request | Level |
  |---|---|
  | explain or understand something; an overview of a repo; "quick", "simple" | `story` |
  | "in detail", "step by step", "how exactly"; decisions or state matter; a design | `flow` |
  | types or data shapes; a design that changes data shapes; "full" | `full` |
  | a file that already exists | its own level, unless asked to raise it |

  When unsure, the lower level.

  | The request | Read this now |
  |---|---|
  | an overview of a repo | `references/workflow-overview.md` |
  | understand something at `story` level; explain a block of a `story` diagram | `references/workflow-story.md` |
  | understand at `flow` or `full`; explain a block of such a diagram; `Raise <file> to <level> detail` | `references/workflow-understand.md` |
  | a design; the user's own idea as a diagram | `references/workflow-design.md` |
  | edits made in the viewer; folding a diagram back after implementation | `references/workflow-edits.md` |

  Hard rule 2 becomes: start a new diagram with `$CLI new logic/<id>.logic.json --detail <level>`.
  If `SKILL.md` goes over 4096 bytes, shorten the wording of steps 1 and 3, not the two tables.

- **`references/story.md`** (at most 2,100 bytes): everything needed to write a `story` file without `format.md`. The top-level shape with `"detail": "story"`; the kinds; `label`, `desc`, and `code` or `ref` on functions, groups and externals; block-to-block wires; a decision's `outputs` typed `any` and wired as `decision.branch`; unexplored groups without ports; no `types`, no `logic`, no `store`; 3 to 8 blocks, 12 at most; and a six-line checklist to answer before `validate`.
- **`references/workflow-story.md`** (at most 2,600 bytes), first line `Read first: references/story.md, examples/newsletter-signup.logic.json`. Steps, each with a "Done when": fix the subject and boundary; check `logic/` for an existing file; read only that code in one pass; `$CLI new logic/<id>.logic.json --detail story`; write 3 to 8 blocks in story order; `$CLI validate` with no issue left; open once in the background; tell the user in two or three lines what it shows, that it is at `story` detail, and the message that goes deeper (`Raise logic/<id>.logic.json to flow detail`). A final step, **Deeper**, explores one unexplored group at the same level when asked.
- **`references/workflow-overview.md`** (at most 2,900 bytes): `Read first: references/story.md, examples/newsletter-signup.logic.json`. Step 3 no longer declares ports: groups have `explored: false`, `label`, `desc` and `ref`; wires are block to block (`{ "id": "w1", "from": "start", "to": "system-a" }`).
- **`references/workflow-understand.md`**: step 4 uses `--detail flow` or `--detail full`. The "Done when" of steps 5 and 6 say what each level needs (at `flow`: ports where the name matters, typed `any` unless the type is obvious; no `types` required). A new section **Raise the detail**: set `subject.detail` to the level asked, run `validate`, do every `fix:` line, validate again until clean, then say what was added. The last step tells the user the level and the message for the next one.
- **`references/workflow-design.md`**: step 2 sets the level (`flow`, or `full` when the change alters data shapes); step 7 (type risks) applies at `full`. Keep the change under 300 bytes.
- **`references/format.md`**: a section **Detail levels** of at most 900 bytes: the `subject.detail` field, what `flow` relaxes (block-to-block wires, `any`), and that `story` files are described in `story.md`. The top-level example shows `"version": "0.2"`. The Design path has about 1,300 bytes of headroom under its 30,000-byte budget; stay inside it.
- **`references/checklist.md`**: one line saying the checklist is for `flow` and `full`, and that `story` has its own in `story.md`.
- **`examples/newsletter-signup.logic.json`** (at most 2,800 bytes): a newsletter sign-up form on a landing page, written from scratch. `"version": "0.2"`, `mode: "understand"`, `detail: "story"`. 6 to 8 blocks: one trigger, one decision with `yes` and `no` outputs typed `any`, two or three functions with `code`, one external or one unexplored group with `ref`, two results. `validate` reports no issue at all.

- [ ] **Step 1: Update `tests/skill.test.ts` (failing)**

```ts
const WORKFLOWS = ['overview', 'story', 'understand', 'design', 'edits'];
const STORY_PATHS = ['references/workflow-story.md', 'references/workflow-overview.md'];

it('SKILL.md names all five workflow files and the three levels', () => {
  const s = text('SKILL.md');
  for (const w of WORKFLOWS) expect(s).toContain(`references/workflow-${w}.md`);
  for (const level of ['`story`', '`flow`', '`full`']) expect(s).toContain(level);
  expect(s).toContain('--detail');
  expect(s).not.toContain('Never use it for simple tasks');
});

it('there are exactly five workflow files plus the checklist and the story reference', () => {
  expect(workflows.sort()).toEqual(WORKFLOWS.map((w) => `references/workflow-${w}.md`).sort());
  expect(existsSync(join(refs, 'checklist.md'))).toBe(true);
  expect(existsSync(join(refs, 'story.md'))).toBe(true);
});

it('the story paths never load the full format reference', () => {
  for (const w of STORY_PATHS) expect(text(w).split('\n')[0]).not.toContain('format.md');
});

it('the story example has no issue at all', () => {
  const doc = JSON.parse(text('examples/newsletter-signup.logic.json'));
  expect(doc.subject.detail).toBe('story');
  expect(doc.nodes.length).toBeLessThanOrEqual(8);
  expect(validate(doc).issues).toEqual([]);
});
```

Keep the existing tests (under 4096 bytes, the clone fallback, paths exist, `Read first` line). In the per-workflow budget test, the limit is `12000` for the files in `STORY_PATHS` and `30000` for the others. Add `references/story.md` to the list of files whose named paths must exist. Import `validate` from `../packages/core/src/index.ts`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/skill.test.ts`
Expected: FAIL, `workflow-story.md` does not exist.

- [ ] **Step 3: Write the skill files**

Follow the content decisions above. Keep the plain, imperative style of the existing workflow files: numbered steps, one "Done when" per step. Run `node dist/cli.mjs validate skills/agentic-fbd/examples/newsletter-signup.logic.json` after `npm run build` and expect `ok … (story): no issues`.

- [ ] **Step 4: Run the tests**

Run: `npm test`
Expected: PASS. The example is also picked up by `packages/core/test/validate.test.ts` and `packages/viewer/test/layout.test.ts`.

- [ ] **Step 5: Commit**

```bash
git restore dist && git clean -fdq dist
git add skills/agentic-fbd tests/skill.test.ts
git commit -m "feat(skill): pick a detail level, with a short path for story diagrams"
```

---

### Task 7: Docs, screenshots, the bundle, and acceptance

**Files:**
- Modify: `docs/viewer.md`, `docs/skill.md`, `docs/blocks.md`, `docs/cli.md`, `docs/getting-started.md`, `README.md`
- Create: `tests/e2e/screenshots.spec.ts`
- Regenerate: `docs/images/viewer-understand.png`, `docs/images/viewer-design.png`, `dist/`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the docs**

Plain sentences, in the style of the existing pages.

- `docs/blocks.md`: a section **Detail levels** with the table of spec §4.1, block-to-block wires, and `any` in the type table.
- `docs/cli.md`: `new --detail`, the level in the `validate` summary line, and a full description of the five new issue codes (the one-liners from Task 2 become complete rows). Say which codes apply at which level.
- `docs/viewer.md`: a section **Detail** (the dial, the three views with the table of spec §4.7, the popover and **Copy for agent**), a row for the dial in the top-bar table, `detail=` in the address paragraph, and a sentence in the hand-arrangement section saying positions are saved only at the file's own level.
- `docs/skill.md`: how the skill picks a level (the table of spec §4.6), the five workflow files, the `story` context budget, and raising a diagram.
- `docs/getting-started.md` and `README.md`: one short paragraph each on the three levels, with the `Raise … to flow detail` message.

- [ ] **Step 2: Add a screenshot script and remake the two images**

`tests/e2e/screenshots.spec.ts`: skipped unless `process.env.SHOTS === '1'`. Viewport 1400 × 820. Look at the two existing images first and reproduce the same scenes:

- `viewer-understand.png`: `auth-gate.logic.json`, the **Authorization** unexplored group selected.
- `viewer-design.png`: `other-free-text.logic.json`, the scene of the current image.

Run: `npm run build && SHOTS=1 npx playwright test tests/e2e/screenshots.spec.ts`
Expected: both PNG files are rewritten and show the **Detail** dial in the top bar.

- [ ] **Step 3: Build the bundle and run everything**

Run: `npm run build && npm test && npm run typecheck && npm run test:e2e`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add docs README.md tests/e2e/screenshots.spec.ts dist
git commit -m "docs: detail levels in the format, CLI, viewer and skill; rebuild dist"
npm run check:dist
```

Expected: `check:dist` exits 0.

- [ ] **Step 5: Acceptance, run by the orchestrator** (spec §7, criteria 1 to 4)

1. Dispatch a fresh subagent that has only the skill folder and this repo, with the request `Explain how the language switch of the landing page works` (the code is in `site/src/i18n/` and `site/src/sections/LanguageSwitch.tsx`). Check: it reads `workflow-story.md`; the files it loads from the skill total 12,000 bytes or fewer; the diagram has 8 blocks or fewer, with `code` or `ref` on every function, group and external; `validate` has no error within two rounds. Delete the generated file afterwards unless Gabriel wants to keep it.
2. Send the same subagent `Raise logic/<id>.logic.json to flow detail`. Check: the same file validates at `flow`, and it was edited, not recreated.
3. `node dist/cli.mjs validate logic/*.logic.json skills/agentic-fbd/examples/*.logic.json site/demo/*.logic.json` exits 0, and each line names its level.
4. Open `logic/landing-page.logic.json`, set the dial to **Story**, and check each view shows 12 blocks or fewer with no port names apart from decision branches. Open `logic/phase-2d-2e.logic.json` at **Full** and check its saved arrangement is honored.

Report each check to Gabriel with its result.
