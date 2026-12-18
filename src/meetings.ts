/**
 * Meeting notes: a note counts as a meeting when it has the meeting tag or sits in a
 * "Meetings" folder. Its date comes from the `date` property, or else from a date at the
 * start of the file name ("2027-01-08 Promotor meeting"). `time` and `attendees` are optional.
 * (No Obsidian imports here, so this file can be unit-tested.)
 */

export interface MeetingInfo {
	/** YYYY-MM-DD */
	date: string;
	/** HH:MM, if known */
	time?: string;
	title: string;
	attendees: string[];
}

/** True if one of the note's tags is the meeting tag (with or without "#", any case, nested tags too). */
export function hasMeetingTag(tags: string[], tag: string): boolean {
	const want = tag.replace(/^#/, "").trim().toLowerCase();
	if (!want) return false;
	return tags.some((t) => {
		const v = t.replace(/^#/, "").trim().toLowerCase();
		return v === want || v.startsWith(want + "/");
	});
}

/** Tags from the frontmatter `tags`/`tag` property: a list or a comma/space separated text. */
export function frontmatterTags(fm: Record<string, unknown> | undefined): string[] {
	const v = fm?.tags ?? fm?.tag;
	if (Array.isArray(v)) return v.map((x) => String(x));
	if (typeof v === "string") return v.split(/[,\s]+/).filter(Boolean);
	return [];
}

/** "14:00", "9:30", 840 (YAML minutes) or a date-time "2027-01-08T14:00" -> "14:00". */
export function normalizeTime(v: unknown): string | undefined {
	if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 24 * 60) {
		return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
	}
	if (typeof v === "string") {
		const m = /(?:^|T|\s)(\d{1,2})[:.h](\d{2})/.exec(v.trim());
		if (m && +m[1] < 24 && +m[2] < 60) return `${m[1].padStart(2, "0")}:${m[2]}`;
	}
	return undefined;
}

/** "[[Michiel Stock]]", "[[people/Maxime|Maxime]]" -> "Michiel Stock", "Maxime". */
export function cleanName(v: unknown): string {
	const s = String(v ?? "").trim();
	const link = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(s);
	if (link) return (link[2] ?? link[1].split("/").pop() ?? "").trim();
	return s;
}

/** Attendees as a list: from a list, or a comma separated text. */
export function attendeesOf(v: unknown): string[] {
	const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
	return list.map(cleanName).filter(Boolean);
}

const DATE_RE = /^(\d{4}-\d{2}-\d{2})/;

/** The file name without a leading date: "2027-01-08 Promotor meeting" -> "Promotor meeting". */
export function titleFromName(basename: string): string {
	return basename.replace(DATE_RE, "").replace(/^[\s_\-–—·.]+/, "").trim();
}

/**
 * Read a meeting from a note, or null if the note is not a meeting or has no date.
 * `date` is the frontmatter date already turned into YYYY-MM-DD (or undefined).
 */
export function readMeeting(args: {
	basename: string;
	fm: Record<string, unknown> | undefined;
	tags: string[];
	inMeetingFolder: boolean;
	meetingTag: string;
	date: string | undefined;
}): MeetingInfo | null {
	const { basename, fm, tags, inMeetingFolder, meetingTag } = args;
	if (!inMeetingFolder && !hasMeetingTag(tags, meetingTag)) return null;
	const date = args.date ?? DATE_RE.exec(basename)?.[1];
	if (!date) return null;
	const rawTitle = typeof fm?.title === "string" && fm.title.trim() ? fm.title.trim() : titleFromName(basename);
	return {
		date,
		time: normalizeTime(fm?.time) ?? normalizeTime(fm?.date) ?? normalizeTime(fm?.start),
		title: rawTitle || "Meeting",
		attendees: attendeesOf(fm?.attendees ?? fm?.participants ?? fm?.people),
	};
}

/** Is one of the folder names between the project folder and the note a meetings folder? */
export function inMeetingFolder(relativeFolders: string[], folderName: string): boolean {
	const want = folderName.trim().toLowerCase();
	if (!want) return false;
	return relativeFolders.some((f) => f.trim().toLowerCase() === want);
}
