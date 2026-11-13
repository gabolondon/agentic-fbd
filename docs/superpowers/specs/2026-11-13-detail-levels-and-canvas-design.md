# Detail levels and the canvas — Design

Date: 2026-11-13. Status: draft for Gabriel's review.
Builds on `2026-10-18-logic-builder-design.md` (the base design). Where the two disagree, this
document wins.

## 1. Intent and why

agentic-fbd has one level of fidelity and one way to move around a diagram. Both fail on simple
subjects.

**One level of fidelity.** Every diagram needs typed ports, named types, `logic` steps, `store`
strings and risks. The skill description says "Never use it for simple tasks", and the Understand
workflow asks for "5-12 pieces of code". The diagram of this repo's own landing page
(`logic/landing-page.logic.json`) has 45 blocks, 46 wires, 66 typed ports, 9 named types and 8
states. For a simple feature, Gabriel ends up using another tool.

**Navigation nobody can predict.** The left panel mixes the subject header, the file list, a tree
and the legend. The tree shows levels and blocks with the same look. One click on a block changes
the level, selects the block, opens the side panel and moves the camera. A group is drawn inline
or as a closed box depending on a node budget, so the tree and the canvas disagree. The canvas
shows one level at a time, so there is no view of the whole diagram.

This design adds two things:

- **Part A, detail levels.** A diagram is written at one of three levels: `story`, `flow` or
  `full`. The skill picks the lowest level that answers the request. A dial in the viewer lowers
  the detail on screen, and asks the agent for more when the file does not have it.
- **Part B, the canvas.** One canvas per diagram holds every view as a frame, as in Figma. The
  left bar is Pages and Layers. Moving around is moving the camera.

## 2. Goals, non-goals, anti-goals

### Goals

1. A simple subject (one feature of a landing page) gets a diagram that is quick to write and
   quick to read: a handful of blocks and arrows, each pointing at code.
2. The same file grows from `story` to `flow` to `full` in place, on request.
3. The reader chooses how much detail is on screen.
4. The whole diagram is visible at once, and the reader zooms into the part they want.
5. The left bar is a tree of the views that exist, and it always matches the canvas.
6. Every existing diagram keeps working without edits. Existing layout files are honored for
   every level that is still a view (§5.8).

### Non-goals

- Different detail levels inside one file (one group at `full`, the rest at `story`). The level is
  per file. Kept as an open improvement.
- A home screen across projects. The Pages list covers the diagrams of the open folder.
- Adding blocks or wires from the viewer.
- New landing-page media. The website's screenshots and hero videos are not remade here.

### Anti-goals

- **A `story` diagram that does not point at code.** Fewer fields, same honesty: every function,
  group and external still carries `code` or `ref`.
- **A level that costs as much as the one above it.** If writing a `story` diagram loads the full
  format reference or needs several validate rounds, it failed.
- **Navigation with side effects.** A click that selects must never also change the zoom.
- **A map nobody can read.** Zoomed out, frame names stay readable.

## 3. Decisions by Gabriel

- Detail levels are written into the file and picked by the skill, with a dial in the viewer
  (option "B + dial").
- The viewer becomes one canvas with every view as a frame, with a Pages and Layers bar on the
  left, navigated as Figma is.
- Build method: implementer subagents run on Opus at medium effort. The session model
  orchestrates: it splits the plan into tasks, hands each to an implementer, reviews the diff and
  runs the tests.

## 4. Part A: detail levels

### 4.1 The three levels

| | `story` | `flow` | `full` |
|---|---|---|---|
| Answers | What happens, in order | How it works: decisions and state | What data moves, and where it can break |
| Blocks | `label`, `desc`; `code` or `ref` on functions, groups and externals | adds `logic` steps, `store` on states | same as `flow` |
| Wires | block to block | block to block or port to port | port to port |
| Ports | only the outputs of a decision (its branches), typed `any` | named, typed or `any` | named and typed |
| Types | none | optional | named types, `typeInfo`, compatibility checks |
| Reusable blocks (`blockTypes`) | no | yes | yes |
| Risks | optional | yes | yes, including type risks |
| Size | one level of 3 to 8 blocks to start, 12 at most per level | 5 to 12 blocks per level | 5 to 12 blocks per level |

All three keep groups, unexplored groups, change marks (Design mode), notes and `see` links.
A `story` diagram starts as one level. Sub-areas are unexplored groups, explored one at a time
on request, as today.

### 4.2 Format changes

- `subject.detail`: `"story"`, `"flow"` or `"full"`. Optional. A file without it is `full`, so
  every existing file reads as before.
- **Block-level wires.** In a `story` or `flow` file, `from` and `to` may name a node by its bare
  id, whatever its kind: the wire joins the blocks as a whole. A wire may have a port on one end
  and a bare id on the other. In a `full` file a bare id still means a state, and anything else
  is the `missing-port` error.
- **A wire never ends on a group that has children**, at any level. It ends on the child that
  really sends or receives, as today, so exploring a group keeps its rewiring step. A bare id
  that names such a group is a new error, `wire-on-explored-group`.
- **Unexplored groups without ports.** In `story` and `flow` an unexplored group needs no
  declared `inputs` or `outputs`; block-level wires reach it.
- **`any`.** A new built-in type that fits every other type with no warning. The viewer shows it
  as no type. It is how a `story` decision writes its branches, and how a `flow` port is written
  when its type is not worth naming.
- The format version becomes `0.2`. `0.1` files stay valid and read as `full`. `new` writes
  `0.2`.

### 4.3 Validation per level

| Check | `story` | `flow` | `full` |
|---|---|---|---|
| Schema, ids, unknown nodes, `unwired-block`, `placeholder`, links, `missing-desc` | yes | yes | yes |
| `missing-logic`, `missing-store` | no | yes | yes |
| `missing-port` on a bare wire end | no | no | error |
| `wire-on-explored-group` (new, error): a bare wire end on a group with children | yes | yes | yes |
| `missing-code` (new, notice): a function, group or external with no `code` and no `ref` | yes | no | no |
| Type checks (`type-mismatch`, `type-meaning`, `undefined-type`) | no | only where both ends have a type other than `any` | yes |
| `untyped-port` (new, notice): a port typed `any` | no | no | yes |
| `too-many-blocks` (new, notice): a level with more than 12 blocks | yes | no | no |
| `above-detail` (new, notice): `types`, `typeInfo`, `blockTypes`, or a port that is not a decision output, in a `story` file | yes | no | no |

Every new issue has a `fix:` line. Today `missing-store`, `missing-logic`, `type-mismatch`,
`type-meaning` and `undefined-type` have none; they get one in this work, because raising the
detail (§4.4) depends on them. `validate` prints the file's level in its summary.

### 4.4 Raising the detail

Raising is an edit to the same file: set `subject.detail` to the next level, run `validate`, and
do what the `fix:` lines say (add `logic` and `store` for `flow`; give wires their ports and
ports their types for `full`). The file is never lowered; a lower level is a view in the viewer.

### 4.5 CLI

- `new <file> --detail story|flow|full` writes a starter for that level. The `story` starter has
  no ports. Without the flag, `new` writes `full`, as today.
- `new --overview` writes a `story` starter: unexplored groups without ports.

### 4.6 Skill

- **Description.** Drop "Never use it for simple tasks". A simple subject gets a `story` diagram.
  The skill still never starts on its own, and still does not offer itself for simple tasks.
- **Picking the level** (a short table in `SKILL.md`, which stays under 4096 bytes):

  | Request | Level |
  |---|---|
  | Understand, by default; an overview of a repo | `story` |
  | "in detail", "step by step", "how exactly", decisions or state | `flow` |
  | types, data shapes, "full" | `full` |
  | Design, by default | `flow` |
  | Design that changes data shapes | `full` |
  | A file that already exists | its own level; raise only when asked or when the design needs it |

  When unsure, the lower level. The words "quick" or "simple" mean `story`.
- **Telling the user.** When it shows a diagram, the skill says its level in one line and gives
  the message that raises it (`Raise logic/<id>.logic.json to flow detail`).
- **Context budget.** A `story` request loads at most 12,000 bytes of skill files (`SKILL.md`,
  one workflow, a short `story` reference, one `story` example). Today the Understand path loads
  about 25,600. The `flow` and `full` paths keep the 30,000-byte budget.
- **A new example** at `story` level, written from scratch and generic (for example a newsletter
  sign-up on a landing page).
- The workflows keep their steps; their "Done when" lines depend on the level.

### 4.7 The dial in the viewer

A segmented control in the top bar, labelled **Detail**: `Story · Flow · Full`.

- It starts on the file's level. The choice is kept in the address, as Before/After is.
- **A level at or below the file's** is a view of the same file:

  | On screen | Story | Flow | Full |
  |---|---|---|---|
  | Ports | hidden; a decision keeps its branch names | names | names |
  | Wires | one per pair of blocks | as written | as written |
  | Type colors, type warnings, types in tooltips | hidden | hidden | shown |
  | Groups | always closed, each one a view of its own | inline when small | inline when small |
  | Side panel | What it does, code, risks, note | adds How it works, store, ports | adds types and the Data box |
  | Change marks and risk dots | shown | shown | shown |

- **A level above the file's** cannot be shown. Clicking it opens a small popover that says the
  diagram was written at a lower level, with the request for the agent and a **Copy for agent**
  button. This is the same pattern as an unexplored group.
- The rule for what is shown lives in the view model (`buildView` takes the level), so it is
  tested without a browser.
- **Arranging by hand** is saved and applied only when the dial is on the file's own level. At a
  lower position the blocks and their sizes differ, so the layout is automatic: blocks can be
  dragged, and the arrangement lasts until the page reloads. Before and After keep sharing one
  arrangement, as today.

## 5. Part B: the canvas

### 5.1 Model

| Figma | agentic-fbd |
|---|---|
| Page | one `*.logic.json` file in the folder |
| Frame | a **view**: one level of that file |
| Layer | a block, or a group drawn inline, inside a view |

A page has these views:

- the top level, named after the subject;
- one per group that is drawn as a closed box in its parent view (at any depth);
- one per reusable block that has a body. It is one view per `blockType`, however many instances
  use it.

A group drawn inline (a dashed frame inside its parent, today's node-budget rule) is not a view.
It is a layer of the view that holds it. Today such a group can also be opened as a level of its
own; that goes away. Double-clicking it fits the camera to its dashed frame.

The set of views depends on the dial and on Before/After. The landing-page diagram has 4 views
at Full and 7 at Story; the phase 2d + 2e design has 3 in After and 1 in Before. The list of
views and the Layers tree come from the same computation, rebuilt on every such change, so they
cannot disagree.

The view of a reusable block has no single parent. Esc and **↑ Parent** go back to the view of
the instance the reader came from, or to the view of its first instance in the file.

### 5.2 The page

Every view of the page is on one canvas, each inside a frame with its name above it.

- **Inside a frame**, the layout is today's: the same engine, the same rules for lines and
  labeled flags, the same hand arrangement.
- **Frames on the page** are placed as a tidy tree: the top level first, each child view below
  its parent, siblings left to right in the order their boxes appear in the parent. Views of
  reusable blocks go in a row of their own at the end. Frames never overlap.
- A frame is dragged by its name. Its place is saved (§5.8).
- **From a closed box to its view** runs a faint dashed line, so the tree is visible when zoomed
  out.
- **A wire that leaves a view** ends in a boundary pin, as today. Clicking the pin opens its
  panel, as today. Double-clicking it moves the camera to the other end, in the other frame, and
  highlights it; the panel has a link that does the same. The pins of a reusable block's view are
  the block's own ports and have no other end to go to.

### 5.3 Moving around is moving the camera

| Action | Result |
|---|---|
| Click a block or a frame name | Selects it. A block opens the side panel. The zoom does not change. |
| Double-click a closed box or a reusable block | The camera fits that block's view. |
| Double-click an unexplored group | Opens its panel, as today. |
| Double-click a group drawn inline | The camera fits its dashed frame. |
| Click a labeled flag (a wire drawn as two flags) | Highlights the other end, and pans only if it is off screen. Today this click also zooms; that goes away. |
| Double-click a labeled flag or a boundary pin | The camera fits both ends of the wire. |
| Esc | One step back: clear the selection, close the panel, fit the parent view, fit the whole page. |
| Shift+1 | Fit the whole page. |
| Shift+2 | Fit the current view. |
| The **↑ Parent** button in the top bar | Fit the parent view. |
| Click a risk | The camera goes to the view that shows it and highlights it, as today. |

The **current view** is the frame under the center of the screen. The top bar names it and the
Layers tree highlights it. Fitting one view never zooms out past readable labels (today's rule).
Fitting the page has no such limit: §5.4 keeps it readable.

### 5.4 Two zoom stages

- **Read** (closer in): everything the dial allows.
- **Map** (far out): frame names are drawn at a fixed size on screen. Blocks are plain shapes in
  their kind color, with no text and no ports. Wires are thin. Change colors and risk dots stay,
  so the map shows where a design changes things.

The switch is a style change driven by the zoom, with no new layout. It must not flicker around
the threshold.

### 5.5 The left bar

```
┌───────────────────────────┐
│ Landing page   [Understand]│   title of the page, mode chip
│ PAGES                      │
│ ● Landing page             │
│ ○ Phase 2d + 2e          • │   • unsaved edits
│ LAYERS                     │
│ ▾ # Landing page           │   view
│     ⚡ Page load            │   block
│   ▸ # Language             │   view (closed group)
│   ▾ ▤ Install copy         │   group drawn inline
│       ƒ Copy command       │
│ ▸ ◆ Other option           │   view of a reusable block
└───────────────────────────┘
```

- **Pages** is always shown, also with one file. Clicking a page opens it.
- **Layers** is the tree of the current page: views, and inside each view its blocks and inline
  groups. View rows have a frame icon and bold text. Block rows keep their kind icon. Unexplored
  groups stay in italics. Change and risk dots stay.
- **Click a row**: select it. If it is off screen, the camera pans just enough to show it. The
  zoom does not change.
- **Double-click a row**: the camera fits it (a view) or centers on it (a block).
- The arrow on a row opens or closes it. The current view opens by itself.
- The **legend** moves to a `?` button in the top bar, with the keyboard shortcuts. The subject's
  intent and scope move to the header of the top-level frame on the canvas.

### 5.6 The top bar

Left to right: the button that hides the left bar, **↑ Parent** and the current view's name, the
status chips, **Auto layout**, the **Detail** dial, **Before / After**, **Risks**, fit page, `?`.

### 5.7 Opening a diagram

- With nothing in the address: the whole page, fitted. A page with one view shows that view,
  readable.
- A Design diagram with `subject.focus`: the camera fits the view that holds the focus.
- With an address: the view, mode and detail it names.

### 5.8 Layout file

The layout file becomes version `0.2`. It keeps `levels` (positions inside a view) and adds
`frames`: the place of each view's frame on the page.

- A group view keeps its key, the level's path, so its `0.1` entry is honored.
- A reusable block's view is keyed by the name of its `blockType`. Of the `0.1` entries that
  several instances of one type may have, the first instance in the file wins.
- An entry for a level that is no longer a view (an inline group that was opened on its own) is
  ignored and dropped on the next save.
- Frames, as blocks, are saved only with the dial on the file's own level (§4.7).

**Auto layout** resets the positions of the current view; with the whole page fitted, it resets
the frames. A frame placed by hand keeps its place when the diagram reloads; the others flow
around it.

### 5.9 What does not change

The layout engine inside a view, the side panel's contents, the Data box, edits with draft, save
and discard, risks, Before/After, live reload, the demo mode used by the website, and the theme
rules (tokens only, no blurred shadows).

## 6. Order and delivery

Two projects, each with its own plan, in this order:

1. **Detail levels** (Part A): core format and validator, CLI, skill, the dial, docs.
2. **The canvas** (Part B): viewer, layout file, docs.

Each project ends with:

- unit and end-to-end tests updated for what changed, and all of them passing;
- `docs/` updated (`viewer.md`, `skill.md`, `blocks.md`, `cli.md`, `getting-started.md`, the
  README, the format reference and schema), and the screenshots in `docs/images/` remade;
- `dist/` rebuilt and committed (`npm run check:dist`);
- no change to version numbers: releases are cut separately.

## 7. Success criteria

1. Asked to explain one simple feature (the landing page's language switch), the skill writes a
   `story` diagram of 8 blocks or fewer, with `code` or `ref` on every function, group and
   external, that validates with no error in at most two rounds, having loaded 12,000 bytes of
   skill files or fewer.
2. `Raise … to flow detail` turns that same file into a valid `flow` diagram without recreating
   it.
3. Every diagram in this repo opens at **Full** with the same blocks and wires as before, and
   `logic/phase-2d-2e.layout.json` (the repo's only layout file) is honored.
4. The landing-page diagram at **Story** shows 12 blocks or fewer per view and no port names
   (decision branches aside).
5. Opening a diagram shows every view. A double-click goes into one, Esc comes back out.
6. A test proves that every view row in Layers has a frame on the canvas and the reverse, for
   every example, at every dial position, in Before and in After.
7. A click in Layers or on the canvas never changes the zoom.
8. The landing-page diagram at Story (45 blocks, 7 views) shows all its frames within two seconds
   on a laptop, and panning stays smooth.

## 8. Calls made by Claude (to review)

- The names `story`, `flow`, `full`, and the same names on the dial.
- The level is per file, not per group.
- A file without `detail` is `full`; `new` without `--detail` writes `full`.
- Default levels: Understand and overviews start at `story`, Design at `flow`.
- A `story` diagram keeps `code` or `ref` on its functions, groups and externals, checked by the
  new `missing-code` notice. Triggers, results and states are exempt.
- A `story` file declares ports only on decisions, typed `any`. HTTP status codes are `flow`.
- A wire never ends on a group with children, also when written block to block.
- Hand arrangements are saved only with the dial on the file's own level.
- An inline group can no longer be opened as a level of its own.
- A reusable block's view is keyed by its type name; Esc returns to the instance you came from.
- A click on a labeled flag no longer zooms; a double-click does.
- The dial starts on the file's level, not on Story.
- At Story, every group is closed and has its own view.
- The `any` type, and the new issues (`untyped-port`, `too-many-blocks`, `above-detail`,
  `missing-code`, `wire-on-explored-group`).
- Format and layout versions go to `0.2`; `0.1` stays valid.
- One view per reusable block, not per instance.
- Small groups stay inline inside their parent view (today's rule), and are layers, not views.
- A click selects and pans only if needed; a double-click zooms. Shift+1 and Shift+2 as in Figma.
- The top bar keeps **↑ Parent** and does not bring back a breadcrumb.
- The legend moves to a `?` button; intent and scope move to the top-level frame.
- Two zoom stages (Map, Read) instead of three.
- The website's media is not remade in this work.

## 9. Left to the builder

- How the format reference is split to meet the `story` context budget, and the changes to
  `tests/skill.test.ts` that follow.
- The exact text of the starters, the `fix:` lines, the popover and the `?` panel.
- Zoom thresholds, the anti-flicker margin, animation times, gaps between frames.
- The tree-placement algorithm for frames, and how hand-placed frames and automatic ones share
  the page.
- How view-node ids stay unique on one canvas, and how layouts are cached so a reload only lays
  out the views that changed.
- How the address names "the whole page" as opposed to the top-level view.
- Which screenshots in `docs/images/` are remade and how.
