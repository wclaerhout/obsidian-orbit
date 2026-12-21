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
 * Add "- [[paper]]" at the end of the "Literature" section (made if missing).
 * Returns the content unchanged if it already links to the paper.
 */
export function addLiteratureLink(content: string, basename: string, heading = "Literature"): string {
	if (hasLinkTo(content, basename)) return content;
	return insertTask(content, `- [[${basename}]]`, heading);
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

/** File name of a new meeting: "2027-01-08 Meeting Jana Weber". */
export function meetingFileName(date: string, title: string): string {
	return safeFileName(`${date} ${title || "Meeting"}`);
}

/** The meeting note Orbit writes when no template is set (properties are added afterwards). */
export const DEFAULT_MEETING_BODY = ["## Context", "", "", "## Topics discussed", "", "", "## Notes and questions", "", ""].join("\n");

/** "Jana Weber, Michiel Stock" -> ["Jana Weber", "Michiel Stock"]. */
export function splitNames(text: string): string[] {
	return text
		.split(/[,;]/)
		.map((x) => x.trim())
		.filter(Boolean);
}
