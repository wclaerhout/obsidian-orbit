// Pure helpers for reading and editing Markdown tasks.
// This file does not import Obsidian, so it can be unit-tested with plain Node.

export type TaskStatus = "open" | "in-progress" | "done" | "cancelled";
export type DateStyle = "tasks" | "dataview";

export interface ParsedTask {
	/** 0-based line number in the file. */
	line: number;
	/** The full original line (without line ending). */
	raw: string;
	status: TaskStatus;
	/** Display text with dates, priorities and block ids removed. */
	text: string;
	due?: string;
	scheduled?: string;
	start?: string;
	completed?: string;
	/** 0 = lowest, 2 = normal, 5 = highest. */
	priority: number;
	tags: string[];
	/** Width of the leading whitespace (a tab counts as 4). */
	indent: number;
	/** Written as a numbered list item ("1. [ ] ..."): one step in a sequence. */
	ordered: boolean;
	/** Line of the task this one is nested under, if any. */
	parent?: number;
	/** Position in its numbered sequence, e.g. step 2 of 3; `seq` identifies the sequence within the note. */
	step?: { index: number; count: number; seq: number };
	/** Text of the parent task, for showing as a small label. */
	parentText?: string;
	/** Why this open task is not on the board yet (set by markWaiting). */
	waiting?: Waiting;
}

/** Why a task waits: an earlier step, a start date, or its own steps. */
export type Waiting =
	| { kind: "step"; after: string }
	| { kind: "start"; date: string }
	| { kind: "steps" };

const DATE = "(\\d{4}-\\d{2}-\\d{2})";
const VS = "\\uFE0F?"; // optional emoji variation selector

// A list item with a checkbox: "- [ ] text", "* [x] text", "1. [/] text", ...
const TASK_RE = /^(\s*(?:[-*+]|\d+[.)])\s+)\[(.)\](?:\s+(.*))?$/;

interface DateField {
	key: "due" | "scheduled" | "start" | "completed";
	emoji: string;
	dataview: string[];
}

const DATE_FIELDS: DateField[] = [
	{ key: "due", emoji: "📅", dataview: ["due"] },
	{ key: "scheduled", emoji: "⏳", dataview: ["scheduled"] },
	{ key: "start", emoji: "🛫", dataview: ["start"] },
	{ key: "completed", emoji: "✅", dataview: ["completion", "completed", "done"] },
];

const PRIORITY_EMOJI: Record<string, number> = {
	"🔺": 5,
	"⏫": 4,
	"🔼": 3,
	"🔽": 1,
	"⏬": 0,
};

const PRIORITY_WORDS: Record<string, number> = {
	highest: 5,
	high: 4,
	medium: 3,
	normal: 2,
	low: 1,
	lowest: 0,
};

function statusFromChar(c: string): TaskStatus {
	if (c === "x" || c === "X") return "done";
	if (c === "/") return "in-progress";
	if (c === "-") return "cancelled";
	return "open";
}

/** Parse one line. Returns null if the line is not a task. */
export function parseTaskLine(raw: string, line = 0): ParsedTask | null {
	const m = TASK_RE.exec(raw);
	if (!m) return null;
	let body = m[3] ?? "";
	const lead = /^\s*/.exec(m[1])![0];
	const task: ParsedTask = {
		line,
		raw,
		status: statusFromChar(m[2]),
		text: "",
		priority: 2,
		tags: [],
		indent: lead.replace(/\t/g, "    ").length,
		ordered: /\d/.test(m[1]),
	};

	for (const f of DATE_FIELDS) {
		const emojiRe = new RegExp(f.emoji + VS + "\\s*" + DATE, "u");
		const em = emojiRe.exec(body);
		if (em) {
			task[f.key] = em[1];
			body = body.replace(emojiRe, " ");
		}
		for (const name of f.dataview) {
			// [due:: 2026-12-20] or (due:: 2026-12-20)
			const dvRe = new RegExp("[\\[(]" + name + "::\\s*" + DATE + "\\s*[\\])]", "iu");
			const dm = dvRe.exec(body);
			if (dm) {
				task[f.key] = task[f.key] ?? dm[1];
				body = body.replace(dvRe, " ");
			}
		}
	}
	// @due(2026-12-20)
	const atDue = new RegExp("@due\\(" + DATE + "\\)", "u");
	const ad = atDue.exec(body);
	if (ad) {
		task.due = task.due ?? ad[1];
		body = body.replace(atDue, " ");
	}

	for (const [emoji, value] of Object.entries(PRIORITY_EMOJI)) {
		const re = new RegExp(emoji + VS, "u");
		if (re.test(body)) {
			task.priority = value;
			body = body.replace(re, " ");
		}
	}
	const dvPrio = /[[(]priority::\s*(\w+)\s*[\])]/iu.exec(body);
	if (dvPrio) {
		const p = PRIORITY_WORDS[dvPrio[1].toLowerCase()];
		if (p !== undefined) task.priority = p;
		body = body.replace(dvPrio[0], " ");
	}

	// Other Tasks-plugin markers we do not use but should not show.
	body = body.replace(/🔁\uFE0F?[^📅⏳🛫✅🔺⏫🔼🔽⏬^]*/gu, " "); // recurrence rule
	body = body.replace(/➕\uFE0F?\s*\d{4}-\d{2}-\d{2}/gu, " "); // created date
	body = body.replace(/\s\^[\w-]+\s*$/u, " "); // block id

	task.tags = (body.match(/(?:^|\s)#[^\s#]+/gu) ?? []).map((t) => t.trim());
	task.text = body.replace(/\s+/g, " ").trim();
	return task;
}

const LIST_ITEM_RE = /^(\s*)(?:[-*+]|\d+[.)])\s/;
const widthOf = (ws: string) => ws.replace(/\t/g, "    ").length;

/**
 * Parse all tasks in a note. Skips tasks inside fenced code blocks.
 * Also records the list structure: which task a task is nested under, and which
 * numbered tasks form one sequence of steps.
 */
export function parseTasks(content: string): ParsedTask[] {
	const lines = content.split(/\r?\n/);
	const tasks: ParsedTask[] = [];
	// Open list items above the current line, innermost last: their indent, and their task if any.
	let stack: { indent: number; task?: ParsedTask }[] = [];
	// Numbered steps being collected, by "parent line:indent".
	const groups = new Map<string, ParsedTask[]>();
	const allGroups: ParsedTask[][] = [];
	const closeGroupsDeeperThan = (indent: number) => {
		for (const [key, g] of groups) if (g[0].indent > indent) groups.delete(key);
	};
	let inFence = false;

	lines.forEach((l, i) => {
		if (/^\s*(```|~~~)/.test(l)) {
			inFence = !inFence;
			return;
		}
		if (inFence || l.trim() === "") return;

		const item = LIST_ITEM_RE.exec(l);
		if (!item) {
			// A heading or a paragraph ends the lists it is not indented into.
			const indent = /^#{1,6}\s/.test(l) ? -1 : widthOf(/^\s*/.exec(l)![0]);
			stack = stack.filter((e) => e.indent < indent);
			closeGroupsDeeperThan(indent - 1);
			if (indent <= 0) groups.clear();
			return;
		}

		const indent = widthOf(item[1]);
		stack = stack.filter((e) => e.indent < indent);
		const parentTask = [...stack].reverse().find((e) => e.task)?.task;
		closeGroupsDeeperThan(indent);

		const t = parseTaskLine(l, i);
		const groupKey = `${parentTask?.line ?? -1}:${indent}`;
		if (t) {
			if (parentTask) {
				t.parent = parentTask.line;
				t.parentText = parentTask.text;
			}
			tasks.push(t);
			if (t.ordered) {
				let g = groups.get(groupKey);
				if (!g) {
					g = [];
					groups.set(groupKey, g);
					allGroups.push(g);
				}
				g.push(t);
			} else {
				groups.delete(groupKey); // a bullet between numbered items ends the sequence
			}
		} else {
			groups.delete(groupKey);
		}
		stack.push({ indent, task: t ?? undefined });
	});

	allGroups.forEach((g, seq) => {
		g.forEach((t, k) => (t.step = { index: k + 1, count: g.length, seq }));
	});
	return tasks;
}

/**
 * Decide which open tasks have to wait, so the board shows only what can be done now.
 * Intuition: in a numbered list only the first unfinished step is available; a task with a
 * start date in the future waits until that day; a task with numbered steps under it waits
 * until those steps are done. Whatever is nested under a waiting task waits too.
 * Tasks must be in note order (as parseTasks returns them).
 */
export function markWaiting<T extends ParsedTask>(tasks: T[], today: string): T[] {
	const byLine = new Map(tasks.map((t) => [t.line, t]));
	const isOpen = (t: ParsedTask) => t.status === "open" || t.status === "in-progress";

	// The first unfinished step of each numbered sequence.
	const firstOpen = new Map<number, ParsedTask>();
	for (const t of tasks) {
		if (t.step && isOpen(t) && !firstOpen.has(t.step.seq)) firstOpen.set(t.step.seq, t);
	}

	for (const t of tasks) {
		t.waiting = undefined;
		if (!isOpen(t)) continue;
		// Inherit from a waiting parent (but not the parent's "waits for its steps").
		const parent = t.parent !== undefined ? byLine.get(t.parent) : undefined;
		if (parent?.waiting && parent.waiting.kind !== "steps") {
			t.waiting = parent.waiting;
			continue;
		}
		if (t.start && t.start > today) {
			t.waiting = { kind: "start", date: t.start };
			continue;
		}
		const first = t.step ? firstOpen.get(t.step.seq) : undefined;
		if (first && first !== t) {
			t.waiting = { kind: "step", after: first.text };
			continue;
		}
	}
	// A task waits for its own numbered steps while any of them is still open.
	for (const t of tasks) {
		if (!isOpen(t) || t.waiting) continue;
		const hasOpenSteps = tasks.some((c) => c.parent === t.line && c.ordered && isOpen(c));
		if (hasOpenSteps) t.waiting = { kind: "steps" };
	}
	return tasks;
}

/**
 * Mark a task line as done or not done.
 * When marking done, a completion date is added (Tasks or Dataview style);
 * when un-marking, that date is removed again.
 */
export function setTaskDone(raw: string, done: boolean, today: string, style: DateStyle | "none"): string {
	const m = TASK_RE.exec(raw);
	if (!m) return raw;
	let rest = m[3] ?? "";
	// Always strip an existing completion date first.
	rest = rest
		.replace(new RegExp("\\s*✅" + VS + "\\s*" + DATE, "u"), "")
		.replace(new RegExp("\\s*[\\[(](?:completion|completed|done)::\\s*" + DATE + "\\s*[\\])]", "iu"), "");
	if (done && style !== "none") {
		const stamp = style === "tasks" ? `✅ ${today}` : `[completion:: ${today}]`;
		const blockId = /(\s\^[\w-]+)\s*$/.exec(rest);
		if (blockId) {
			rest = rest.slice(0, blockId.index) + " " + stamp + blockId[1];
		} else {
			rest = rest.replace(/\s+$/, "") + " " + stamp;
		}
	}
	const box = done ? "[x]" : "[ ]";
	return `${m[1]}${box}${rest.length ? " " + rest.trimStart() : ""}`;
}

/** Build a new task line. */
export function makeTaskLine(text: string, due: string | undefined, style: DateStyle): string {
	let line = `- [ ] ${text.trim()}`;
	if (due) line += style === "tasks" ? ` 📅 ${due}` : ` [due:: ${due}]`;
	return line;
}

/**
 * Insert a task line at the end of the section under `heading`
 * (e.g. "Tasks"). If that heading does not exist, it is added at the end of the note.
 */
export function insertTask(content: string, taskLine: string, heading: string): string {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const want = heading.trim().toLowerCase();
	let start = -1;
	let level = 0;
	let inFence = false;
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*(```|~~~)/.test(lines[i])) inFence = !inFence;
		if (inFence) continue;
		const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
		if (h && h[2].toLowerCase() === want) {
			start = i;
			level = h[1].length;
			break;
		}
	}
	if (start === -1) {
		while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
		const prefix = lines.length ? ["", `## ${heading.trim()}`] : [`## ${heading.trim()}`];
		return [...lines, ...prefix, taskLine, ""].join(eol);
	}
	let end = lines.length;
	inFence = false;
	for (let i = start + 1; i < lines.length; i++) {
		if (/^\s*(```|~~~)/.test(lines[i])) inFence = !inFence;
		if (inFence) continue;
		const h = /^(#{1,6})\s/.exec(lines[i]);
		if (h && h[1].length <= level) {
			end = i;
			break;
		}
	}
	let insertAt = end;
	while (insertAt > start + 1 && lines[insertAt - 1].trim() === "") insertAt--;
	lines.splice(insertAt, 0, taskLine);
	return lines.join(eol);
}

/**
 * Order open tasks by what needs attention first.
 * Intuition: anything overdue or due within `soonDays` comes first (earliest date first);
 * everything else follows by priority, then "in progress", then due date, then note order.
 */
export function compareTasks<T extends ParsedTask>(today: string, soonDays: number) {
	const soonLimit = addDays(today, soonDays);
	const urgent = (t: T) => t.due !== undefined && t.due <= soonLimit;
	return (a: T, b: T): number => {
		const ua = urgent(a);
		const ub = urgent(b);
		if (ua !== ub) return ua ? -1 : 1;
		if (ua && ub && a.due !== b.due) return a.due! < b.due! ? -1 : 1;
		if (a.priority !== b.priority) return b.priority - a.priority;
		const pa = a.status === "in-progress" ? 0 : 1;
		const pb = b.status === "in-progress" ? 0 : 1;
		if (pa !== pb) return pa - pb;
		if (a.due !== b.due) {
			if (a.due === undefined) return 1;
			if (b.due === undefined) return -1;
			return a.due < b.due ? -1 : 1;
		}
		return 0; // stable sort keeps note order
	};
}

/** Add days to a YYYY-MM-DD date (UTC arithmetic, no time zone surprises). */
export function addDays(date: string, days: number): string {
	const [y, m, d] = date.split("-").map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d + days));
	return dt.toISOString().slice(0, 10);
}

/** Days from `today` to `date` (negative = in the past). */
export function daysBetween(today: string, date: string): number {
	const toUtc = (s: string) => {
		const [y, m, d] = s.split("-").map(Number);
		return Date.UTC(y, m - 1, d);
	};
	return Math.round((toUtc(date) - toUtc(today)) / 86_400_000);
}

/** Turn a frontmatter value into YYYY-MM-DD, if it looks like a date. */
export function normalizeDate(v: unknown): string | undefined {
	if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
	if (typeof v === "string") {
		const m = /^(\d{4}-\d{2}-\d{2})/.exec(v.trim());
		if (m) return m[1];
	}
	return undefined;
}

/**
 * The text under a heading (e.g. "Vision"), up to the next heading of the same or a higher level.
 * Returns undefined if the heading is missing or the section is empty.
 */
export function extractSection(content: string, heading: string): string | undefined {
	const lines = content.split(/\r?\n/);
	const want = heading.trim().toLowerCase();
	let start = -1;
	let level = 0;
	let inFence = false;
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*(```|~~~)/.test(lines[i])) inFence = !inFence;
		if (inFence) continue;
		const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
		if (!h) continue;
		if (start === -1) {
			if (h[2].toLowerCase() === want) {
				start = i + 1;
				level = h[1].length;
			}
		} else if (h[1].length <= level) {
			const text = lines.slice(start, i).join("\n").trim();
			return text || undefined;
		}
	}
	if (start === -1) return undefined;
	return lines.slice(start).join("\n").trim() || undefined;
}
