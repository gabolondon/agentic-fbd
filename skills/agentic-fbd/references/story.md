# Story files

A `story` diagram says what happens, in order. Labels and `desc` use the user's language,
unless the project's instructions (CLAUDE.md, AGENTS.md or similar) set another. Keys stay
English.

## Shape

```jsonc
{
  "version": "0.2",
  "subject": { "id": "x", "title": "…", "intent": "…", "mode": "understand", "detail": "story" },
  "nodes": [ ],
  "wires": [ ]
}
```

No `types`, `typeInfo`, `blockTypes`, `logic` or `store`. Ids have no `.`, `/` or spaces.

## Blocks

Every block has `id`, `kind`, `label` and `desc` (1-2 sentences on what it does).

| kind | Use for |
|---|---|
| `trigger` | what starts it; `source`: `user`, `schedule`, `http`, `agent` or `system` |
| `function` | a step in the code |
| `decision` | a choice; one output per branch |
| `state` | a store or table it reads or writes |
| `external` | an API or service outside the subject |
| `result` | what the user sees or what is saved |
| `group` | an area; `explored: false` until the user asks to open it |

- A `function`, `group` or `external` has `code` (`{ "file", "symbol" }`; `symbol` is
  optional, omit it for a whole file) or `ref` (a folder or free text).
- No ports, except a decision's branches, typed `any`: `"outputs": { "yes": "any", "no": "any" }`.
- An unexplored group has no ports. A group with children gets `parent: "<group>"` on each child.

## Wires

Block to block: `{ "id": "w1", "from": "start", "to": "check" }`. From a decision, name the branch:
`"from": "is-valid.yes"`. Never end a wire on a group that has children; end it on the child.

## Size

3 to 8 blocks per level, 12 at most. Put the rest in unexplored groups.

## Before validate

Answer yes to each line:
- `subject.detail` is `"story"` and no `TODO` is left?
- Every block has `label` and `desc`, in story order (trigger, steps, results)?
- Every function, group and external has `code` or `ref`?
- The only ports are decision branches, typed `any`?
- Every trigger has an outgoing wire, every result an incoming one, every block a wire?
- No `types`, `logic`, `store` or `blockTypes`?
