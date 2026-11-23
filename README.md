# agentic-fbd

Website: https://afbd.gabocodes.com

**Translate what you think for Claude. Understand what it answers.**

agentic-fbd is a two-way translation between what you have in mind and what Claude proposes.
Both sides meet in a **function block diagram**: the block language used to program PLCs, with
typed inputs and outputs, wires, and layers you open with a double-click. You read it in a live
local viewer that shows every layer on one canvas, and Claude reads it as an exact guide.

![A design diagram: an "Other" option with free text added to a questionnaire wizard](docs/images/viewer-design.png)

## Both directions

**From your head to Claude.** Say what you want, or correct a block, a wire or a type in the
diagram. The diagram is a structured format in Claude's own terms, so Claude follows it to the
letter instead of guessing what you meant from a paragraph.

**From Claude to you.** What Claude understands about your code, or plans to build, comes back as
a diagram you read in minutes: the blocks, the data each one reads and writes, where that data
lives, and what a change touches. If it isn't what you had in mind, you see it at a glance and
fix it before any code is written.

When the change ships, the diagram stays next to the code as living documentation, so the next
person or the next agent session starts from the logic instead of rereading everything.

### A real example

A multi-step questionnaire stored selected options by numeric id. Later an "Other" option with
free text was added. When someone typed a number (an age, a year), the code read it as an
option id and saved the wrong answer. The same pattern appeared in many steps and at different
depths of the question tree, so the bug was hard to find.

In agentic-fbd, "Other" is one **reusable block** with several instances. The wire that carries
a bare `number` into an `OptionId` port is flagged, because it fits by shape but means something
else. The **Before / After** view shows exactly what the change touches, so the plan was
corrected before any code changed.

## Two modes

| Mode | Use it to | What you get |
|---|---|---|
| **Understand** | Explain an existing feature, flow, tool or pipeline | A top-level diagram. Unexplored areas stay closed until you ask Claude to go one layer deeper |
| **Design** | Propose a feature or change on top of that understanding | New, modified and removed blocks marked, a Before/After toggle, and the risks Claude found |

They chain: understand an area first, then design on the same diagram. After the change is
implemented, the diagram is folded back into an Understand diagram and committed next to the
code.

## Three levels of detail

A diagram is written at one of three levels: **story** (what happens, in order, in a handful of
blocks), **flow** (how it works: decisions, steps and state) or **full** (every wire carries a
named, checked type). Claude picks the lowest level that answers your question, tells you which
one it used, and gives you the message that adds detail, such as
`Raise logic/authorization.logic.json to flow detail`. The **Detail** dial in the viewer shows a
diagram at a lower level without changing the file.

![An understand diagram with an unexplored group and a ready-to-copy request for the agent](docs/images/viewer-understand.png)

## Install

agentic-fbd is a [Claude Code](https://claude.com/claude-code) plugin. It needs Node.js 20 or
later. Nothing is installed into your projects: the viewer and the CLI ship prebuilt.

```text
/plugin marketplace add gabolondon/agentic-fbd
/plugin install agentic-fbd@agentic-fbd
```

If you installed the plugin under its old name, remove it first with
`/plugin uninstall logic-builder@logic-builder` and `/plugin marketplace remove logic-builder`,
then install it again as above.

To work on the plugin itself, load it straight from a checkout:

```bash
claude --plugin-dir /path/to/agentic-fbd
```

Installed plugins run from a cached copy, so reinstall after pulling a new version.

## Use

Ask Claude Code in plain words:

- "Give me a high-level overview of this repo as a logic diagram."
- "Explain how authorization works here, with a logic diagram."
- "Design adding an 'Other' option to the questionnaire as a logic diagram before we plan it."
- "Go one layer deeper into the token check."
- "Raise logic/authorization.logic.json to flow detail."

Claude writes `logic/<subject>.logic.json` in your repo, validates it, and opens the viewer.
Ask for changes in the chat and the viewer updates live. For a design with non-trivial logic that
you didn't ask to diagram, Claude offers the diagram in one line and waits for your yes. For
simple tasks it doesn't offer it at all.

## Documentation

- [Getting started](docs/getting-started.md): install, a first Understand diagram, a first
  Design, committing the diagram, troubleshooting.
- [How the skill behaves](docs/skill.md): when Claude uses it, the overview request, both modes,
  how the skill is organized, the files it writes, the edit loop with the viewer.
- [The viewer](docs/viewer.md): the canvas of frames, moving around, Pages and Layers, every
  control, editing, Copy for agent, arranging by hand.
- [Blocks, wires and types](docs/blocks.md): the detail levels, every block kind and field, with
  a complete example.
- [CLI](docs/cli.md): `new`, `validate` and `open`, exit codes, and every issue code with the
  detail levels it applies to.

The format is one JSON file per subject, with no coordinates; the viewer lays everything out.
The exact grammar is in [`format.md`](skills/agentic-fbd/references/format.md), the JSON Schema
in [`logic.schema.json`](skills/agentic-fbd/references/logic.schema.json), and three complete
diagrams (two at `full` detail, one at `story`) in [`skills/agentic-fbd/examples/`](skills/agentic-fbd/examples/). The design document
is [`docs/superpowers/specs/2026-10-18-logic-builder-design.md`](docs/superpowers/specs/2026-10-18-logic-builder-design.md).

## Contributing

Setup, the checks a pull request must pass and the project rules are in
[CONTRIBUTING.md](CONTRIBUTING.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Gabriel Londoño

The viewer bundles the Inter typeface by Rasmus Andersson (SIL Open Font License 1.1).
