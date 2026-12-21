# Orbit

Your projects in Obsidian: a morning overview, and a workspace per project to start work, note things down and keep the project tidy. Everything stays in plain Markdown notes in plain folders; Orbit is a view on top of them.

![Board](docs/board.png)

## Install

1. Install **BRAT** (*Settings → Community plugins → Browse*).
2. Run **BRAT: Add a beta plugin for testing** and paste `wclaerhout/obsidian-orbit`.
3. Turn on **Orbit**, then open it with the ribbon icon or **Orbit: Open project board**.

Or download `main.js`, `manifest.json` and `styles.css` from the latest [release](../../releases) into `.obsidian/plugins/orbit/`.

## The board

- **New project**: one click (or the command **Orbit: New project**). Give a name, pick a kind if you like, and Orbit makes `Projects/<Name>/<Name>.md` from the project template and opens its panel.
- **Cards**: one circle per project, with a progress ring, the deadline, the next meeting and the top tasks. Tick tasks right on the card.
- **Kinds**: give a project a kind in its panel (Main, Teaching, Tool, Side, or **+** for your own). The board groups projects by kind; the buttons above it show one kind at a time.
- **Pin**: keeps a project at the very top until you unpin it.
- **Today**: star up to three tasks (hover a task). They show above the cards and reset the next day.
- **Coming up**: a side panel with the next meeting on top, then the meetings (calendar), deadlines (flag) and due tasks (checkbox) of the next six weeks. Overdue tasks and passed deadlines come first; a past meeting is never overdue.
- **Timeline**: one row per project, from last week to six weeks ahead, with a mark for every meeting, deadline and due task.
- **Archive**: finished projects move off the board (⋯ menu in the project panel); restore them any time.

## The project panel

![Project panel](docs/project-panel.png)

Click a circle. From top to bottom: the **Vision** (can start folded, see settings), the deadline and the next meeting, all tasks with a box to add one, then:

- **Notes**: the project's notes, recently edited first. Click one to open it.
- **Timeline**: what you tried, meetings and the deadline, newest first. **Only tried** and a search box answer "did I try this already?".
- **Papers**: the papers the project links to, with **Copy citekeys** (`\cite{…}` or `[@…]`) and **Make Zotero collection** (fills `Orbit/<project>`; needs Zotero with Better BibTeX open).

**Add ▾** in the header, or the keys T, M, P, R, captures one of four things:

| | What Orbit does |
|---|---|
| **Thought** | A new note in the project folder; the title is the first line unless you give one. |
| **Meeting** | A new note in the project's `Meetings` folder, from your template if you set one. |
| **Paper** | Pick a paper note; adds `- [[paper]]: why` under `## Literature` in the project note. |
| **Result** | Adds `- <today> what I tried → what came out` at the top of `## Tried`. |

Per capture, choose in the settings (**Add menu**) whether Orbit opens the note right away or shows a short form in the panel first. Meetings open right away by default.

## Your notes

**A project** is a folder `Projects/Name/` with a note `Name.md`, a single note in `Projects/`, or any note tagged `#project`. A folder keeps everything together:

```
Projects/Lunar Base/
  Lunar Base.md        ← Vision, Tasks, Tried, Literature
  Shield thickness.md  ← a thought
  Meetings/
    2027-01-08 Meeting Grace.md
Literature/            ← paper notes, shared by all projects
```

The first thought or meeting for a single-note project asks to make its folder and moves the note in (links keep working). For a project tagged elsewhere, new notes go next to it with `project: "[[Name]]"`.

**Which checkboxes are tasks**: those in the project note and in meeting notes. A thought, reading list or plan joins only with `tasks: true` in its properties. (The setting "Collect tasks from every note in the project folder" brings back the old way; then `tasks: false` keeps a note out.)

**Tasks** are normal checkboxes, with dates in the Tasks or Dataview style:

```markdown
- [ ] Pick landing site 📅 2026-12-21      or  [due:: 2026-12-21]
- [/] In progress
- [x] Order solar panels ✅ 2026-12-10      or  [completion:: 2026-12-10]
- [ ] Ask ESA for a launch slot 🛫 2027-01-11   ← hidden until that day ([start:: …] works too)
```

**Steps**: in a numbered list only the first open step is on the board; tick it and the next one appears.

```markdown
- [ ] Build the first habitat module
    1. [x] Pour the foundation
    2. [ ] Assemble pressure shell      ← on the board, "step 2 of 4"
    3. [ ] Install life support         ← later
```

**Meetings**: notes in a project's `Meetings` folder or tagged `#meeting`. The date comes from the `date` property, else from the start of the file name; `time` and `attendees` are optional. A meeting note elsewhere can point to its project with `project: "[[Lunar Base]]"`.

```markdown
---
date: 2027-01-08
time: "14:00"
attendees: [Ada Lovelace, Charles Babbage]
tags: [meeting]
---
```

**Sections of the project note** that Orbit reads:

```markdown
## Vision
Why this project exists.

## Tried
- 2026-12-18 Sintered regolith bricks at 1100 °C → cracked on cooling

## Literature
- [[tsiolkovsky1903]]: the rocket equation behind the mass budget
```

Under Tried, write only what you might otherwise try again; lines without a date or arrow are fine and still searchable.

**Papers** are linked notes with a `citekey` property, or notes in your literature folder (set it in the settings, or Orbit takes the top-most folder called `Literature`, `References`, `Papers` or `Zotero`).

**Project properties** (all optional):

```yaml
image: moon.svg        # or icon: an emoji; otherwise initials
description: A small research station near the lunar south pole.
deadline: 2027-03-01
kind: main             # groups the board
pinned: true           # always at the top
status: archived       # set by Archive
```

**Templates**: [`templates/Project.md`](templates/Project.md) and [`templates/Meeting.md`](templates/Meeting.md) have the sections and properties Orbit uses. New projects and meetings use them by default; to use your own versions, copy them into your templates folder and point **Project template** and **Meeting template** in Orbit's settings at them. They are updated with each version that changes what Orbit reads.

The `example/` folder has two sample projects to try.

**What Orbit changes in your notes**: it ticks checkboxes, adds tasks under your Tasks heading, adds lines under `## Tried` and `## Literature`, makes new notes for thoughts and meetings (never over an existing one), and sets a few properties (`kind`, `pinned`, `status`, `archived-on`; on new notes `created`, `date`, `time`, `attendees`, `tags`). It moves a single-note project into a folder only after you say yes. Every note stays readable without Orbit.

## Development

```bash
npm install && npm run dev   # rebuild on change
npm test                     # unit tests
```

A release is made automatically when the version in `manifest.json` changes on `main`, with its notes from `docs/releases/<version>.md` if that file exists.
