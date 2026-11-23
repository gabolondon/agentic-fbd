# CLI

agentic-fbd ships a small command line tool with three commands:

- `new` writes a starter diagram to fill in, at the detail level you pick.
- `validate` checks one or more diagram files and reports problems.
- `open` starts the local viewer for a diagram.

Claude runs them for you when you use the plugin. You can also run them by hand, for example in
CI or before you commit a diagram.

For the file format itself, see
[`format.md`](../skills/agentic-fbd/references/format.md). For the node kinds and their fields,
see [Blocks](blocks.md). For what you can do in the viewer, see [Viewer](viewer.md).

## Running it

The CLI is one file with no dependencies: `dist/cli.mjs`. It needs Node.js 20 or later. The
bundle is built for Node 20, and `package.json` sets `engines` to `node >=20`. On an older
Node the CLI prints `agentic-fbd: Node 20 or later is required (found v18.19.0)` and exits with 1.

**From the installed plugin.** The file sits two folders above the skill folder, inside the
plugin:

```bash
node "<plugin>/dist/cli.mjs" validate logic/auth-gate.logic.json
```

`<plugin>` is the folder where Claude Code installed agentic-fbd. When the skill cannot find
the file there, it searches for another copy, and if none exists it clones the repo to
`~/.agentic-fbd` and uses `~/.agentic-fbd/dist/cli.mjs`. See [skill.md](skill.md#finding-the-cli).

**From a clone.** Run it from the repo root. `dist/` is committed, so you do not need to build:

```bash
node dist/cli.mjs validate skills/agentic-fbd/examples/auth-gate.logic.json
```

If you change the source, run `npm run build` to rebuild `dist/`.

All examples below use `node dist/cli.mjs`. Replace it with your own path if you run the plugin
copy.

Usage and exit codes are printed by `node dist/cli.mjs --help`:

```text
Usage:
  agentic-fbd new <file.logic.json> [--detail story|flow|full] [--overview]
  agentic-fbd validate <file.logic.json>... [--check-code <repo-root>] [--json]
  agentic-fbd open <file.logic.json> [--port <n>] [--no-open]

Exit codes: 0 valid (warnings allowed), 1 invalid, 2 usage error.
```

### Exit codes

| Code | Meaning |
|---|---|
| 0 | Every file is valid. Warnings and notices do not fail validation. `--help` also exits 0. |
| 1 | At least one file has an error, a file cannot be read, or `open` could not start. |
| 2 | Usage error: no command or an unknown command, `new` without exactly one file or on a file that already exists, a `--detail` value other than `story`, `flow` or `full`, `--overview` with a `--detail` other than `story`, `validate` with no file, `open` without exactly one file, a flag that needs a value and has none (the next argument starts with `--`), an unknown flag, or a bad `--port`. |

A flag the CLI does not know is a usage error, so a typo such as `--chekc-code` fails loudly
instead of being ignored. The message is `unknown flag --chekc-code`, followed by the usage text.

## `new`

```text
node dist/cli.mjs new <file.logic.json> [--detail story|flow|full] [--overview]
```

`new` writes a small diagram that is ready to fill in, so you start from a file that already has
the right shape. It prints one line and exits 0:

```bash
node dist/cli.mjs new logic/checkout-flow.logic.json
```

```text
created logic/checkout-flow.logic.json; replace every TODO, then run validate
```

The starter has a trigger, one function and a result, wired together. Every text in it starts
with `TODO`, such as `"TODO: what starts this flow"`, so it is clear where to write. The subject
`id` is the file name without `.logic.json` (`checkout-flow` here), the mode is `understand`,
and the format version is `0.2`. The block and wire ids (`start`, `step`, `done`, `w1`, `w2`)
stay as they are, and you can rename them.

`--detail` picks the [detail level](blocks.md#detail-levels) the starter is written at, and sets
`subject.detail` to it. Without the flag, `new` writes `full`.

| `--detail` | The starter |
|---|---|
| `story` | No ports. The wires join the blocks by their bare ids (`"from": "start", "to": "step"`). The function has a `code` entry to fill in instead of `logic`. |
| `flow` | One port named `value` on each side that needs it, typed `any`. The wires join the ports (`start.value` to `step.value`). The function has two `logic` steps to fill in. |
| `full` | The same shape as `flow`, with the ports typed `string`. |

```bash
node dist/cli.mjs new logic/newsletter.logic.json --detail story
```

`--overview` writes the overview shape instead, always at `story` detail: a trigger, two
unexplored groups named `system-a` and `system-b`, and a result, wired block to block. The groups
have no ports, and each has a `ref` to fill in with its folder. Use it to map a repo as one block
per system, then explain the ones you care about in their own diagrams. `--overview` can be
combined with `--detail story`, and with no other level.

| Situation | What happens |
|---|---|
| The file already exists | `<file> already exists` on stderr, exit 2. The file is not touched. |
| `--detail` is not `story`, `flow` or `full` | `--detail must be story, flow or full` and the usage text, exit 2. |
| `--overview` with `--detail flow` or `--detail full` | `--overview is always story detail; drop --detail or use --detail story` and the usage text, exit 2. |
| The parent folder does not exist | It is created, including folders above it. |
| Not exactly one file | Usage error, exit 2. |

The starter passes every check except one: `validate` reports each text that still starts with
`TODO` as a [`placeholder`](#errors) error. So the first `validate` after `new` fails on purpose:

```bash
node dist/cli.mjs validate logic/checkout-flow.logic.json
```

```text
FAIL checkout-flow.logic.json (full): 10 errors
  error   [placeholder] placeholder text left at /subject/title: "TODO: name of the feature or flow"
           fix: replace the TODO text with the real content
  error   [placeholder] placeholder text left at /subject/intent: "TODO: what this diagram should help you understand or decide"
           fix: replace the TODO text with the real content
  error   [placeholder] placeholder text left at /nodes/0/label: "TODO: what starts this flow"
           fix: replace the TODO text with the real content
  ...
```

(The rest of the ten lines have the same shape. A `story` starter has nine `TODO` texts, an
overview starter twelve.) Replace every `TODO` text and run `validate`
again. Only `validate` checks for placeholders. `open` does not, so the viewer shows a fresh
starter without an error banner.

## `validate`

```text
node dist/cli.mjs validate <file.logic.json>... [--check-code <repo-root>] [--json]
```

You can pass several files. Each file is checked on its own, and the exit code is 1 if any of
them is invalid.

For each file `validate` runs these checks, in this order:

1. The file is read and parsed as JSON.
2. The structure is checked against the
   [JSON Schema](../skills/agentic-fbd/references/logic.schema.json).
3. If the structure is fine, it checks what the schema cannot express: ids, references, ports,
   wire types, groups, pins, block types and explanations.
4. It checks that every `see` link points at a diagram and a block that exist in the same folder.
5. With `--check-code`, it checks that every `code` reference still exists in your repo.

Some checks in step 3 depend on the file's [detail level](blocks.md#detail-levels). A `story`
file is not asked for `logic` or types, and a `full` file is not allowed bare wire ends. See
[Which checks run at which level](#which-checks-run-at-which-level).

On a structurally fine file it also reports every text that still starts with `TODO` (see
[`new`](#new)) as a `placeholder` error.

A problem is an **issue**. Each issue has a level (`error`, `warning` or `notice`), a stable
`code`, a `path` that says where it is, and a `message`. Some also have a `hint`, one line that
says what to change. A file is valid when it has no errors.

If step 2 finds errors, steps 3 to 5 do not run. Fix the schema errors first. More issues can
show up afterward.

### A valid file

```bash
node dist/cli.mjs validate skills/agentic-fbd/examples/auth-gate.logic.json
```

```text
ok   auth-gate.logic.json (full): no issues
```

The first column is `ok` or `FAIL`. Then come the file name (without its folder), the file's
detail level in parentheses, and a count of issues by severity. The exit code is 0. The detail
level is left out when the file could not be read or failed the JSON or schema check, because
then the level is not known.

### A file with an error

Here a wire reads from `verify.token`, but the block `verify` has an output named `idToken`. The
block `provider` also links to a diagram that is not in the folder.

```bash
node dist/cli.mjs validate broken.logic.json
```

```text
FAIL broken.logic.json (full): 1 error, 1 warning
  error   [unknown-port] wire "w2" from "verify.token": "verify" has no output "token" (outputs: idToken)
           fix: use one of: idToken
  warning [link-missing-file] "provider" links to billing.logic.json, which is missing or unreadable next to this file
```

The exit code is 1. Each issue line is `level [code] message`. Look the code up in the
[issue codes](#issue-codes) table. When an issue has a fix hint, it is printed under the issue as
a `fix:` line:

```text
FAIL broken.logic.json: 1 error
  error   [schema] document: unknown field "title"
           fix: move it to "subject.title"
```

### Many issues

With 10 issues or fewer, `validate` prints one line per issue, as above. With more, it groups
them by code so you fix the cause and not every line. The groups come in this order: errors
first, then warnings, then notices. Among errors, the ones that cause others come first
(`json`, `read`, `schema`, `duplicate-id`, `unknown-node`, `missing-port`,
`wire-on-explored-group`, `unknown-port`), then the rest, the largest group first. Among warnings,
`unwired-block` comes first. Each group shows a header with its count, the first three issues with
their `fix:` line, and how many were left out.
`--json` is not grouped: it always lists every issue.

Here a wire ends at `pars`, a typo for `parse`, 40 times, and 30 more wires start at `parse`
without naming a port. One block, `audit`, has no wire at all:

```text
FAIL many-errors.logic.json (full): 70 errors, 1 warning
  error [unknown-node] × 40
    wire "u1" to "pars.item": node "pars" does not exist
      fix: did you mean "parse"? Otherwise add a node with id "pars"
    wire "u2" to "pars.item": node "pars" does not exist
      fix: did you mean "parse"? Otherwise add a node with id "pars"
    wire "u3" to "pars.item": node "pars" does not exist
      fix: did you mean "parse"? Otherwise add a node with id "pars"
    … 37 more
  error [missing-port] × 30
    wire "m1" from "parse": only state nodes may be referenced without a port; use "parse.<port>"
      fix: use "parse.<port>"; outputs of parse: value
    wire "m2" from "parse": only state nodes may be referenced without a port; use "parse.<port>"
      fix: use "parse.<port>"; outputs of parse: value
    wire "m3" from "parse": only state nodes may be referenced without a port; use "parse.<port>"
      fix: use "parse.<port>"; outputs of parse: value
    … 27 more
  warning [unwired-block] × 1
    function "audit" is not connected to any wire
      fix: wire it, or remove it if it is not part of this flow
```

Fix the first group, run `validate` again, and the rest often disappears.

### Several files

```bash
node dist/cli.mjs validate good.logic.json missing.logic.json
```

```text
ok   good.logic.json (full): no issues
FAIL missing.logic.json: 1 error
  error   [read] cannot read file: ENOENT: no such file or directory, open 'missing.logic.json'
```

The exit code is 1 because one file failed.

### `--check-code <repo-root>`

Diagrams point at real code with `code: { "file": ..., "symbol": ... }`. Code moves. With
`--check-code`, `validate` looks each reference up under the repo root you give and warns when:

- the file does not exist, or
- the file exists but the symbol does not appear in it (a plain text search, not a parser).

```bash
node dist/cli.mjs validate good.logic.json --check-code repo
```

```text
ok   good.logic.json (full): 3 warnings
  warning [stale-code] "verify" points to readSessionCookie in server/auth/session.ts, but that symbol does not appear in the file
  warning [stale-code] "proxy" points to handleRequest in server/proxy.ts, but that symbol does not appear in the file
  warning [stale-code] "access-log" points to server/audit.ts, which does not exist
```

These are warnings, so the exit code stays 0. Things to know:

- Paths in `code.file` are resolved against `<repo-root>`, not against the diagram's folder.
- Nodes and block types marked `change: "new"` are skipped. Their code does not exist yet.
- Block types, nodes inside block bodies and `typeInfo` entries are checked too.
- Only files inside the repo root are read. An absolute `code.file`, or one that leaves the root
  (with `..` or through a symlink), gets a `code-outside-root` warning and is not opened.
- The flag needs a value. `--check-code` with nothing after it, or followed by another flag such
  as `--json`, is a usage error (exit 2). Write the root right after the flag.

### `--json`

`--json` prints the result as JSON instead of text. With one file you get one object. With
several files you get an array of those objects.

```bash
node dist/cli.mjs validate broken.logic.json --json
```

```json
{
  "file": "broken.logic.json",
  "valid": false,
  "issues": [
    {
      "level": "error",
      "code": "unknown-port",
      "path": "w2",
      "message": "wire \"w2\" from \"verify.token\": \"verify\" has no output \"token\" (outputs: idToken)",
      "hint": "use one of: idToken"
    },
    {
      "level": "warning",
      "code": "link-missing-file",
      "path": "provider",
      "message": "\"provider\" links to billing.logic.json, which is missing or unreadable next to this file"
    }
  ],
  "detail": "full"
}
```

| Field | Type | Meaning |
|---|---|---|
| `file` | string | The path exactly as you passed it. |
| `valid` | boolean | `false` when there is at least one error. |
| `issues` | array | Every issue found. Empty when there are none. |
| `issues[].level` | `"error"` \| `"warning"` \| `"notice"` | Severity. |
| `issues[].code` | string | Stable code. Safe to match on in scripts. |
| `issues[].path` | string | Where the problem is: a node, wire or risk id, a `blockType/id` path, a `types/Name` path, or a JSON pointer such as `/version` for schema errors. `/` means the whole file. |
| `issues[].message` | string | Human-readable text. Do not match on it, it can change. |
| `issues[].hint` | string, optional | One line saying what to change to fix the issue. Text mode prints it as the `fix:` line. Issues without a hint have no `hint` key. |
| `detail` | `"story"` \| `"flow"` \| `"full"`, optional | The file's detail level. Missing when the file could not be read or failed the JSON or schema check. |

The exit code is the same as in text mode: 0 when every file is valid, 1 otherwise.

## `open`

```text
node dist/cli.mjs open <file.logic.json> [--port <n>] [--no-open]
```

`open` starts a small web server for one diagram and opens the viewer in your browser. It prints
the address and keeps running until you press Ctrl+C:

```text
agentic-fbd: http://127.0.0.1:47911/
watching skills/agentic-fbd/examples/auth-gate.logic.json (valid); press Ctrl+C to stop
```

| Flag | Meaning |
|---|---|
| `--port <n>` | The port to listen on, from 0 to 65535. The default is 0, which picks a free port. Anything else is a usage error (exit 2). |
| `--no-open` | Print the address but do not start a browser. Use it on a server, in CI or in a script. |

Other things to know:

- **Local only.** The server binds to `127.0.0.1`. Other machines on your network cannot reach it.
- **Invalid files still open.** The viewer shows the errors in a banner, so you can see what is
  wrong. The line above says `has errors, shown in the viewer`.
- **Live reload.** The server watches the diagram's folder. When the file changes on disk, for
  example because Claude edited it, the viewer reloads it. No browser refresh is needed.
- **Other diagrams in the folder.** Every `*.logic.json` next to the file you opened is served,
  so a `see` link from one diagram to another opens inside the same viewer.
- **Missing file.** `open` prints `<file> does not exist` and exits 1. If the viewer was not
  built (`dist/viewer` is missing) it asks you to run `npm run build` and exits 1.
- **Port in use.** `open` prints `cannot start the server: listen EADDRINUSE ...` and the exit
  code is 1. If the command does not return to your prompt, press Ctrl+C. Pick another port or
  use `--port 0`.

### Files next to the diagram

The viewer is the only thing that writes these files. All of them sit in the same folder as the
diagram, and their names come from the diagram's file name. For `auth-gate.logic.json`:

| File | Written when | What it holds |
|---|---|---|
| `auth-gate.layout.json` | You drag blocks or frames, or use **Auto layout** | Block positions per view and the places of the frames on the page (version `0.2`; see [the layout file](viewer.md#the-layout-file)). The diagram has no coordinates. Commit it with the diagram if you want the same arrangement for everyone. Clearing the layout deletes the file. |
| `auth-gate.draft.json` | You edit in the viewer | Your unsaved edits, plus a copy of the diagram as it was when editing started. Deleted on **Save**. |
| `auth-gate.review.json` | You **Save**, and the diagram had changed on disk since you started editing | The version that was on disk. Your version still wins in `auth-gate.logic.json`. The review file is kept so the agent can compare the two. |

Notes:

- None of these names end in `.logic.json`, so they are not listed as diagrams.
- **Save** is refused while the edited diagram has errors.
- The agent never writes these files. See [Viewer](viewer.md) for how editing works.

## Issue codes

Every code that `validate` can report, from the schema check and the integrity checks in
`packages/core/src/validate`, plus the link and code checks in `packages/cli/src`.

Levels:

- **error**: the file is invalid. `validate` exits 1.
- **warning**: something is probably wrong, but the file is valid.
- **notice**: a hint about quality. The file is valid.

Most codes apply to every file. The ones that depend on the file's detail level say so in their
row, and the [table at the end](#which-checks-run-at-which-level) lists them per level.

### Errors

| Code | What it means | How to fix it |
|---|---|---|
| `read` | The file cannot be read (missing, no permission). | Check the path you passed. |
| `json` | The file is not valid JSON. | Fix the syntax at the position in the message. A missing comma or quote is the usual cause. |
| `placeholder` | A text anywhere in the file starts with `TODO`. It is left over from `new`. The `path` is a JSON pointer to the text. Only `validate` reports it, not the viewer. | Replace the text with the real content. |
| `schema` | The structure breaks the JSON Schema: a missing required field, an unknown field, a wrong value, a wrong type. The `path` is a JSON pointer. | Fix the field named in the message. See [`format.md`](../skills/agentic-fbd/references/format.md) and [Blocks](blocks.md). While there are schema errors, the other checks do not run. |
| `duplicate-id` | Two things share an id. At the top level, nodes, wires, block types and risks share one set of ids. Inside a block type body, nodes and wires share another. | Rename one of them, and update every wire or `parent` that uses the old id. |
| `unknown-parent` | A node has `parent` (or `before.parent`) naming a node that does not exist. | Fix the id, or remove `parent`. |
| `parent-not-group` | `parent` names a node that is not a `group`. | Point `parent` at a group, or change that node to a group. |
| `parent-cycle` | Groups are nested in a loop (A inside B inside A). | Break the loop by changing one `parent`. |
| `unknown-blocktype` | An `instance` has `of` naming a block type that is not in `blockTypes`. | Fix the name, or add the block type. |
| `pin-outside-body` | A `pin` is at the top level. Pins are only allowed inside a block type `body`. | Move the pin into a block type body, or use another kind. |
| `pin-see` | A `pin` has `see`. | Remove `see` from the pin. Put the link on the instance or on a block. |
| `pin-ports` | A pin does not have exactly one port: an output for a block input, or an input for a block output. | Give the pin one port. |
| `pin-mismatch` | A pin stands for a block input or output that the block type does not declare, or the pin's type differs from the declared type. | Make the pin's port name and type match the block type's `inputs` or `outputs`. |
| `body-cycle` | A block type contains an instance of itself, directly or through other block types. | Remove the loop. A block cannot be built out of itself. |
| `unexplored-with-children` | A group has `explored: false` but also has children. | Remove `explored`. A group with children is explored. |
| `group-ports-and-children` | A group has children and also declares `inputs` or `outputs`. | Rewire its wires to the children and remove the ports from the group. |
| `ports-on-explored-group` | A group declares ports but is not marked `explored: false`. | Mark it `explored: false`, or remove the ports. Only unexplored groups declare ports. |
| `unknown-node` | A wire end names a node that does not exist (in a block type body, that body is searched). | Fix the id in `from` or `to`, or add the node. |
| `missing-port` | Only in a `full` file. A wire end names a node by its bare id, and the node is not a `state`. In a `full` file only states can be referenced by id alone. In a `story` or `flow` file a bare id is allowed: it joins the blocks as a whole. | Write `node.port`. The `fix:` line lists the node's ports, or says to declare them when it has none. |
| `wire-on-explored-group` | At every level. A wire end names, by its bare id, a group that has children. A wire never ends on an explored group: it ends on the block inside that does the work. | Wire it to the child that really sends or receives. The `fix:` line lists the children. |
| `state-port` | A wire end writes `state.port`. States have no ports. | Use the state's id alone. |
| `unknown-port` | A wire end names a port that the node does not have. The message lists the ports it does have. | Fix the port name, or declare the port on the node. |
| `type-mismatch` | In a `flow` or `full` file. A wire connects two types of different shape, for example `string` into a number. In a `flow` file it is checked only where both ends have a type other than `any`. | Fix the type on one side, or change the wiring. If one side is a named type, check its definition in `types`. |
| `unknown-ref` | A risk lists in `refs` a node, wire, block type or body item that does not exist. | Fix the id in `refs`. Use `BlockType/id` for items inside a block type body. |
| `unknown-focus` | `subject.focus` is not the id of a group or an instance at the top level. | Point `focus` at a group or instance, or remove it. |
| `unknown-type-info` | `typeInfo` describes a type that is not in `types`. | Add the type to `types`, or remove the `typeInfo` entry. |

### Warnings

| Code | What it means | How to fix it |
|---|---|---|
| `type-meaning` | In a `flow` or `full` file, checked like `type-mismatch`. A wire fits by shape, but the type names differ, for example a plain `number` into a named `OptionId`. | Check the two types mean the same thing. If so, use the same named type on both ends. If not, rewire. |
| `unwired-block` | A top-level block has no wire: a trigger with no outgoing wire, a result with no incoming wire, or any other block (a group counts its children) with no wire at all. Blocks marked `change: "removed"`, pins and block type bodies are not checked. | Wire it, or remove it if it is not part of this flow. |
| `link-self` | A `see` link points at the diagram's own file. | Link to another diagram, or remove `see`. |
| `link-missing-file` | A `see` link names a diagram that is missing or unreadable in the same folder. | Fix the file name, create the diagram, or remove `see`. |
| `link-missing-node` | A `see` link of the form `file#block` names a block that the other diagram does not have. | Fix the block id, or drop the `#block` part. |
| `stale-code` | With `--check-code`: a `code` reference points at a file that does not exist, or at a symbol that does not appear in the file. | Update `code.file` or `code.symbol` to match the repo. For a new block, mark it `change: "new"` and the check skips it. |
| `code-outside-root` | With `--check-code`: a `code.file` is an absolute path, or resolves outside the repo root (with `..` or through a symlink). The file is not read. | Make `code.file` a path relative to the repo root, inside it. |

`link-*` warnings are reported on every `validate` run. `stale-code` and `code-outside-root` only
appear with `--check-code`.

### Notices

| Code | What it means | How to fix it |
|---|---|---|
| `missing-desc` | Some blocks have no `desc`. The message counts them and lists up to six ids. Pins and instances are not counted. The `path` is the first one. | Add a one or two sentence `desc` saying what the block does. |
| `missing-logic` | In a `flow` or `full` file. Some `function` and `decision` blocks, or block types, have no `logic` guide. | Add `logic`, a short step-by-step of how the block works. |
| `missing-store` | In a `flow` or `full` file. Some `state` blocks have no `store`. | Add `store`: where the data lives (a table, a cache, a variable). |
| `similar-store` | A new state (`change: "new"`) holds the same type as an existing state. | If it holds the same data, reuse the existing state. If not, ignore the notice. |
| `before-unused` | A node has `before` but is not marked `change: "modified"`, so `before` is ignored. | Set `change` to `modified`, or remove `before`. |
| `undefined-type` | In a `flow` or `full` file. A type name is used but is not in `types`. It is treated as opaque, so wires using it are not checked in depth. | Define the type in `types`, or ignore the notice if opaque is intended. |
| `untyped-port` | Only in a `full` file. Some ports are typed `any`: on blocks, on block types, or inside block type bodies. One notice lists them all as `node.port` (`Type/node.port` inside a body), up to six and then how many more. The `path` is the first block. `any` is fine at `story` and `flow`, so a file raised to `full` reports every port it still has to type. | Replace `any` with the type each port really carries, and name the type in `types` when it means something. |
| `too-many-blocks` | Only in a `story` file. One level has more than 12 blocks: the top level, or the children of one group. Pins are not counted. There is one notice per level that is too big. The `path` is the group id, or empty for the top level. | Move related blocks into an unexplored group, so each level keeps 12 or fewer. |
| `above-detail` | Only in a `story` file. The file holds something a story does not show: `types`, `typeInfo` or `blockTypes`, `inputs` on any block, or `outputs` on a block that is not a decision. A decision's outputs are its branches, and they are the only ports a story has. One notice lists what was found. The `path` is the first item. | Remove it, or raise `subject.detail` to `flow` if the diagram needs it. |
| `missing-code` | Only in a `story` file. Some `function`, `group` or `external` blocks have neither `code` nor `ref`, so the reader cannot find them in the repo. One notice counts them and lists up to six ids. The `path` is the first one. | Add `code` (a file, and a symbol if there is one) or `ref` (a folder, or free text) to each. |

### Which checks run at which level

Every other code applies to every file, whatever its level. These depend on it:

| Code | `story` | `flow` | `full` |
|---|---|---|---|
| `missing-port` (a bare wire end on a block that is not a state) | no | no | error |
| `wire-on-explored-group` | error | error | error |
| `type-mismatch`, `type-meaning` | no | only where both ends have a type other than `any` | yes |
| `undefined-type` | no | yes | yes |
| `missing-logic`, `missing-store` | no | yes | yes |
| `missing-code` | notice | no | no |
| `too-many-blocks` | notice | no | no |
| `above-detail` | notice | no | no |
| `untyped-port` | no | no | notice |

A file without `subject.detail` is `full`. When a file is raised to the next level, `validate`
reports what the new level is missing (`missing-logic` and `missing-store` for `flow`;
`missing-port`, `untyped-port` and the type checks for `full`), and each issue's `fix:` line says
what to add.

## Using `validate` in CI

`validate` exits 1 on errors, so it works as a gate. A warning does not fail the build. To fail
on warnings too, use `--json` and check the issues yourself:

```bash
node dist/cli.mjs validate logic/*.logic.json --check-code . --json > report.json
```

With several files the output is an array, so a script can count issues per level across all of
them.
