import { Modal, Notice, moment, setIcon } from "obsidian";
import type OrbitPlugin from "./main";
import { Project, addTask } from "./projects";
import { OrbitView, dueLabel, renderAvatar, renderTaskRow } from "./view";

/** Detail panel for one project: all tasks, deadline, and a box to add a task. */
export class ProjectModal extends Modal {
	private draftText = "";
	private draftDate = "";
	private doneOpen = false;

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
		el.empty();
		el.style.setProperty("--orbit-color", p.color);

		const head = el.createDiv({ cls: "orbit-modal-head" });
		renderAvatar(head, p, s.theme, s.theme === "balloons" ? 60 : 72, 0, false);
		const info = head.createDiv({ cls: "orbit-modal-info" });
		info.createDiv({ cls: "orbit-modal-title", text: p.name });
		const meta = info.createDiv({ cls: "orbit-card-meta" });
		const total = p.open.length + p.done.length;
		meta.createSpan({ text: total ? `${p.done.length}/${total} done` : "no tasks yet" });
		if (p.deadline) {
			const l = dueLabel(p.deadline, s.soonDays);
			const date = moment(p.deadline).format("D MMM YYYY");
			meta.createSpan({ cls: `orbit-chip ${l.cls}`, text: l.cls ? `deadline ${date} · ${l.text}` : `deadline ${date}` });
		}
		if (p.status) meta.createSpan({ cls: "orbit-chip is-status", text: p.status });
		if (p.description) info.createDiv({ cls: "orbit-modal-desc", text: p.description });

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
		window.setTimeout(() => input.focus(), 0);

		// Open tasks
		const openSec = el.createDiv({ cls: "orbit-section" });
		openSec.createDiv({ cls: "orbit-section-title", text: `To do (${p.open.length})` });
		if (!p.open.length) openSec.createDiv({ cls: "orbit-nothing", text: "Nothing open." });
		for (const t of p.open) {
			renderTaskRow(this.plugin, openSec, t, { showSource: t.file !== p.file, onOpen: () => this.close() });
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
	}
}
