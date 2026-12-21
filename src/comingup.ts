import { ItemView, WorkspaceLeaf, debounce } from "obsidian";
import type OrbitPlugin from "./main";
import { Project, loadAllProjects, openTask, today } from "./projects";
import { addDays } from "./parse";
import { EventType, weekStart } from "./agenda";
import { Ev, asSources, eventsOf, dayLabel, eventMark, filterWords, legend, passesKind, relLabel, withLine } from "./schedule";

export const VIEW_TYPE_COMING_UP = "orbit-coming-up";

/** How far ahead Coming up looks, in days. */
const AHEAD = 42;

/**
 * "Coming up": a side panel with the next meeting on top and, day by day, the meetings,
 * project deadlines and due tasks of the coming six weeks. Overdue tasks come first.
 * It follows the kind filter of the board.
 */
export class ComingUpView extends ItemView {
	private projects: Project[] = [];
	private show: Record<EventType, boolean> = { meeting: true, deadline: true, task: true };
	private renderToken = 0;

	constructor(leaf: WorkspaceLeaf, private plugin: OrbitPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_COMING_UP;
	}
	getDisplayText(): string {
		return "Coming up";
	}
	getIcon(): string {
		return "calendar-days";
	}

	requestRefresh = debounce(() => void this.refresh(), 500, true);

	async onOpen(): Promise<void> {
		this.contentEl.addClass("orbit-coming");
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
		if (token !== this.renderToken) return;
		this.projects = projects.filter((p) => !p.archived);
		this.render();
	}

	render(): void {
		const el = this.contentEl;
		el.empty();
		const t = today();
		const filter = this.plugin.settings.boardFilter || "all";
		let list = this.projects.filter((p) => passesKind(p, filter));
		if (!list.length) list = this.projects; // the filter names a kind that no longer has projects
		const sources = asSources(list);
		const words = filterWords(list === this.projects ? "all" : filter);

		el.createDiv({ cls: "orbit-coming-title", text: "Coming up" });

		// The next meeting, large, so you see it before you pick what to work on.
		const upcoming = eventsOf(sources, t, addDays(t, 365));
		const next = upcoming.find((e) => e.type === "meeting");
		const box = el.createDiv({ cls: "orbit-next" });
		if (next) {
			box.addClass("is-clickable");
			box.createDiv({ cls: "orbit-next-when", text: `Next meeting · ${dayLabel(next.date, t)}${next.time ? `, ${next.time}` : ""}${next.date > addDays(t, 1) ? ` (${relLabel(next.date, t)})` : ""}` });
			box.createDiv({ cls: "orbit-next-title", text: next.title });
			const w = withLine(next.meeting);
			if (w) box.createDiv({ cls: "orbit-next-with", text: w });
			this.projectChip(box, next.project.p);
			box.addEventListener("click", () => this.openEvent(next));
		} else {
			box.createDiv({ cls: "orbit-next-when", text: "No meetings planned" });
			box.createDiv({
				cls: "orbit-next-with",
				text: `Meeting notes with a date show up here: in a "${this.plugin.settings.meetingFolder || "Meetings"}" folder of a project, or tagged #${this.plugin.settings.meetingTag || "meeting"}.`,
			});
		}

		// Show or hide each kind of item.
		const all = eventsOf(sources, addDays(t, -365), addDays(t, AHEAD));
		const types = el.createDiv({ cls: "orbit-coming-types" });
		for (const [type, label] of [
			["meeting", "Meetings"],
			["deadline", "Deadlines"],
			["task", "Tasks due"],
		] as [EventType, string][]) {
			const on = this.show[type];
			const b = types.createEl("button", { cls: "orbit-filter" + (on ? "" : " is-off"), attr: { "aria-pressed": String(on) } });
			b.createSpan({ text: label });
			b.createSpan({ cls: "orbit-filter-count", text: String(all.filter((e) => e.type === type && e.date >= t).length) });
			b.addEventListener("click", () => {
				this.show[type] = !this.show[type];
				this.render();
			});
		}
		el.createDiv({ cls: "orbit-coming-scope", text: words ? `Only ${words}, as on the board` : "All projects, the next six weeks" });

		// Overdue tasks and passed deadlines first (a meeting in the past is just past), then day by day.
		const shown = all.filter((e) => this.show[e.type] && (e.date >= t || e.type === "task" || e.type === "deadline"));
		const list2 = el.createDiv({ cls: "orbit-agenda" });
		if (!shown.length) {
			list2.createDiv({ cls: "orbit-empty-hint", text: "Nothing coming up." });
		}
		let lastKey = "";
		let lastWeek = "";
		const nextWeek = weekStart(addDays(t, 7));
		for (const e of shown) {
			const overdue = e.date < t;
			const key = overdue ? "overdue" : e.date;
			if (key !== lastKey) {
				const wk = overdue ? "overdue" : weekStart(e.date);
				const newWeek = lastWeek !== "" && wk !== lastWeek && !overdue;
				const day = list2.createDiv({ cls: "orbit-agenda-day" + (newWeek ? " is-new-week" : "") });
				day.createSpan({ text: overdue ? "Overdue" : dayLabel(e.date, t) });
				if (newWeek && wk === nextWeek) day.createSpan({ cls: "orbit-agenda-week", text: "Next week" });
				lastKey = key;
				lastWeek = wk;
			}
			const item = list2.createEl("button", { cls: `orbit-agenda-item is-${e.type}` });
			item.style.setProperty("--orbit-color", e.project.p.color);
			eventMark(item.createSpan({ cls: "orbit-agenda-mark" }), e.type, e.project.p.color);
			const text = item.createSpan({ cls: "orbit-agenda-text" });
			text.createDiv({ cls: "orbit-agenda-title", text: e.time ? `${e.time}  ${e.title}` : e.title });
			const w = withLine(e.meeting);
			if (w) text.createDiv({ cls: "orbit-agenda-sub", text: w });
			const sub = text.createDiv({ cls: "orbit-agenda-sub" });
			sub.createSpan({ cls: "orbit-dot" });
			sub.createSpan({ text: e.project.p.name + (overdue ? ` · ${relLabel(e.date, t).replace(" ago", " late")}` : "") });
			item.addEventListener("click", () => this.openEvent(e));
		}

		legend(el);
	}

	private projectChip(parent: HTMLElement, p: Project): void {
		const chip = parent.createDiv({ cls: "orbit-agenda-sub" });
		chip.style.setProperty("--orbit-color", p.color);
		chip.createSpan({ cls: "orbit-dot" });
		chip.createSpan({ text: p.name });
	}

	/** Meetings open their note, tasks open at their line, deadlines open the project panel. */
	private openEvent(e: Ev): void {
		if (e.meeting) void this.app.workspace.getLeaf(false).openFile(e.meeting.file);
		else if (e.task) void openTask(this.app, e.task);
		else void this.plugin.openProject(e.project.p);
	}
}

