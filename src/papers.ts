import { App, FileSystemAdapter, Platform, TFile, TFolder, normalizePath, requestUrl } from "obsidian";
import type { OrbitSettings } from "./settings";
import type { Project } from "./projects";
import { auxContent, citekeyOf, collectionPath, hasCitekeyField, shortAuthors } from "./cite";

/** A paper (literature note) that a project links to. */
export interface Paper {
	file: TFile;
	citekey: string;
	title: string;
	authors: string;
	year: string;
	/** Done date of a ticked task that links to this paper ("Read [[paper]]"). */
	readOn?: string;
	/** There is an open task that links to it (on the reading list). */
	toRead: boolean;
}

const USUAL_LITERATURE_FOLDERS = new Set(["literature", "references", "papers", "bibliography", "zotero", "sources", "literaturenotes"]);

/** The folder with literature notes: the one in the settings, or a folder with a usual name. */
export function literatureFolder(app: App, s: OrbitSettings): TFolder | null {
	if (s.literatureFolder.trim()) {
		const f = app.vault.getAbstractFileByPath(normalizePath(s.literatureFolder));
		return f instanceof TFolder ? f : null;
	}
	const key = (n: string) => n.toLowerCase().replace(/[\s_-]+/g, "");
	// Prefer the folder closest to the top of the vault, so a project's own "papers" folder doesn't win.
	const found = app.vault
		.getAllLoadedFiles()
		.filter((f): f is TFolder => f instanceof TFolder && USUAL_LITERATURE_FOLDERS.has(key(f.name)))
		.sort((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));
	return found[0] ?? null;
}

/** All notes that belong to a project: its note, and for a folder project every note in the folder. */
function projectNotes(p: Project): TFile[] {
	const out: TFile[] = [p.file];
	const walk = (f: TFolder) => {
		for (const c of f.children) {
			if (c instanceof TFolder) walk(c);
			else if (c instanceof TFile && c.extension === "md" && c !== p.file) out.push(c);
		}
	};
	if (p.folder) walk(p.folder);
	return out;
}

/**
 * The papers a project links to, from anywhere in the project (its note, meeting notes,
 * thoughts, "Read [[...]]" tasks). A linked note counts as a paper when it has a citekey
 * in its properties, or sits in the literature folder.
 */
export function collectPapers(app: App, s: OrbitSettings, p: Project): Paper[] {
	const lit = literatureFolder(app, s);
	const inLit = (f: TFile) => !!lit && (f.path.startsWith(lit.path + "/") || lit.isRoot());
	const links = app.metadataCache.resolvedLinks;
	const found = new Map<string, Paper>();
	for (const note of projectNotes(p)) {
		for (const target of Object.keys(links[note.path] ?? {})) {
			if (found.has(target)) continue;
			const f = app.vault.getAbstractFileByPath(target);
			if (!(f instanceof TFile) || f.extension !== "md") continue;
			const fm = app.metadataCache.getFileCache(f)?.frontmatter;
			if (!hasCitekeyField(fm) && !inLit(f)) continue;
			found.set(target, {
				file: f,
				citekey: citekeyOf(fm, f.basename),
				title: typeof fm?.title === "string" && fm.title.trim() ? fm.title.trim() : f.basename,
				authors: shortAuthors(fm?.authors ?? fm?.author),
				year: fm?.year != null ? String(fm.year) : fm?.date != null ? String(fm.date).slice(0, 4) : "",
				toRead: false,
			});
		}
	}
	// Reading status from the project's tasks.
	const mentions = (raw: string, f: TFile) => raw.includes(`[[${f.basename}]]`) || raw.includes(`[[${f.basename}|`) || raw.includes(`[[${f.path.replace(/\.md$/, "")}`);
	for (const paper of found.values()) {
		const done = p.done.filter((t) => mentions(t.raw, paper.file)).map((t) => t.completed ?? "");
		if (done.length) paper.readOn = done.sort().pop() || undefined;
		paper.toRead = !done.length && [...p.open, ...p.later].some((t) => mentions(t.raw, paper.file));
		if (done.length && !paper.readOn) paper.readOn = "";
	}
	return [...found.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/** Link that opens a paper in Zotero (Better BibTeX understands @citekey). */
export function zoteroLink(citekey: string): string {
	return `zotero://select/items/@${encodeURIComponent(citekey)}`;
}

const ENDPOINT = "http://127.0.0.1:23119/better-bibtex/json-rpc";

async function rpc(method: string, params: unknown[]): Promise<unknown> {
	const res = await requestUrl({
		url: ENDPOINT,
		method: "POST",
		contentType: "application/json",
		// Zotero refuses browser-like requests (Obsidian looks like one) to local endpoints without this header.
		headers: { Accept: "application/json", "Zotero-Allowed-Request": "true" },
		body: JSON.stringify({ jsonrpc: "2.0", method, params, id: Date.now() }),
		throw: false,
	});
	if (res.status !== 200) throw new Error(`Zotero answered with status ${res.status}`);
	const json = res.json as { result?: unknown; error?: { message?: string } };
	if (json.error) throw new Error(json.error.message ?? "Better BibTeX reported an error");
	return json.result;
}

/**
 * Put a project's papers in a Zotero collection, in one go:
 * Orbit writes the citekeys to a small .aux file in its plugin folder and asks Better BibTeX
 * (in the running Zotero) to scan it into the collection "<parent>/<project>".
 * Better BibTeX creates the collection if needed, and replaces what was in it before.
 */
export async function sendToZotero(app: App, pluginDir: string, parent: string, project: string, keys: string[]): Promise<string> {
	const adapter = app.vault.adapter;
	if (!Platform.isDesktopApp || !(adapter instanceof FileSystemAdapter)) {
		throw new Error("This only works in the desktop app, with Zotero on the same computer.");
	}
	try {
		await rpc("api.ready", []);
	} catch (err) {
		const why = (err as Error).message || String(err);
		throw new Error(
			/status 404/.test(why)
				? "Zotero is running, but Better BibTeX doesn't answer. Is the Better BibTeX plugin installed and turned on in Zotero?"
				: `Can't reach Zotero (${why}). Open Zotero with the Better BibTeX plugin and try again.`
		);
	}
	const folder = normalizePath(`${pluginDir}/zotero`);
	if (!(await adapter.exists(folder))) await adapter.mkdir(folder);
	const safe = project.replace(/[\\/:*?"<>|]/g, "-");
	const rel = normalizePath(`${folder}/${safe}.aux`);
	await adapter.write(rel, auxContent(keys));
	const path = collectionPath(parent, project);
	// Absolute path of the file on disk (Zotero reads it there). Use Windows separators on Windows.
	const base = adapter.getBasePath();
	const sep = base.includes("\\") ? "\\" : "/";
	const full = base.replace(/[\\/]+$/, "") + sep + rel.split("/").join(sep);
	await rpc("collection.scanAUX", [path, full]);
	return path.replace(/^\/\//, "");
}
