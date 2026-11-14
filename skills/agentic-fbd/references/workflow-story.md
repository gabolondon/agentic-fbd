Read first: references/story.md, examples/newsletter-signup.logic.json

# Workflow: understand one subject at `story` detail

Goal: what happens, in order, in 3 to 8 blocks. Not how each step works, not the data types.

1. **Fix the subject and its boundary.** Say in one line what is inside. What stays outside
   (APIs, databases, other modules) becomes an `external`.
   Done when: you can name the subject and its boundary.
2. **Check for an existing diagram.** `ls logic/`. If a file for this subject exists (or the user
   said `Explain "<block>" in logic/<file>`), go to **Deeper** below. Otherwise continue.
   Done when: you know whether the file exists.
3. **Read only that code**, in one focused pass. Find what starts it, the main steps, the
   choices, and what comes out. Note the file of each step.
   Done when: you can list the trigger, 3-8 steps and the results.
4. **Create the file.** `$CLI new logic/<id>.logic.json --detail story`
   Done when: the command prints `created ...`.
5. **Write the blocks in story order**, replacing every `TODO`: trigger, steps, choices, results.
   Follow `references/story.md`. A sub-area that is not the answer is an unexplored group with
   `ref`. Wires go block to block.
   Done when: 3-8 blocks, no `TODO`, every block is on a wire.
6. **Check, then validate.** Answer the list at the end of `references/story.md`. Then
   `$CLI validate logic/<id>.logic.json`. Do every `fix:` line. Run it again.
   Done when: it prints `ok ... (story): no issues`.
7. **Show it.** If `open` is not running for this file, run `$CLI open logic/<id>.logic.json`
   once, in the background. Copy the URL it prints.
   Done when: you have the URL.
8. **Tell the user**, in two or three lines: what the diagram shows, the URL, that it is at
   `story` detail, and the message that goes deeper:
   `Raise logic/<id>.logic.json to flow detail`
   Done when: the message is sent. Stop.

## Deeper

When the user asks to open one unexplored group `G`, stay at `story` detail:
1. Read only the code of `G`.
2. Add 3-8 children with `parent: "G"`, each with `label`, `desc`, and `code` or `ref`.
3. Move every wire that ended on `G` to the child that really receives it; same for wires
   that started on `G`.
4. Delete `explored` from `G`.
5. Validate (step 6). Done when: it prints `ok ... (story): no issues`.
Do one group, then tell the user what it added. Open the next one only if asked.
