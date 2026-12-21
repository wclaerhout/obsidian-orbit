import { Component, MarkdownRenderer, Modal, Notice, Platform, TFile, moment, setIcon } from "obsidian";
import type OrbitPlugin from "./main";
import { Project, addTask, setProjectKind, today } from "./projects";
import { addKind, kindChoices, kindLabel, normalizeKind, parseKinds } from "./kinds";
import { OrbitView, dueLabel, renderCircle, renderTaskRow } from "./view";
import { collectPapers, sendToZotero, zoteroLink } from "./papers";
import { citeString } from "./cite";
import { LiteratureSuggest, addLiterature, createMeeting, createThought, listProjectNotes, literatureNotes } from "./notes";
import { noteBody } from "./notetext";

/** Detail panel for one project: all tasks, deadline, and a box to add a task. */
export class ProjectModal extends Modal {
	private draftText = "";
	private draftDate = "";
	private doneOpen = false;
	private papersOpen = false;
	private notesOpen = false;
	private meetingsOpen = false;
	/** Notes whose text is shown in the Notes list. */
	private expanded = new Set<string>();
	/** The open "Add thought" or "New meeting" form, with what was typed so far (kept across refreshes). */
	private form: "thought" | "meeting" | null = null;
	private thought = { title: "", text: "" };
	private meeting = { title: "", date: "", time: "", attendees: "" };
	/** Put the cursor in "Add a task" only when the panel opens, not on every refresh (it pops up the keyboard on phones). */
	private focused = false;
	/** Owns the rendered Vision (links, embeds); replaced on every render. */
	private md: Component | null = null;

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
		info.createDiv({ cls: "orbit-modal-title", text: p.name });
		const meta = info.createDiv({ cls: "orbit-card-meta" });
		const total = p.open.length + p.later.length + p.done.length;
		meta.createSpan({ text: total ? `${p.done.length}/${total} done` : "no tasks yet" });
		if (p.deadline) {
			const l = dueLabel(p.deadline, s.soonDays);
			const date = moment(p.deadline).format("D MMM YYYY");
			meta.createSpan({ cls: `orbit-chip ${l.cls}`, text: l.cls ? `deadline ${date} · ${l.text}` : `deadline ${date}` });
		}
		if (p.status) meta.createSpan({ cls: "orbit-chip is-status", text: p.status });
		if (p.description) info.createDiv({ cls: "orbit-modal-desc", text: p.description });
		this.renderKinds(info, p);

		const actions = head.createDiv({ cls: "orbit-modal-actions" });
		const openBtn = actions.createEl("button", { cls: "orbit-open-note" });
		setIcon(openBtn.createSpan(), "file-text");
		openBtn.createSpan({ text: "Open note" });
		openBtn.addEventListener("click", async () => {
			this.close();
			await this.app.workspace.getLeaf(false).openFile(p.file);
		});
		this.actionButton(actions, "book-open", "Add literature", "Link a paper note from your literature folder to this project", () =>
			this.pickLiterature()
		);
		this.actionButton(actions, "lightbulb", "Add thought", "Write a thought as a new note in this project", () => {
			this.form = this.form === "thought" ? null : "thought";
			this.render();
		}, this.form === "thought");
		this.actionButton(actions, "calendar-plus", "New meeting", "Make a meeting note in this project's Meetings folder", () => {
			this.form = this.form === "meeting" ? null : "meeting";
			this.render();
		}, this.form === "meeting");
		const archBtn = actions.createEl("button", { cls: "orbit-open-note orbit-archive-btn" });
		setIcon(archBtn.createSpan(), p.archived ? "rotate-ccw" : "archive");
		archBtn.createSpan({ text: p.archived ? "Restore" : "Archive" });
		archBtn.setAttribute(
			"aria-label",
			p.archived ? "Put this project back on the board" : "Project finished: move it off the board into the archive"
		);
		archBtn.addEventListener("click", async () => {
			this.close();
			if (p.archived) await this.view.restore(p);
			else await this.view.archive(p);
		});

		if (this.form === "thought") this.renderThoughtForm(el, p);
		if (this.form === "meeting") this.renderMeetingForm(el, p);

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
		this.renderMeetings(el, p);
		this.renderPapers(el, p);
	}

	private actionButton(parent: HTMLElement, icon: string, text: string, label: string, onClick: () => void, active = false): void {
		const b = parent.createEl("button", { cls: "orbit-open-note" + (active ? " is-active" : "") });
		setIcon(b.createSpan(), icon);
		b.createSpan({ text });
		b.setAttribute("aria-label", label);
		if (active) b.setAttribute("aria-pressed", "true");
		b.addEventListener("click", onClick);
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

	private async openFile(f: TFile): Promise<void> {
		this.close();
		await this.app.workspace.getLeaf(false).openFile(f);
	}

	/** Search the paper notes and add the chosen one to the project's literature list. */
	private pickLiterature(): void {
		const s = this.plugin.settings;
		const p = this.project;
		const linked = new Set(this.paperPaths());
		const items = literatureNotes(this.app, s).filter((f) => !linked.has(f.path));
		new LiteratureSuggest(this.app, items, async (f) => {
			try {
				const added = await addLiterature(this.app, s, p, f);
				new Notice(added ? `Added ${f.basename} to the papers of ${p.name}` : `${f.basename} was already in the list`);
				this.papersOpen = true;
				this.plugin.refreshViews();
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`);
			}
		}).open();
	}

	private paperPaths(): string[] {
		return collectPapers(this.app, this.plugin.settings, this.project).map((x) => x.file.path);
	}

	/** Small form: a title and the thought. Saves a new note in the project folder. */
	private renderThoughtForm(el: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const box = el.createEl("form", { cls: "orbit-inline-form" });
		const title = box.createEl("input", { type: "text", attr: { placeholder: "Title of the thought", "aria-label": "Title" } });
		title.value = this.thought.title;
		title.addEventListener("input", () => (this.thought.title = title.value));
		const text = box.createEl("textarea", { attr: { placeholder: "Write it down…", "aria-label": "Thought", rows: "5" } });
		text.value = this.thought.text;
		text.addEventListener("input", () => (this.thought.text = text.value));
		const row = box.createDiv({ cls: "orbit-inline-form-row" });
		row.createSpan({ cls: "orbit-inline-form-hint", text: "Saved as a note in the project folder." });
		const cancel = row.createEl("button", { text: "Cancel", attr: { type: "button" } });
		cancel.addEventListener("click", () => {
			this.form = null;
			this.render();
		});
		const save = row.createEl("button", { text: "Save thought", cls: "mod-cta", attr: { type: "submit" } });
		const submit = async () => {
			if (!title.value.trim()) {
				new Notice("Give the thought a title.");
				title.focus();
				return;
			}
			save.disabled = true;
			try {
				const f = await createThought(this.app, s, p, title.value, text.value);
				if (!f) return;
				this.thought = { title: "", text: "" };
				this.form = null;
				this.notesOpen = true;
				this.expanded.add(f.path);
				new Notice(`Saved ${f.basename}`);
				this.plugin.refreshViews();
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`);
			} finally {
				save.disabled = false;
			}
		};
		box.addEventListener("submit", (e) => {
			e.preventDefault();
			void submit();
		});
		// Ctrl/Cmd+Enter saves from the text box too.
		text.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
				e.preventDefault();
				void submit();
			}
		});
		if (!Platform.isMobile) window.setTimeout(() => (this.thought.title ? text : title).focus(), 0);
	}

	/** Small form for a meeting: title, date, time, attendees. Makes the note and opens it. */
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
		const row = box.createDiv({ cls: "orbit-inline-form-row" });
		const where = `Saved in ${s.meetingFolder.trim() || "Meetings"}/ as "date title"`;
		row.createSpan({ cls: "orbit-inline-form-hint", text: s.meetingTemplate ? `${where}, from your template` : where });
		const cancel = row.createEl("button", { text: "Cancel", attr: { type: "button" } });
		cancel.addEventListener("click", () => {
			this.form = null;
			this.render();
		});
		const go = row.createEl("button", { text: "Create and open", cls: "mod-cta", attr: { type: "submit" } });
		box.addEventListener("submit", async (e) => {
			e.preventDefault();
			go.disabled = true;
			try {
				const f = await createMeeting(this.app, s, p, { ...m, time: m.time || undefined });
				if (!f) return;
				this.meeting = { title: "", date: "", time: "", attendees: "" };
				this.form = null;
				await this.openFile(f);
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`, 8000);
			} finally {
				go.disabled = false;
			}
		});
		if (!Platform.isMobile) window.setTimeout(() => title.focus(), 0);
	}

	/** The project's thoughts and other notes; click one to read it here, the arrow opens it. */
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
			const item = list.createDiv({ cls: "orbit-note" });
			const head = item.createDiv({ cls: "orbit-note-head", attr: { role: "button", tabindex: "0" } });
			const open = this.expanded.has(n.file.path);
			head.setAttribute("aria-expanded", String(open));
			setIcon(head.createSpan({ cls: "orbit-note-chevron" }), open ? "chevron-down" : "chevron-right");
			head.createSpan({ cls: "orbit-note-title", text: n.title });
			if (n.openTasks) head.createSpan({ cls: "orbit-chip", text: `${n.openTasks} open` });
			head.createSpan({ cls: "orbit-note-date", text: moment(n.file.stat.mtime).format("D MMM") });
			const go = head.createEl("button", { cls: "clickable-icon orbit-note-open", attr: { "aria-label": "Open note" } });
			setIcon(go, "arrow-up-right");
			go.addEventListener("click", (e) => {
				e.stopPropagation();
				void this.openFile(n.file);
			});
			const toggle = () => {
				if (this.expanded.has(n.file.path)) this.expanded.delete(n.file.path);
				else this.expanded.add(n.file.path);
				this.render();
			};
			head.addEventListener("click", toggle);
			head.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					toggle();
				}
			});
			if (open) {
				const body = item.createDiv({ cls: "orbit-note-body markdown-rendered" });
				const md = this.md!;
				void this.app.vault.cachedRead(n.file).then((content) => {
					const text = noteBody(content);
					if (!text.trim()) body.createDiv({ cls: "orbit-nothing", text: "Empty note." });
					else void MarkdownRenderer.render(this.app, text, body, n.file.path, md);
				});
				this.wireLinks(body, n.file.path);
			}
		}
	}

	/** The project's meeting notes, newest first. */
	private renderMeetings(el: HTMLElement, p: Project): void {
		if (!p.meetings.length) return;
		const det = el.createEl("details", { cls: "orbit-section orbit-meetings" });
		det.open = this.meetingsOpen;
		det.addEventListener("toggle", () => (this.meetingsOpen = det.open));
		det.createEl("summary", { cls: "orbit-section-title", text: `Meetings (${p.meetings.length})` });
		const list = det.createDiv({ cls: "orbit-note-list" });
		const t = today();
		for (const m of [...p.meetings].reverse()) {
			const row = list.createDiv({ cls: "orbit-note-head orbit-meeting-row", attr: { role: "button", tabindex: "0" } });
			row.createSpan({ cls: "orbit-note-date", text: moment(m.date).format("D MMM YYYY") + (m.time ? ` ${m.time}` : "") });
			row.createSpan({ cls: "orbit-note-title", text: m.title });
			if (m.date >= t) row.createSpan({ cls: "orbit-chip is-soon", text: m.date === t ? "today" : "coming up" });
			if (m.attendees.length) row.createSpan({ cls: "orbit-note-people", text: m.attendees.join(", ") });
			row.addEventListener("click", () => void this.openFile(m.file));
			row.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					void this.openFile(m.file);
				}
			});
		}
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

	/**
	 * The project's "## Vision", large at the top, so the why is clear before the to-dos.
	 * Rendered as Markdown, so links and lists work as in the note.
	 */
	private renderVision(el: HTMLElement, p: Project): void {
		if (!p.vision) {
			el.createDiv({ cls: "orbit-vision-hint", text: "Add a \"## Vision\" section to the project note to show it here." });
			return;
		}
		const box = el.createDiv({ cls: "orbit-vision" });
		box.createDiv({ cls: "orbit-vision-label", text: "Vision" });
		const body = box.createDiv({ cls: "orbit-vision-body markdown-rendered" });
		void MarkdownRenderer.render(this.app, p.vision, body, p.file.path, this.md!);
		this.wireLinks(body, p.file.path);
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
				text: "No papers yet. \"Add literature\" links one, or link a paper note from any note in the project.",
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
