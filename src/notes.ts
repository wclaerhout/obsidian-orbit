import { App, FuzzySuggestModal, Modal, TFile, TFolder, normalizePath } from "obsidian";
import type { OrbitSettings } from "./settings";
import type { Project } from "./projects";
import { today } from "./projects";
import { hasCitekeyField } from "./cite";
import { literatureFolder } from "./papers";
import { DEFAULT_MEETING_BODY, addLiteratureLink, fillTemplate, meetingFileName, safeFileName, splitNames } from "./notetext";

/** Where a project's own notes go, and whether they need `project: "[[...]]"` to belong to it. */
interface Home {
	folder: TFolder;
	linkProject: boolean;
}

/** A note of the project that is not the project note, a meeting, a paper or the literature list. */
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

/** The project's thoughts and other notes, newest first. Meetings, papers and the literature list are left out. */
export function listProjectNotes(app: App, s: OrbitSettings, p: Project): ProjectNote[] {
	const meetingFiles = new Set(p.meetings.map((m) => m.file.path));
	const meetingDir = s.meetingFolder.trim().toLowerCase();
	const litList = s.literatureList.trim().toLowerCase();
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
				!(p.folder && f.parent === p.folder && f.basename.toLowerCase() === litList) &&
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

/** Save a thought as a new note in the project. Returns the note, or null if the person cancelled. */
export async function createThought(app: App, s: OrbitSettings, p: Project, title: string, text: string): Promise<TFile | null> {
	const name = safeFileName(title);
	if (!name) throw new Error("Give the thought a title.");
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

	let body = DEFAULT_MEETING_BODY;
	const tplPath = s.meetingTemplate.trim();
	if (tplPath) {
		const tpl =
			app.vault.getAbstractFileByPath(normalizePath(tplPath.endsWith(".md") ? tplPath : tplPath + ".md")) ??
			app.metadataCache.getFirstLinkpathDest(tplPath, "");
		if (!(tpl instanceof TFile)) throw new Error(`Meeting template "${tplPath}" not found. Check Settings → Orbit.`);
		body = fillTemplate(await app.vault.read(tpl), { title, date, time: m.time });
	}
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

/** The note where the project keeps its list of papers. Folder projects: `Literature.md`; others: the project note. */
async function literatureListFile(app: App, s: OrbitSettings, p: Project): Promise<TFile> {
	if (!p.folder) return p.file;
	const name = safeFileName(s.literatureList) || "Literature";
	const path = normalizePath(`${p.folder.path}/${name}.md`);
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	return app.vault.create(path, `# ${name}\n\n`);
}

/** Add a link to a paper note to the project's literature list. Returns false if it was already there. */
export async function addLiterature(app: App, s: OrbitSettings, p: Project, paper: TFile): Promise<boolean> {
	const list = await literatureListFile(app, s, p);
	const heading = p.folder ? safeFileName(s.literatureList) || "Literature" : "Literature";
	let added = false;
	await app.vault.process(list, (data) => {
		const next = addLiteratureLink(data, paper.basename, heading);
		added = next !== data;
		return next;
	});
	return added;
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
