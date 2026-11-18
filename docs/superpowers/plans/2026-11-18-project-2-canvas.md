# The Canvas (Project 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One React Flow canvas per diagram that holds every view as a frame, navigated by moving the camera, with a Pages + Layers left bar, two zoom stages and layout file `0.2`.

**Architecture:** `@agentic-fbd/core` gains a *page*: the list of views of a file (top level, closed groups, one per reusable block) computed from `buildView`, plus layout file `0.2` with `frames`. The viewer lays each view out with today's engine (cached per view), places the frames as a tidy tree, and renders all of them in one React Flow instance with globally unique node ids. Navigation becomes camera moves (`fitView`, pan-if-needed); the Layers tree and the canvas frames come from the same page, so they cannot disagree.

**Tech Stack:** TypeScript, React 18, `@xyflow/react` 12, `elkjs`, Vitest, Playwright. npm workspaces (`packages/core`, `packages/cli`, `packages/viewer`).

**Spec:** `docs/superpowers/specs/2026-11-13-detail-levels-and-canvas-design.md`, Part B (§5), §6, §7 criteria 3 and 5–8, §8, §9. Project 1 (Part A, detail levels) is already on branch `feat/detail-levels`; this plan runs on `feat/canvas`, created from it.

**Execution:** each task goes to a native Claude Code `Agent` subagent (`subagent_type: "general-purpose"`). Gabriel picks the model and the effort for each task; the session model orchestrates (hands out one task at a time, reviews the diff, runs the tests itself). No superpowers execution skill.

## Global Constraints

- Everything built is in English: code, comments, UI text, docs, commit messages.
- The repo is public: no client or company names or code; examples are generic.
- Never `git push`. Commit on `feat/canvas` only.
- No version numbers change (no `package.json` version edits, no tags). Releases are cut separately.
- Theme rules hold: colors only through tokens in `packages/theme`, no color literals in viewer code or CSS, no blurred shadows (`packages/viewer/test/theme.test.ts`).
- The viewer never says "Claude" (e2e `the viewer never says Claude`).
- §5.9 does not change: the layout engine inside a view (`layoutReadable`, `applySaved`, `fitFrames`, `snapToWires`), the side panel's contents, the Data box, edits with draft/save/discard, risks, Before/After, live reload, demo mode used by the website.
- Hand arrangements (block positions and frame places) are applied and saved only with the dial on the file's own level (`detail === detailOf(doc)`).
- No existing test may be weakened. A test that encodes the old navigation (one level at a time, the Structure tree, the breadcrumb address) may be rewritten to the new behavior only where this plan names it; any other test that seems to need a change: stop and report.
- `dist/` is committed and must match the build: `npm run build && npm run check:dist` exits 0 at the end of every task that touches `packages/` (Task 8 at the latest is mandatory; earlier tasks may leave it to Task 8 only if they say so in their report).
- Commands: `npm test` (Vitest, all workspaces), `npm run typecheck`, `npm run build`, `npm run test:e2e` (Playwright; needs `npm run build` first). The site test `tests/e2e/site.spec.ts:120` ("the video holds on the intro…") is a known flake; rerun it alone before treating it as a failure.

## Decisions this plan makes (spec §9, left to the builder)

| Question | Decision |
|---|---|
| View keys | Top level `""`. A group view: its path joined with `/` (today's `levelKey`, so `0.1` entries match). A reusable block's view: `type:<TypeName>`. A group view inside a type body: `type:<TypeName>/<groupId>`. |
| Canvas ids | A node of view `k`: `k ? `${k}/${id}` : id` (node ids cannot contain `/`, so this never collides). Edges the same with the edge id. A view's frame: `/${k}` (`"/"` for the top level). Ids saved in the layout file stay the plain view node ids. |
| Address | `#/` (or empty) = the whole page. `#/.` = the top-level view. `#/a/b` = the view at path `a/b`, as today. `?mode=`, `?file=`, `?detail=` unchanged. The hash names the current view, or nothing while the page is fitted. |
| Zoom | `READ_MIN_ZOOM = 0.55` (fitting a view never goes below it; today's value). Map stage below `0.35`, back to Read above `0.42` (hysteresis). React Flow `minZoom = 0.02`, `maxZoom = 2.5`. Animations 180 ms (fits) and 250 ms (pans). |
| Frame placement | Left-aligned tidy tree: a view at the left edge of its subtree, children in a row below it, `FRAME_GAP_X = 80`, `FRAME_GAP_Y = 120` (room for the frame name). Type views in one row below everything, each with its own subtree under it. Hand-placed frames keep their place; automatic ones are placed in order and pushed down in 24 px steps until they overlap nothing already placed. |
| Inside a frame | Each view is laid out alone exactly as today, then shifted so its content starts at `VIEW_PADDING = { top: 24, left: 24, right: 24, bottom: 24 }`; the top-level view adds `TOP_HEADER_HEIGHT = 64` for intent and scope. Saved positions of a view's top-level nodes are relative to its frame. |
| Layout cache | Per view, keyed by `${viewKey}|${JSON.stringify(view)}`; a reload, a mode switch back, or a dial switch back relays only views whose model changed. At most 64 entries. |
| Current view | The frame under the center of the screen (the smallest one if frames nest; the nearest one if none is under it), unless the last camera action fitted a specific view or the page and the user has not panned or zoomed since. |
| Screenshots | `docs/images/viewer-understand.png` and `docs/images/viewer-design.png` are remade with `tests/e2e/screenshots.spec.ts`; one new `docs/images/viewer-map.png` shows the whole page in the Map stage. |

## Review Focus

1. **Live reload while the reader is somewhere on the page.** The agent rewrites the file (a block added, a group grows into a view, a view disappears). Expected: frames and Layers update, the camera does not move, and if the current view vanished the viewport stays where it was. Test: Task 5, `live reload keeps the camera where it was`.
2. **Dial or Before/After changes the set of views.** Expected: Layers and frames are rebuilt together; the camera fits the same view if it still exists, else fits the page; no panel stays open on a block that left the screen. Test: Task 5, `changing the dial keeps the view when it still exists`.
3. **Old or odd addresses.** `#/vaccines` when `vaccines` is drawn inline at this level, a path to a group that was removed, an instance path that is not the type's first instance, `#/` from a bookmark made before this change. Expected: the camera shows the view that holds the target (fitting the inline frame when it is one), or the page; no error, no blank canvas. Tests: Task 4 `hash.test.ts` additions and `viewForPath` tests in Task 1.
4. **Recursive or heavily reused block types.** A type whose body contains an instance of itself, or a type used by ten instances. Expected: exactly one view per type, the page builds in finite time. Test: Task 1, `one view per type, also when a type uses itself`.
5. **Frames that end up overlapping.** A frame dropped onto another; a hand-placed frame next to a view that grew after the agent added blocks. Expected: no two frames overlap after a drop or a reload; the hand-placed frame keeps its place and the automatic ones move. Tests: Task 3, `placeFrames keeps a saved frame and flows the others around it`; Task 4, `a frame dropped on another moves clear of it`.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `packages/core/src/viewModel/page.ts` (new) | The views of a file: `buildPage`, `viewKeyOf`, `viewForPath`, `findOnPage`, `refKey` | 1 |
| `packages/core/src/layoutFile.ts` | Layout file `0.2` (`frames`), parse/format, `0.1` read | 2 |
| `packages/core/src/layoutKeys.ts` (new) | `normalizeLayout`: `0.1` keys to view keys, drop keys that are no longer views | 2 |
| `packages/cli/src/api.ts` | Delete the layout file only when `levels` and `frames` are both empty | 2 |
| `packages/viewer/src/layout/page.ts` (new) | `placeFrames`, `ViewLayoutCache`, `layoutPage`, `toPageFlow`, `canvasId`, `frameId` | 3 |
| `packages/viewer/src/state/layers.ts` (new) | `buildLayers`: the Layers tree from a page | 3 |
| `packages/viewer/src/state/camera.ts` (new) | Fit options, `frameUnder`, `panToShow` | 4 |
| `packages/viewer/src/components/ViewFrame.tsx` (new) | The `view` node (frame with its name, top-level header) and the `opens` edge | 4 |
| `packages/viewer/src/App.tsx` | One canvas: page flow, drags and saves per view, camera actions, keyboard | 4, 5 |
| `packages/viewer/src/state/hash.ts` | Whole page vs top-level view in the address | 4 |
| `packages/viewer/src/state/lookup.ts` | `riskTarget` returns ref keys; `buildTree`/`locateNode`/`locateRef` removed (Task 7) | 5, 7 |
| `packages/viewer/src/components/SidePanel.tsx` | Boundary pin panel: "Show the other end" link | 5 |
| `packages/viewer/src/state/zoomStage.ts` (new) | `nextStage` (hysteresis) and `useZoomStage` | 6 |
| `packages/viewer/src/components/LeftBar.tsx` (new, replaces `NavPanel.tsx`) | Header, Pages, Layers | 7 |
| `packages/viewer/src/components/HelpButton.tsx` (new) | The `?` popover: legend (moved from NavPanel) and keyboard shortcuts | 7 |
| `packages/viewer/src/styles.css` | Frames, names, opens-lines, Map stage, left bar, help popover | 4, 6, 7 |
| `docs/*`, `README.md`, `docs/images/*`, `dist/` | Docs, screenshots, build | 8 |

---

### Task 1: The page of views (core)

**Files:**
- Create: `packages/core/src/viewModel/page.ts`
- Modify: `packages/core/src/index.ts` (export the new names)
- Test: `packages/core/test/page.test.ts`

**Interfaces:**
- Consumes: `buildView(doc, path, mode, { detail })`, `resolvePath`, `ViewModel` (`path`, `scope`, `rootGroup`, `nodes`), `ViewNode` (`type`, `kind`, `enterable`, `unexplored`, `ref`) from `packages/core/src/viewModel/index.ts`.
- Produces:
  ```ts
  export type PageViewKind = 'top' | 'group' | 'type';
  export interface PageView {
    key: string;              // see "View keys" above
    kind: PageViewKind;
    label: string;            // top: subject.title; group: the group's label; type: blockType.label
    path: ViewPath;           // the path buildView was called with
    parent: string | null;    // view whose closed box opens this one; null for 'top' and 'type'
    opener: string | null;    // view node id of that closed box in `parent`; null for 'top' and 'type'
    back: string | null;      // where Esc / ↑ Parent go by default: `parent`, or for a 'type' view the view holding its first instance; null for 'top'
    typeName?: string;        // 'type' views and views inside a type body
    view: ViewModel;
  }
  export interface Page { mode: ViewMode; detail: Detail; views: PageView[] }
  export function buildPage(doc: LogicDoc, mode?: ViewMode, options?: { detail?: Detail }): Page;
  export function viewKeyOf(doc: LogicDoc, path: ViewPath, mode?: ViewMode): string;
  export function viewForPath(page: Page, doc: LogicDoc, path: ViewPath): { view: string; inline?: string };
  export function findOnPage(page: Page, doc: LogicDoc, scope: string, id: string): { view: string; node: string } | undefined;
  export function refKey(scope: string, id: string): string; // scope ? `${scope}/${id}` : id — the form risk refs use
  ```

Rules `buildPage` follows (spec §5.1):
- Start from the top level (`buildView(doc, [], mode, { detail })`). For every view, in the order of `view.nodes`: a node with `type === 'box' && enterable && !unexplored` opens a child group view at `[...base, node.id]`; a node with `kind === 'instance' && enterable` whose type has no view yet queues a type view at `[...base, node.id]`, where `base = view.rootGroup !== undefined ? view.path.slice(0, -1) : view.path` (the same rule as `enter` in `App.tsx` today).
- `views` order: the top level, then its group views depth-first in box order; then each type view in the order its first instance was met, each followed by its own group views depth-first.
- A type is given one view however many instances use it, including an instance of the type inside its own body.
- A group drawn inline (a `frame` node) is never a view.

`viewKeyOf` returns the key a path would have as a view (after `resolvePath`): `""` for `[]`; `type:<T>` when the resolved path ends in an instance of `T`; `type:<T>/<g>` when it ends in group `g` inside the body of `T`; otherwise the path joined with `/`. It does not check that the key is a view on any page.

`viewForPath` returns the page view that shows `path`: the view with key `viewKeyOf(...)` when there is one; else, when the path ends in a group drawn inline, `{ view: <the view holding that frame>, inline: <the frame's view node id> }`; else `{ view: '' }`.

`findOnPage` returns the view and view node that show node `id` of `scope`: the view whose `view.scope === scope` has a node with `ref.id === id`; failing that, the same search for its nearest ancestor group that is drawn (a closed box). Undefined when nothing shows it.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/core/test/page.test.ts — load diagrams with readFileSync from the repo root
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
  // for every diagram in logic/, skills/agentic-fbd/examples/, site/demo/ × every detail ≤ the file's × after (+ before for design):
  //   keys are unique; each view with a parent has `opener` = a node of type 'box' in the parent view;
  //   each enterable, explored box of each view is the opener of exactly one view;
  //   each enterable instance's type has exactly one 'type' view.
});
test('a group drawn inline is a layer, not a view', () => {
  const page = buildPage(otherFreeText, 'after', { detail: 'full' });
  expect(page.views.map((v) => v.key)).not.toContain('vaccines');
  expect(viewForPath(page, otherFreeText, ['vaccines'])).toEqual({ view: '', inline: 'vaccines' });
});
test('one view per type, also when a type uses itself', () => {
  // inline fixture: blockType "Node" whose body holds an instance of "Node"; two root instances of "Node"
  expect(buildPage(recursive).views.filter((v) => v.kind === 'type').map((v) => v.key)).toEqual(['type:Node']);
});
test('viewKeyOf names group, type and nested views', () => {
  expect(viewKeyOf(phase, ['g-edit'])).toBe('g-edit');
  expect(viewKeyOf(otherFreeText, [firstOtherOptionInstanceId])).toBe('type:OtherOption');
  expect(viewKeyOf(otherFreeText, [])).toBe('');
});
test('findOnPage finds every node that some view shows', () => {
  // for every diagram × detail × mode: every node of doc.nodes (not pins, not children of unexplored groups)
  // is found, and the returned node exists in that view's nodes.
});
test('refKey matches the form of risk refs', () => {
  expect(refKey('', 'save')).toBe('save');
  expect(refKey('OtherOption', 'save')).toBe('OtherOption/save');
});
```

Use the real instance id from `skills/agentic-fbd/examples/other-free-text.logic.json` for `firstOtherOptionInstanceId`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/core/test/page.test.ts`
Expected: FAIL, `buildPage` is not exported.

- [ ] **Step 3: Implement `page.ts` with the signatures above and export them from `packages/core/src/index.ts`**

The view counts in Step 1 were checked against today's `buildView`; if one differs, stop and report rather than changing the expectation.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run packages/core/test/page.test.ts && npm test && npm run typecheck`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/viewModel/page.ts packages/core/src/index.ts packages/core/test/page.test.ts
git commit -m "feat(core): the page of a diagram, one view per closed group and per block type"
```

---

### Task 2: Layout file 0.2

**Files:**
- Modify: `packages/core/src/layoutFile.ts`, `packages/cli/src/api.ts:240-250`
- Create: `packages/core/src/layoutKeys.ts`
- Modify: `packages/core/src/index.ts`
- Test: `packages/core/test/layoutFile.test.ts`, `packages/core/test/layoutKeys.test.ts` (new); the CLI API test file that covers `/api/layout` if one exists (`grep -rn "api/layout" packages/cli/test tests`)

**Interfaces:**
- Consumes: `buildPage`, `viewKeyOf`, `resolvePath` (Task 1), `detailOf`.
- Produces:
  ```ts
  export const LAYOUT_VERSION = '0.2';
  export interface LayoutFile {
    version: string;
    levels: Record<string, Record<string, SavedPosition>>; // keyed by view key; positions relative to the containing frame
    frames: Record<string, SavedPosition>;                 // keyed by view key; the frame's place on the page
  }
  export function parseLayout(value: unknown): LayoutFile | null; // reads 0.1 (no frames) and 0.2; always returns version '0.2'
  export function formatLayout(layout: LayoutFile): string;       // "frames" after "levels", keys sorted, one position per line
  export function normalizeLayout(layout: LayoutFile, doc: LogicDoc): LayoutFile; // in layoutKeys.ts
  ```

`normalizeLayout` (spec §5.8):
- The valid keys are the view keys of `buildPage(doc, mode, { detail: detailOf(doc) })` for `after`, and also `before` when the subject is a design.
- A `levels` key that is a valid key stays.
- Any other key is read as a `0.1` path (`key.split('/')`), resolved, and renamed to `viewKeyOf(...)` when that is a valid key. When several old keys map to the same new key, the one whose first instance comes first in the file wins (order: `doc.nodes`, then each `blockTypes` body in key order); a key already valid wins over renamed ones.
- Keys that end up not valid are dropped. `frames` keys that are not valid are dropped.

- [ ] **Step 1: Write the failing tests**

```ts
// layoutFile.test.ts — add:
test('reads a 0.1 file with no frames and writes 0.2', () => {
  const parsed = parseLayout({ version: '0.1', levels: { 'g-edit': { a: { x: 1, y: 2 } } } })!;
  expect(parsed).toEqual({ version: '0.2', levels: { 'g-edit': { a: { x: 1, y: 2 } } }, frames: {} });
  expect(formatLayout(parsed)).toContain('"version": "0.2"');
  expect(formatLayout(parsed)).toContain('"frames": {}');
});
test('round-trips frames', () => {
  const layout = { version: '0.2', levels: {}, frames: { '': { x: 0, y: 0 }, 'g-edit': { x: 10, y: 400 } } };
  expect(parseLayout(JSON.parse(formatLayout(layout)))).toEqual(layout);
});
test('rejects a frame with a bad coordinate', () => {
  expect(parseLayout({ version: '0.2', levels: {}, frames: { g: { x: 'a', y: 0 } } })).toBeNull();
});
// layoutKeys.test.ts:
test("keeps the repo's only layout file as it is", () => {
  const layout = parseLayout(JSON.parse(readFileSync('logic/phase-2d-2e.layout.json', 'utf8')))!;
  expect(normalizeLayout(layout, phase).levels['g-edit']).toEqual(layout.levels['g-edit']); // 19 positions
});
test('instance entries become one type entry; the first instance in the file wins', () => {
  // fixture: two root instances i1, i2 of type T (with body); levels { i1: {...A}, i2: {...B} } → levels { 'type:T': A }
});
test('an entry for a level that is no longer a view is dropped', () => {
  // other-free-text at its own level (full): levels { vaccines: {...} } → {} (vaccines is drawn inline)
});
test('a key that is a view only in Before is kept', () => {
  // design fixture where group g is a closed box only in Before → its entry stays
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/core/test/layoutFile.test.ts packages/core/test/layoutKeys.test.ts`
Expected: FAIL (`frames` missing, `normalizeLayout` not exported).

- [ ] **Step 3: Implement**

`parseLayout` treats a missing `frames` as `{}` and validates frame coordinates like level positions. In `api.ts`, the layout file is removed only when `levels` and `frames` are both empty. The viewer (Task 4) is the only caller of `normalizeLayout`; the server stays doc-agnostic. Existing tests in `layoutFile.test.ts` that assert `version: '0.1'` in output are changed to `'0.2'` (named here; nothing else in them changes).

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/layoutFile.ts packages/core/src/layoutKeys.ts packages/core/src/index.ts packages/cli/src/api.ts packages/core/test/layoutFile.test.ts packages/core/test/layoutKeys.test.ts
git commit -m "feat(core): layout file 0.2 saves frame places and reads 0.1"
```

---

### Task 3: Laying out the page, and the Layers tree (viewer, no UI)

**Files:**
- Create: `packages/viewer/src/layout/page.ts`, `packages/viewer/src/state/layers.ts`
- Modify: `packages/viewer/src/components/nodes.tsx` (types only: `LogicFlowNode.data.viewKey`, the `ViewFlowNode` type)
- Test: `packages/viewer/test/page.test.ts`, `packages/viewer/test/layers.test.ts`

**Interfaces:**
- Consumes: `Page`, `PageView`, `refKey` (Task 1); `LayoutFile` (Task 2); `layoutReadable`, `Layout`, `Box`, `Point` (`layout/elk.ts`); `applySaved`, `fitFrames` (`layout/arrange.ts`); `nodeSize` (`layout/sizes.ts`).
- Produces:
  ```ts
  // layout/page.ts
  export const FRAME_GAP_X = 80, FRAME_GAP_Y = 120, PLACE_STEP = 24, TOP_HEADER_HEIGHT = 64;
  export const VIEW_PADDING = { top: 24, left: 24, right: 24, bottom: 24 };
  export function canvasId(viewKey: string, id: string): string;  // viewKey ? `${viewKey}/${id}` : id
  export function frameId(viewKey: string): string;               // `/${viewKey}`
  export interface FrameBox { key: string; parent: string | null; kind: PageViewKind; width: number; height: number }
  export function placeFrames(frames: FrameBox[], saved: Record<string, SavedPosition>): Map<string, Point>;
  export interface LaidView { key: string; view: ViewModel; layout: Layout; width: number; height: number } // boxes relative to the view frame, padding included
  export class ViewLayoutCache { get(key: string, view: ViewModel, rebuild: (labelEdges: ReadonlySet<string>) => ViewModel): Promise<{ view: ViewModel; layout: Layout }> }
  export function layoutPage(page: Page, rebuild: (v: PageView, labelEdges: ReadonlySet<string>) => ViewModel, saved: LayoutFile | null, cache: ViewLayoutCache): Promise<LaidView[]>;
  export interface PageFlow { key: string; stamp: number; page: Page; nodes: PageFlowNode[]; edges: PageFlowEdge[]; frames: Map<string, Box> }
  export function toPageFlow(page: Page, laid: LaidView[], positions: Map<string, Point>, file: string, stamp: number): PageFlow;
  // state/layers.ts
  export interface LayerRow {
    key: string;               // unique: `view:${viewKey}` for views, canvasId(...) for blocks and inline groups
    label: string;
    kind: 'view' | NodeKind;
    viewKey: string;
    node?: string;             // view node id (blocks and inline groups)
    ref?: { scope: string; id: string };
    unexplored?: boolean;
    mark?: Mark;
    risk?: boolean;
    children: LayerRow[];
  }
  export function buildLayers(page: Page): LayerRow[];
  ```
- `PageFlowNode = LogicFlowNode | ViewFlowNode` where `LogicFlowNode.data` gains `viewKey: string`, and `ViewFlowNode = Node<{ pageView: PageView; current: boolean; intent?: string; scope?: string }, 'view'>`. `PageFlowEdge = LogicFlowEdge | Edge<Record<string, never>, 'opens'>`.

Rules:
- `layoutPage`: each view goes through `cache.get` (which calls `layoutReadable`), then `applySaved(view, layout, saved?.levels[key])` when `saved` is given (the caller passes `null` below the file's level), then is shifted so its content's top-left sits at `VIEW_PADDING` (plus `TOP_HEADER_HEIGHT` on top for the `top` view). Views are laid out with `Promise.all`.
- `placeFrames` follows the "Frame placement" decision above. A saved frame is placed exactly at its saved point. Automatic frames are placed in `frames` order and pushed down by `PLACE_STEP` until they overlap no frame already placed (saved ones included).
- `toPageFlow`: one `view` node per page view, id `frameId(key)`, at its placement, sized `width × height`, `dragHandle: '.lb-view-name'`, `zIndex: -1`. Every view node becomes a React Flow node with id `canvasId(key, n.id)` and `parentId` = `canvasId(key, n.parentFrame)` or `frameId(key)`; edges get `canvasId(key, e.id)`, sources and targets mapped the same way, routes shifted by the frame's position. One `opens` edge per view with an opener: id `opens:${key}`, from `canvasId(parent, opener)` handle `opens` to `frameId(key)` handle `opens`. `frames` holds each frame's page box. `key` is `${file}|${page.mode}|${page.detail}`.
- `buildLayers`: one row per view, in `page.views` order, but a group view's row sits inside its parent view's row in place of its opener; type views are top-level rows after the top view's row. Inside a view row, its nodes in `view.nodes` order: an inline frame is a row holding its children; a closed box that opens a view is that view's row; an unexplored group is a leaf with `unexplored: true`; other blocks are leaves; boundary pins, block-type ports (`kind: 'pin'`) and connector flags are left out. `mark` from `ViewNode.mark`; `risk` from `openRisk` (a view row: any open risk among its rows).

- [ ] **Step 1: Write the failing tests**

```ts
// packages/viewer/test/page.test.ts
test('every view row in Layers has a frame on the canvas, and the reverse', async () => {
  // §7 criterion 6. For every diagram in logic/, skills/agentic-fbd/examples/, site/demo/,
  // at every detail ≤ the file's, in after (+ before for design):
  //   const page = buildPage(doc, mode, { detail });
  //   const laid = await layoutPage(page, rebuildFor(doc), null, new ViewLayoutCache());
  //   const flow = toPageFlow(page, laid, placeFrames(framesOf(laid, page), {}), 'x', 1);
  //   viewRows(buildLayers(page)) sorted === flow.nodes.filter(n => n.type === 'view').map(n => n.data.pageView.key) sorted
  //   every row with `node` has a flow node with id canvasId(row.viewKey, row.node)
});
test('canvas ids are unique across the whole page', async () => { /* same loop: new Set(ids).size === ids.length, nodes and edges */ });
test('placeFrames puts children below their parent, siblings left to right, types in a row at the end', () => {
  // fixture: top(400×300), a(200×100, parent top), b(200×100, parent top), type:T(300×200, parent null)
  // a.y >= top.y + 300 + FRAME_GAP_Y; b.x >= a.x + 200 + FRAME_GAP_X; a.y === b.y;
  // type:T.y >= max bottom of all others + FRAME_GAP_Y; no two boxes overlap
});
test('placeFrames keeps a saved frame and flows the others around it', () => {
  // saved { a: { x: 0, y: 360 } } placed right where `b` would go → a at exactly (0, 360); b moved; no overlaps
});
test("phase 2d + 2e keeps its hand arrangement inside the g-edit frame", async () => {
  // §7 criterion 3. At full with the repo's layout file (normalized): within view 'g-edit', every one of the 19 saved
  // nodes sits at its saved position plus one shared offset per parent frame (the frame shift); none is placed automatically.
});
test('the cache lays out only views that changed', async () => {
  // spy on layoutReadable (vi.mock of ../src/layout/elk.ts keeping the real module): second layoutPage of the same page
  // makes 0 calls; after editing one block's label in one group, exactly 1 call.
});
// packages/viewer/test/layers.test.ts
test('a closed group is a view row inside its parent, an inline group a plain row', () => {
  // landing at full: row '' contains a 'view' row for 'controls' where the controls box would be;
  // other-free-text at full: row '' contains a row with node 'vaccines', kind 'group', children = its blocks
});
test('type views come after the top view, unexplored groups are marked, pins and flags are left out', () => {});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/viewer/test/page.test.ts packages/viewer/test/layers.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `layout/page.ts`, `state/layers.ts` and the node types**

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck`
Expected: all pass (the app does not use these modules yet).

- [ ] **Step 5: Commit**

```bash
git add packages/viewer/src/layout/page.ts packages/viewer/src/state/layers.ts packages/viewer/src/components/nodes.tsx packages/viewer/test/page.test.ts packages/viewer/test/layers.test.ts
git commit -m "feat(viewer): lay out every view of a page as frames, and the Layers tree from the same page"
```

---

### Task 4: One canvas

Tasks 4 and 5 share one end-to-end checkpoint: after Task 4, `npm test`, `npm run typecheck` and the e2e tests named in this task pass; the whole e2e suite must pass at the end of Task 5.

**Files:**
- Create: `packages/viewer/src/components/ViewFrame.tsx`, `packages/viewer/src/state/camera.ts`
- Modify: `packages/viewer/src/App.tsx`, `packages/viewer/src/components/nodes.tsx` (register `view`; a hidden `opens` source handle on `BoxNode`), `packages/viewer/src/components/TypedEdge.tsx` (register `opens` in `edgeTypes`), `packages/viewer/src/state/hash.ts`, `packages/viewer/src/styles.css`
- Test: `packages/viewer/test/hash.test.ts`, `packages/viewer/test/camera.test.ts` (new), `tests/e2e/open.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  ```ts
  // state/camera.ts
  export const READ_MIN_ZOOM = 0.55;
  export const VIEW_FIT = { padding: 0.12, duration: 180, maxZoom: 1.1, minZoom: READ_MIN_ZOOM };
  export const PAGE_FIT = { padding: 0.06, duration: 180, maxZoom: 1.1, minZoom: 0.02 };
  export interface Viewport { x: number; y: number; zoom: number }
  export function frameUnder(frames: ReadonlyMap<string, Box>, point: Point): string | null;
  export function panToShow(viewport: Viewport, screen: { width: number; height: number }, bounds: Box, margin?: number): Viewport | null; // margin 48; null when fully visible; never changes zoom
  // state/hash.ts
  export interface Location { path: ViewPath | null; mode: ViewMode; file?: string; detail?: Detail; explicit: boolean } // null = whole page
  export function writeHash(path: ViewPath | null, mode: ViewMode, file?: string, detail?: Detail): void;
  ```
- In `App.tsx`: `type CameraTarget = { type: 'page' } | { type: 'view'; key: string } | null` (null once the user pans or zooms: `onMoveStart` with a non-null event), and `currentView: string | null` = the target's key, or `frameUnder(frames, centerOfScreenInFlowCoords)` when the target is null or the page.

What this task changes in `App.tsx`:
- The single-level `Flow` becomes a `PageFlow`: `page = buildPage(doc, mode, { detail })`; `layoutPage(page, rebuild, atFileLevel ? normalized : null, cacheRef.current)`; `placeFrames(..., atFileLevel ? normalized.frames : {})`; `toPageFlow(...)`. `normalized = normalizeLayout(state.layout, doc)`.
- `ViewFrame.tsx`: the `view` node draws a frame with its name above it (`.lb-view-name`, the drag handle, `title` = the name); the body lets clicks and pans through (`pointer-events: none`, as inline frames today); the top-level view shows `subject.intent` (two lines, full text in `title`) and `Scope · …` in its header. `OpensEdge` draws a faint dashed line from the box's `opens` handle to the frame's top; it is not selectable.
- Dragging a block works as today, scoped to its view (`snapToWires`/`fitFrames` get that view's nodes and boxes keyed by view node id); the view frame grows while dragging and hugs its content on drop. On drop at the file's level, `levels[viewKey]` is saved with plain view node ids; if the view's frame is hand-placed and moved by the hug, `frames[viewKey]` is updated. Automatic frames are placed again after a drop.
- Dragging a frame by its name moves it with its contents. On drop, if it overlaps another frame it moves down in `PLACE_STEP` steps until clear; at the file's level `frames[viewKey]` is saved.
- **Auto layout** appears at the file's level when the camera target is the page and `frames` is not empty (it clears `frames`), or when `levels[currentView]` exists (it clears that entry). Its `title` says which.
- Opening (spec §5.7): no hash → `PAGE_FIT`, except a page with one view (`VIEW_FIT` on it) and a diagram with `subject.focus` (fit `viewForPath(page, doc, [focus])`: the view, or the inline frame `canvasId(view, inline)` with `VIEW_FIT`). A hash → its view (`#/` the page, `#/.` the top-level view, `#/a/b` via `viewForPath`). Mode and detail from the hash as today.
- The camera is fitted only on opening a file and on the explicit actions; a new layout of the same `PageFlow.key` (live reload, drag) never moves it.
- Interim navigation until Task 5 and 7: double-click on a closed box or a reusable block fits its view (`VIEW_FIT` on `frameId`); a tree click in the old `NavPanel` fits the view of its path and selects the block; Esc clears the selection, then closes the panel, then fits the `back` view, then fits the page.
- The hash is written from `currentView` (`writeHash(page.views.find(key).path, …)`; `[]` for the top level) or `null` while the target is the page.
- React Flow `minZoom={0.02}`.

- [ ] **Step 1: Write the failing tests**

```ts
// hash.test.ts — add:
test('an empty address or #/ is the whole page, #/. the top-level view', () => {
  expect(readHash('')).toMatchObject({ path: null, explicit: false });
  expect(readHash('#/')).toMatchObject({ path: null, explicit: true });
  expect(readHash('#/.')).toMatchObject({ path: [] });
  expect(readHash('#/g-edit?mode=before')).toMatchObject({ path: ['g-edit'], mode: 'before' });
});
test('writeHash writes the page, the top level and a view', () => { /* null → '#/', [] → '#/.', ['a','b'] → '#/a/b' (with replaceState stubbed) */ });
// camera.test.ts
test('frameUnder picks the frame under the point, the innermost if they nest, else the nearest', () => {});
test('panToShow keeps the zoom and moves only as far as needed', () => {
  // bounds already inside → null; bounds 100px off the right edge → x shifts by 100 + margin·zoom, y and zoom unchanged
});
```

```ts
// tests/e2e/open.spec.ts — add:
test('opening a diagram shows every view as a frame', async ({ page }) => {
  // §7 criterion 5 (first half). other-free-text at its own level: 2 frames (.react-flow__node-view), named
  // "'Other' option with free text" (subject title) and "Other option" (the OtherOption type label); the top frame
  // shows the subject's intent text.
});
test('a frame dropped on another moves clear of it', async ({ page }) => {
  // phase-2d-2e copied with its layout: drag the 'g-server' frame name onto the top frame; after drop the two
  // .react-flow__node-view boxes do not overlap, and the layout file gains "frames": { "g-server": ... }.
});
```

Rewritten in `tests/e2e/open.spec.ts` (named here):
- `renders the design example with no console errors`: the focus group `vaccines` is inline at Full, so the address is `#/.` (top-level view) instead of `#/vaccines`; the rest stays.
- `drags a block, saves where it was put, and lays the level out again on request`: the dragged block in the auth-gate example is `proxy` in the top-level view, so its canvas id is still `proxy`; the saved file now has `"version": "0.2"`. If the test passes unchanged, leave it.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/viewer/test/hash.test.ts packages/viewer/test/camera.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck && npm run build && npx playwright test tests/e2e/open.spec.ts -g "frame|design example|drags a block|arrangement is saved"`
Expected: all pass. List any other e2e test that now fails in the report; Task 5 fixes those.

- [ ] **Step 5: Commit**

```bash
git add packages/viewer tests/e2e/open.spec.ts
git commit -m "feat(viewer): every view of a diagram on one canvas, as frames placed in a tree"
```

---

### Task 5: Moving around is moving the camera

**Files:**
- Modify: `packages/viewer/src/App.tsx`, `packages/viewer/src/state/lookup.ts` (`riskTarget`), `packages/viewer/src/components/SidePanel.tsx`
- Test: `tests/e2e/open.spec.ts`, `packages/viewer/test/tree.test.ts` (only the `riskTarget` assertions, if any, move to ref keys)

**Interfaces:**
- Consumes: `CameraTarget`, `currentView`, `VIEW_FIT`, `PAGE_FIT`, `panToShow`, `frameUnder` (Task 4); `findOnPage`, `viewForPath`, `refKey`, `PageView.back` (Task 1); `canvasId`, `frameId` (Task 3).
- Produces:
  - `riskTarget(doc, risk): { path: ViewPath; highlight: Set<string> }` where `highlight` holds ref keys (`refKey(scope, id)`, wires as `refKey(scope, wireId)`). The canvas highlights a node when `refKey(view.scope, node.ref.id)` is in the set, an edge when any `refKey(view.scope, wireId)` is.
  - `SidePanel` prop `onShowEnd(pin: ViewNode): void`; the Boundary panel shows a button **Show the other end** that calls it.
  - In `App.tsx`: `cameFrom: Map<string, string>` (type view key → the view the reader double-clicked the instance in).

The action table (spec §5.3), each with the camera call it makes:

| Action | Behavior |
|---|---|
| Click a block, box or frame name | Select it (a block opens its panel). If it is partly off screen, `panToShow`; the zoom never changes. |
| Double-click a closed box | `fitView` on its view's frame, `VIEW_FIT`. |
| Double-click a reusable block (instance) | Record `cameFrom.set(type:T, currentView)`, then `VIEW_FIT` on `frameId('type:T')`. |
| Double-click an unexplored group | Opens its panel (as today). A block with `see` and nothing to enter follows the link (as today). |
| Double-click an inline group's frame name | `VIEW_FIT` on that frame. |
| Double-click a view frame's name | `VIEW_FIT` on it. |
| Click a labeled flag | Highlight its peers; `panToShow` the union of the peers' boxes only if some are off screen. No zoom (today's `fitView` on this click is removed). |
| Double-click a labeled flag | `fitView` on the flag and its peers (padding 0.3, duration 250, no `minZoom` limit). |
| Click a boundary pin | Its panel, as today. |
| Double-click a boundary pin, or **Show the other end** | `findOnPage(page, doc, view.scope, outsideRef.split('.')[0])`; `fitView` on the pin and that node, highlight that node. A block type's own ports (`ref !== null`) do nothing. |
| Esc | First match wins: clear the selection; close the panel (not Risks); if the target is the page, nothing; fit the current view's back view (`cameFrom.get(key) ?? back`, `VIEW_FIT`); fit the page. |
| Shift+1 (`e.code === 'Digit1'`) | `PAGE_FIT`; target = page. |
| Shift+2 (`e.code === 'Digit2'`) | `VIEW_FIT` on the current view. |
| **↑ Parent** in the top bar | Same target as Esc's fourth step. Shown when the current view has one; its label is that view's label. |
| Click a risk | `riskTarget` → `viewForPath` → `VIEW_FIT` on it; highlight. |
| A `see` link to this file, or `selectNode` from the side panel | `findOnPage` → select that node, `VIEW_FIT` on its view. |
| `onNavigate(path)` from the side panel | `viewForPath` → `VIEW_FIT` on it. |
| Dial or Before/After change | Panel and selection cleared (as today); if the current view's key exists in the new page, `VIEW_FIT` on it, else `PAGE_FIT`. |

Keyboard shortcuts are ignored while typing (today's `typing` check).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/e2e/open.spec.ts — add (use `settle` before reading transforms):
test('double-click goes into a view and Esc comes back out', async ({ page }) => {
  // §7 criterion 5. phase-2d-2e: open (page fitted) → dblclick the g-edit box → URL #/g-edit and the g-edit frame
  // fills most of the canvas → Escape → URL #/. (top-level view) → Escape → URL #/ (page).
});
test('a click never changes the zoom', async ({ page }) => {
  // §7 criterion 7. Read the scale from .react-flow__viewport's transform; click a block, a frame name, a labeled flag,
  // a boundary pin, and a Layers/tree row; the scale is identical after each. No repo diagram marks a wire
  // `draw: "label"`, so add it to one wire of the copied file (forced flags depend on the layout).
});
test('Shift+1 fits the page and Shift+2 the current view', async ({ page }) => {});
test('double-click on a boundary pin shows the other end in its frame', async ({ page }) => {
  // phase-2d-2e: fit g-edit, dblclick one of its pins → the node it names in the top-level frame gets .lb-highlighted
});
test('the boundary panel shows the other end', async ({ page }) => { /* click pin → button "Show the other end" → same */ });
test('Esc from a reusable block goes back to where it was entered', async ({ page }) => {
  // other-free-text: dblclick the instance → type frame fitted → Escape → the frame it came from is current
});
test('changing the dial keeps the view when it still exists', async ({ page }) => {
  // landing copy: fit 'controls' at Full → dial Story → URL still names controls; then a view that exists only at
  // Story ('hero') → dial Full → page fitted (URL #/) and no side panel open.
});
test('live reload keeps the camera where it was', async ({ page }) => {
  // phase-2d-2e: fit g-edit, note the viewport transform; rewrite the file with one block's label changed → the new
  // label renders and the transform is unchanged.
});
```

Rewritten in `tests/e2e/open.spec.ts` (named here): `renders the understand example and its unexplored panel` and `the viewer never says Claude` double-click `Authorization`; keep the double-click, and if the old test then expected the level to change, expect the camera to fit the `auth` frame at Story or the unexplored panel at Full, whichever the example shows. `lists the diagrams in the folder and follows a link to another one` keeps its assertions. Any other e2e failure: stop and report.

- [ ] **Step 2: Run them and see them fail**

Run: `npm run build && npx playwright test tests/e2e/open.spec.ts`
Expected: the new tests fail.

- [ ] **Step 3: Implement the table**

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck && npm run build && npm run test:e2e`
Expected: all pass (the known site flake aside, rerun alone).

- [ ] **Step 5: Commit**

```bash
git add packages/viewer tests/e2e/open.spec.ts
git commit -m "feat(viewer): navigation moves the camera; a click selects, a double-click zooms"
```

---

### Task 6: Two zoom stages

**Files:**
- Create: `packages/viewer/src/state/zoomStage.ts`
- Modify: `packages/viewer/src/App.tsx`, `packages/viewer/src/components/ViewFrame.tsx`, `packages/viewer/src/styles.css`
- Test: `packages/viewer/test/zoomStage.test.ts` (new), `tests/e2e/open.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ZoomStage = 'map' | 'read';
  export const MAP_BELOW = 0.35, READ_ABOVE = 0.42;
  export function nextStage(prev: ZoomStage, zoom: number): ZoomStage; // map when zoom < MAP_BELOW, read when zoom > READ_ABOVE, else prev
  export function useZoomStage(): ZoomStage;                            // reads the zoom from the React Flow store
  ```

Spec §5.4: in the Map stage `.lb-canvas` has class `lb-map`. Blocks are plain shapes in their kind color with no text and no ports; wires are thin; change colors and risk dots stay; frame names keep a fixed size on screen (the name is scaled by `1 / zoom`; the zoom reaches CSS as a custom property set on the canvas element without re-rendering the app). Style only: the layout is not recomputed.

- [ ] **Step 1: Write the failing tests**

```ts
// zoomStage.test.ts
test('switches at the thresholds and holds between them', () => {
  expect(nextStage('read', 0.36)).toBe('read');
  expect(nextStage('read', 0.34)).toBe('map');
  expect(nextStage('map', 0.4)).toBe('map');
  expect(nextStage('map', 0.43)).toBe('read');
});
// open.spec.ts
test('zoomed far out the page is a map with readable frame names', async ({ page }) => {
  // landing-page copy at ?detail=story (7 frames); Shift+1. If the fitted zoom is not below MAP_BELOW, zoom out with
  // the Controls button. Expect .lb-canvas.lb-map, no visible .lb-port, block text hidden, and the height of one
  // .lb-view-name on screen equal (±1 px) at two zooms in the map stage. Zoom in to ≥ 0.5: no .lb-map.
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/viewer/test/zoomStage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck && npm run build && npx playwright test tests/e2e/open.spec.ts -g "map|theme"`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add packages/viewer tests/e2e/open.spec.ts
git commit -m "feat(viewer): a map stage when zoomed far out, with frame names that stay readable"
```

---

### Task 7: The left bar (Pages, Layers), the top bar and the ? button

**Files:**
- Create: `packages/viewer/src/components/LeftBar.tsx`, `packages/viewer/src/components/HelpButton.tsx`
- Delete: `packages/viewer/src/components/NavPanel.tsx`; `buildTree`, `locateNode`, `locateRef` from `packages/viewer/src/state/lookup.ts`; `packages/viewer/test/tree.test.ts` once every case it covers has a counterpart in `layers.test.ts` or `page.test.ts` (core) — list the mapping in the report
- Modify: `packages/viewer/src/App.tsx`, `packages/viewer/src/styles.css`, `tests/e2e/screenshots.spec.ts` (its `treeItem` helper)
- Test: `packages/viewer/test/layers.test.ts`, `tests/e2e/open.spec.ts`

**Interfaces:**
- Consumes: `buildLayers`, `LayerRow` (Task 3); camera actions from Task 5; `DiagramFile` (`file`, `title`, `draft`) from `useDocument`.
- Produces: `LeftBar` props `{ doc, page, rows: LayerRow[], currentView: string | null, selected: string | null /* canvas id */, showChanges, files, currentFile, onOpenFile(file), onRowClick(row), onRowDoubleClick(row) }`.

Spec §5.5 and §5.6:
- Header: page title and the mode chip. Intent and scope are no longer here (Task 4 put them on the top-level frame).
- **Pages**: every diagram of the folder, also when there is only one; the current one marked; a dot for unsaved edits; a click opens it (`openLink(file)`).
- **Layers**: `buildLayers(page)`. View rows: frame icon `#` and bold. Block rows keep `KIND_ICON`. Unexplored groups italic. Change dots (only with `showChanges`) and risk dots. The arrow opens or closes a row; the current view's row opens by itself and is highlighted; the selected block's row is highlighted.
- Click a row: select (a block opens its panel; a view row selects its frame) and `panToShow`; zoom never changes. Double-click: a view row → `VIEW_FIT` on it; a block row → center on it at the current zoom (zoom 1 when in the Map stage).
- Top bar, left to right: hide-left-bar button (`aria-label` "Hide layers" / "Show layers"), **↑ Parent** and the current view's name (the page title while the page is fitted), status chips, **Auto layout**, **Detail**, **Before / After**, **Risks**, a **Fit page** button (`aria-label="Fit page"`, title mentions Shift+1), and `?` (`aria-label="Legend and shortcuts"`).
- `?` opens a popover (`role="dialog"`, `aria-label="Legend and shortcuts"`) with the legend moved from `NavPanel` and the shortcuts: double-click, Esc, Shift+1, Shift+2, Cmd/Ctrl+A, Shift-drag. Esc or a click outside closes it.

- [ ] **Step 1: Write the failing tests**

```ts
// open.spec.ts — add:
test('Pages lists the diagram also when it is alone', async ({ page }) => { /* auth-gate alone: one .lb-page row, current */ });
test('Layers matches the frames on the canvas', async ({ page }) => {
  // phase-2d-2e: the view rows (.lb-layer-view) read ['Phase 2d + 2e…', 'g-edit label', 'g-server label'] (actual labels)
  // and there are as many .react-flow__node-view; switching to Before leaves one of each.
});
test('a click in Layers selects and pans, a double-click zooms', async ({ page }) => {
  // click a block row → its panel opens, scale unchanged; double-click a view row → that frame fitted
});
test('the ? button shows the legend and the shortcuts', async ({ page }) => {});
```

Rewritten (named here): `lists the diagrams in the folder and follows a link to another one` counts `.lb-page` instead of `.lb-file`; `screenshots.spec.ts` uses Layers rows instead of `.lb-tree-item`.

- [ ] **Step 2: Run them and see them fail**

Run: `npm run build && npx playwright test tests/e2e/open.spec.ts -g "Pages|Layers|\\?"`
Expected: FAIL.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests**

Run: `npm test && npm run typecheck && npm run build && npm run test:e2e`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add packages/viewer tests/e2e
git commit -m "feat(viewer): a Pages and Layers bar, and the legend behind a ? button"
```

---

### Task 8: Docs, screenshots, build, acceptance

**Files:**
- Modify: `docs/viewer.md` (rewrite the navigation part around the canvas, the action table, zoom stages, Pages and Layers, the address), `docs/getting-started.md`, `docs/cli.md` and `docs/blocks.md` wherever they describe the layout file or levels, `docs/skill.md`, `README.md`, `docs/README.md`; the skill files only where they tell the reader how to move in the viewer (`grep -rn "double-click\|Structure\|Overview\|breadcrumb\|layout.json" skills docs README.md`), staying within the byte budgets of `tests/skill.test.ts`
- Modify: `tests/e2e/screenshots.spec.ts` (add `viewer-map.png`), `docs/images/viewer-understand.png`, `docs/images/viewer-design.png`, new `docs/images/viewer-map.png`
- Modify: `dist/`
- Test: `tests/e2e/open.spec.ts`

- [ ] **Step 1: Write the speed test (§7 criterion 8)**

```ts
test('the landing page at Story shows its 7 frames within two seconds', async ({ page }) => {
  // open a copy of logic/landing-page.logic.json at #/?detail=story; measure from goto to 7 visible
  // .react-flow__node-view; expect < 2000 ms. Then pan with the mouse for 1 s and expect no console errors.
});
```

- [ ] **Step 2: Update the docs and the screenshots**

Run: `npm run build && SHOTS=1 npx playwright test tests/e2e/screenshots.spec.ts`
Look at the three images before committing them.

- [ ] **Step 3: Full verification**

Run: `npm test && npm run typecheck && npm run build && npm run check:dist && npm run test:e2e`
Expected: all pass; `check:dist` exits 0.

- [ ] **Step 4: Commit**

```bash
git add docs README.md tests dist skills
git commit -m "docs: the canvas, Pages and Layers, and layout file 0.2; rebuild dist"
```

Then the orchestrator runs the acceptance check against spec §7 criteria 3 and 5–8 in a real browser (both example kinds, every dial position, Before and After), and reports to Gabriel with the push command (`git push -u origin feat/canvas`), which he runs.
