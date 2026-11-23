# agentic-fbd format reference (v0.2)

One JSON file per subject. Keys are English; labels and explanations use the user's language,
unless the project's instructions (CLAUDE.md, AGENTS.md or similar) set another.
`$CLI` is the CLI found in SKILL.md. Check your file with `references/checklist.md`, then
`$CLI validate <file>`. Schema: `logic.schema.json`.

## Top level

```jsonc
{
  "version": "0.2",
  "subject": {
    "id": "auth-gate",                 // no "." or "/" in any id
    "title": "Access gate: how a request is authorized",
    "intent": "One line: why this diagram exists",
    "scope": "Access gate service",    // optional
    "mode": "understand",              // or "design"
    "detail": "full",                  // or "flow"; see Detail levels
    "focus": "some-group"              // optional: group or instance the viewer opens on
  },
  "types": { "Name": "<type>" },       // named types that travel on wires
  "typeInfo": { "Name": { } },         // optional: what a named type means and where it lives in code
  "blockTypes": { "Name": { } },       // reusable blocks (see below)
  "nodes": [ ],
  "wires": [ ],
  "risks": [ ]
}
```

## Detail levels

`subject.detail` is `"story"`, `"flow"` or `"full"`. A file without it is `full`. Write the level
`new --detail` gave you; change it only to raise the file.

- `full`: everything below. Every wire is `node.port` (a state: its bare id) and every port is typed.
- `flow`: a wire end may be a bare block id (`"from": "check"`), joining the blocks as a whole.
  A port may be typed `any` (fits every type). Unexplored groups need no ports. `types` are
  optional; types are checked only where both ends have one other than `any`.
- `story`: no `logic`, `store`, `types` or ports except a decision's branches. See `story.md`.

At every level, a wire never ends on a group that has children: it ends on the child.

## Nodes

Common fields: `id`, `kind`, `label`, `desc`, `logic`, `parent`, `inputs`, `outputs`, `code`,
`ref`, `see`, `note`, `change`, `changeNote`, `before`.

| kind | Use for | Extra fields |
|---|---|---|
| `trigger` | What starts a flow | `source`: `user` \| `schedule` \| `http` \| `agent` \| `system` (required). `context`: free object, e.g. `{ "from": "Vaccinations › List", "modes": ["create", "edit"] }` |
| `function` | A function, handler, component, tool | typed `inputs` / `outputs` |
| `state` | A store, variable, cache, table | `valueType`, `store`. No ports: wires reference it by bare id, with `op` |
| `decision` | if / switch | one output per branch |
| `external` | API, database, third-party service, code outside the subject | the boundary; stays a closed box |
| `result` | What the user sees or what gets persisted | |
| `group` | A container: area, view, step, module | children point to it with `parent`. `explored: false` marks an unexplored group, which may declare `inputs` / `outputs` |
| `instance` | An instance of a blockType | `of: "TypeName"` (required). Ports and code come from the type |
| `pin` | Only inside a blockType `body`: the block's own input or output | exactly one port, same name and type as the blockType port |

- `inputs` / `outputs`: `{ "portName": "<type>" }`. Port names have no dots.
- `code`: `{ "file": "src/x.ts", "symbol": "doThing" }`, the real code the block represents
  (proposed file and symbol for new blocks). `symbol` is optional: omit it when the block is a
  whole file or no single symbol fits. For non-code subjects, use `ref` (free text).
- `desc` (**what it does**, 1–2 sentences) on every block except pins.
- `logic` (**how it works**): a string, or an array of ordered steps. Required on `function`,
  `decision` and blockTypes.
- `store` (state only): where the data lives and how long it lasts, in a few words of free text:
  `"Zustand store · lost on reload"`, `"localStorage · survives reload"`, `"Redux slice booking"`,
  `"Postgres table bookings"`. Write what the code actually uses; never guess a category.
  `validate` reports states without it as a `missing-store` notice.
- `note`: a request the user left for you in the viewer, on a node or a wire. It is not a change
  and marks nothing. Implement it, then delete it.
- HTTP responses are ordinary outputs named by status code: `"outputs": { "200": "Booking",
  "422": "ValidationError" }`. The viewer lists them as Responses.
- `see`: another diagram in the same folder that explains this block, `"other.logic.json"` or
  `"other.logic.json#node-id"` (a block at that file's root level). The viewer shows a ↗ badge and
  opens the other diagram on double-click. Not allowed on pins.

### Groups and layers

- Wires connect nodes directly, even across groups. The viewer computes group boundary ports.
- Only an unexplored group (`explored: false`, no children) declares ports. A group must never
  have both children and ports. To explore a group, see `workflow-understand.md`, step 8.

## Wires

```json
{ "id": "w1", "from": "node.port", "to": "node.port", "change": "new", "op": "write" }
```

- `from` is an output port, `to` is an input port. A `state` node is referenced by its id alone
  (`"to": "answers"`, `"op": "write"`; `"from": "answers"`, `"op": "read"`).
- Several wires may feed one input.
- `note`: as on nodes.
- `draw`: `"label"` draws the wire as a pair of labeled flags (a net label: "goes to X" at the
  output, "comes from Y" at the input) instead of a line; `"line"` forces a line. Leave it out:
  the viewer draws lines and turns a wire into flags only when its route is very long, loops far
  back, or crosses several other wires. Set it only when the user asks.

## Reusable blocks (`blockTypes`)

```json
"OtherOption": {
  "label": "Other option",
  "desc": "…", "logic": ["…", "…"],
  "inputs": { "selected": "OptionId?", "text": "string?" },
  "outputs": { "answer": "Answer" },
  "code": { "file": "src/OtherOption.tsx", "symbol": "OtherOption" },
  "change": "new",
  "body": { "nodes": [ ], "wires": [ ] }
}
```

Use one when the same pattern appears in several places. `body` is the inside, shown on
double-click; it is its own id scope and uses `pin` nodes for the block's ports. A blockType that
changes marks all its instances as affected.

## Design mode: marking a change

- `change`: `existing` (default) | `new` | `modified` | `removed`, on nodes, wires and blockTypes.
- `changeNote`: one line on what changes.
- `before` (only on `modified` items): the fields as they were. Nodes: `label`, `desc`, `inputs`,
  `outputs`, `code`, `parent`, `valueType`, and on triggers `source` and `context`. BlockTypes:
  `label`, `desc`, `inputs`, `outputs`, `code`. Wires: `from`, `to`, `op`. An empty string or
  object in `before` means the field was not there.
- A changed named type is marked in `typeInfo`: `"change": "modified"` and `"before"` with the old
  type expression. Wires that carry it show as affected.
- A `removed` wire may point at a port that only exists in `before`.
- Changing a node's `kind` = one `removed` node + one `new` node.

The viewer's **Before** hides new items and applies `before`. **After** colors new (green) and
modified (amber), and shows removed items as red dashed ghosts.

## Risks

```json
{ "id": "r1", "severity": "high", "status": "open",
  "title": "Numeric text taken as an ID",
  "detail": "…", "resolution": "…",
  "refs": ["save", "w3", "OtherOption", "OtherOption/dec"] }
```

`refs` name nodes, wires or blockTypes. Use `Type/id` for something inside a blockType body.
`severity`: `high` | `medium` | `low`. `status`: `open` | `resolved`.

## Types

### `typeInfo`

```json
"typeInfo": {
  "BookingIn": {
    "desc": "The request body of POST /bookings, validated by FastAPI.",
    "code": { "file": "api/models.py", "symbol": "BookingIn" }
  }
}
```

Optional notes on names in `types`: `desc` (one or two lines: what it is, where it comes from)
and `code`. Give them to the types that matter for understanding (request and response models,
the wizard's draft object), not to every alias. A key that is not in `types` is an error. The
viewer shows them in the Data box of every block that reads or writes the type.

### Syntax

| Syntax | Meaning |
|---|---|
| `string` `number` `boolean` `null` | primitives |
| `OptionId` | a name defined in `types` |
| `T[]` | list |
| `T?` | optional |
| `Record<K, V>` | map |
| `'option'` | string literal |
| `A \| B` or `{ "oneOf": [A, B] }` | union |
| `{ "field": "<type>" }` | object |

Wires are checked by **name first** (nominal):

| Source → target | Result |
|---|---|
| same name, or same primitive with no names | ok |
| shape fits but names differ (`number` → `OptionId`, `UserId` → `OptionId`, `T?` → `T`) | warning: same shape, different meaning |
| shape does not fit (`string` → `number`) | error |
| undefined name, unparseable type | unknown: never an error, reported as a notice |

Errors fail validation; warnings and notices don't. A warning is often exactly the risk worth
writing down.

## Files the viewer writes

Next to the diagram, the viewer writes `<subject>.layout.json` (positions from dragging blocks;
commit it), `<subject>.draft.json` (unsaved edits; while it exists, don't edit the diagram) and
`<subject>.review.json` (the other version, when a save met a changed file; merge it, then
delete it; see `workflow-edits.md`). Never write or edit these. Never commit draft or review.

## IDs

- Node, wire, blockType and risk ids share one namespace per file.
- Each blockType body is its own scope.
- Ids contain no `.` and no `/`.
