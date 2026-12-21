// Text helpers for thoughts, meetings and the literature list. No Obsidian imports, so they can be unit-tested.

import { insertTask } from "./parse";

/** A title made safe as a file name: no \ / : * ? " < > | # ^ [ ], single spaces, at most 100 characters. */
export function safeFileName(title: string): string {
	return title
		.replace(/[\\/:*?"<>|#^[\]]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 100)
		.trim();
}

/** Does the text already link to this note ([[name]], [[name|alias]] or [[name#part]])? */
export function hasLinkTo(content: string, basename: string): boolean {
	const esc = basename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`\\[\\[(?:[^\\]|#]*/)?${esc}(?:[|#][^\\]]*)?\\]\\]`, "i").test(content);
}

/**
 * Add "- [[paper]]" (or "- [[paper]]: why") at the end of the "## Literature" section, made if missing.
 * Returns the content unchanged if the note already links to the paper.
 */
export function addLiteratureLink(content: string, basename: string, why = "", heading = "Literature"): string {
	if (hasLinkTo(content, basename)) return content;
	const w = why.replace(/\s+/g, " ").trim();
	return insertTask(content, `- [[${basename}]]${w ? ": " + w : ""}`, heading);
}

/** "tried x -> got y" and "tried x => got y" become "tried x → got y"; spaces are tidied. */
export function tidyTried(text: string): string {
	return text
		.replace(/\s+/g, " ")
		.replace(/\s*(?:->|=>|→)\s*/g, " → ")
		.trim();
}

/**
 * Add "- YYYY-MM-DD text" at the TOP of the "## Tried" section (newest first), made if missing
 * (at the end of the note).
 */
export function addTriedLine(content: string, date: string, text: string, heading = "Tried"): string {
	const line = `- ${date} ${tidyTried(text)}`.replace(/\s+$/, " ");
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const want = heading.trim().toLowerCase();
	let inFence = false;
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*(```|~~~)/.test(lines[i])) inFence = !inFence;
		if (inFence) continue;
		const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
		if (h && h[2].toLowerCase() === want) {
			// Before the first list item of the section; with none yet, right under the heading.
			let at = i + 1;
			for (let k = i + 1; k < lines.length; k++) {
				const hk = /^(#{1,6})\s/.exec(lines[k]);
				if (hk && hk[1].length <= h[1].length) break;
				if (/^[-*+]\s/.test(lines[k])) {
					at = k;
					break;
				}
			}
			lines.splice(at, 0, line);
			return lines.join(eol);
		}
	}
	return insertTask(content, line, heading);
}

/** One line under "## Tried": what was tried, what came out (after →), and the date if it starts with one. */
export interface TriedEntry {
	date?: string;
	text: string;
	tried: string;
	result?: string;
	line: number;
}

/** Read the list items under "## Tried". Lines without a date or arrow are kept as they are. */
export function parseTried(content: string, heading = "Tried"): TriedEntry[] {
	const lines = content.split(/\r?\n/);
	const want = heading.trim().toLowerCase();
	const out: TriedEntry[] = [];
	let level = 0;
	let inSection = false;
	let inFence = false;
	for (let i = 0; i < lines.length; i++) {
		const l = lines[i];
		if (/^\s*(```|~~~)/.test(l)) inFence = !inFence;
		if (inFence) continue;
		const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
		if (h) {
			if (inSection && h[1].length <= level) break;
			if (!inSection && h[2].toLowerCase() === want) {
				inSection = true;
				level = h[1].length;
			}
			continue;
		}
		if (!inSection) continue;
		const item = /^[-*+]\s+(?:\[.\]\s+)?(.*\S)\s*$/.exec(l);
		if (!item) continue;
		let text = item[1];
		const d = /^(\d{4}-\d{2}-\d{2})[\s:–—-]*(.*)$/.exec(text);
		const date = d ? d[1] : undefined;
		if (d) text = d[2];
		const parts = text.split(/\s*(?:→|->|=>)\s*/);
		out.push({
			date,
			text,
			tried: parts[0].trim(),
			result: parts.length > 1 ? parts.slice(1).join(" → ").trim() || undefined : undefined,
			line: i,
		});
	}
	return out;
}

/** A title from the first line of a thought: no list marks, links or formatting, at most 60 characters. */
export function titleFromText(text: string): string {
	const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
	const clean = first
		.replace(/^\s*(?:#{1,6}\s+|[-*+>]\s+|\d+[.)]\s+)/, "")
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
		.replace(/\[\[([^\]]+)\]\]/g, "$1")
		.replace(/[*_`=~]/g, "")
		.trim();
	if (clean.length <= 60) return clean;
	const cut = clean.slice(0, 60);
	const sp = cut.lastIndexOf(" ");
	return (sp > 30 ? cut.slice(0, sp) : cut).trim();
}

/** The note without its properties block at the top. */
export function noteBody(content: string): string {
	const m = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
	return (m ? content.slice(m[0].length) : content).replace(/^\s+/, "");
}

/** Fill {{title}}, {{date}} and {{time}} in a template (other placeholders are left as they are). */
export function fillTemplate(template: string, vars: { title: string; date: string; time?: string }): string {
	return template
		.replace(/\{\{\s*title\s*\}\}/gi, vars.title)
		.replace(/\{\{\s*date\s*\}\}/gi, vars.date)
		.replace(/\{\{\s*time\s*\}\}/gi, vars.time ?? "");
}

/** File name of a new meeting: "2027-01-08 Meeting Grace Hopper". */
export function meetingFileName(date: string, title: string): string {
	return safeFileName(`${date} ${title || "Meeting"}`);
}

/** The project note Orbit writes when no template is set. Same as templates/Project.md (a test checks this). */
export const DEFAULT_PROJECT_NOTE = [
	"---",
	"description: ",
	"deadline: ",
	"kind: ",
	"---",
	"## Vision",
	'Why this project exists, and what "done" looks like.',
	"",
	"## Tasks",
	"",
	"## Tried",
	"%% One line per attempt, newest first: - YYYY-MM-DD what I tried → what came out. Only what you might otherwise try again. %%",
	"",
	"## Literature",
	"%% - [[paper note]]: why it matters here %%",
	"",
].join("\n");

/** The meeting note Orbit writes when no template is set (properties are added afterwards). */
export const DEFAULT_MEETING_BODY = ["## Context", "", "", "## Topics discussed", "", "", "## Notes and questions", "", ""].join("\n");

/** "Grace Hopper, Ada Lovelace" -> ["Grace Hopper", "Ada Lovelace"]. */
export function splitNames(text: string): string[] {
	return text
		.split(/[,;]/)
		.map((x) => x.trim())
		.filter(Boolean);
}

/** A `tasks:` property that says yes (true, "true", "yes") or no (false, "false", "no"); anything else is no opinion. */
export function optIn(v: unknown): boolean | undefined {
	if (v === true || v === false) return v;
	if (typeof v === "string") {
		const t = v.trim().toLowerCase();
		if (t === "true" || t === "yes") return true;
		if (t === "false" || t === "no") return false;
	}
	return undefined;
}

/**
 * Do the checkboxes in this note count as tasks of the project?
 * The project note and meeting notes always do. Other notes only with `tasks: true`,
 * or when "collect from the whole folder" is on (then `tasks: false` keeps a note out).
 */
export function countsForTasks(o: { isProjectNote: boolean; isMeeting: boolean; tasksProp: unknown; collectAll: boolean }): boolean {
	if (o.isProjectNote || o.isMeeting) return true;
	const v = optIn(o.tasksProp);
	return v ?? o.collectAll;
}

/**
 * Today picks are stored as "path::task text". After a note or folder is renamed or moved,
 * point the picks at the new path so they aren't dropped.
 */
export function renamePickKeys(keys: string[], oldPath: string, newPath: string): string[] {
	return keys.map((k) => {
		const i = k.indexOf("::");
		if (i < 0) return k;
		const path = k.slice(0, i);
		if (path === oldPath) return newPath + k.slice(i);
		if (path.startsWith(oldPath + "/")) return newPath + path.slice(oldPath.length) + k.slice(i);
		return k;
	});
}
