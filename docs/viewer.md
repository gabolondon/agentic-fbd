# The viewer

The viewer is a local web page that draws a `*.logic.json` file as a Function Block Diagram. You
read the diagram, ask questions about it, and fix what looks wrong before any code is written.
You can also change it: rename blocks, edit types, leave notes, and send the result back to the
agent.

This page covers every control in the viewer. For the blocks and wires themselves, see
[the blocks page](blocks.md). For the file format, see
[`format.md`](../skills/agentic-fbd/references/format.md).

## Opening it

Claude opens the viewer for you after it writes a diagram. To open one yourself, run the CLI
from the plugin or from a clone of the repo:

```bash
node dist/cli.mjs open logic/auth-gate.logic.json
```

The viewer serves on `127.0.0.1` only and reloads when the file changes on disk. If you ask for
a change in the chat, the diagram updates in front of you. The [CLI page](cli.md) lists the
flags (`--port`, `--no-open`). How the agent decides when to write or offer a diagram is on the
[skill page](skill.md).

The address remembers where you are, so a reload puts you back there. See
[The address](#the-address).

## The screen

![The viewer in Understand mode, with an unexplored group selected](images/viewer-understand.png)

The screen has four parts:

- **Left bar**: the page title and mode, the diagrams in the folder (**Pages**) and the tree of
  the diagram on screen (**Layers**).
- **Top bar**: the view you are on, plus the controls that apply to the whole diagram.
- **Canvas** in the middle: every view of the diagram, each in a frame. Zoom with the mouse wheel
  or the zoom buttons in the bottom left corner: zoom in, zoom out, and a third that fits the whole
  page, the same as **Fit page** in the top bar. Drag the background to pan.
- **Side panel** on the right: opens when you click a block or wire, or the **Risks** button.

## Reading a diagram

### Views and frames

A diagram is made of layers. Each layer you can open is a **view**, and the canvas shows every
view of the diagram at once, each inside a frame with its name above it, the way a design tool
shows the frames of a page.

A diagram has these views:

- **the top level**, named after the subject. Its frame has a header with the subject's intent
  and its scope (`Scope · ...`);
- **one per group drawn as a closed box**, at any depth;
- **one per reusable block that has a body**, whatever the number of its instances. Its name has
  the `◆` icon.

A group small enough to fit in its parent is drawn inline, as a dashed frame around its children
(up to 25 blocks per view). It is not a view of its own, just a layer of the view that holds it.
A larger group is drawn as a closed box, and its contents are in its own view.

The frames sit as a tree: the top level first, each child view below its parent, siblings left
to right in the order their boxes appear in the parent. The views of reusable blocks go in a row
at the end. A faint dashed line runs from a closed box to the frame of its view, so the tree
stays visible when you zoom out. Frames never overlap.

Which views exist depends on the **Detail** dial and on **Before / After**: at **Story** every
group is a closed box, so a diagram has more views than at **Full**. The frames and the Layers
tree are rebuilt together on every change, so they always agree.

Inside a view, a wire that comes from or goes to something in another view ends in a boundary
pin with the name of the outside end. Its tooltip says where the wire comes from or goes to.
The pins of a reusable block's view are the block's own ports.

### Moving around

Moving around is moving the camera over the page. A click selects and never changes the zoom; a
double-click zooms to something.

| Action | Result |
|---|---|
| Click a block | Selects it and opens its panel. If it is partly off screen, the camera pans just enough to show it. |
| Click a frame name | Selects the frame. |
| Double-click a closed box or a reusable block | The camera fits that block's view. |
| Double-click an unexplored group | Opens its panel. |
| Double-click the label of a group drawn inline | The camera fits its dashed frame. |
| Double-click a frame name | The camera fits that view. |
| Click a labeled flag | Highlights the other end of the wire, and pans only if it is off screen. |
| Double-click a labeled flag | The camera fits the flag and the other end. |
| Double-click a boundary pin | The camera fits both ends of the wire, in the two frames, and highlights the other end. The pin's panel has a **Show the other end** link that does the same. |
| **Esc** | One step back: clears the selection, then closes the side panel, then fits the parent view, then the whole page. |
| **Shift+1** | Fits the whole page. |
| **Shift+2** | Fits the current view. |
| **↑ Parent** in the top bar | Fits the parent view. |
| Click a risk | The camera goes to the view that shows it and highlights what it points at. |

The **current view** is the frame under the center of the screen. The top bar names it, its frame
is outlined, and the Layers tree highlights its row. While the whole page is fitted, there is no
current view and the top bar shows the diagram's title.

The view of a reusable block has no single parent: **Esc** and **↑ Parent** go back to the view
of the instance you double-clicked, or to the view of its first instance.

Fitting one view never zooms out so far that labels are unreadable. Fitting the whole page has
no such limit: far out, the page turns into a map.

### Two zoom stages

![The landing page diagram at Story detail, the whole page fitted and drawn as a map](images/viewer-map.png)

- **Read**, closer in: everything the **Detail** dial allows.
- **Map**, far out: blocks are plain shapes in the color of their kind, with no text and no
  ports, and wires are thin. Frame names keep a fixed, readable size on screen. Change marks and
  open-risk dots stay, so the map shows where a design changes things.

The switch only changes how things are drawn; nothing moves. The page becomes a map below a zoom
of 35% and reads again above 42%, so it does not flicker when you zoom around the threshold.

### The left bar

From top to bottom:

- **Header.** The diagram's title and a chip that says **Understand** or **Design**.
- **Pages.** Every `*.logic.json` file in the folder, also when there is only one. The one on
  screen has a filled marker. Click another to open it. A small dot next to a page means it has
  unsaved edits (see [Draft](#the-draft-save-and-discard)).
- **Layers.** The tree of the diagram on screen: its views, and inside each view its blocks and
  inline groups.
  - A view row has a `#` icon (`◆` for the view of a reusable block) and bold text.
  - A group drawn inline has the group icon and holds its children.
  - A block row has the icon of its kind. A group you haven't explored yet is in italics.
  - Two kinds of dot may appear on a row: a change mark (new, modified, removed or affected), in
    a Design diagram in the **After** view, and an **Open risk** dot (a hollow ring).

**Click a row** to select it (a block opens its panel). If it is off screen, the camera pans just
enough to show it. The zoom does not change. **Double-click a row** to fit it (a view or an inline
group) or to center on it (a block). The arrow on a row opens or closes it. The current view
opens by itself, and so does the way to the selected row.

The **☰** button at the left of the top bar hides or shows the left bar (**Hide layers** and
**Show layers**).

### The top bar

From left to right:

| Control | What it does |
|---|---|
| **☰** | Hides or shows the left bar. |
| **↑ Parent name** | Fits the parent view. Its tooltip says **Fit the parent view: <name> (Esc)**. Shown only when the current view has a parent. |
| View name (bold) | The current view. While the whole page is fitted, the diagram's title. |
| **offline** | Shown when the viewer lost its connection to the local server. The diagram on screen is the last one it received. |
| **layout not saved** | Shown when the arrangement you made by hand could not be written. It is kept until you reload. |
| **Auto layout** | Shown only when the **Detail** dial is on the file's own level and there is something placed by hand to undo: the positions in the current view, or, with the whole page fitted, the places of the frames. See [Arranging by hand](#arranging-by-hand). |
| **Story** / **Flow** / **Full** | The **Detail** dial: how much of the diagram is on screen. It starts on the level the file was written at. See [Detail](#detail). |
| **Before** / **After** | Shown only for a Design diagram. See [Before and After](#before-and-after). |
| **Risks** and a count | Shown only when the diagram has risks. The count is the number of open risks. Click to open the risk list. |
| Fit page | Fits the whole page (**Shift+1**). |
| **?** | The legend and the keyboard shortcuts. |

The **?** popover shows the icon of each block kind (Trigger, Function, State, Decision,
External, Result, Reusable block, Group) and of a view, the wire colors (**new**, **modified** and
**removed** in a Design diagram, **type meaning differs**, **type mismatch**), and the keyboard
shortcuts. It closes with **Esc** or a click outside it.

If the file on disk has validation errors, a banner appears under the bar: `N validation errors
in <file> — showing the last valid version`, with the first eight messages. The viewer keeps
showing the last version that was valid. Fix the file (or ask the agent) and the banner goes.

### The address

The address names the diagram, the view, the Before/After choice and the position of the
**Detail** dial, so a reload puts you back where you were:

| Address | Shows |
|---|---|
| `#/`, or nothing | The whole page. |
| `#/.` | The top-level view. |
| `#/group-id`, `#/outer/inner` | The view at that path. A path to a group drawn inline shows the frame of that group in the view that holds it. A path that no longer exists shows the top-level view. |
| `?mode=before` | The Before view of a Design diagram. |
| `?file=other.logic.json` | Another diagram of the folder. |
| `?detail=flow` | The position of the **Detail** dial. |

For example: `#/billing?mode=before&file=other.logic.json&detail=flow`. While the whole page is
fitted, the address names no view. An address that asks for more detail than the file has, such
as an old link to a file that was written again at a lower level, shows the file at its own
level.

Opening a diagram with nothing in the address fits the whole page. A diagram with only one view
shows that view, readable. A Design diagram with a `focus` fits the view that holds it (or the
dashed frame of the focus, when it is drawn inline).

A live reload never moves the camera. Changing the **Detail** dial or **Before / After** keeps
the current view when it still exists, and fits the whole page when it does not.

### Detail

Every diagram is written at one of three [detail levels](blocks.md#detail-levels): **Story**
(what happens, in order), **Flow** (how it works, with decisions and state) or **Full** (the
typed data on every wire). The **Detail** dial in the top bar shows the three of them. It starts
on the file's own level.

**A level at or below the file's** is a view of the same file. Click it to see less of the
diagram without changing the file. A Full diagram can be read as a Flow or a Story, and a Flow
diagram as a Story:

| On screen | Story | Flow | Full |
|---|---|---|---|
| Ports | Hidden. A decision keeps its branch names. | Names | Names |
| Wires | One per pair of blocks | As written | As written |
| Types, type colors, type warnings, types in wire tooltips | Hidden | Hidden | Shown |
| Groups | Always closed boxes, each with a view of its own | Drawn inline when the view is small enough | Drawn inline when the view is small enough |
| Block panel | **What it does**, **Code**, **Risks**, **Note for agent** | Adds **How it works**, the trigger's **Context**, **Where it lives** for a state, and the **Inputs** and **Outputs** port names | Adds the types and the **Data** box, which takes the place of the port lists and **Where it lives** |
| Change marks and risk dots | Shown | Shown | Shown |

Changing the level clears the selection and the highlight and closes the side panel. A type that
is `any` is shown as no type at every level.

**A level above the file's** cannot be shown, because the file does not hold that detail. Its
label is shown in a muted color. Clicking it opens a small popover under the dial: **This
diagram was written at Story detail. Ask the agent to add more:**, then the request and a
**Copy for agent** button. The request names the file and the level:

```text
Raise logic/newsletter.logic.json to flow detail
```

Paste it into Claude Code. The agent adds the detail to the same file, and the viewer reloads.
The popover closes with **Esc**, with a click outside it, or with a second click on the same
level.

If you have not moved the dial, it follows the file: when the agent raises the file to Flow, the
dial moves to Flow. If you set it yourself, it stays where you put it. Opening another diagram
starts it again on that diagram's own level.

### Blocks on the canvas

Each block has a kind icon, a name, and its input ports on the left and output ports on the
right. A state is drawn as a store with its own shape. Small marks can appear on a block:

| Mark | Meaning |
|---|---|
| Amber dot | **Open risk** on this block, or **Open risk inside** it. |
| Fainter amber dot | **Changes inside**: something inside a group changed (Design, After view). |
| **↗** | The block is explained in another diagram. The tooltip names it. |
| **✎** | The block has a note for the agent. The tooltip shows the note. |
| Hatched fill and **unexplored** | An unexplored group. See [Unexplored groups](#unexplored-groups). |

### Wires

- **Hover** a wire to see a tooltip: the type name, its full shape, whether it reads or writes a
  state, and where it goes (`from → to`). Below **Full** detail the tooltip has no type. If several wires are drawn as one line, the tooltip
  adds `(+N more)`. It also says when a wire is removed by the change, when the types fit by
  shape but differ in meaning (**Fits by shape, but the types differ in meaning.**, with a
  **!** on the wire), and when they are incompatible (**Incompatible types.**).
- **Click** a wire to open its panel. It shows the wire's name (`from → to`), what it
  **Carries** (the type, which can be expanded to its fields, at **Full** detail only), its **Operation** when it reads
  or writes a state, and a **Note for agent**. In the After view you can also remove it. See
  [Changing a diagram](#changing-a-diagram).

#### Labeled connectors

A wire is a line. As on an electrical schematic, a wire that would be hard to follow is drawn
differently: as a pair of arrow flags, one next to the output (**Goes to X**) and one next to
the input (**Comes from Y**). The viewer does this when a wire is very long, loops far back, or
crosses several others. If a flag stands for several blocks, it shows a **⋯** icon.

**Click a flag** to see the other end: the viewer highlights the block or blocks it points at,
and pans only if they are off screen. **Double-click** the flag to fit the flag and the other end
on screen. A diagram can force a line or flags on a wire with `draw` (see
[`format.md`](../skills/agentic-fbd/references/format.md)).

### The block panel

Click a block to open its panel on the right. Sections appear only when they have content.

- **Kind** (Trigger, Function, Reusable block, ...), then the block's name. In a Design diagram,
  a tag next to the name says **new**, **modified**, **removed** or **affected** in the After
  view.
- **What it does**: a one-line description.
- **How it works**: the steps, in order. Not shown at **Story** detail.
- **Explained in another diagram**: a button **Open <file> › <block> ↗** that follows the link. See
  [Linked diagrams](#linked-diagrams).
- **Context** (triggers only): the trigger's **source** and its context keys, such as `from` and
  `modes`. Not shown at **Story** detail.
- **Where it lives** (states only, at **Flow** detail): where the data is kept.
- **Inputs** and **Outputs** (at **Flow** detail): the names of the block's ports.
- **Data**: what the block reads and writes, at **Full** detail. See [the Data box](#the-data-box).
- **Code**: the file, and the function, the block maps to.
- **What changes**: Design only. The note on what is different, plus **Inputs before** and
  **Outputs before** when ports changed.
- **Instances of “X” · used in N places**: on a reusable block, a link to every place where it
  is used. Click one to go there.
- **Risks**: the risks that point at this block, with their status.
- **Note for agent**: a free note. You can write it yourself (see [Notes](#notes)).
- **Remove** or **Restore**: In the After view only. See [Changing a diagram](#changing-a-diagram).

A block with no description shows **No explanation yet. Ask the agent to describe this block.**

A boundary pin, which stands for something in another view, opens a short panel titled
**Boundary**, which says where it connects to. Its **Show the other end** link moves the camera
to the other end, in its own frame, and highlights it.

The **x** at the top right closes the panel and clears the selection. Clicking an empty part of
the canvas closes it too (except the Risks list).

The **copy icon** at the top of a block or wire panel is **Copy reference for agent**. See
[Copy reference for agent](#copy-reference-for-agent).

### The Data box

Under the explanation, a **Data** box tells you what the block reads and writes, with types,
fields and where the data lives. It is shown when the **Detail** dial is on **Full**. It starts collapsed, and so does every section inside it. It
does not remember what you opened.

The header shows a summary and opens or closes the box. The contents depend on the block:

| Block | Summary | Sections |
|---|---|---|
| Function, trigger, decision, external, result | **Reads N · Writes N** (and **Responses N** when there are some) | **Reads**, **Writes**, **Responses** |
| State | **Read by N · Written by N**, and what the state holds | **Written by**, **Read by**: each lists the blocks, and clicking one fits its view and selects it |
| Group | **Comes in N · Goes out N** | **Comes in**, **Goes out**: only the data that crosses the group's edge, then **+N more inside · double-click to open** |

A block with no data has no Data box.

Each row is one port or state. It shows the name and the type. If the data lives somewhere
specific, that appears next to it (for example `Zustand store · lost on reload` or `Postgres
table bookings`). A row with fields, a code reference or a description has an arrow: open it to
see the fields (nested ones have their own arrow), the description, and the code it maps to.

![The viewer in Design mode, with a modified function and its Data box open](images/viewer-design.png)

### Before and After

A Design diagram has two views of the same diagram. The **Before** and **After** buttons in the
top bar switch between them.

- **After** is the result of the change. New, modified and affected blocks carry marks, and what
  the change removes is drawn faded, so you can still see where wires used to attach.
- **Before** is the diagram without the new items and with the old values of the modified ones.

Only the After view can be edited. The Layers tree shows the change marks in the After view
only. The views can differ between the two: a group that is new in the design has a frame in
After and none in Before. A diagram in Understand mode has no Before/After buttons. They appear once
an edit turns the draft into a Design diagram (see [Changing a diagram](#changing-a-diagram)).

The marks (`change`, `changeNote`, `before`) are described on [the blocks page](blocks.md).

### Risks

Click **Risks** in the top bar to list the risks of the diagram, open ones first. Each entry has
a title, a severity and status, the detail, and a **Resolution** when it is resolved.

**Click a risk** to move the camera to the view where it applies and highlight the blocks and
wires it points at. Clicking an empty part of the canvas does not close the list; use the **x**.

### Linked diagrams

A large subject can be split into one diagram per system, linked with `see`. A block that has a
`see` link shows a **↗** badge.

- **Double-click** the block, or use the **Open … ↗** button in its panel, to open the diagram
  that explains it, at the right block.
- **Pages** in the left bar lists every diagram in the folder.

`validate` warns about `see` links that point at files or blocks that don't exist (see the
[CLI page](cli.md)).

### Unexplored groups

Claude explains a subject one layer at a time. A group it hasn't opened yet is an **unexplored
group**. It is drawn hatched, with **unexplored** on it, and its ports are the ones the diagram
declares. Click it, or double-click it, to open its panel. It shows the group's description, its
**Inputs** and **Outputs** (with types at **Full**, names only at **Flow**, none at **Story**),
and a **Request for the agent**: a one-line prompt
(`Explain "Authorization" (authz) in logic/auth-gate.logic.json`). **Copy for agent** copies the
prompt. Paste it into Claude Code and the group fills in.

## Changing a diagram

Everything you change stays in a draft until you save. Nothing is written to the diagram file
before then.

### What you can edit

Every editable field shows a small pencil when you hover over it. There is no separate edit
mode. Click the pencil, type, then press **Enter** or click **OK**. **Esc** or **Cancel** drops
the change. Multi-line fields (descriptions and notes) use **Save** and **Cmd/Ctrl+Enter**
instead, because Enter adds a line. If the change is not valid, the reason appears under the
field and the field stays open.

| Where | What you can change |
|---|---|
| Block panel | The block's name (**Block name**), **What it does**, the function name next to the code file (**name a function**). |
| Trigger **Context** | The **source** (user, schedule, http, agent, system), and the `from` and `modes` keys. |
| **Data** box rows | A port's name and its type, for a block's **Reads**, **Writes** and **Responses**. |
| Fields of a type | Rename a field, change its type, remove it with **x** (**Remove field**), or add one with **+ field** (enter a name and a type, then **Add**). This changes the named type itself, so it applies everywhere that type is used. |
| **Note for agent** | A free note on a block or a wire. |
| **Remove** / **Restore** | Remove a block or a wire, or take the removal back. |

Some limits:

- Edits are available only in the **After** view.
- A removed block can't be edited until you **Restore** it.
- A boundary flag can't be edited. Edit the port on its own block.
- On a reusable block, ports belong to the block type. The viewer asks first: **Changes all N
  uses of X**, with **Cancel** and **Apply**.
- **Remove** on a group asks first: **Removes this block and N inside it**, with **Cancel** and
  **Remove**.
- A block or wire that is new in this design is deleted outright. Anything else is marked
  removed and kept on the canvas as a ghost, so the agent knows what to take out. **Restore**
  is offered for things you removed in this editing session.
- Nothing is deleted from the canvas with the keyboard.

Edits also mark the diagram the way a design does. An existing block you change becomes
`modified`, and its old value is kept in `before`. If the diagram was in Understand mode, the
first edit other than a note changes it to Design mode in the draft.

### Notes

A note is a request to the agent that marks nothing. Click the pencil under **Note for agent**
in a block or wire panel. A block with a note shows a **✎** badge. Notes don't switch
the diagram to Design mode.

### The draft, Save and Discard

While you have unsaved edits, a bar appears at the bottom of the canvas.

- **N unsaved changes** (or **No changes left**, if you undid everything). It counts what
  differs from the file when you started editing, not each keystroke.
- **Save** writes the draft over the diagram. It is disabled while the draft has a validation
  error (the first error is shown in the bar), when there is nothing left to save, and while
  saving (**Saving…**).
- **Discard** drops every edit. It asks first: **Discard every edit?** with **Keep editing**
  and **Discard**.

Two notes can appear above the row:

- **The diagram changed on disk while you edited. Saving keeps your version; the other one is
  kept for review.** The agent (or you) changed the file while you had edits. Your version wins,
  and the other one goes to `<name>.review.json`.
- **Your edits could not be written next to the diagram; they are kept until you reload.** The
  draft file could not be saved.

The viewer writes your draft to disk a moment after each edit, so a reload doesn't lose it.

### Copy for agent

After a successful save the bar changes to **Saved**, with the text **Ask the agent to
implement your edits.** and a **Copy for agent** button. It copies a request like this one:

```text
I edited logic/auth-gate.logic.json in the viewer. Please review and implement:
- Renamed "Read session cookie" → "Read session" (verify)
- Renamed function readSessionCookie → readSession in "Read session" (verify)
- Note on "Forward or deny" (proxy): log the denied app id too
```

Each line is a difference between the file as it was when you started editing and the file you
saved. Paste the text into Claude Code. The bar goes away after 20 seconds, or when you start
another edit, so copy the request right after you save. If a review file was kept, the bar adds
**The other version is in `<name>.review.json` for the agent to review.**

The button called **Copy for agent** appears in three places, and each one copies something
different:

| Where | What it copies |
|---|---|
| The **Saved** bar | The request to implement your edits, as above. |
| The panel of an unexplored group | The request to explain that group. |
| The popover of the **Detail** dial | The request to raise the file to that level (see [Detail](#detail)). |

A third way to hand something to the agent, **Copy reference for agent**, points at blocks and
wires instead of asking for a change (see below).

### Copy reference for agent

When you want to point at a block or a wire in a prompt, copy a reference to it. It does not
change anything.

- In the panel of a block or a wire, click the copy icon (**Copy reference for agent**) at the
  top. The icon turns into **Copied** for a moment.
- To refer to several blocks, select them (see [the table below](#keyboard-and-mouse)). The
  panel shows **N blocks selected** and the list. Its **Copy reference for agent** button copies
  the reference for all of them.

The reference is the file path and one line per item: the block's name, its id, its kind and the
code it maps to.

```text
logic/auth-gate.logic.json
- "Forward or deny" (id: proxy, function) → server/proxy.ts · handleRequest
- "access log" (id: access-log, state) → server/audit.ts · accessLog
```

A wire gets a line with its id and its two ends, and its type when it has one. Paste the
reference in a prompt such as "What happens in these two blocks when the app id is unknown?"

### Arranging by hand

The automatic layout is a good start, but you can tidy a view, and move the frames on the page.

- **Drag** a block to move it. Drag an inline group (a dashed frame) by its label. The frame grows
  to keep its children.
- A block you drag alone snaps level with the other end of a wire when it comes close, so wires
  can be made straight.
- Select several blocks and drag them together. They don't snap.
- **Drag a frame by its name** to move the whole view on the page. A frame dropped on another
  moves clear of it, so frames never overlap.
- Positions and frame places are saved when you drop, in `<name>.layout.json` (see
  [The layout file](#the-layout-file)).
- They are saved, and applied, only when the **Detail** dial is on the file's own level. At a
  lower level the views, the blocks and their sizes are different, so the layout is automatic.
  You can still drag there, and the arrangement lasts until you reload.
- **Auto layout** (top bar) undoes an arrangement. On a view, it drops the saved positions of
  that view and lays it out again. With the whole page fitted (**Shift+1**), it drops the places
  of the frames and places them all again. It appears only when there is something to drop and
  the dial is on the file's own level.

Blocks the layout file doesn't know yet (the agent added them) are placed next to their
neighbors, where they cover nothing. A frame you placed by hand keeps its place when the diagram
reloads; the other frames flow around it.

#### The layout file

`<name>.layout.json` is written by the viewer only. Version `0.2` has two parts:

```json
{
  "version": "0.2",
  "levels": {
    "": { "start": { "x": 24, "y": 88 } },
    "checkout": { "pay": { "x": 310, "y": 40 } },
    "type:Retry": { "call": { "x": 180, "y": 24 } }
  },
  "frames": {
    "": { "x": 0, "y": 0 },
    "checkout": { "x": 0, "y": 640 }
  }
}
```

- **`levels`**: the positions of blocks inside each view, relative to the view's frame.
- **`frames`**: the place of each view's frame on the page.

Both are keyed by view: `""` is the top level, a group's view is its path (`outer/inner`), the
view of a reusable block is `type:<TypeName>`, and a group view inside a reusable block is
`type:<TypeName>/<group-id>`. A version `0.1` file (from before the canvas, with `levels` only)
is still read: its entries for groups keep working, an entry for a reusable block becomes that
block type's view (the first instance in the file wins), and an entry for a level that is no
longer a view is ignored and dropped on the next save. The file is deleted when nothing is left
in it.

### What lands in which file

All four files sit in the same folder as the diagram. `<name>` is the diagram's file name
without `.logic.json`.

| File | Written by | When | Notes |
|---|---|---|---|
| `<name>.logic.json` | The agent, and the viewer on **Save** | You save, or the agent changes the diagram | The diagram. Save rewrites the whole file with 2-space indentation. |
| `<name>.layout.json` | The viewer | You drop a block or a frame, or click **Auto layout** | Block positions per view and frame places on the page (see [The layout file](#the-layout-file)). Optional. Commit it with the diagram if you want others to see your arrangement. It is deleted when nothing is left in it. |
| `<name>.draft.json` | The viewer | Right after each edit | Your unsaved edits, plus the text of the diagram when you started. Deleted by **Save** and **Discard**. It is a working file, not something to commit. |
| `<name>.review.json` | The viewer | On **Save**, only if the diagram changed on disk while you edited | The other version, for the agent to review. The viewer never deletes it. |

The agent doesn't write the layout, draft or review files. None of their names end in
`.logic.json`, so none is listed as a diagram. See the [CLI page](cli.md) for how `open` serves
the folder.

## Keyboard and mouse

| Action | Result |
|---|---|
| Click a block | Selects it and opens its panel. Pans only if it is partly off screen; never zooms. |
| Click a frame name | Selects the frame. |
| Double-click a closed box or a reusable block | Fits its view. |
| Double-click the label of an inline group | Fits its dashed frame. |
| Double-click a frame name | Fits that view. |
| Double-click a block with a link (**↗**) | Opens the linked diagram. |
| Double-click an unexplored group | Opens its panel. |
| Click a flag | Highlights the other end of the wire, and pans only if it is off screen. |
| Double-click a flag or a boundary pin | Fits both ends of the wire. |
| Click a wire | Opens its panel. |
| Hover a wire | Shows its type and ends. |
| Click the canvas background | Closes the panel (not the Risks list) and clears the highlight. |
| **Esc** | Clears the selection, then closes the panel, then fits the parent view, then the whole page. With the Risks list open, it skips the panel step. With the **Detail** popover or the **?** popover open, it closes only the popover. |
| **Shift+1** | Fits the whole page. |
| **Shift+2** | Fits the current view. |
| Click **Story**, **Flow** or **Full** | Shows the diagram at that detail, or, above the file's own level, opens the popover with the request for the agent. |
| Shift-click, Cmd-click or Ctrl-click a block | Adds it to the selection. |
| Shift-drag on the background | Selects the blocks in the box. |
| **Cmd+A** / **Ctrl+A** | Selects every block in the current view. |
| Drag a block | Moves it. Alone, it snaps level with a wire's other end. |
| Drag an inline group by its label | Moves the group and its children. |
| Drag a frame by its name | Moves the view on the page. |
| Drag the background | Pans. |
| Mouse wheel, or the **+** and **-** buttons | Zooms. The third button fits the whole page. Far out, the page becomes a map (see [Two zoom stages](#two-zoom-stages)). |
| Pencil, then **Enter** | Commits a one-line edit. |
| **Cmd+Enter** / **Ctrl+Enter** | Commits a multi-line edit (description or note). |
| **Esc** while editing a field | Cancels that edit. |

Keyboard shortcuts are ignored while you type in a field.

## The viewer without a server

The website's **Try it** section runs this same viewer from static files, with no `open` server
behind it. Everything above works, but drafts, arrangements and saves are kept in memory until
you close the tab, and nothing is written to disk.
