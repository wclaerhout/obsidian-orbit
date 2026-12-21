import { App, FuzzySuggestModal, MarkdownView, Modal, Notice, TFile, TFolder, moment, normalizePath } from "obsidian";
import type { OrbitSettings } from "./settings";
import type { Project } from "./projects";
import { today } from "./projects";
import { hasCitekeyField } from "./cite";
import { literatureFolder } from "./papers";
import {
	DEFAULT_MEETING_BODY,
	DEFAULT_PROJECT_NOTE,
	addLiteratureLink,
	addTriedLine,
	fillTemplate,
	meetingFileName,
	safeFileName,
	splitNames,
	titleFromText,
} from "./notetext";

/** Where a project's own notes go, and whether they need `project: "[[...]]"` to belong to it. */
interface Home {
	folder: TFolder;
	linkProject: boolean;
}

/** A note of the project that is not the project note, a meeting or a paper. */
export interface ProjectNote {
	file: TFile;
	title: string;
	/** Open tasks in this note. */
	openTasks: number;
}

/** Yes/No question in a small window. Resolves true on Yes. */
function confirm(app: App, title: string, text: string, yes: string): Promise<boolean> {
	return new Promise((resolve) => {
		const m = new Modal(app);
		let answered = false;
		m.titleEl.setText(title);
		m.contentEl.createEl("p", { text });
		const row = m.contentEl.createDiv({ cls: "modal-button-container" });
		row.createEl("button", { text: yes, cls: "mod-cta" }).addEventListener("click", () => {
			answered = true;
			m.close();
			resolve(true);
		});
		row.createEl("button", { text: "Cancel" }).addEventListener("click", () => m.close());
		m.onClose = () => {
			if (!answered) resolve(false);
		};
		m.open();
	});
}

async function ensureFolder(app: App, path: string): Promise<TFolder> {
	const p = normalizePath(path);
	const f = app.vault.getAbstractFileByPath(p);
	if (f instanceof TFolder) return f;
	if (f) throw new Error(`"${p}" exists but is not a folder.`);
	await app.vault.createFolder(p);
	const made = app.vault.getAbstractFileByPath(p);
	if (!(made instanceof TFolder)) throw new Error(`Could not make the folder "${p}".`);
	return made;
}

/**
 * The folder for a project's notes.
 * - A folder project: its folder.
 * - A single note directly in the project folder: after a yes, Orbit makes `Projects/Name/` and moves the
 *   note into it (Obsidian updates links). A new note next to it would otherwise become a project itself.
 * - A tagged note elsewhere: its own folder, and new notes get `project: "[[Name]]"`.
 * Returns null if the person says no.
 */
async function projectHome(app: App, s: OrbitSettings, p: Project): Promise<Home | null> {
	if (p.folder) return { folder: p.folder, linkProject: false };
	const parent = p.file.parent ?? app.vault.getRoot();
	const root = normalizePath(s.projectFolder || "/");
	const inProjectRoot = !!s.projectFolder && parent.path === root;
	if (!inProjectRoot) return { folder: parent, linkProject: true };

	const target = normalizePath(`${root}/${p.file.basename}`);
	const ok = await confirm(
		app,
		"Give this project a folder?",
		`"${p.file.basename}" is a single note. To keep notes with it, Orbit makes the folder "${target}" and moves the project note into it. Links to it keep working.`,
		"Make folder"
	);
	if (!ok) return null;
	const folder = await ensureFolder(app, target);
	await app.fileManager.renameFile(p.file, normalizePath(`${target}/${p.file.name}`));
	return { folder, linkProject: false };
}

/** A path in the folder that isn't taken yet: "Name.md", else "Name 2.md", ... */
function freePath(app: App, folder: TFolder, name: string): string {
	const base = folder.isRoot() ? "" : folder.path + "/";
	let path = normalizePath(`${base}${name}.md`);
	for (let i = 2; app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${base}${name} ${i}.md`);
	return path;
}

function linksToProject(app: App, file: TFile, p: Project): boolean {
	const link = app.metadataCache.getFileCache(file)?.frontmatter?.project;
	if (typeof link !== "string" || !link.trim()) return false;
	const target = /^\[\[([^\]|#]+)/.exec(link.trim())?.[1] ?? link.trim();
	return app.metadataCache.getFirstLinkpathDest(target, file.path) === p.file;
}

function isPaper(app: App, s: OrbitSettings, file: TFile): boolean {
	if (hasCitekeyField(app.metadataCache.getFileCache(file)?.frontmatter)) return true;
	const lit = literatureFolder(app, s);
	return !!lit && !lit.isRoot() && file.path.startsWith(lit.path + "/");
}

/** The project's thoughts and other notes, recently edited first. Meetings and papers are left out; subfolders count. */
export function listProjectNotes(app: App, s: OrbitSettings, p: Project): ProjectNote[] {
	const meetingFiles = new Set(p.meetings.map((m) => m.file.path));
	const meetingDir = s.meetingFolder.trim().toLowerCase();
	const files: TFile[] = [];
	if (p.folder) {
		const walk = (f: TFolder) => {
			for (const c of f.children) {
				if (c instanceof TFolder) {
					if (meetingDir && c.name.toLowerCase() === meetingDir) continue;
					walk(c);
				} else if (c instanceof TFile && c.extension === "md") files.push(c);
			}
		};
		walk(p.folder);
	} else {
		for (const f of app.vault.getMarkdownFiles()) if (f !== p.file && linksToProject(app, f, p)) files.push(f);
	}
	const openIn = new Map<string, number>();
	for (const t of [...p.open, ...p.later]) openIn.set(t.file.path, (openIn.get(t.file.path) ?? 0) + 1);
	return files
		.filter(
			(f) =>
				f !== p.file &&
				!meetingFiles.has(f.path) &&
				!isPaper(app, s, f)
		)
		.sort((a, b) => b.stat.mtime - a.stat.mtime)
		.map((file) => {
			const t = app.metadataCache.getFileCache(file)?.frontmatter?.title;
			return {
				file,
				title: typeof t === "string" && t.trim() ? t.trim() : file.basename,
				openTasks: openIn.get(file.path) ?? 0,
			};
		});
}

/**
 * Save a thought as a new note in the project. Only the text is needed: without a title, the first line
 * becomes the name. Returns the note, or null if the person cancelled.
 */
export async function createThought(app: App, s: OrbitSettings, p: Project, title: string, text: string): Promise<TFile | null> {
	// With no text and no title (Add → Thought that opens right away): "Thought 2026-12-21 09.30".
	const name = safeFileName(title.trim() || titleFromText(text)) || `Thought ${today()} ${moment().format("HH.mm")}`;
	const home = await projectHome(app, s, p);
	if (!home) return null;
	const file = await app.vault.create(freePath(app, home.folder, name), text.trim() ? text.trim() + "\n" : "");
	await app.fileManager.processFrontMatter(file, (fm) => {
		fm.created = today();
		if (home.linkProject) fm.project = `[[${p.file.basename}]]`;
	});
	return file;
}

/** Make a meeting note in the project's meetings folder, from the template if one is set. */
export async function createMeeting(
	app: App,
	s: OrbitSettings,
	p: Project,
	m: { title: string; date: string; time?: string; attendees: string }
): Promise<TFile | null> {
	const title = m.title.trim() || "Meeting";
	const date = m.date || today();
	const home = await projectHome(app, s, p);
	if (!home) return null;
	const dirName = s.meetingFolder.trim() || "Meetings";
	const base = home.folder.isRoot() ? "" : home.folder.path + "/";
	const folder = await ensureFolder(app, `${base}${dirName}`);

	const tpl = await readTemplate(app, s.meetingTemplate, "Meeting template");
	const body = tpl === null ? DEFAULT_MEETING_BODY : fillTemplate(tpl, { title, date, time: m.time });
	const file = await app.vault.create(freePath(app, folder, meetingFileName(date, title)), body);
	const tag = s.meetingTag.trim().replace(/^#/, "");
	await app.fileManager.processFrontMatter(file, (fm) => {
		fm.date = date;
		if (m.time) fm.time = m.time;
		const people = splitNames(m.attendees);
		if (people.length) fm.attendees = people;
		else if (fm.attendees === undefined) fm.attendees = [];
		if (tag) {
			const tags: string[] = Array.isArray(fm.tags) ? fm.tags.map(String) : typeof fm.tags === "string" ? [fm.tags] : [];
			if (!tags.some((t) => t.replace(/^#/, "").toLowerCase() === tag.toLowerCase())) tags.push(tag);
			fm.tags = tags;
		}
		if (home.linkProject) fm.project = `[[${p.file.basename}]]`;
	});
	return file;
}

/** Add "- [[paper]]: why" under "## Literature" in the project note. Returns false if it was already linked there. */
export async function addLiterature(app: App, p: Project, paper: TFile, why = ""): Promise<boolean> {
	let added = false;
	await app.vault.process(p.file, (data) => {
		const next = addLiteratureLink(data, paper.basename, why);
		added = next !== data;
		return next;
	});
	return added;
}

/**
 * Add "- <today> what I tried → what came out" at the top of "## Tried" in the project note.
 * With empty text the line is just "- <today> ", to finish in the note. Returns the line number.
 */
export async function addTried(app: App, p: Project, text: string): Promise<number> {
	let line = -1;
	await app.vault.process(p.file, (data) => {
		const next = addTriedLine(data, today(), text);
		const before = data.split(/\r?\n/);
		const after = next.split(/\r?\n/);
		line = after.findIndex((l, i) => l !== before[i]);
		return next;
	});
	return line;
}

/** The line number of the first line in the note that links to this paper, or -1. */
export async function lineLinking(app: App, file: TFile, paper: TFile): Promise<number> {
	const lines = (await app.vault.read(file)).split(/\r?\n/);
	return lines.findIndex((l) => l.includes(`[[${paper.basename}]]`) || l.includes(`[[${paper.basename}|`));
}

/** Open a note; with a line, put the cursor at the end of that line so you can type on. */
export async function openAt(app: App, file: TFile, line?: number): Promise<void> {
	const leaf = app.workspace.getLeaf(false);
	await leaf.openFile(file, line !== undefined && line >= 0 ? { eState: { line } } : undefined);
	if (line === undefined || line < 0) return;
	const view = leaf.view instanceof MarkdownView ? leaf.view : null;
	if (!view) return;
	const editor = view.editor;
	const ch = editor.getLine(line)?.length ?? 0;
	editor.setCursor({ line, ch });
	editor.focus();
}

/** Paper notes to pick from: notes in the literature folder, or with a citekey property. */
export function literatureNotes(app: App, s: OrbitSettings): TFile[] {
	return app.vault
		.getMarkdownFiles()
		.filter((f) => isPaper(app, s, f))
		.sort((a, b) => b.stat.mtime - a.stat.mtime);
}

/** Type part of a paper note's name or title, pick it, and it is added. */
export class LiteratureSuggest extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private items: TFile[],
		private onPick: (f: TFile) => void
	) {
		super(app);
		this.setPlaceholder("Type the name of a paper note…");
		this.emptyStateText = "No paper notes found. Import one from Zotero first, or check the literature folder in Orbit's settings.";
	}
	getItems(): TFile[] {
		return this.items;
	}
	getItemText(f: TFile): string {
		const t = this.app.metadataCache.getFileCache(f)?.frontmatter?.title;
		return typeof t === "string" && t.trim() && t.trim() !== f.basename ? `${f.basename} — ${t.trim()}` : f.basename;
	}
	onChooseItem(f: TFile): void {
		this.onPick(f);
	}
}

/** Read a template note by path ("Templates/Project.md" or "Templates/Project"); null if no path is set. */
async function readTemplate(app: App, path: string, what: string): Promise<string | null> {
	const p = path.trim();
	if (!p) return null;
	const tpl =
		app.vault.getAbstractFileByPath(normalizePath(p.endsWith(".md") ? p : p + ".md")) ?? app.metadataCache.getFirstLinkpathDest(p, "");
	if (!(tpl instanceof TFile)) throw new Error(`${what} "${p}" not found. Check Settings → Orbit.`);
	return app.vault.read(tpl);
}

/**
 * Make a new project: the folder `Projects/<Name>/` with the note `<Name>.md` in it, from the
 * project template (or Orbit's own). With no project folder set, the folder goes at the top of
 * the vault and the note gets the project tag. Never overwrites anything.
 */
export async function createProject(app: App, s: OrbitSettings, name: string, kind?: string): Promise<TFile> {
	const clean = safeFileName(name);
	if (!clean) throw new Error("Give the project a name.");
	const root = s.projectFolder.trim() ? normalizePath(s.projectFolder) : "";
	const folderPath = normalizePath(root ? `${root}/${clean}` : clean);
	const notePath = normalizePath(`${folderPath}/${clean}.md`);
	if (app.vault.getAbstractFileByPath(folderPath) || (root && app.vault.getAbstractFileByPath(normalizePath(`${root}/${clean}.md`)))) {
		throw new Error(`There is already a project or folder called "${clean}".`);
	}
	if (root) await ensureFolder(app, root);
	await ensureFolder(app, folderPath);
	const tpl = await readTemplate(app, s.projectTemplate, "Project template");
	const body = fillTemplate(tpl ?? DEFAULT_PROJECT_NOTE, { title: clean, date: today() });
	const file = await app.vault.create(notePath, body);
	const tag = s.projectTag.trim().replace(/^#/, "");
	if (kind || (!root && tag)) {
		await app.fileManager.processFrontMatter(file, (fm) => {
			if (kind) fm.kind = kind;
			if (!root && tag) {
				const tags: string[] = Array.isArray(fm.tags) ? fm.tags.map(String) : typeof fm.tags === "string" ? [fm.tags] : [];
				if (!tags.some((t) => t.replace(/^#/, "").toLowerCase() === tag.toLowerCase())) tags.push(tag);
				fm.tags = tags;
			}
		});
	}
	return file;
}

/** Asks for a name (and optionally a kind), then makes the project. */
export class NewProjectModal extends Modal {
	private name = "";
	private kind: string | undefined;

	constructor(
		app: App,
		private s: OrbitSettings,
		private kinds: string[],
		preselect: string | undefined,
		private onMade: (file: TFile) => void
	) {
		super(app);
		this.kind = preselect;
		this.modalEl.addClass("orbit-new-project");
	}

	onOpen(): void {
		this.titleEl.setText("New project");
		const form = this.contentEl.createEl("form", { cls: "orbit-new-project-form" });
		const input = form.createEl("input", { type: "text", attr: { placeholder: "Project name", "aria-label": "Project name" } });
		input.addEventListener("input", () => (this.name = input.value));
		const where = form.createDiv({ cls: "orbit-inline-form-hint" });
		const showWhere = () => {
			const n = safeFileName(this.name) || "Name";
			const root = this.s.projectFolder.trim();
			where.setText(root ? `${root}/${n}/${n}.md` : `${n}/${n}.md`);
		};
		input.addEventListener("input", showWhere);
		showWhere();

		const row = form.createDiv({ cls: "orbit-kinds" });
		const drawKinds = () => {
			row.empty();
			for (const k of this.kinds) {
				const on = k === this.kind;
				const b = row.createEl("button", { cls: "orbit-kind" + (on ? " is-active" : ""), text: k.charAt(0).toUpperCase() + k.slice(1), attr: { type: "button" } });
				b.setAttribute("aria-pressed", String(on));
				b.addEventListener("click", () => {
					this.kind = on ? undefined : k;
					drawKinds();
				});
			}
		};
		drawKinds();

		const buttons = form.createDiv({ cls: "modal-button-container" });
		buttons.createEl("button", { text: "Cancel", attr: { type: "button" } }).addEventListener("click", () => this.close());
		const make = buttons.createEl("button", { text: "Create project", cls: "mod-cta", attr: { type: "submit" } });
		form.addEventListener("submit", async (e) => {
			e.preventDefault();
			if (!safeFileName(this.name)) {
				input.focus();
				return;
			}
			make.disabled = true;
			try {
				const file = await createProject(this.app, this.s, this.name, this.kind);
				this.close();
				this.onMade(file);
			} catch (err) {
				new Notice(`Orbit: ${(err as Error).message}`, 8000);
			} finally {
				make.disabled = false;
			}
		});
		window.setTimeout(() => input.focus(), 0);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
