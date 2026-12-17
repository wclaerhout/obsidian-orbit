import { ItemView, Notice, WorkspaceLeaf, debounce, moment, setIcon } from "obsidian";
import type OrbitPlugin from "./main";
import { Project, Task, loadAllProjects, openTask, today, toggleTask } from "./projects";
import { addDays, daysBetween } from "./parse";
import { ProjectModal } from "./modal";

export const VIEW_TYPE_ORBIT = "orbit-project-board";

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

/** The circle: image, emoji or initials, with a ring showing how many tasks are done. */
export function renderCircle(parent: HTMLElement, p: Project, size: number): HTMLElement {
	const total = p.open.length + p.done.length;
	const frac = total ? p.done.length / total : 0;
	const wrap = parent.createDiv({ cls: "orbit-circle" });
	wrap.style.setProperty("--orbit-size", `${size}px`);
	wrap.style.setProperty("--orbit-color", p.color);

	const svgNS = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(svgNS, "svg");
	svg.setAttribute("viewBox", "0 0 100 100");
	svg.classList.add("orbit-ring");
	const r = 46;
	const c = 2 * Math.PI * r;
	const track = document.createElementNS(svgNS, "circle");
	track.setAttribute("cx", "50");
	track.setAttribute("cy", "50");
	track.setAttribute("r", String(r));
	track.classList.add("orbit-ring-track");
	const bar = document.createElementNS(svgNS, "circle");
	bar.setAttribute("cx", "50");
	bar.setAttribute("cy", "50");
	bar.setAttribute("r", String(r));
	bar.classList.add("orbit-ring-bar");
	bar.setAttribute("stroke-dasharray", `${c * frac} ${c}`);
	svg.append(track, bar);
	wrap.appendChild(svg);

	const inner = wrap.createDiv({ cls: "orbit-circle-inner" });
	if (p.imageUrl) {
		inner.createEl("img", { attr: { src: p.imageUrl, alt: p.name, loading: "lazy" } });
	} else if (p.icon) {
		inner.addClass("has-icon");
		inner.setText(p.icon);
	} else {
		inner.addClass("has-initials");
		inner.setText(initials(p.name));
	}
	wrap.setAttribute("aria-label", total ? `${p.done.length} of ${total} tasks done` : "No tasks yet");
	return wrap;
}

/** One task row with a working checkbox. */
export function renderTaskRow(
	plugin: OrbitPlugin,
	parent: HTMLElement,
	task: Task,
	opts: { showSource?: boolean; onOpen?: () => void; onChange?: () => void } = {}
): void {
	const row = parent.createDiv({ cls: "orbit-task" });
	if (task.status === "in-progress") row.addClass("is-in-progress");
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
	const text = body.createSpan({ cls: "orbit-task-text", text: task.text || "(empty task)" });
	text.setAttribute("aria-label", "Open in note");
	text.addEventListener("click", async (e) => {
		e.stopPropagation();
		opts.onOpen?.();
		await openTask(plugin.app, task);
	});

	const chips: HTMLElement[] = [];
	if (!done && task.due) {
		const l = dueLabel(task.due, plugin.settings.soonDays);
		const chip = createSpan({ cls: `orbit-chip ${l.cls}` });
		setIcon(chip.createSpan({ cls: "orbit-chip-icon" }), "calendar");
		chip.createSpan({ text: l.text });
		chip.setAttribute("aria-label", `Due ${task.due}`);
		chips.push(chip);
	}
	if (done && task.completed) chips.push(createSpan({ cls: "orbit-chip", text: `done ${moment(task.completed).format("D MMM")}` }));
	if (opts.showSource) chips.push(createSpan({ cls: "orbit-chip is-source", text: task.file.basename }));
	if (chips.length) body.createDiv({ cls: "orbit-task-meta" }).append(...chips);
}

export class OrbitView extends ItemView {
	private gridEl!: HTMLElement;
	private statsEl!: HTMLElement;
	private filter = "";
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
		const search = tools.createEl("input", { type: "search", cls: "orbit-search", attr: { placeholder: "Filter projects…" } });
		search.addEventListener("input", () => {
			this.filter = search.value.trim().toLowerCase();
			this.renderGrid();
		});
		const refreshBtn = tools.createEl("button", { cls: "clickable-icon orbit-refresh", attr: { "aria-label": "Refresh" } });
		setIcon(refreshBtn, "refresh-cw");
		refreshBtn.addEventListener("click", () => void this.refresh());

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
		this.renderStats();
		this.renderGrid();
		if (this.openModal) {
			const p = projects.find((x) => x.file.path === this.openModal!.project.file.path);
			if (p) this.openModal.update(p);
		}
	}

	private renderStats(): void {
		const s = this.plugin.settings;
		const t = today();
		const soon = addDays(t, s.soonDays);
		const open = this.projects.flatMap((p) => p.open);
		const overdue = open.filter((x) => x.due && x.due < t).length;
		const dueSoon = open.filter((x) => x.due && x.due >= t && x.due <= soon).length;
		this.statsEl.empty();
		const add = (text: string, cls = "") => this.statsEl.createSpan({ cls: `orbit-stat ${cls}`, text });
		add(`${this.projects.length} projects`);
		add(`${open.length} open tasks`);
		if (dueSoon) add(`${dueSoon} due soon`, "is-soon");
		if (overdue) add(`${overdue} overdue`, "is-overdue");
	}

	private renderGrid(): void {
		const s = this.plugin.settings;
		this.gridEl.empty();
		const list = this.projects.filter(
			(p) =>
				!this.filter ||
				p.name.toLowerCase().includes(this.filter) ||
				p.open.some((t) => t.text.toLowerCase().includes(this.filter))
		);

		if (!this.projects.length) {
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

		for (const p of list) {
			const card = this.gridEl.createDiv({ cls: "orbit-card" });
			card.style.setProperty("--orbit-color", p.color);
			if (p.status) card.dataset.status = p.status.toLowerCase();

			const head = card.createDiv({ cls: "orbit-card-head" });
			const circle = renderCircle(head, p, 96);
			const title = head.createDiv({ cls: "orbit-card-title", text: p.name });
			if (p.pinned) setIcon(title.createSpan({ cls: "orbit-pin" }), "pin");
			for (const el of [circle, title]) el.addEventListener("click", () => this.showProject(p));

			const meta = head.createDiv({ cls: "orbit-card-meta" });
			const total = p.open.length + p.done.length;
			meta.createSpan({ text: total ? `${p.done.length}/${total} done` : "no tasks yet" });
			if (p.deadline) {
				const l = dueLabel(p.deadline, s.soonDays);
				meta.createSpan({ cls: `orbit-chip ${l.cls}`, text: `deadline ${l.text}` });
			}
			if (p.status) meta.createSpan({ cls: "orbit-chip is-status", text: p.status });

			const tasks = card.createDiv({ cls: "orbit-card-tasks" });
			const top = p.open.slice(0, s.topTasks);
			if (!top.length) tasks.createDiv({ cls: "orbit-nothing", text: total ? "All done 🎉" : "Add a first to-do →" });
			for (const t of top) renderTaskRow(this.plugin, tasks, t, { showSource: t.file !== p.file });
			const more = p.open.length - top.length;
			const footer = card.createDiv({ cls: "orbit-card-footer" });
			const btn = footer.createEl("button", { cls: "orbit-more", text: more > 0 ? `+${more} more` : "Details" });
			btn.addEventListener("click", () => this.showProject(p));
		}
	}

	private showProject(p: Project): void {
		this.openModal = new ProjectModal(this.plugin, p, () => {
			this.openModal = null;
		});
		this.openModal.open();
	}
}
