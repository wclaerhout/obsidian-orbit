import { moment, setIcon } from "obsidian";
import type { Meeting, Project, Task } from "./projects";
import { AgendaEvent, AgendaSource, EventType, collectEvents } from "./agenda";
import { daysBetween } from "./parse";
import { sectionTitle } from "./kinds";

/** A project as the agenda sees it, with a link back to the project. */
export type Src = AgendaSource<Task, Meeting> & { p: Project };
export type Ev = AgendaEvent<Src, Task, Meeting>;

/** Projects as agenda sources: open and later tasks with a due date, and the meetings. */
export function asSources(projects: Project[]): Src[] {
	return projects.map((p) => ({
		p,
		name: p.name,
		deadline: p.deadline,
		tasks: [...p.open, ...p.later].map((t) => ({ task: t, text: t.text, due: t.due })),
		meetings: p.meetings.map((m) => ({ meeting: m, date: m.date, time: m.time, title: m.title })),
	}));
}

/** Events of these projects between two dates (inclusive). */
export function eventsOf(sources: Src[], from: string, to: string): Ev[] {
	return collectEvents<Src, Task, Meeting>(sources, from, to);
}

/** Does the project pass the board's kind filter ("all", a kind, or "none" for no kind)? */
export function passesKind(p: Project, filter: string): boolean {
	if (!filter || filter === "all") return true;
	if (filter === "none") return !p.kind;
	return p.kind === filter;
}

/** Words for the board's kind filter, for "Only teaching, as on the board". */
export function filterWords(filter: string): string {
	return filter === "all" ? "" : sectionTitle(filter === "none" ? undefined : filter).toLowerCase();
}

/** The little shape for an event: a filled dot (meeting), a red diamond (deadline), a ring (task). */
/** Meeting: a calendar in a neutral colour. Deadline: a red flag. Task: an empty checkbox in the project's colour. */
export function eventMark(parent: HTMLElement, type: EventType, color: string): HTMLElement {
	const el = parent.createSpan({ cls: `orbit-mark is-${type}` });
	el.style.setProperty("--orbit-color", color);
	setIcon(el, type === "meeting" ? "calendar" : type === "deadline" ? "flag" : "square");
	return el;
}

/** "Today", "Tomorrow", "Monday 21 Dec". */
export function dayLabel(date: string, today: string): string {
	const d = daysBetween(today, date);
	if (d === 0) return "Today";
	if (d === 1) return "Tomorrow";
	if (d === -1) return "Yesterday";
	return moment(date).format("dddd D MMM");
}

/** "in 3 days", "today", "2 days ago". */
export function relLabel(date: string, today: string): string {
	const d = daysBetween(today, date);
	if (d === 0) return "today";
	if (d === 1) return "tomorrow";
	if (d > 1) return `in ${d} days`;
	return d === -1 ? "yesterday" : `${-d} days ago`;
}

/** One line with the meeting's people, or nothing. */
export function withLine(m: Meeting | undefined): string {
	return m && m.attendees.length ? `With ${m.attendees.join(", ")}` : "";
}

export function legend(parent: HTMLElement): void {
	const el = parent.createDiv({ cls: "orbit-legend" });
	for (const [type, text] of [
		["meeting", "Meeting"],
		["deadline", "Deadline"],
		["task", "Task due"],
	] as [EventType, string][]) {
		const item = el.createSpan({ cls: "orbit-legend-item" });
		eventMark(item, type, "var(--text-muted)");
		item.createSpan({ text });
	}
}

