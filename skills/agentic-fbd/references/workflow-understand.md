Read first: references/checklist.md, references/format.md, examples/auth-gate.logic.json

# Workflow: understand one subject at `flow` or `full` detail

Goal: explain how one existing feature, section, flow, tool or pipeline works. Not the whole repo.
`flow` shows decisions and state; `full` adds the typed data on every wire.

1. **Fix the subject and its boundary.** Say in one line what is inside. What stays outside
   (APIs, databases, other modules) becomes an `external`.
   Done when: you can name the subject and its boundary.
2. **Check for an existing diagram.** `ls logic/`. If a file for this subject exists (or the user
   said `Explain "<block>" in logic/<file>`), run
   `$CLI validate logic/<id>.logic.json --check-code .`
   and fix what it reports, then go to **Deeper** below (or **Raise the detail**, if the user
   sent `Raise logic/<id>.logic.json to <level> detail`). Otherwise continue.
   Done when: you know whether the file exists.
3. **Read only that code**, in one focused pass. Find the triggers (what starts the flow), the
   state (stores, variables, tables), and the real pieces of code (handler, function, component,
   endpoint, tool). For each state, find where the data lives and whether it survives a reload,
   in the code, never a guessed category (`"Zustand store · lost on reload"`,
   `"Postgres table bookings"`).
   Done when: you can list triggers, state and 5-12 pieces of code.
4. **Create the file.** `$CLI new logic/<id>.logic.json --detail flow`, or `--detail full` when
   the user asked about types or data shapes.
   Done when: the command prints `created ...`.
5. **Write the top level only**, as a short story, replacing every `TODO`:
   - `trigger` blocks: `source` and a `context` (where it comes from, which step or mode).
   - one `group` per system or stage, then `external` blocks and the final `result` blocks.
   - each block that is real code has `code` (`file`, and `symbol` when one fits).
   - `state` blocks with their `store`.
   - sub-areas that are not the answer to the user's question: `kind: "group"`,
     `explored: false`, a `desc`; at `full`, also declared `inputs` and `outputs`.
   - at `flow`: ports only where the name matters (a decision's branches, an HTTP status),
     typed `any` unless the type is obvious; other wires go block to block (`"from": "a"`).
     No `types` needed.
   - at `full`: every wire is `node.port` and every port is typed. `types`: names for things
     that mean something (`OptionId`, not just `number`). Give `typeInfo` (`desc`, `code`) only
     to types that matter, such as request and response models.
   - HTTP responses are outputs named by status code (`"200"`, `"422"`).
   - wires, in story order.
   Done when: top level has 5-12 blocks, no `TODO`, every block is on a wire, and the ports
   match the level.
6. **Check, then validate.** Go through `references/checklist.md`. Then
   `$CLI validate logic/<id>.logic.json`. Fix every error and every `unwired-block` warning.
   Also fix the `missing-desc`, `missing-logic` and `missing-store` notices, and at `full` the
   `untyped-port` notice.
   Done when: exit code 0, no `unwired-block`, no `missing-desc`, `missing-logic` or
   `missing-store`; at `full`, no `untyped-port`.
7. **Risks.** Note fragile spots as `risks` (`id`, `severity`, `status`, `title`, `detail`,
   `refs` naming the blocks and wires involved). Validate again.
   Done when: exit code 0.
   If the answer to the user's question sits inside an unexplored group (a key decision, the
   order of checks), explore that group now with step 8 before step 9. The answer must be
   visible as blocks, not only in a `desc`.
8. **Deeper, one group at a time** (the user asked for it, or the step 2 file has an unexplored
   group they named). For group `G`:
   1. Read only the code of `G`.
   2. Add its children as new blocks with `parent: "G"`. Give each `desc` and `code`.
   3. Rewire every wire that ended on `G.port` so it ends on the child that really receives it.
      Same for wires that started on `G.port`.
   4. Delete `inputs`, `outputs` and `explored` from `G`. A group with children has no ports.
   5. Sub-areas of `G` you do not explain stay unexplored groups (with ports at `full`).
   6. Validate (step 6). Done when: exit code 0, no `unwired-block`.
   Do one group, validate, then the next one only if asked.
9. **Show it.** If `open` is not running for this file, run `$CLI open logic/<id>.logic.json` in
   the background. Give the user the URL. Say in two or three lines what the diagram shows and
   where to look (the risks, the groups still unexplored). Say its level, and at `flow` the
   message for the next one: `Raise logic/<id>.logic.json to full detail`.
   Done when: the user has the URL, the summary and the level.
10. **Changes.** When the user asks for changes in chat, edit the JSON, validate, and say what
    changed. The viewer reloads by itself.

## Raise the detail

When the user sends `Raise logic/<id>.logic.json to <level> detail`:
1. Set `subject.detail` to that level. Change nothing else yet.
2. `$CLI validate logic/<id>.logic.json`. Do every `fix:` line (to `flow`: `logic` on
   functions and decisions, `store` on states; to `full`: a port on every wire end, a real
   type on every port, `types` for the names). Add a risk only if the new detail reveals one.
   Validate again, with `--check-code .` when the file has `code`, until it is clean.
3. Say in a few lines what was added. The viewer reloads by itself.
   Done when: validate is clean and the user knows what changed.
