# agentic-fbd documentation

agentic-fbd translates what you think for Claude, and what Claude proposes back for you, as
function block diagrams that you both read.

Read these pages in order the first time. After that, use them as a reference.

| Page | What it covers |
|---|---|
| [Getting started](getting-started.md) | Requirements, install, your first Understand diagram, how much detail, an overview of a repo, going one layer deeper, your first Design, committing the diagram, troubleshooting |
| [How the skill behaves](skill.md) | When Claude uses the skill, offers it or stays out, picking and raising a detail level, the three-level skill, finding the CLI, the overview request, both modes, the files it writes, the edit loop with the viewer, folding a design back after implementation |
| [The viewer](viewer.md) | Every panel and control: views as frames on one canvas, moving the camera, the two zoom stages, Pages and Layers, the address, the Detail dial, wires and data, Before / After, risks, linked diagrams, editing, the draft, Copy for agent, arranging by hand and the layout file |
| [Blocks, wires and types](blocks.md) | The detail levels, every block kind and field, ports and types, wires, groups, reusable blocks, risks, `typeInfo` and the Design marks, with a complete example |
| [CLI](cli.md) | `new`, `validate` and `open`: flags, exit codes, fix hints, grouped output, the `--json` output, and every issue code with how to fix it and the detail levels it applies to |

Reference for the format itself:

- [`format.md`](../skills/agentic-fbd/references/format.md): the exact grammar, written for the
  agent.
- [`logic.schema.json`](../skills/agentic-fbd/references/logic.schema.json): the JSON Schema.
- [Examples](../skills/agentic-fbd/examples/): two Understand diagrams (one at `story` detail, one at `full`) and one Design diagram.

Working on agentic-fbd itself: [CONTRIBUTING.md](../CONTRIBUTING.md). Reporting a
vulnerability: [SECURITY.md](../SECURITY.md).
