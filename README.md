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
- **Today**: star up to three tasks (hover a task). They show above the cards and reset the next day.
- **Project panel**: click a circle for all tasks, the deadline, and a box to add a task.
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

**Papers** are linked notes with a `citekey` property, or notes in a folder called `Literature`, `References`, `Papers` or `Zotero`.

**Project properties** (all optional):

```yaml
image: moon.svg        # or icon: an emoji; otherwise initials
description: A small research station near the lunar south pole.
deadline: 2027-03-01
pinned: true
status: archived       # set by the Archive button
```

The `example/` folder has two sample projects to try.

## Development

```bash
npm install && npm run dev   # rebuild on change
npm test                     # unit tests
```

A release is made automatically when the version in `manifest.json` changes on `main`.
