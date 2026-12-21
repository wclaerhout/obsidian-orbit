import { Component, MarkdownRenderer, Menu, Modal, Notice, Platform, TFile, moment, setIcon } from "obsidian";
import type OrbitPlugin from "./main";
import { Meeting, Project, addTask, meetingWhen, nextMeeting, setProjectKind, today } from "./projects";
import { addKind, kindChoices, kindLabel, normalizeKind, parseKinds } from "./kinds";
import { OrbitView, dueLabel, renderCircle, renderTaskRow } from "./view";
import { collectPapers, sendToZotero, zoteroLink } from "./papers";
import { citeString } from "./cite";
import { LiteratureSuggest, addLiterature, addTried, createMeeting, createThought, lineLinking, listProjectNotes, literatureNotes, openAt } from "./notes";
import type { TriedEntry } from "./notetext";

type Form = "thought" | "meeting" | "literature" | "result";

/** One row of the project timeline. */
interface TimelineItem {
	kind: "tried" | "meeting" | "deadline";
	date?: string;
	time?: string;
	title: string;
	detail?: string;
	meeting?: Meeting;
	tried?: TriedEntry;
}

/**
 * The project workspace: Vision, deadline and next meeting at the top, then tasks, notes,
 * the project's timeline (what was tried, meetings, deadline) and its papers.
 * Four quick captures: a thought, a meeting, a paper, a result.
 */
export class ProjectModal extends Modal {
	private draftText = "";
	private draftDate = "";
	private doneOpen = false;
	private papersOpen = false;
	private notesOpen = false;
	private timelineOpen = false;
	private visionOpen = false;
	/** Timeline filter and search, kept while the panel is open. */
	private onlyTried = false;
	private search = "";
	/** Put the cursor in "Add a task" only when the panel opens, not on every refresh (it pops up the keyboard on phones). */
	private focused = false;
	/** Owns rendered Markdown (Vision); replaced on every render. */
	private md: Component | null = null;
	/** The open capture form, with what was typed so far (kept across refreshes). */
	private form: Form | null = null;
	private thought = { title: "", text: "" };
	private meeting = { title: "", date: "", time: "", attendees: "" };
	private paper: { file: TFile; why: string } | null = null;
	private result = "";

	constructor(
		private plugin: OrbitPlugin,
		public project: Project,
		private view: OrbitView,
		private onClosed: () => void
	) {
		super(plugin.app);
		this.modalEl.addClass("orbit-modal");
	}

	onOpen(): void {
		// T, M, P, R start a capture, unless you are typing somewhere.
		const keys: [string, Form][] = [
			["t", "thought"],
			["m", "meeting"],
			["p", "literature"],
			["r", "result"],
		];
		for (const [key, kind] of keys) {
			this.scope.register([], key, () => {
				const a = document.activeElement;
				if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a as HTMLElement | null)?.isContentEditable) return true;
				void this.startCapture(kind);
				return false;
			});
		}
		this.render();
	}

	onClose(): void {
		this.md?.unload();
		this.md = null;
		this.contentEl.empty();
		this.onClosed();
	}

	update(p: Project): void {
		this.project = p;
		this.render();
	}

	private render(): void {
		const p = this.project;
		const s = this.plugin.settings;
		const el = this.contentEl;
		this.md?.unload();
		this.md = new Component();
		this.md.load();
		el.empty();
		el.style.setProperty("--orbit-color", p.color);

		const head = el.createDiv({ cls: "orbit-modal-head" });
		renderCircle(head, p, 72);
		const info = head.createDiv({ cls: "orbit-modal-info" });
		// Title and the header buttons share one row, so the lines below get the full width.
		const titleRow = info.createDiv({ cls: "orbit-modal-title-row" });
		titleRow.createDiv({ cls: "orbit-modal-title", text: p.name });
		const meta = info.createDiv({ cls: "orbit-card-meta" });
		const total = p.open.length + p.later.length + p.done.length;
		meta.createSpan({ text: total ? `${p.done.length}/${total} done` : "no tasks yet" });
		if (p.status) meta.createSpan({ cls: "orbit-chip is-status", text: p.status });
		if (p.description) info.createDiv({ cls: "orbit-modal-desc", text: p.description });
		this.renderDates(info, p);
		this.renderKinds(info, p);

		// Header: Open note, one Add menu (thought, meeting, paper, result) and ⋯ (archive).
		const actions = titleRow.createDiv({ cls: "orbit-modal-actions" });
		this.actionButton(actions, "file-text", "Open note", "Open the project note", () => void this.openFile(p.file));
		const add = this.actionButton(actions, "plus", "Add", "Add a thought, meeting, paper or result (keys T, M, P, R)", (e) => this.showAddMenu(e, add), !!this.form);
		setIcon(add.createSpan({ cls: "orbit-add-chevron" }), "chevron-down");
		const more = actions.createEl("button", { cls: "orbit-open-note orbit-more-btn", attr: { "aria-label": "More" } });
		setIcon(more, "more-horizontal");
		more.addEventListener("click", (e) => {
			const menu = new Menu();
			menu.addItem((i) =>
				i
					.setTitle(p.archived ? "Restore project" : "Archive project")
					.setIcon(p.archived ? "rotate-ccw" : "archive")
					.onClick(async () => {
						this.close();
						if (p.archived) await this.view.restore(p);
						else await this.view.archive(p);
					})
			);
			showMenuBelow(menu, more, e);
		});

		if (this.form === "thought") this.renderThoughtForm(el, p);
		if (this.form === "meeting") this.renderMeetingForm(el, p);
		if (this.form === "literature") this.renderLiteratureForm(el, p);
		if (this.form === "result") this.renderResultForm(el, p);

		this.renderVision(el, p);

		// Quick add
		const form = el.createEl("form", { cls: "orbit-add" });
		const input = form.createEl("input", {
			type: "text",
			attr: { placeholder: "Add a task…", "aria-label": "New task" },
		});
		input.value = this.draftText;
		input.addEventListener("input", () => (this.draftText = input.value));
		const date = form.createEl("input", { type: "date", attr: { "aria-label": "Due date (optional)" } });
		date.value = this.draftDate;
		date.addEventListener("input", () => (this.draftDate = date.value));
		const addBtn = form.createEl("button", { text: "Add", cls: "mod-cta", attr: { type: "submit" } });
		form.addEventListener("submit", async (e) => {
			e.preventDefault();
			const text = input.value.trim();
			if (!text) return;
			addBtn.disabled = true;
			try {
				await addTask(this.app, s, p, text, date.value || undefined);
				this.draftText = "";
				this.draftDate = "";
				new Notice(`Added to ${p.file.basename}`);
				this.plugin.refreshViews();
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`);
			} finally {
				addBtn.disabled = false;
			}
		});
		if (!this.focused && !this.form && !Platform.isMobile) window.setTimeout(() => input.focus(), 0);
		this.focused = true;

		// Open tasks
		const openSec = el.createDiv({ cls: "orbit-section" });
		openSec.createDiv({ cls: "orbit-section-title", text: `To do (${p.open.length})` });
		if (!p.open.length) openSec.createDiv({ cls: "orbit-nothing", text: "Nothing open." });
		for (const t of p.open) {
			renderTaskRow(this.plugin, openSec, t, { showSource: t.file !== p.file, onOpen: () => this.close(), star: true });
		}

		// Tasks that wait for an earlier step or a start date
		if (p.later.length) {
			const laterSec = el.createDiv({ cls: "orbit-section orbit-later" });
			laterSec.createDiv({ cls: "orbit-section-title", text: `Later (${p.later.length})` });
			for (const t of p.later) {
				renderTaskRow(this.plugin, laterSec, t, { showSource: t.file !== p.file, onOpen: () => this.close() });
			}
		}

		// Done tasks
		if (p.done.length) {
			const det = el.createEl("details", { cls: "orbit-section orbit-done" });
			det.open = this.doneOpen;
			det.addEventListener("toggle", () => (this.doneOpen = det.open));
			det.createEl("summary", { cls: "orbit-section-title", text: `Done (${p.done.length})` });
			for (const t of p.done.slice(0, 50)) {
				renderTaskRow(this.plugin, det, t, { showSource: t.file !== p.file, onOpen: () => this.close() });
			}
		}

		this.renderNotes(el, p);
		this.renderTimeline(el, p);
		this.renderPapers(el, p);
	}

	/** Deadline (flag, countdown) and next meeting (calendar, time, attendees), each on its own line. */
	private renderDates(parent: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const m = nextMeeting(p);
		if (!p.deadline && !m) return;
		const box = parent.createDiv({ cls: "orbit-dates" });
		if (p.deadline) {
			const l = dueLabel(p.deadline, s.soonDays);
			const row = box.createDiv({ cls: `orbit-date-line is-deadline ${l.cls}` });
			setIcon(row.createSpan({ cls: "orbit-date-icon" }), "flag");
			row.createSpan({ text: `Deadline ${moment(p.deadline).format("D MMM YYYY")}` });
			row.createSpan({ cls: "orbit-date-rel", text: relDays(p.deadline) });
		}
		if (m) {
			const row = box.createDiv({ cls: "orbit-date-line is-meeting", attr: { role: "button", tabindex: "0" } });
			setIcon(row.createSpan({ cls: "orbit-date-icon" }), "calendar");
			row.createSpan({ text: `${m.title} · ${meetingWhen(m.date, m.time)}` });
			if (m.attendees.length) row.createSpan({ cls: "orbit-date-rel", text: m.attendees.join(", ") });
			const go = () => void this.openFile(m.file);
			row.addEventListener("click", go);
			row.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					go();
				}
			});
		}
	}

	/** The four captures. Each opens its form in the panel, or (per the settings) the note right away. */
	private showAddMenu(e: MouseEvent, anchor: HTMLElement): void {
		const menu = new Menu();
		const item = (title: string, icon: string, kind: Form) =>
			menu.addItem((i) =>
				i
					.setTitle(title)
					.setIcon(icon)
					.setChecked(this.form === kind)
					.onClick(() => void this.startCapture(kind))
			);
		item("Thought", "lightbulb", "thought");
		item("Meeting", "calendar-plus", "meeting");
		item("Paper", "book-open", "literature");
		item("Result (tried)", "flask-conical", "result");
		showMenuBelow(menu, anchor, e);
	}

	/** Start a capture: open its form, or with "open right away" on, make the note and open it. */
	private async startCapture(kind: Form): Promise<void> {
		const s = this.plugin.settings;
		const p = this.project;
		const now = s.openAfter;
		try {
			if (kind === "literature") return this.pickLiterature();
			if (kind === "thought" && now.thought) {
				const f = await createThought(this.app, s, p, "", "");
				if (f) await this.openFile(f);
				return;
			}
			if (kind === "meeting" && now.meeting) {
				const f = await createMeeting(this.app, s, p, { title: "", date: today(), attendees: "" });
				if (f) await this.openFile(f);
				return;
			}
			if (kind === "result" && now.result) {
				const line = await addTried(this.app, p, "");
				this.close();
				await openAt(this.app, p.file, line);
				return;
			}
			this.form = this.form === kind ? null : kind;
			this.render();
		} catch (err) {
			new Notice(`Orbit: ${(err as Error).message}`, 8000);
		}
	}

	private actionButton(parent: HTMLElement, icon: string, text: string, label: string, onClick: (e: MouseEvent) => void, active = false): HTMLButtonElement {
		const b = parent.createEl("button", { cls: "orbit-open-note" + (active ? " is-active" : "") });
		setIcon(b.createSpan(), icon);
		b.createSpan({ text });
		b.setAttribute("aria-label", label);
		if (active) b.setAttribute("aria-pressed", "true");
		b.addEventListener("click", onClick);
		return b;
	}

	/** Internal links in a modal aren't clickable by themselves: open them and close the panel. */
	private wireLinks(body: HTMLElement, sourcePath: string): void {
		body.addEventListener("click", (e) => {
			const a = (e.target as HTMLElement).closest("a.internal-link");
			if (!a) return;
			e.preventDefault();
			const href = a.getAttribute("data-href") ?? a.getAttribute("href") ?? "";
			this.close();
			void this.app.workspace.openLinkText(href, sourcePath);
		});
	}

	private async openFile(f: TFile, line?: number): Promise<void> {
		this.close();
		await this.app.workspace.getLeaf(false).openFile(f, line !== undefined ? { eState: { line } } : undefined);
	}

	/** Bottom row of a capture form: a hint, Cancel and the main button. */
	private formRow(box: HTMLElement, hint: string, submit: string): HTMLButtonElement {
		const row = box.createDiv({ cls: "orbit-inline-form-row" });
		row.createSpan({ cls: "orbit-inline-form-hint", text: hint });
		const cancel = row.createEl("button", { text: "Cancel", attr: { type: "button" } });
		cancel.addEventListener("click", () => {
			this.form = null;
			this.paper = null;
			this.render();
		});
		return row.createEl("button", { text: submit, cls: "mod-cta", attr: { type: "submit" } });
	}

	/** Run a capture: disable the button meanwhile, show errors as a notice. */
	private async capture(btn: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
		btn.disabled = true;
		try {
			await work();
		} catch (err) {
			new Notice(`Orbit: ${(err as Error).message}`, 8000);
		} finally {
			btn.disabled = false;
		}
	}

	/** A thought: only the text is needed; the title is optional (else the first line). */
	private renderThoughtForm(el: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const box = el.createEl("form", { cls: "orbit-inline-form" });
		const text = box.createEl("textarea", { attr: { placeholder: "Write it down…", "aria-label": "Thought", rows: "4" } });
		text.value = this.thought.text;
		text.addEventListener("input", () => (this.thought.text = text.value));
		const title = box.createEl("input", { type: "text", attr: { placeholder: "Title (optional, else the first line)", "aria-label": "Title" } });
		title.value = this.thought.title;
		title.addEventListener("input", () => (this.thought.title = title.value));
		const save = this.formRow(box, "Saved as a note in the project folder. Ctrl+Enter saves.", "Save thought");
		const submit = () =>
			this.capture(save, async () => {
				if (!text.value.trim() && !title.value.trim()) {
					new Notice("Write the thought first.");
					text.focus();
					return;
				}
				const f = await createThought(this.app, s, p, title.value, text.value);
				if (!f) return;
				this.thought = { title: "", text: "" };
				this.form = null;
				this.notesOpen = true;
				new Notice(`Saved ${f.basename}`);
				this.render();
				this.plugin.refreshViews();
			});
		box.addEventListener("submit", (e) => {
			e.preventDefault();
			void submit();
		});
		text.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
				e.preventDefault();
				void submit();
			}
		});
		if (!Platform.isMobile) window.setTimeout(() => text.focus(), 0);
	}

	/** A meeting: title, date, time, attendees. Makes the note and opens it. */
	private renderMeetingForm(el: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const m = this.meeting;
		if (!m.date) m.date = today();
		const box = el.createEl("form", { cls: "orbit-inline-form" });
		const grid = box.createDiv({ cls: "orbit-meeting-grid" });
		const field = (label: string, type: string, key: keyof typeof m, placeholder = "") => {
			const wrap = grid.createEl("label", { cls: "orbit-field orbit-field-" + key });
			wrap.createSpan({ text: label });
			const input = wrap.createEl("input", { type, attr: { placeholder } });
			input.value = m[key];
			input.addEventListener("input", () => (m[key] = input.value));
			return input;
		};
		const title = field("Title", "text", "title", "Meeting");
		field("Date", "date", "date");
		field("Time", "time", "time");
		field("Attendees", "text", "attendees", "Names, separated by commas");
		const dir = s.meetingFolder.trim() || "Meetings";
		const go = this.formRow(box, s.meetingTemplate ? `Saved in ${dir}/, from your template` : `Saved in ${dir}/`, "Create and open");
		box.addEventListener("submit", (e) => {
			e.preventDefault();
			void this.capture(go, async () => {
				const f = await createMeeting(this.app, s, p, { ...m, time: m.time || undefined });
				if (!f) return;
				this.meeting = { title: "", date: "", time: "", attendees: "" };
				this.form = null;
				await this.openFile(f);
			});
		});
		if (!Platform.isMobile) window.setTimeout(() => title.focus(), 0);
	}

	/** Search the paper notes; the chosen one gets an optional "why" before it is added. */
	private pickLiterature(): void {
		const s = this.plugin.settings;
		const linked = new Set(collectPapers(this.app, s, this.project).map((x) => x.file.path));
		const items = literatureNotes(this.app, s).filter((f) => !linked.has(f.path));
		new LiteratureSuggest(this.app, items, (f) => {
			if (s.openAfter.paper) {
				void (async () => {
					try {
						await addLiterature(this.app, this.project, f, "");
						const line = await lineLinking(this.app, this.project.file, f);
						this.close();
						await openAt(this.app, this.project.file, line);
					} catch (err) {
						new Notice(`Orbit: ${(err as Error).message}`, 8000);
					}
				})();
				return;
			}
			this.paper = { file: f, why: "" };
			this.form = "literature";
			this.render();
		}).open();
	}

	private renderLiteratureForm(el: HTMLElement, p: Project): void {
		const paper = this.paper;
		if (!paper) {
			this.form = null;
			return;
		}
		const box = el.createEl("form", { cls: "orbit-inline-form" });
		const row = box.createDiv({ cls: "orbit-inline-paper" });
		setIcon(row.createSpan({ cls: "orbit-date-icon" }), "book-open");
		row.createSpan({ cls: "orbit-inline-paper-name", text: paper.file.basename });
		const why = box.createEl("input", { type: "text", attr: { placeholder: "Why it matters here (optional)", "aria-label": "Why it matters" } });
		why.value = paper.why;
		why.addEventListener("input", () => (paper.why = why.value));
		const add = this.formRow(box, "Goes under ## Literature in the project note.", "Add paper");
		box.addEventListener("submit", (e) => {
			e.preventDefault();
			void this.capture(add, async () => {
				const added = await addLiterature(this.app, p, paper.file, why.value);
				new Notice(added ? `Added ${paper.file.basename}` : `${paper.file.basename} was already in the project note`);
				this.paper = null;
				this.form = null;
				this.papersOpen = true;
				this.render();
				this.plugin.refreshViews();
			});
		});
		if (!Platform.isMobile) window.setTimeout(() => why.focus(), 0);
	}

	/** One line: what was tried and what came out. Goes under "## Tried" with today's date. */
	private renderResultForm(el: HTMLElement, p: Project): void {
		const box = el.createEl("form", { cls: "orbit-inline-form" });
		const input = box.createEl("input", {
			type: "text",
			attr: { placeholder: "What I tried → what came out", "aria-label": "What you tried and what came out" },
		});
		input.value = this.result;
		input.addEventListener("input", () => (this.result = input.value));
		const save = this.formRow(box, "Goes under ## Tried with today's date. -> becomes →.", "Add result");
		box.addEventListener("submit", (e) => {
			e.preventDefault();
			void this.capture(save, async () => {
				if (!input.value.trim()) {
					input.focus();
					return;
				}
				await addTried(this.app, p, input.value);
				this.result = "";
				this.form = null;
				this.timelineOpen = true;
				new Notice("Added under Tried");
				this.render();
				this.plugin.refreshViews();
			});
		});
		if (!Platform.isMobile) window.setTimeout(() => input.focus(), 0);
	}

	/**
	 * The project's "## Vision", large at the top, so the why is clear before the to-dos.
	 * With "Fold the Vision" on in the settings it starts folded; click to open it.
	 */
	private renderVision(el: HTMLElement, p: Project): void {
		if (!p.vision) {
			el.createDiv({ cls: "orbit-vision-hint", text: "Add a \"## Vision\" section to the project note to show it here." });
			return;
		}
		const fold = this.plugin.settings.collapseVision;
		const box = fold ? el.createEl("details", { cls: "orbit-vision is-foldable" }) : el.createDiv({ cls: "orbit-vision" });
		if (fold) {
			const det = box as HTMLDetailsElement;
			det.open = this.visionOpen;
			det.addEventListener("toggle", () => (this.visionOpen = det.open));
			const sum = det.createEl("summary", { cls: "orbit-vision-label" });
			sum.createSpan({ text: "Vision" });
			if (!this.visionOpen) sum.createSpan({ cls: "orbit-vision-peek", text: firstWords(p.vision) });
			det.addEventListener("toggle", () => sum.querySelector(".orbit-vision-peek")?.toggleClass("is-hidden", det.open));
		} else box.createDiv({ cls: "orbit-vision-label", text: "Vision" });
		const body = box.createDiv({ cls: "orbit-vision-body markdown-rendered" });
		void MarkdownRenderer.render(this.app, p.vision, body, p.file.path, this.md!);
		this.wireLinks(body, p.file.path);
	}

	/** The project's thoughts and other notes, recently edited first. Click one to open it in the editor. */
	private renderNotes(el: HTMLElement, p: Project): void {
		const notes = listProjectNotes(this.app, this.plugin.settings, p);
		const det = el.createEl("details", { cls: "orbit-section orbit-notes" });
		det.open = this.notesOpen;
		det.addEventListener("toggle", () => (this.notesOpen = det.open));
		det.createEl("summary", { cls: "orbit-section-title", text: `Notes (${notes.length})` });
		if (!notes.length) {
			det.createDiv({ cls: "orbit-nothing", text: "No notes yet. \"Add thought\" makes one." });
			return;
		}
		const list = det.createDiv({ cls: "orbit-note-list" });
		for (const n of notes) {
			const row = list.createDiv({ cls: "orbit-note-head", attr: { role: "button", tabindex: "0", "aria-label": `Open ${n.title}` } });
			setIcon(row.createSpan({ cls: "orbit-date-icon" }), "file-text");
			row.createSpan({ cls: "orbit-note-title", text: n.title });
			if (n.file.parent && p.folder && n.file.parent !== p.folder) {
				row.createSpan({ cls: "orbit-note-people", text: n.file.parent.name });
			}
			if (n.openTasks) row.createSpan({ cls: "orbit-chip", text: `${n.openTasks} open` });
			row.createSpan({ cls: "orbit-note-date", text: moment(n.file.stat.mtime).format("D MMM") });
			const go = () => void this.openFile(n.file);
			row.addEventListener("click", go);
			row.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					go();
				}
			});
		}
	}

	/** What was tried, meetings and the deadline of this project, newest first; undated tries at the end. */
	private timelineItems(p: Project): TimelineItem[] {
		const items: TimelineItem[] = [];
		for (const t of p.tried) {
			items.push({ kind: "tried", date: t.date, title: t.tried || t.text || "(empty line)", detail: t.result, tried: t });
		}
		for (const m of p.meetings) {
			items.push({ kind: "meeting", date: m.date, time: m.time, title: m.title, detail: m.attendees.join(", ") || undefined, meeting: m });
		}
		if (p.deadline) items.push({ kind: "deadline", date: p.deadline, title: "Deadline" });
		const ORDER = { deadline: 0, meeting: 1, tried: 2 };
		return items.sort((a, b) => {
			if (!a.date || !b.date) return a.date ? -1 : b.date ? 1 : 0;
			return b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? "") || ORDER[a.kind] - ORDER[b.kind];
		});
	}

	/** The project timeline, with "Only tried" and a search over titles and results. */
	private renderTimeline(el: HTMLElement, p: Project): void {
		const items = this.timelineItems(p);
		const det = el.createEl("details", { cls: "orbit-section orbit-project-timeline" });
		det.open = this.timelineOpen;
		det.addEventListener("toggle", () => (this.timelineOpen = det.open));
		det.createEl("summary", { cls: "orbit-section-title", text: `Timeline (${p.tried.length} tried · ${p.meetings.length} meetings)` });
		if (!items.length) {
			det.createDiv({ cls: "orbit-nothing", text: "Nothing here yet." });
			return;
		}
		const bar = det.createDiv({ cls: "orbit-timeline-bar" });
		const only = bar.createEl("button", { cls: "orbit-kind" + (this.onlyTried ? " is-active" : ""), text: "Only tried" });
		only.setAttribute("aria-pressed", String(this.onlyTried));
		const search = bar.createEl("input", { type: "search", attr: { placeholder: "Did I try this? Search…", "aria-label": "Search the timeline" } });
		search.value = this.search;
		const list = det.createDiv({ cls: "orbit-note-list orbit-timeline-list" });
		const t = today();

		const draw = () => {
			list.empty();
			const q = this.search.trim().toLowerCase();
			const shown = items.filter(
				(i) => (!this.onlyTried || i.kind === "tried") && (!q || `${i.title} ${i.detail ?? ""} ${i.tried?.text ?? ""}`.toLowerCase().includes(q))
			);
			if (!shown.length) {
				list.createDiv({ cls: "orbit-nothing", text: q ? "No match." : "Nothing tried written down yet." });
				return;
			}
			for (const i of shown) {
				const row = list.createDiv({ cls: `orbit-ptl-row is-${i.kind}` });
				setIcon(row.createSpan({ cls: "orbit-date-icon" }), i.kind === "tried" ? "flask-conical" : i.kind === "meeting" ? "calendar" : "flag");
				row.createSpan({ cls: "orbit-ptl-date", text: i.date ? moment(i.date).format("D MMM YYYY") : "no date" });
				const main = row.createDiv({ cls: "orbit-ptl-main" });
				main.createSpan({ cls: "orbit-ptl-title", text: i.time ? `${i.title} · ${i.time}` : i.title });
				if (i.kind === "tried" && i.detail) main.createSpan({ cls: "orbit-ptl-result", text: "→ " + i.detail });
				else if (i.detail) main.createSpan({ cls: "orbit-ptl-detail", text: i.detail });
				if (i.kind === "meeting" && i.date && i.date >= t) row.createSpan({ cls: "orbit-chip", text: i.date === t ? "today" : "coming up" });
				if (i.kind === "deadline" && i.date) {
					const l = dueLabel(i.date, this.plugin.settings.soonDays);
					row.createSpan({ cls: `orbit-chip ${l.cls}`, text: relDays(i.date) });
				}
				const go =
					i.kind === "meeting" && i.meeting
						? () => void this.openFile(i.meeting!.file)
						: i.kind === "tried" && i.tried
							? () => void this.openFile(p.file, i.tried!.line)
							: undefined;
				if (go) {
					row.addClass("is-clickable");
					row.setAttribute("role", "button");
					row.setAttribute("tabindex", "0");
					row.addEventListener("click", go);
					row.addEventListener("keydown", (e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault();
							go();
						}
					});
				}
			}
		};
		only.addEventListener("click", () => {
			this.onlyTried = !this.onlyTried;
			only.toggleClass("is-active", this.onlyTried);
			only.setAttribute("aria-pressed", String(this.onlyTried));
			draw();
		});
		search.addEventListener("input", () => {
			this.search = search.value;
			draw();
		});
		draw();
	}

	/**
	 * A row of kind buttons (Main, Tool, Side, Teaching, ...). Click one to give the project that kind,
	 * click it again to remove it; "+" adds a kind of your own to the list in the settings.
	 */
	private renderKinds(parent: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const row = parent.createDiv({ cls: "orbit-kinds" });
		const set = async (kind: string | undefined) => {
			try {
				await setProjectKind(this.app, p, kind);
				this.project.kind = kind; // show it now; the board follows when Obsidian has re-read the note
				this.render();
				this.plugin.refreshViews();
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`);
			}
		};
		for (const k of kindChoices(parseKinds(s.kinds), p.kind)) {
			const on = k === p.kind;
			const b = row.createEl("button", { cls: "orbit-kind" + (on ? " is-active" : ""), text: kindLabel(k) });
			b.setAttribute("aria-pressed", String(on));
			b.setAttribute("aria-label", on ? "Click again to remove" : `Mark as ${kindLabel(k)}`);
			b.addEventListener("click", () => void set(on ? undefined : k));
		}
		const add = row.createEl("button", { cls: "orbit-kind orbit-kind-add", attr: { "aria-label": "Add a kind of your own" } });
		setIcon(add, "plus");
		add.addEventListener("click", () => {
			add.remove();
			const input = row.createEl("input", { type: "text", cls: "orbit-kind-input", attr: { placeholder: "New kind…" } });
			input.focus();
			input.addEventListener("keydown", async (e) => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				const k = normalizeKind(input.value);
				if (!k) return this.render();
				s.kinds = addKind(s.kinds, k);
				await this.plugin.saveSettings();
				await set(k);
			});
			input.addEventListener("blur", () => {
				if (!input.value.trim()) this.render();
			});
		});
	}

	/** The papers this project links to, with Copy citekeys and Make Zotero collection. */
	private renderPapers(el: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const papers = collectPapers(this.app, s, p);
		const keys = papers.map((x) => x.citekey);

		const det = el.createEl("details", { cls: "orbit-section orbit-papers" });
		det.open = this.papersOpen;
		det.addEventListener("toggle", () => (this.papersOpen = det.open));
		det.createEl("summary", { cls: "orbit-section-title", text: `Papers (${papers.length})` });
		if (!papers.length) {
			det.createDiv({
				cls: "orbit-nothing",
				text: "No papers yet. \"Add literature\" links one under ## Literature in the project note.",
			});
			return;
		}

		const bar = det.createDiv({ cls: "orbit-papers-bar" });
		const copy = bar.createEl("button", { cls: "orbit-open-note" });
		setIcon(copy.createSpan(), "copy");
		copy.createSpan({ text: "Copy citekeys" });
		copy.setAttribute("aria-label", s.citeFormat === "pandoc" ? "As [@a; @b]" : "As \\cite{a, b}");
		copy.addEventListener("click", async () => {
			try {
				await navigator.clipboard.writeText(citeString(keys, s.citeFormat));
				new Notice(`Copied ${keys.length} ${keys.length === 1 ? "citekey" : "citekeys"}`);
			} catch {
				new Notice("Orbit: could not copy to the clipboard.");
			}
		});
		const zot = bar.createEl("button", { cls: "orbit-open-note" });
		setIcon(zot.createSpan(), "folder-plus");
		zot.createSpan({ text: "Make Zotero collection" });
		zot.setAttribute("aria-label", `Fill the Zotero collection ${s.zoteroParent}/${p.name} with these papers (replaces what is in it)`);
		zot.addEventListener("click", async () => {
			zot.disabled = true;
			try {
				const dir = this.plugin.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.plugin.manifest.id}`;
				const path = await sendToZotero(this.app, dir, s.zoteroParent, p.name, keys);
				new Notice(`Sent ${keys.length} ${keys.length === 1 ? "paper" : "papers"} to the Zotero collection ${path}.`);
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`, 8000);
			} finally {
				zot.disabled = false;
			}
		});

		for (const paper of papers) {
			const row = det.createDiv({ cls: "orbit-paper" });
			const main = row.createDiv({ cls: "orbit-paper-main" });
			const title = main.createEl("a", { cls: "orbit-paper-title", text: paper.title, href: "#" });
			title.addEventListener("click", async (e) => {
				e.preventDefault();
				this.close();
				await this.app.workspace.getLeaf(false).openFile(paper.file);
			});
			const meta = main.createDiv({ cls: "orbit-task-meta" });
			const by = [paper.authors, paper.year].filter(Boolean).join(" ");
			if (by) meta.createSpan({ cls: "orbit-chip", text: by });
			meta.createSpan({ cls: "orbit-chip is-source", text: "@" + paper.citekey });
			if (paper.readOn !== undefined) {
				meta.createSpan({ cls: "orbit-chip", text: paper.readOn ? `read ${moment(paper.readOn).format("D MMM")}` : "read" });
			} else if (paper.toRead) meta.createSpan({ cls: "orbit-chip is-soon", text: "to read" });
			const z = row.createEl("a", { cls: "orbit-paper-zotero", text: "Zotero", href: zoteroLink(paper.citekey) });
			z.setAttribute("aria-label", "Open in Zotero");
		}
	}
}

/** The first words of the Vision, for the folded view. */
function firstWords(text: string, max = 90): string {
	const clean = text
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
		.replace(/\[\[([^\]]+)\]\]/g, "$1")
		.replace(/[#*_`>]/g, "")
		.replace(/\s+/g, " ")
		.trim();
	return clean.length > max ? clean.slice(0, max).replace(/\s+\S*$/, "") + "…" : clean;
}

/** Show a menu under a button (or at the click on touch screens). */
function showMenuBelow(menu: Menu, anchor: HTMLElement, e: MouseEvent): void {
	const r = anchor.getBoundingClientRect();
	if (r.width) menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
	else menu.showAtMouseEvent(e);
}

/** "today", "tomorrow", "in 70 days", "3 days late": next to a date that is already written out. */
function relDays(date: string): string {
	const d = moment(date).startOf("day").diff(moment(today()).startOf("day"), "days");
	if (d === 0) return "today";
	if (d === 1) return "tomorrow";
	if (d > 1) return `in ${d} days`;
	return d === -1 ? "1 day late" : `${-d} days late`;
}
