# Orbit

Your projects in Obsidian: a morning overview, and a workspace per project to start work, note things down and keep the project tidy. Everything stays in plain Markdown notes in plain folders; Orbit is a view on top of them.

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
- **Coming up**: a side panel with your next meeting on top and, day by day, the meetings, deadlines and due tasks of the next six weeks. Overdue tasks and passed deadlines come first; a meeting in the past is just past, never overdue. Meetings have a calendar, deadlines a flag, tasks a checkbox. It follows the kind filter of the board. Click an item to open it.
- **Timeline**: one row per project, from last week to six weeks ahead, with a mark for every meeting, deadline and due task. Click a mark to see what it is.
- **Project panel**: click a circle. At the top the Vision, the deadline (flag) and the next meeting (calendar); then all tasks and a box to add one; then Notes, Timeline and Papers. The Vision can start folded (settings).
- **Add ▾** in the panel header (or the keys T, M, P, R) for four quick captures:
  - **Thought**: just write. It becomes a note in the project folder; the title is the first line unless you give one.
  - **Meeting**: Orbit makes the note in the project's `Meetings` folder (from your template if you set one) and opens it.
  - **Paper**: type the name of a paper note from your literature folder and pick it, with an optional "why". Orbit adds `- [[paper]]: why` under `## Literature` in the project note.
  - **Result**: one line, "what I tried → what came out". Orbit puts it at the top of `## Tried` in the project note with today's date.

  In the settings (Add menu) you choose per capture whether Orbit opens the note right away or shows a short form in the panel first. Meetings open right away by default. **Archive** is in the **⋯** menu.
- **Notes**: the project's notes, recently edited first (subfolders too; not the project note or meetings). Click one to open it.
- **Timeline** (per project): what you tried, meetings and the deadline, newest first. **Only tried** and a search box answer "did I try this already?".
- **Papers**: the papers a project links to.
  - **Copy citekeys** gives you `\cite{…}` or `[@…]`.
  - **Make Zotero collection** fills `Orbit/<project>` in Zotero in one click. It needs Zotero with Better BibTeX open, and it refills that collection each time.
- **Archive**: finished projects move off the board; restore them any time.

![Project panel](docs/project-panel.png)

![Archive](docs/archive.png)

## Your notes

**Projects.** A project is one of these:
- a note in `Projects/`;
- a folder `Projects/Name/` with a note `Name.md`, so its thoughts and meetings live with it (see which checkboxes count, below);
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

**Papers** are linked notes with a `citekey` property, or notes in your literature folder (set it in the settings, or Orbit uses the top-most folder called `Literature`, `References`, `Papers` or `Zotero`). Papers stay in that folder and are only linked, so one paper can belong to several projects.

**Which checkboxes are tasks.** The project note and meeting notes. Checkboxes in thoughts, reading lists and plans stay out of the board, unless the note has `tasks: true` in its properties. (The setting "Collect tasks from every note in the project folder" brings back the old way; then `tasks: false` keeps a note out.)

**Tried.** One line per attempt under `## Tried` in the project note. Write only what you might otherwise try again; a line with no date or no arrow is fine too, and still searchable.

```markdown
## Tried
- 2026-12-21 Lowered the threshold → doesn't close the gap, best 0.84
- 2026-12-09 Graded similarity → slightly better than exact matching
```

**A project folder** in practice:

```
Projects/HDCalign/
  HDCalign.md          ← Vision, Tasks, Tried, Literature
  Graded similarity.md ← a thought
  Meetings/
    2027-01-08 Meeting Carlos.md
Literature/            ← your paper notes, shared by all projects
```

If a project is still a single note in `Projects/`, the first thought or meeting asks to make its folder and moves the note in (links keep working). For a project tagged `#project` elsewhere, new notes go next to it with `project: "[[Name]]"`.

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

**What Orbit changes in your notes.** It ticks checkboxes, adds tasks under your Tasks heading, adds lines under `## Tried` and `## Literature` in the project note, makes new notes for thoughts and meetings (never over an existing one), and sets a few properties: `kind`, `pinned`, `status`/`archived-on`, and on new notes `created`, `date`, `time`, `attendees` and `tags`. Moving a single-note project into its own folder only happens after you say yes. It never changes anything else, and every note stays readable without Orbit.

## Development

```bash
npm install && npm run dev   # rebuild on change
npm test                     # unit tests
```

A release is made automatically when the version in `manifest.json` changes on `main`.
