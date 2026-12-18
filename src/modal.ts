import { Component, MarkdownRenderer, Modal, Notice, Platform, moment, setIcon } from "obsidian";
import type OrbitPlugin from "./main";
import { Project, addTask, setProjectKind } from "./projects";
import { addKind, kindChoices, kindLabel, normalizeKind, parseKinds } from "./kinds";
import { OrbitView, dueLabel, renderCircle, renderTaskRow } from "./view";
import { collectPapers, sendToZotero, zoteroLink } from "./papers";
import { citeString } from "./cite";

/** Detail panel for one project: all tasks, deadline, and a box to add a task. */
export class ProjectModal extends Modal {
	private draftText = "";
	private draftDate = "";
	private doneOpen = false;
	private papersOpen = false;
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
		if (!this.focused && !Platform.isMobile) window.setTimeout(() => input.focus(), 0);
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

		this.renderPapers(el, p);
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
		// Internal links in a modal aren't clickable by themselves.
		body.addEventListener("click", (e) => {
			const a = (e.target as HTMLElement).closest("a.internal-link");
			if (!a) return;
			e.preventDefault();
			const href = a.getAttribute("data-href") ?? a.getAttribute("href") ?? "";
			this.close();
			void this.app.workspace.openLinkText(href, p.file.path);
		});
	}

	/** The papers this project links to, with Copy citekeys and Make Zotero collection. */
	private renderPapers(el: HTMLElement, p: Project): void {
		const s = this.plugin.settings;
		const papers = collectPapers(this.app, s, p);
		if (!papers.length) return;
		const keys = papers.map((x) => x.citekey);

		const det = el.createEl("details", { cls: "orbit-section orbit-papers" });
		det.open = this.papersOpen;
		det.addEventListener("toggle", () => (this.papersOpen = det.open));
		det.createEl("summary", { cls: "orbit-section-title", text: `Papers (${papers.length})` });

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
