/**
 * Dated things across projects, for "Coming up" and the timeline: meetings, project deadlines
 * and open tasks with a due date. (No Obsidian imports here, so this file can be unit-tested.)
 */

export type EventType = "meeting" | "deadline" | "task";

export interface AgendaEvent<P, T, M> {
	type: EventType;
	/** YYYY-MM-DD */
	date: string;
	time?: string;
	title: string;
	project: P;
	task?: T;
	meeting?: M;
}

/** The parts of a project the agenda needs. */
export interface AgendaSource<T, M> {
	name: string;
	deadline?: string;
	tasks: { task: T; text: string; due?: string }[];
	meetings: { meeting: M; date: string; time?: string; title: string }[];
}

const ORDER: Record<EventType, number> = { meeting: 0, deadline: 1, task: 2 };

/** All events between `from` and `to` (inclusive, YYYY-MM-DD), sorted by date, time and type. */
export function collectEvents<P extends AgendaSource<T, M>, T, M>(projects: P[], from: string, to: string): AgendaEvent<P, T, M>[] {
	const out: AgendaEvent<P, T, M>[] = [];
	const inRange = (d: string) => d >= from && d <= to;
	for (const p of projects) {
		for (const m of p.meetings) {
			if (inRange(m.date)) out.push({ type: "meeting", date: m.date, time: m.time, title: m.title, project: p, meeting: m.meeting });
		}
		if (p.deadline && inRange(p.deadline)) out.push({ type: "deadline", date: p.deadline, title: `${p.name} deadline`, project: p });
		for (const t of p.tasks) {
			if (t.due && inRange(t.due)) out.push({ type: "task", date: t.due, title: t.text, project: p, task: t.task });
		}
	}
	return out.sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			ORDER[a.type] - ORDER[b.type] ||
			(a.time ?? "99").localeCompare(b.time ?? "99") ||
			a.title.localeCompare(b.title)
	);
}

/** Monday of the week that holds this date (YYYY-MM-DD). */
export function weekStart(date: string): string {
	const [y, m, d] = date.split("-").map(Number);
	const t = new Date(Date.UTC(y, m - 1, d));
	t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
	return t.toISOString().slice(0, 10);
}
