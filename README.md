# Orbit

A morning overview of your projects in Obsidian. Each project gets a circle with its title, an image (or emoji, or initials), and a ring that shows how many of its tasks are done. Below each circle are the top to-dos. Tick a task on the board and it gets ticked in the note too. Everything stays in your Markdown notes; Orbit is just a view on top of them.

![Board](docs/board.png)

Click a circle to see all of a project's tasks, its deadline and description, and to add a new task:

![Project panel](docs/project-panel.png)

## Install (with BRAT)

1. Install **BRAT** from *Settings → Community plugins → Browse*, and turn it on.
2. Run the command **BRAT: Add a beta plugin for testing** and paste `wclaerhout/obsidian-orbit`.
3. Turn on **Orbit** in *Settings → Community plugins*.
4. Open the board with the orbit icon in the left ribbon, or the command **Orbit: Open project board**.

BRAT checks for new versions, so updates arrive by themselves.

### Manual install

Download `main.js`, `manifest.json` and `styles.css` from the latest [release](../../releases) and put them in `<your vault>/.obsidian/plugins/orbit/`.

## Today

Hover a task and click its star to pick it for today. Up to three starred tasks, from any project, show in the **Today** strip above the cards, so you can see what to do now without looking through every project. Tick them there or on their card.

The picks are kept by Orbit itself (nothing is written in your notes) and start empty again the next day, so they never pile up.

## Archive

When a project is finished, open it and press **Archive**. (If every task in a project is ticked, an Archive button also appears right on its card.) It disappears from the board and goes to the **Archive**, which you open with the button at the top right. There you can still open it, filter it, or press **Restore** to put it back.

Archiving only changes the project note's frontmatter:

```yaml
status: archived
archived-on: 2026-12-17
```

So you can also archive a project by typing that yourself. Restoring sets `status: active`.

![Archive](docs/archive.png)

## Papers and Zotero

A project's panel lists every **paper** the project links to, from anywhere in the project: the project note, meeting notes in its folder, and tasks like `- [ ] Read [[hohmann1925]]`. A linked note counts as a paper when it has a `citekey` property (as notes from Zotero Integration do), or when it sits in your literature folder (`Literature`, `References`, `Papers` or `Zotero`, or the folder you set in the settings). If a "Read" task for it is ticked, the paper shows when you read it.

- **Copy citekeys** puts all the project's citekeys on the clipboard, as `\cite{a, b}` for LaTeX or `[@a; @b]` for Markdown/Pandoc (see settings).
- **Make Zotero collection** puts all the project's papers in a Zotero collection, `Orbit/<project>` (for example `Orbit/Lunar Base`), in one click. Zotero must be open, with the Better BibTeX plugin. Orbit writes the citekeys to a small file and asks Better BibTeX to fill the collection. The collection is created if needed, and **refilled each time** you press the button, so it always matches the project; keep your own collections outside `Orbit/`. Papers that are not in your Zotero library get a note in the collection instead.
- **Zotero** next to each paper opens it in Zotero.

## How Orbit finds your projects

A note is a project if **any** of these is true:

| Setup | Example |
|---|---|
| A note directly inside the project folder (default `Projects`) | `Projects/Lunar Base.md` |
| A subfolder of the project folder with a note of the same name (or `index.md` / `README.md`) | `Projects/Lunar Base/Lunar Base.md` |
| A note anywhere with the tag `#project`, or `type: project` in its frontmatter | `Research/Orbit plugin.md` |

For a **subfolder** project, tasks from every note in that folder show up (meeting notes, paper notes, …). You can turn this off in the settings.

To keep a note out of Orbit, add `orbit: false` to its frontmatter.

## Tasks

Orbit reads normal Markdown checkboxes:

```markdown
- [ ] Open task
- [/] In progress
- [x] Done
- [-] Cancelled (hidden)
```

Due dates and priorities can be written the [Tasks plugin](https://publish.obsidian.md/tasks/) way or the [Dataview](https://blacksmithgu.github.io/obsidian-dataview/) way. You don't need either plugin installed.

| | Tasks style | Dataview style |
|---|---|---|
| Due date | `📅 2026-12-20` | `[due:: 2026-12-20]` |
| Done date | `✅ 2026-12-17` | `[completion:: 2026-12-17]` |
| Priority | `🔺` highest, `⏫` high, `🔼` medium, `🔽` low, `⏬` lowest | `[priority:: high]` |

`@due(2026-12-20)` works too.

**Which tasks come first?** Anything overdue or due within the next 7 days comes first, earliest first. After that come high-priority tasks, then tasks in progress, then the rest by due date, then in the order they appear in the note. You can change the 7 days in the settings.

When you add a task from the project panel, it goes at the end of the `## Tasks` section of the project note. If the note has no such section, Orbit adds one.

## Project frontmatter (all optional)

```yaml
---
image: cover.png          # vault image, [[wikilink]] or https:// URL
icon: ⚗️                  # emoji, used when there is no image
color: "#4caf7d"          # ring/initials color (default: picked from the name)
description: One-line goal of the project
deadline: 2027-01-30
status: active            # "archived" (and "done") go to the Archive; "paused" is dimmed
pinned: true              # always at the top
order: 1                  # manual sort order (lower first)
title: Nicer display name
---
```

Without `image`, Orbit uses the first image embedded in the note. Without that, it shows `icon`, and otherwise the project's initials.

**Project order on the board:** pinned projects first, then by `order`, then by whatever is due soonest (the project deadline or any task), then alphabetically.

## Settings

- Project folder and project tag
- Collect tasks from the whole project folder
- Archive statuses (which `status` values count as archived)
- Number of tasks per project, and the "due soon" window
- Open the board when Obsidian starts (nice for mornings)
- Date style (Tasks or Dataview), whether to add a done date, and the heading for new tasks

## Notes

- Recurring tasks (`🔁`) are shown, but ticking them on the board doesn't create the next one the way the Tasks plugin does. For those, tick them in the note with the Tasks plugin.
- The `example/` folder has a few sample project notes you can copy into your vault to try things out.

## Development

```bash
npm install
npm run dev     # rebuilds main.js on every change
npm test        # unit tests for the task parser
npm run build   # type-check and production build
```

For development, symlink this folder into `<vault>/.obsidian/plugins/orbit`. The *Hot Reload* plugin then reloads Orbit whenever you save.

To release, bump `version` in `manifest.json` and `package.json`, add it to `versions.json`, and push to `main`. GitHub Actions sees the new version, builds the plugin, creates the tag and release, and attaches `main.js`, `manifest.json` and `styles.css`. (Pushing a tag by hand works too, and you can re-run the workflow from the Actions tab.)
