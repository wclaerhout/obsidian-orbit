import { App, TFile, TFolder, getAllTags, moment } from "obsidian";
import type { OrbitSettings } from "./settings";
import { compareKinds, normalizeKind, parseKinds } from "./kinds";
import {
	ParsedTask,
	compareTasks,
	insertTask,
	makeTaskLine,
	markWaiting,
	extractSection,
	normalizeDate,
	parseTasks,
	setTaskDone,
} from "./parse";
import { MeetingInfo, frontmatterTags, inMeetingFolder, readMeeting } from "./meetings";
import { TriedEntry, countsForTasks, parseTried } from "./notetext";

export interface Task extends ParsedTask {
	file: TFile;
}

/** A meeting note of a project, with a date. */
export interface Meeting extends MeetingInfo {
	file: TFile;
}

export interface Project {
	file: TFile;
	name: string;
	/** Folder whose notes also belong to this project (subfolder projects only). */
	folder?: TFolder;
	imageUrl?: string;
	icon?: string;
	color: string;
	description?: string;
	/** Text of the "## Vision" section of the project note, if any. */
	vision?: string;
	deadline?: string;
	status?: string;
	/** Your own label, from `kind:` in the frontmatter (lower case): "main", "tool", "side", "teaching", ... */
	kind?: string;
	/** In the archive (status "archived" or one of the archive statuses in the settings). */
	archived: boolean;
	archivedOn?: string;
	pinned: boolean;
	order?: number;
	/** Open tasks that can be done now (shown on the board). */
	open: Task[];
	/** Open tasks that wait for an earlier step or a start date. */
	later: Task[];
	done: Task[];
	/** Earliest of the project deadline and any open task's due date. */
	nextDate?: string;
	/** Meeting notes with a date (past and future), oldest first. */
	meetings: Meeting[];
	/** Lines under "## Tried" in the project note, in note order (newest first if Orbit wrote them). */
	tried: TriedEntry[];
}

const IMAGE_EXT = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"];
const FOLDER_NOTE_NAMES = ["index", "readme", "_index"];

export function today(): string {
	return moment().format("YYYY-MM-DD");
}

/** Find all project notes in the vault. */
export function findProjectFiles(app: App, s: OrbitSettings): { file: TFile; folder?: TFolder }[] {
	const found = new Map<string, { file: TFile; folder?: TFolder }>();
	const root = s.projectFolder;
	const tag = s.projectTag.toLowerCase();

	for (const file of app.vault.getMarkdownFiles()) {
		const cache = app.metadataCache.getFileCache(file);
		const fm = cache?.frontmatter ?? {};
		if (fm.orbit === false || fm.orbit === "hide") continue;

		const parent = file.parent;
		if (root && parent) {
			// Note directly inside the project folder.
			if (parent.path === root) {
				found.set(file.path, { file });
				continue;
			}
			// Folder note of a direct subfolder: Projects/X/X.md or Projects/X/index.md
			if (parent.parent?.path === root) {
				const base = file.basename.toLowerCase();
				if (base === parent.name.toLowerCase() || FOLDER_NOTE_NAMES.includes(base)) {
					const key = parent.path;
					const existing = found.get(key);
					// Prefer the note named like the folder over index/README.
					if (!existing || base === parent.name.toLowerCase()) {
						found.set(key, { file, folder: parent });
					}
					continue;
				}
			}
		}

		if (tag && cache) {
			const tags = (getAllTags(cache) ?? []).map((t) => t.replace(/^#/, "").toLowerCase());
			const type = String(fm.type ?? fm.category ?? "").toLowerCase();
			if (tags.includes(tag) || type === tag) {
				if (![...found.values()].some((v) => v.file === file)) found.set(file.path, { file });
			}
		}
	}
	return [...found.values()];
}

function hashHue(s: string): number {
	let h = 0;
	for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
	return h % 360;
}

function resolveImage(app: App, file: TFile, value: unknown): string | undefined {
	if (typeof value !== "string" || !value.trim()) return undefined;
	let v = value.trim();
	if (/^https?:\/\//i.test(v)) return v;
	v = v.replace(/^!?\[\[|\]\]$/g, "").split("|")[0];
	const md = /^!?\[[^\]]*\]\(([^)]+)\)$/.exec(v);
	if (md) v = md[1];
	if (/^https?:\/\//i.test(v)) return v;
	const dest = app.metadataCache.getFirstLinkpathDest(decodeURIComponent(v), file.path);
	return dest ? app.vault.getResourcePath(dest) : undefined;
}

function firstEmbeddedImage(app: App, file: TFile): string | undefined {
	const embeds = app.metadataCache.getFileCache(file)?.embeds ?? [];
	for (const e of embeds) {
		const link = e.link.split("|")[0].split("#")[0];
		const ext = link.split(".").pop()?.toLowerCase() ?? "";
		if (/^https?:\/\//i.test(link) && IMAGE_EXT.includes(ext)) return link;
		const dest = app.metadataCache.getFirstLinkpathDest(link, file.path);
		if (dest && IMAGE_EXT.includes(dest.extension.toLowerCase())) return app.vault.getResourcePath(dest);
	}
	return undefined;
}

function notesIn(folder: TFolder): TFile[] {
	const out: TFile[] = [];
	const walk = (f: TFolder) => {
		for (const c of f.children) {
			if (c instanceof TFile && c.extension === "md") out.push(c);
			else if (c instanceof TFolder) walk(c);
		}
	};
	walk(folder);
	return out;
}

/** The note as a meeting, or null. `relFolders`: folder names between the project folder and the note. */
function meetingOf(app: App, s: OrbitSettings, file: TFile, relFolders: string[]): Meeting | null {
	const cache = app.metadataCache.getFileCache(file);
	const fm = cache?.frontmatter;
	const tags = cache ? getAllTags(cache) ?? [] : [];
	const m = readMeeting({
		basename: file.basename,
		fm,
		tags: [...tags, ...frontmatterTags(fm)],
		inMeetingFolder: inMeetingFolder(relFolders, s.meetingFolder),
		meetingTag: s.meetingTag,
		date: normalizeDate(fm?.date),
	});
	return m ? { ...m, file } : null;
}

/** Folder names between `root` and the file: Projects/X/Meetings/2027 a.md -> ["Meetings"]. */
function foldersBetween(root: TFolder, file: TFile): string[] {
	const rel = file.parent && file.parent.path.startsWith(root.path) ? file.parent.path.slice(root.path.length) : "";
	return rel.split("/").filter(Boolean);
}

/** Read one project: metadata from frontmatter, tasks from its note(s). */
export async function loadProject(
	app: App,
	s: OrbitSettings,
	ref: { file: TFile; folder?: TFolder }
): Promise<Project> {
	const { file, folder } = ref;
	const fm = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	const name = String(fm.title ?? fm.name ?? (folder ? folder.name : file.basename));

	// Meeting notes in the project folder (with a date).
	const meetings: Meeting[] = [];
	const folderNotes = folder ? notesIn(folder) : [];
	for (const note of folderNotes) {
		if (note === file) continue;
		const m = meetingOf(app, s, note, foldersBetween(folder!, note));
		if (m) meetings.push(m);
	}
	const meetingPaths = new Set(meetings.map((m) => m.file.path));

	// Which notes' checkboxes count: the project note, meeting notes, and notes that opt in with `tasks: true`.
	const sources = folder
		? folderNotes.filter((n) =>
				countsForTasks({
					isProjectNote: n === file,
					isMeeting: meetingPaths.has(n.path) || inMeetingFolder(foldersBetween(folder, n), s.meetingFolder),
					tasksProp: app.metadataCache.getFileCache(n)?.frontmatter?.tasks,
					collectAll: s.collectFolderTasks,
				})
			)
		: [file];
	if (!sources.includes(file)) sources.push(file);
	// Project note first, so its tasks keep priority in "note order".
	sources.sort((a, b) => (a === file ? -1 : b === file ? 1 : a.path.localeCompare(b.path)));

	const t = today();
	const all: Task[] = [];
	let vision: string | undefined;
	let tried: TriedEntry[] = [];
	for (const src of sources) {
		const content = await app.vault.cachedRead(src);
		if (src === file) {
			vision = extractSection(content, "Vision");
			tried = parseTried(content);
		}
		const tasks = parseTasks(content).map((x) => ({ ...x, file: src }));
		all.push(...markWaiting(tasks, t)); // per note: steps never span notes
	}

	const isOpen = (x: Task) => x.status === "open" || x.status === "in-progress";
	const open = all.filter((x) => isOpen(x) && !x.waiting).sort(compareTasks<Task>(t, s.soonDays));
	// Later: by start date first, then in note order.
	const later = all
		.filter((x) => isOpen(x) && x.waiting)
		.sort((a, b) => {
			const da = a.waiting?.kind === "start" ? a.waiting.date : "";
			const db = b.waiting?.kind === "start" ? b.waiting.date : "";
			return da.localeCompare(db);
		});
	const done = all
		.filter((x) => x.status === "done")
		.sort((a, b) => (b.completed ?? "").localeCompare(a.completed ?? ""));

	const deadline = normalizeDate(fm.deadline ?? fm.due);
	const dates = [deadline, ...open.map((x) => x.due), ...later.map((x) => x.due)].filter((d): d is string => !!d).sort();

	const color = typeof fm.color === "string" && fm.color.trim() ? fm.color.trim() : `hsl(${hashHue(name)}, 55%, 55%)`;

	return {
		file,
		name,
		folder,
		imageUrl:
			resolveImage(app, file, fm.image ?? fm.cover ?? fm.banner ?? fm.thumbnail) ?? firstEmbeddedImage(app, file),
		icon: typeof fm.icon === "string" ? fm.icon : undefined,
		color,
		description: typeof (fm.description ?? fm.summary ?? fm.goal) === "string" ? fm.description ?? fm.summary ?? fm.goal : undefined,
		vision,
		deadline,
		status: fm.status !== undefined ? String(fm.status) : undefined,
		kind: normalizeKind(fm.kind),
		archived: isArchivedStatus(s, fm.status),
		archivedOn: normalizeDate(fm["archived-on"]),
		pinned: fm.pinned === true,
		order: typeof fm.order === "number" ? fm.order : undefined,
		open,
		later,
		done,
		nextDate: dates[0],
		meetings,
		tried,
	};
}

export const ARCHIVE_STATUS = "archived";

/** True if a frontmatter status means "this project lives in the archive". */
export function isArchivedStatus(s: OrbitSettings, status: unknown): boolean {
	if (status === undefined || status === null) return false;
	const v = String(status).trim().toLowerCase();
	const list = s.hiddenStatuses
		.split(",")
		.map((x) => x.trim().toLowerCase())
		.filter(Boolean);
	return v === ARCHIVE_STATUS || list.includes(v);
}

/** All projects, active and archived. Active ones are sorted for the board. */
export async function loadAllProjects(app: App, s: OrbitSettings): Promise<Project[]> {
	const refs = findProjectFiles(app, s);
	const projects = await Promise.all(refs.map((r) => loadProject(app, s, r)));
	addLinkedMeetings(app, s, projects);
	const kinds = parseKinds(s.kinds);
	// Pinned first, then by kind in the order of the settings, then `order:`, then the nearest date.
	return projects.sort((a, b) => {
			if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
			const k = compareKinds(kinds, a.kind, b.kind);
			if (k !== 0) return k;
			const oa = a.order ?? Infinity;
			const ob = b.order ?? Infinity;
			if (oa !== ob) return oa - ob;
			if (a.nextDate !== b.nextDate) {
				if (!a.nextDate) return 1;
				if (!b.nextDate) return -1;
				return a.nextDate < b.nextDate ? -1 : 1;
			}
			return a.name.localeCompare(b.name);
		});
}

/**
 * Meeting notes outside a project's folder that point to it with a `project` property
 * (`project: "[[QDsynthesis]]"`). They need the meeting tag, or a meetings folder anywhere in their path.
 */
function addLinkedMeetings(app: App, s: OrbitSettings, projects: Project[]): void {
	const byPath = new Map(projects.map((p) => [p.file.path, p]));
	for (const file of app.vault.getMarkdownFiles()) {
		const fm = app.metadataCache.getFileCache(file)?.frontmatter;
		const link = fm?.project;
		if (typeof link !== "string" || !link.trim()) continue;
		const target = /^\[\[([^\]|#]+)/.exec(link.trim())?.[1] ?? link.trim();
		const dest = app.metadataCache.getFirstLinkpathDest(target, file.path);
		const p = dest && byPath.get(dest.path);
		if (!p || p.meetings.some((m) => m.file === file)) continue;
		const m = meetingOf(app, s, file, file.parent ? file.parent.path.split("/") : []);
		if (m) p.meetings.push(m);
	}
	for (const p of projects) p.meetings.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

/** Set or clear `pinned: true` (pinned projects stay at the top of the board). */
export async function setPinned(app: App, p: Project, pinned: boolean): Promise<void> {
	await app.fileManager.processFrontMatter(p.file, (fm) => {
		if (pinned) fm.pinned = true;
		else delete fm.pinned;
	});
}

/** Move a project to the archive: sets `status: archived` and `archived-on: <today>`. */
export async function archiveProject(app: App, p: Project): Promise<void> {
	await app.fileManager.processFrontMatter(p.file, (fm) => {
		fm.status = ARCHIVE_STATUS;
		fm["archived-on"] = today();
	});
}

/** Set the project's kind (`kind:` in its frontmatter); no kind removes the line. */
export async function setProjectKind(app: App, p: Project, kind: string | undefined): Promise<void> {
	await app.fileManager.processFrontMatter(p.file, (fm) => {
		if (kind) fm.kind = kind;
		else delete fm.kind;
	});
}

/** Bring a project back to the board. */
export async function restoreProject(app: App, p: Project): Promise<void> {
	await app.fileManager.processFrontMatter(p.file, (fm) => {
		fm.status = "active";
		delete fm["archived-on"];
	});
}

/** Tick or untick a task in its note. Throws if the line changed in the meantime. */
export async function toggleTask(app: App, s: OrbitSettings, task: Task, done: boolean): Promise<void> {
	await app.vault.process(task.file, (data) => {
		const eol = data.includes("\r\n") ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		let idx = lines[task.line] === task.raw ? task.line : lines.indexOf(task.raw);
		if (idx === -1) throw new Error("This task was changed in the note. Refresh the board and try again.");
		lines[idx] = setTaskDone(lines[idx], done, today(), s.addDoneDate ? s.dateStyle : "none");
		return lines.join(eol);
	});
}

/** Add a new task to the project note, under the configured heading. */
export async function addTask(app: App, s: OrbitSettings, project: Project, text: string, due?: string): Promise<void> {
	const line = makeTaskLine(text, due, s.dateStyle);
	await app.vault.process(project.file, (data) => insertTask(data, line, s.taskHeading));
}

export async function openTask(app: App, task: Task): Promise<void> {
	const leaf = app.workspace.getLeaf(false);
	await leaf.openFile(task.file, { eState: { line: task.line } });
}

/** The next meeting of a project from today on, if any. */
export function nextMeeting(p: Project, t = today()): Meeting | undefined {
	return p.meetings.find((m) => m.date >= t);
}

/** "Today 14:00", "Tomorrow", "Fri 8 Jan 14:00". */
export function meetingWhen(date: string, time?: string, t = today()): string {
	const days = moment(date).diff(moment(t), "days");
	const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : moment(date).format("ddd D MMM");
	return time ? `${day} ${time}` : day;
}
