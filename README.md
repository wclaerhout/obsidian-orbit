# Orbit

A morning overview of your projects in Obsidian. Everything stays in your Markdown notes; Orbit is a view on top of them.

![Board](docs/board.png)

## Install

1. Install **BRAT** (*Settings → Community plugins → Browse*).
2. Run **BRAT: Add a beta plugin for testing** and paste `wclaerhout/obsidian-orbit`.
3. Turn on **Orbit**, then open it with the ribbon icon or **Orbit: Open project board**.

Or download `main.js`, `manifest.json` and `styles.css` from the latest [release](../../releases) into `.obsidian/plugins/orbit/`.

## What it does

- **Board**: one circle per project, with a progress ring and its top tasks. Tick tasks right on the board.
- **Kinds**: give each project a kind in its panel (Main, Teaching, Tool, Side, or **+** for your own). The board groups projects by kind under a small header, in the order of the list in the settings. The buttons above the board show one kind at a time; Orbit remembers your choice.
- **Pin**: the pin on a card keeps that project at the very top, above main work, until you unpin it.
- **Today**: star up to three tasks (hover a task). They show above the cards and reset the next day.
- **Coming up**: a side panel with your next meeting on top and, day by day, the meetings, deadlines and due tasks of the next six weeks. Overdue tasks come first. It follows the kind filter of the board. Click an item to open it.
- **Timeline**: one row per project, from last week to six weeks ahead, with a mark for every meeting, deadline and due task. Click a mark to see what it is.
- **Project panel**: click a circle for the project's Vision, all tasks, the deadline, and a box to add a task.
- **Add thought**: write a thought in the panel; it is saved as a new note in the project folder. **Notes** lists the project's notes, newest first: click one to read it right in the panel, the arrow opens it.
- **New meeting**: title, date, time and attendees; Orbit makes the note in the project's `Meetings` folder (from your template if you set one) and opens it. **Meetings** lists them, newest first.
- **Add literature**: type the name of a paper note from your literature folder and pick it; Orbit adds `- [[paper]]` to `Literature.md` in the project folder. The paper then shows under Papers.
- **Steps and later**: in a numbered list only the next step is on the board; tasks with a future start date wait until that day. The panel lists them under **Later**, with what they wait for.
- **Papers**: the panel lists the papers a project links to.
  - **Copy citekeys** gives you `\cite{…}` or `[@…]`.
  - **Make Zotero collection** fills `Orbit/<project>` in Zotero in one click. It needs Zotero with Better BibTeX open, and it refills that collection each time.
- **Archive**: finished projects move off the board; restore them any time.

![Project panel](docs/project-panel.png)

![Archive](docs/archive.png)

## Your notes

**Projects.** A project is one of these:
- a note in `Projects/`;
- a folder `Projects/Name/` with a note `Name.md`, where tasks from all notes in the folder count;
- any note tagged `#project`.

**Tasks** are normal checkboxes, with dates in the Tasks or Dataview style:

```markdown
- [ ] Pick landing site 📅 2026-12-21      or  [due:: 2026-12-21]
- [/] In progress
- [x] Order solar panels ✅ 2026-12-10      or  [completion:: 2026-12-10]
```

**Steps.** A numbered list means "one after the other". Only the first open step shows on the board; tick it and the next one appears. Bullets stay independent.

```markdown
- [ ] Build the first habitat module
    1. [x] Pour the foundation
    2. [ ] Assemble pressure shell      ← on the board, "step 2 of 4"
    3. [ ] Install life support         ← later
    4. [ ] Leak test at 1 bar           ← later
```

A task with numbered steps under it appears once its steps are done. Anything nested under a waiting task waits too.

**For later.** A start date hides a task until that day:

```markdown
- [ ] Ask ESA for a launch slot [start:: 2027-01-11]     or  🛫 2027-01-11
```

**Meetings.** A note in a project's `Meetings` folder, or any note tagged `#meeting`, is a meeting. Its date comes from the `date` property, or from a date at the start of the file name. `time` and `attendees` are optional and show in Coming up. Checkboxes in a meeting note are tasks of the project like any other.

```markdown
---
date: 2027-01-08
time: "14:00"
attendees: [Michiel Stock, Maxime Van Haeverbeke]
tags: [meeting]
---
# Promotor meeting

## Decisions
-

## Action points
- [ ] Send the coverage plot
```

A meeting note outside the project folder can point to its project with `project: "[[QDsynthesis]]"`.

**Vision.** A `## Vision` section in the project note is shown large at the top of the project panel, so the why sits above the to-dos.

**Papers** are linked notes with a `citekey` property, or notes in a folder called `Literature`, `References`, `Papers` or `Zotero`.

**Thoughts and the literature list.** Notes you make with Add thought go in the project folder, next to the project note, with a `created` date. Add literature keeps its links in `Literature.md` in the project folder. If a project is still a single note in `Projects/`, Orbit asks to make a folder for it first and moves the note in (links keep working). For a project that is only tagged `#project` elsewhere, new notes go next to the project note with `project: "[[Name]]"`, and papers go under `## Literature` in the project note.

**Project properties** (all optional):

```yaml
image: moon.svg        # or icon: an emoji; otherwise initials
description: A small research station near the lunar south pole.
deadline: 2027-03-01
kind: main             # main, teaching, tool, side, or your own; groups the board
pinned: true           # always at the top (the pin on the card)
status: archived       # set by the Archive button
```

The `example/` folder has two sample projects to try.

**What Orbit changes in your notes.** It ticks checkboxes, adds tasks under your Tasks heading, and sets a few properties: `kind`, `pinned`, and `status`/`archived-on` (Archive and Restore). Add thought, New meeting and Add literature make new notes, add a link to `Literature.md`, and can move a single-note project into its own folder after asking. It never changes anything else.

## Development

```bash
npm install && npm run dev   # rebuild on change
npm test                     # unit tests
```

A release is made automatically when the version in `manifest.json` changes on `main`.
