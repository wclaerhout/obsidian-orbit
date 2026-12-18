import { ItemView, Notice, WorkspaceLeaf, debounce, moment, setIcon } from "obsidian";
import type OrbitPlugin from "./main";
import { Project, Task, archiveProject, loadAllProjects, openTask, restoreProject, today, toggleTask } from "./projects";
import { addDays, daysBetween } from "./parse";
import { ProjectModal } from "./modal";
import { kindLabel } from "./kinds";

export const VIEW_TYPE_ORBIT = "orbit-project-board";

/** Why a task waits, in a few words: "after Run experiments", "from 10 Jan", "after its steps". */
export function waitingLabel(task: Task): string {
	const w = task.waiting;
	if (!w) return "";
	if (w.kind === "start") return `from ${moment(w.date).format(daysBetween(today(), w.date) > 300 ? "D MMM YYYY" : "D MMM")}`;
	if (w.kind === "steps") return "after its steps";
	const after = displayText(w.after);
	return `after ${after.length > 40 ? after.slice(0, 38) + "…" : after}`;
}

/** A short label like "today", "in 3 days" or "2 days late", plus a CSS state. */
export function dueLabel(date: string, soonDays: number): { text: string; cls: string } {
	const d = daysBetween(today(), date);
	if (d < 0) return { text: d === -1 ? "1 day late" : `${-d} days late`, cls: "is-overdue" };
	if (d === 0) return { text: "today", cls: "is-today" };
	if (d === 1) return { text: "tomorrow", cls: "is-soon" };
	if (d <= soonDays) return { text: `in ${d} days`, cls: "is-soon" };
	return { text: moment(date).format(d > 300 ? "D MMM YYYY" : "D MMM"), cls: "" };
}

/** Two-letter initials: "Food waste" -> FW, "QualityDiversity.jl" -> QD, "orbit" -> OR. */
export function initials(name: string): string {
	const clean = name.replace(/\.[a-z]{1,4}$/i, "");
	const words = clean.split(/[\s_\-.]+/).filter(Boolean);
	if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
	const caps = clean.match(/[A-Z]/g);
	if (caps && caps.length >= 2) return caps[0] + caps[1];
	return clean.slice(0, 2).toUpperCase();
}

/** What goes inside the circle: the image, else the emoji, else initials. */
function fillFace(inner: HTMLElement, p: Project): void {
	if (p.imageUrl) {
		inner.addClass("has-image");
		inner.createEl("img", { attr: { src: p.imageUrl, alt: p.name, loading: "lazy" } });
	} else if (p.icon) {
		inner.addClass("has-icon");
		inner.setText(p.icon);
	} else {
		inner.addClass("has-initials");
		inner.setText(initials(p.name));
	}
}

function progressOf(p: Project): { done: number; total: number; frac: number } {
	const total = p.open.length + p.later.length + p.done.length;
	return { done: p.done.length, total, frac: total ? p.done.length / total : 0 };
}

/** A circle with a ring showing how many tasks are done. */
export function renderCircle(parent: HTMLElement, p: Project, size: number): HTMLElement {
	const { done, total, frac } = progressOf(p);
	const wrap = parent.createDiv({ cls: "orbit-circle" });
	wrap.style.setProperty("--orbit-size", `${size}px`);
	wrap.style.setProperty("--orbit-color", p.color);

	const svgNS = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(svgNS, "svg");
	svg.setAttribute("viewBox", "0 0 100 100");
	svg.classList.add("orbit-ring");
	const r = 46;
	const c = 2 * Math.PI * r;
	for (const [cls, dash] of [
		["orbit-ring-track", ""],
		["orbit-ring-bar", `${c * frac} ${c}`],
	]) {
		const circle = document.createElementNS(svgNS, "circle");
		circle.setAttribute("cx", "50");
		circle.setAttribute("cy", "50");
		circle.setAttribute("r", String(r));
		circle.classList.add(cls);
		if (dash) circle.setAttribute("stroke-dasharray", dash);
		svg.appendChild(circle);
	}
	wrap.appendChild(svg);
	fillFace(wrap.createDiv({ cls: "orbit-circle-inner" }), p);
	wrap.setAttribute("aria-label", total ? `${done} of ${total} tasks done` : "No tasks yet");
	return wrap;
}

/** Task text as shown on the board: [[note|alias]] becomes "alias", [[note]] becomes "note", [text](url) becomes "text". */
export function displayText(text: string): string {
	return text
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
		.replace(/\[\[([^\]]+)\]\]/g, (_, l: string) => l.split("#")[0].split("/").pop() ?? l)
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

/** One task row with a working checkbox. */
export function renderTaskRow(
	plugin: OrbitPlugin,
	parent: HTMLElement,
	task: Task,
	opts: {
		showSource?: boolean;
		onOpen?: () => void;
		onChange?: () => void;
		star?: boolean;
		project?: Project;
		/** Show the parent task as a small label (default: yes). */
		showParent?: boolean;
	} = {}
): void {
	const row = parent.createDiv({ cls: "orbit-task" });
	if (task.status === "in-progress") row.addClass("is-in-progress");
	if (task.waiting) row.addClass("is-waiting");
	const done = task.status === "done";
	if (done) row.addClass("is-done");

	const cb = row.createEl("input", { type: "checkbox", cls: "task-list-item-checkbox" });
	cb.checked = done;
	cb.addEventListener("click", async (e) => {
		e.stopPropagation();
		row.toggleClass("is-done", cb.checked);
		try {
			await toggleTask(plugin.app, plugin.settings, task, cb.checked);
			opts.onChange?.();
		} catch (err) {
			cb.checked = !cb.checked;
			row.toggleClass("is-done", cb.checked);
			new Notice(`Orbit: ${(err as Error).message}`);
		}
	});

	const body = row.createDiv({ cls: "orbit-task-body" });
	if (task.priority >= 4 && !done) {
		body.createSpan({ cls: "orbit-prio", text: task.priority === 5 ? "!! " : "! " }).setAttribute(
			"aria-label",
			task.priority === 5 ? "Highest priority" : "High priority"
		);
	}
	if (task.status === "in-progress") body.createSpan({ cls: "orbit-doing", attr: { "aria-label": "In progress" } });
	const text = body.createSpan({ cls: "orbit-task-text", text: displayText(task.text) || "(empty task)" });
	text.setAttribute("aria-label", "Open in note");
	text.addEventListener("click", async (e) => {
		e.stopPropagation();
		opts.onOpen?.();
		await openTask(plugin.app, task);
	});

	const chips: HTMLElement[] = [];
	if (!done && task.waiting) {
		const chip = createSpan({ cls: "orbit-chip is-waiting" });
		setIcon(chip.createSpan({ cls: "orbit-chip-icon" }), task.waiting.kind === "start" ? "calendar-clock" : "corner-down-right");
		chip.createSpan({ text: waitingLabel(task) });
		chips.push(chip);
	}
	if (!done && task.step && task.step.count > 1) {
		chips.push(createSpan({ cls: "orbit-chip is-step", text: `step ${task.step.index} of ${task.step.count}` }));
	}
	if (!done && task.parentText && opts.showParent !== false) {
		chips.push(createSpan({ cls: "orbit-chip is-parent", text: displayText(task.parentText) }));
	}
	if (!done && task.due) {
		const l = dueLabel(task.due, plugin.settings.soonDays);
		const chip = createSpan({ cls: `orbit-chip ${l.cls}` });
		setIcon(chip.createSpan({ cls: "orbit-chip-icon" }), "calendar");
		chip.createSpan({ text: l.text });
		chip.setAttribute("aria-label", `Due ${task.due}`);
		chips.push(chip);
	}
	if (done && task.completed) chips.push(createSpan({ cls: "orbit-chip", text: `done ${moment(task.completed).format("D MMM")}` }));
	if (opts.project) {
		const chip = createSpan({ cls: "orbit-chip orbit-project-chip" });
		chip.style.setProperty("--orbit-color", opts.project.color);
		chip.createSpan({ cls: "orbit-dot" });
		chip.createSpan({ text: opts.project.name });
		chips.push(chip);
	}
	if (opts.showSource) chips.push(createSpan({ cls: "orbit-chip is-source", text: task.file.basename }));
	if (chips.length) body.createDiv({ cls: "orbit-task-meta" }).append(...chips);

	if (opts.star) {
		const on = plugin.isToday(task);
		const star = row.createEl("button", {
			cls: "clickable-icon orbit-star" + (on ? " is-starred" : ""),
			attr: { "aria-label": on ? "Remove from today" : "Do this today" },
		});
		setIcon(star, "star");
		star.addEventListener("click", (e) => {
			e.stopPropagation();
			void plugin.toggleToday(task);
		});
	}
}

/** Small button with an icon and a label. */
function iconButton(parent: HTMLElement, icon: string, label: string, cls = "orbit-more"): HTMLButtonElement {
	const btn = parent.createEl("button", { cls });
	setIcon(btn.createSpan({ cls: "orbit-btn-icon" }), icon);
	btn.createSpan({ text: label });
	return btn;
}

export class OrbitView extends ItemView {
	private gridEl!: HTMLElement;
	private todayEl!: HTMLElement;
	private statsEl!: HTMLElement;
	private archiveBtn!: HTMLButtonElement;
	private searchEl!: HTMLInputElement;
	private filter = "";
	private showArchive = false;
	private projects: Project[] = [];
	private openModal: ProjectModal | null = null;
	private renderToken = 0;

	constructor(leaf: WorkspaceLeaf, private plugin: OrbitPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_ORBIT;
	}
	getDisplayText(): string {
		return "Orbit";
	}
	getIcon(): string {
		return "orbit";
	}

	requestRefresh = debounce(() => void this.refresh(), 400, true);

	async onOpen(): Promise<void> {
		const root = this.contentEl;
		root.empty();
		root.addClass("orbit-view");

		const header = root.createDiv({ cls: "orbit-header" });
		const titles = header.createDiv({ cls: "orbit-titles" });
		const hour = moment().hour();
		const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
		titles.createDiv({ cls: "orbit-greeting", text: greet });
		titles.createDiv({ cls: "orbit-date", text: moment().format("dddd D MMMM") });
		this.statsEl = titles.createDiv({ cls: "orbit-stats" });

		const tools = header.createDiv({ cls: "orbit-tools" });
		this.searchEl = tools.createEl("input", { type: "search", cls: "orbit-search", attr: { placeholder: "Filter projects…" } });
		this.searchEl.addEventListener("input", () => {
			this.filter = this.searchEl.value.trim().toLowerCase();
			this.renderGrid();
		});
		this.archiveBtn = tools.createEl("button", { cls: "orbit-archive-toggle" });
		this.archiveBtn.addEventListener("click", () => {
			this.showArchive = !this.showArchive;
			this.renderAll();
		});
		const refreshBtn = tools.createEl("button", { cls: "clickable-icon orbit-refresh", attr: { "aria-label": "Refresh" } });
		setIcon(refreshBtn, "refresh-cw");
		refreshBtn.addEventListener("click", () => void this.refresh());

		this.todayEl = root.createDiv({ cls: "orbit-today" });
		this.gridEl = root.createDiv({ cls: "orbit-grid" });

		this.registerEvent(this.app.metadataCache.on("changed", () => this.requestRefresh()));
		this.registerEvent(this.app.vault.on("rename", () => this.requestRefresh()));
		this.registerEvent(this.app.vault.on("delete", () => this.requestRefresh()));
		this.registerEvent(this.app.metadataCache.on("resolved", () => this.requestRefresh()));

		await this.refresh();
	}

	async onClose(): Promise<void> {
		this.contentEl.empty();
	}

	async refresh(): Promise<void> {
		const token = ++this.renderToken;
		const projects = await loadAllProjects(this.app, this.plugin.settings);
		if (token !== this.renderToken) return; // a newer refresh started meanwhile
		this.projects = projects;
		this.renderAll();
		if (this.openModal) {
			const p = projects.find((x) => x.file.path === this.openModal!.project.file.path);
			if (p) this.openModal.update(p);
		}
	}

	private get active(): Project[] {
		return this.projects.filter((p) => !p.archived);
	}
	private get archived(): Project[] {
		return this.projects
			.filter((p) => p.archived)
			.sort((a, b) => (b.archivedOn ?? "").localeCompare(a.archivedOn ?? "") || a.name.localeCompare(b.name));
	}

	private renderAll(): void {
		const s = this.plugin.settings;
		const root = this.contentEl;
		root.toggleClass("is-archive", this.showArchive);

		this.archiveBtn.empty();
		const n = this.archived.length;
		setIcon(this.archiveBtn.createSpan({ cls: "orbit-btn-icon" }), this.showArchive ? "arrow-left" : "archive");
		this.archiveBtn.createSpan({ text: this.showArchive ? "Back to board" : n ? `Archive (${n})` : "Archive" });

		this.renderStats();
		this.renderToday();
		this.renderGrid();
	}

	/** The tasks starred for today, across all projects, above the cards. */
	private renderToday(): void {
		const el = this.todayEl;
		el.empty();
		el.toggle(!this.showArchive);
		if (this.showArchive) return;
		const keys = this.plugin.todayKeys();
		const picked: { t: Task; p: Project }[] = [];
		for (const p of this.active) {
			for (const t of [...p.open, ...p.later, ...p.done]) {
				if (keys.includes(this.plugin.todayKey(t))) picked.push({ t, p });
			}
		}
		picked.sort((a, b) => keys.indexOf(this.plugin.todayKey(a.t)) - keys.indexOf(this.plugin.todayKey(b.t)));
		if (this.projects.length) void this.plugin.pruneToday(picked.map((x) => this.plugin.todayKey(x.t)));

		const head = el.createDiv({ cls: "orbit-today-head" });
		head.createSpan({ cls: "orbit-today-title", text: "Today" });
		if (!picked.length) {
			head.createSpan({ cls: "orbit-today-hint", text: "Pick up to three tasks for today with the star next to a task." });
			el.addClass("is-empty");
			return;
		}
		el.removeClass("is-empty");
		const done = picked.filter((x) => x.t.status === "done").length;
		head.createSpan({ cls: "orbit-today-hint", text: done === picked.length ? "All done for today" : `${done} of ${picked.length} done` });
		const list = el.createDiv({ cls: "orbit-today-list" });
		for (const { t, p } of picked) renderTaskRow(this.plugin, list, t, { project: p, star: true });
	}

	private renderStats(): void {
		const s = this.plugin.settings;
		this.statsEl.empty();
		const add = (text: string, cls = "") => this.statsEl.createSpan({ cls: `orbit-stat ${cls}`, text });
		if (this.showArchive) {
			const a = this.archived;
			add(`${a.length} archived ${a.length === 1 ? "project" : "projects"}`);
			return;
		}
		const t = today();
		const soon = addDays(t, s.soonDays);
		const open = this.active.flatMap((p) => p.open);
		const overdue = open.filter((x) => x.due && x.due < t).length;
		const dueSoon = open.filter((x) => x.due && x.due >= t && x.due <= soon).length;
		add(`${this.active.length} projects`);
		add(`${open.length} open tasks`);
		if (dueSoon) add(`${dueSoon} due soon`, "is-soon");
		if (overdue) add(`${overdue} overdue`, "is-overdue");
	}

	private matches(p: Project): boolean {
		const f = this.filter;
		return (
			!f ||
			p.name.toLowerCase().includes(f) ||
			(p.kind ?? "").includes(f) ||
			[...p.open, ...p.later].some((t) => t.text.toLowerCase().includes(f)) ||
			(this.showArchive && p.done.some((t) => t.text.toLowerCase().includes(f)))
		);
	}

	private renderGrid(): void {
		const s = this.plugin.settings;
		this.gridEl.empty();

		if (this.showArchive) {
			const list = this.archived.filter((p) => this.matches(p));
			if (!list.length) {
				const empty = this.gridEl.createDiv({ cls: "orbit-empty" });
				empty.createDiv({ text: "The archive is empty." });
				empty.createDiv({
					cls: "orbit-empty-hint",
					text: "When a project is finished, open it and press \"Archive\". It moves here, off your board.",
				});
				return;
			}
			list.forEach((p) => this.renderArchivedCard(p));
			return;
		}

		if (!this.active.length) {
			const empty = this.gridEl.createDiv({ cls: "orbit-empty" });
			empty.createDiv({ text: "No projects found yet." });
			empty.createDiv({
				cls: "orbit-empty-hint",
				text: s.projectFolder
					? `Put a note in the "${s.projectFolder}" folder${s.projectTag ? `, or tag a note #${s.projectTag}` : ""}. You can change this in the settings.`
					: `Tag a note #${s.projectTag} to make it a project.`,
			});
			return;
		}

		this.active.filter((p) => this.matches(p)).forEach((p) => this.renderCard(p));
	}

	private renderCard(p: Project): void {
		const s = this.plugin.settings;
		const card = this.gridEl.createDiv({ cls: "orbit-card" });
		card.style.setProperty("--orbit-color", p.color);
		if (p.status) card.dataset.status = p.status.toLowerCase();

		const head = card.createDiv({ cls: "orbit-card-head" });
		const avatar = renderCircle(head, p, 96);
		const title = head.createDiv({ cls: "orbit-card-title", text: p.name });
		if (p.pinned) setIcon(title.createSpan({ cls: "orbit-pin" }), "pin");
		for (const el of [avatar, title]) el.addEventListener("click", () => this.showProject(p));

		const meta = head.createDiv({ cls: "orbit-card-meta" });
		const { done, total } = progressOf(p);
		if (p.kind) meta.createSpan({ cls: "orbit-chip is-kind", text: kindLabel(p.kind) });
		meta.createSpan({ text: total ? `${done}/${total} done` : "no tasks yet" });
		if (p.deadline) {
			const l = dueLabel(p.deadline, s.soonDays);
			meta.createSpan({ cls: `orbit-chip ${l.cls}`, text: `deadline ${l.text}` });
		}
		if (p.status) meta.createSpan({ cls: "orbit-chip is-status", text: p.status });

		const tasks = card.createDiv({ cls: "orbit-card-tasks" });
		const top = p.open.slice(0, s.topTasks);
		if (!top.length) {
			const next = p.later[0];
			tasks.createDiv({
				cls: "orbit-nothing",
				text: next ? `Nothing now. Next: ${waitingLabel(next)}` : total ? "All done" : "Add a first to-do",
			});
		}
		for (const t of top) renderTaskRow(this.plugin, tasks, t, { showSource: t.file !== p.file, star: true });

		const more = p.open.length - top.length;
		const footer = card.createDiv({ cls: "orbit-card-footer" });
		footer.createEl("button", { cls: "orbit-more", text: more > 0 ? `+${more} more` : "Details" }).addEventListener("click", () =>
			this.showProject(p)
		);
		if (p.later.length) {
			footer
				.createEl("button", { cls: "orbit-more orbit-later-count", text: `${p.later.length} later` })
				.addEventListener("click", () => this.showProject(p));
		}
		// Everything ticked off: offer to move the project to the archive.
		if (!p.open.length && !p.later.length && p.done.length) {
			iconButton(footer, "archive", "Archive").addEventListener("click", () => void this.archive(p));
		}
	}

	private renderArchivedCard(p: Project): void {
		const card = this.gridEl.createDiv({ cls: "orbit-card is-archived" });
		card.style.setProperty("--orbit-color", p.color);
		const head = card.createDiv({ cls: "orbit-card-head" });
		const avatar = renderCircle(head, p, 64);
		const title = head.createDiv({ cls: "orbit-card-title", text: p.name });
		for (const el of [avatar, title]) el.addEventListener("click", () => this.showProject(p));
		const meta = head.createDiv({ cls: "orbit-card-meta" });
		const { done, total } = progressOf(p);
		meta.createSpan({ text: total ? `${done}/${total} done` : "no tasks" });
		if (p.archivedOn) meta.createSpan({ cls: "orbit-chip", text: `archived ${moment(p.archivedOn).format("D MMM YYYY")}` });
		else if (p.status) meta.createSpan({ cls: "orbit-chip is-status", text: p.status });

		const footer = card.createDiv({ cls: "orbit-card-footer" });
		footer.createEl("button", { cls: "orbit-more", text: "Details" }).addEventListener("click", () => this.showProject(p));
		iconButton(footer, "rotate-ccw", "Restore").addEventListener("click", () => void this.restore(p));
	}

	async archive(p: Project): Promise<void> {
		try {
			await archiveProject(this.app, p);
			new Notice(`Archived "${p.name}". You can find it under Archive.`);
			this.plugin.refreshViews();
		} catch (err) {
			new Notice(`Orbit: ${(err as Error).message}`);
		}
	}

	async restore(p: Project): Promise<void> {
		try {
			await restoreProject(this.app, p);
			new Notice(`"${p.name}" is back on the board.`);
			this.plugin.refreshViews();
		} catch (err) {
			new Notice(`Orbit: ${(err as Error).message}`);
		}
	}

	private showProject(p: Project): void {
		this.openModal = new ProjectModal(this.plugin, p, this, () => {
			this.openModal = null;
		});
		this.openModal.open();
	}
}
