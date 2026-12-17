# Orbit

A morning overview of your projects in Obsidian. Each project gets a circle with its title, an image (or emoji, or initials), and a ring that shows how many of its tasks are done. Below each circle are the top to-dos. Tick a task on the board and it gets ticked in the note too. Everything stays in your Markdown notes; Orbit is just a view on top of them.

![Board](docs/board.png)

There are two themes: **Orbit** (above) and **Balloons**, where each project is a balloon floating in a soft sky:

![Balloons theme](docs/balloons.png)

Click a circle or balloon to see all of a project's tasks, its deadline and description, and to add a new task:

![Project panel](docs/project-panel.png)

## Install (with BRAT)

1. Install **BRAT** from *Settings → Community plugins → Browse*, and turn it on.
2. Run the command **BRAT: Add a beta plugin for testing** and paste `wclaerhout/obsidian-orbit`.
3. Turn on **Orbit** in *Settings → Community plugins*.
4. Open the board with the orbit icon in the left ribbon, or the command **Orbit: Open project board**.

BRAT checks for new versions, so updates arrive by themselves.

### Manual install

Download `main.js`, `manifest.json` and `styles.css` from the latest [release](../../releases) and put them in `<your vault>/.obsidian/plugins/orbit/`.

## Archive

When a project is finished, open it and press **Archive**. (If every task in a project is ticked, an Archive button also appears right on its card.) It disappears from the board and goes to the **Archive**, which you open with the button at the top right. There you can still open it, filter it, or press **Restore** to put it back.

Archiving only changes the project note's frontmatter:

```yaml
status: archived
archived-on: 2026-12-17
```

So you can also archive a project by typing that yourself. Restoring sets `status: active`.

![Archive](docs/archive.png)

## Themes

Pick a theme in the settings:

- **Orbit**: a circle per project with a ring that fills up as tasks get done.
- **Balloons**: each project is a balloon with a string. There's a light sky, soft hills along the bottom, and a slow bob (which stops if your system asks for reduced motion). A thin bar under the title shows progress.

In the Balloons theme you can set a **bottom image** of your own (any image in your vault, ideally a wide PNG with a transparent sky) to replace the hills.

## How Orbit finds your projects

A note is a project if **any** of these is true:

| Setup | Example |
|---|---|
| A note directly inside the project folder (default `Projects`) | `Projects/QDsynthesis.md` |
| A subfolder of the project folder with a note of the same name (or `index.md` / `README.md`) | `Projects/QDsynthesis/QDsynthesis.md` |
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
- Theme (Orbit or Balloons) and an optional bottom image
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
