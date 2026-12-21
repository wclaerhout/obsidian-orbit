import { test } from "node:test";
import assert from "node:assert/strict";
import {
	addLiteratureLink,
	addTriedLine,
	countsForTasks,
	fillTemplate,
	hasLinkTo,
	meetingFileName,
	noteBody,
	optIn,
	parseTried,
	renamePickKeys,
	safeFileName,
	splitNames,
	titleFromText,
	tidyTried,
} from "../src/notetext";

test("safeFileName drops characters a file name can't have", () => {
	assert.equal(safeFileName('Tau / correction: "open"?  [draft]'), "Tau correction open draft");
	assert.equal(safeFileName("   "), "");
});

test("hasLinkTo finds plain, aliased, heading and path links, and nothing else", () => {
	assert.ok(hasLinkTo("- [[Muto 2013]]", "Muto 2013"));
	assert.ok(hasLinkTo("see [[Muto 2013|Muto]]", "Muto 2013"));
	assert.ok(hasLinkTo("see [[Literature/Muto 2013#Results]]", "Muto 2013"));
	assert.ok(!hasLinkTo("see [[Muto 2013b]]", "Muto 2013"));
	assert.ok(!hasLinkTo("Muto 2013", "Muto 2013"));
});

test("addLiteratureLink appends under the Literature heading, once", () => {
	const start = "# Literature\n\n- [[a]]\n";
	const once = addLiteratureLink(start, "b");
	assert.equal(once, "# Literature\n\n- [[a]]\n- [[b]]\n");
	assert.equal(addLiteratureLink(once, "b"), once);
});

test("addLiteratureLink makes the section in a project note without one", () => {
	const out = addLiteratureLink("## Vision\nWhy.\n\n## Tasks\n- [ ] x\n", "Muto 2013");
	assert.equal(out, "## Vision\nWhy.\n\n## Tasks\n- [ ] x\n\n## Literature\n- [[Muto 2013]]\n");
});

test("addLiteratureLink keeps later sections after the list", () => {
	const out = addLiteratureLink("## Literature\n- [[a]]\n\n## Notes\ntext\n", "b");
	assert.equal(out, "## Literature\n- [[a]]\n- [[b]]\n\n## Notes\ntext\n");
});

test("noteBody leaves out the properties", () => {
	assert.equal(noteBody("---\ncreated: 2026-12-21\n---\nHello\n"), "Hello\n");
	assert.equal(noteBody("No properties"), "No properties");
});

test("fillTemplate fills title, date and time", () => {
	assert.equal(fillTemplate("# {{title}} ({{ date }}) {{time}} {{other}}", { title: "Promotor", date: "2027-01-08" }), "# Promotor (2027-01-08)  {{other}}");
});

test("meeting file names start with the date", () => {
	assert.equal(meetingFileName("2027-01-08", "Meeting Jana Weber"), "2027-01-08 Meeting Jana Weber");
	assert.equal(meetingFileName("2027-01-08", ""), "2027-01-08 Meeting");
});

test("splitNames splits attendees on commas", () => {
	assert.deepEqual(splitNames("Jana Weber, Michiel Stock;  "), ["Jana Weber", "Michiel Stock"]);
});

test("addLiteratureLink adds an optional why after the link", () => {
	assert.equal(addLiteratureLink("## Literature\n", "Muto 2013", "  baseline   to beat "), "## Literature\n- [[Muto 2013]]: baseline to beat\n");
});

test("only the project note and meeting notes give tasks, unless a note opts in", () => {
	const base = { isProjectNote: false, isMeeting: false, tasksProp: undefined, collectAll: false };
	assert.equal(countsForTasks({ ...base, isProjectNote: true }), true);
	assert.equal(countsForTasks({ ...base, isMeeting: true }), true);
	assert.equal(countsForTasks(base), false);
	assert.equal(countsForTasks({ ...base, tasksProp: true }), true);
	assert.equal(countsForTasks({ ...base, tasksProp: "yes" }), true);
	// The old way: everything counts, except a note that says tasks: false.
	assert.equal(countsForTasks({ ...base, collectAll: true }), true);
	assert.equal(countsForTasks({ ...base, collectAll: true, tasksProp: false }), false);
	// The project note and meetings always count.
	assert.equal(countsForTasks({ ...base, isProjectNote: true, tasksProp: false }), true);
	assert.equal(optIn("maybe"), undefined);
});

test("tidyTried turns -> into an arrow", () => {
	assert.equal(tidyTried("lower threshold  ->  no gain"), "lower threshold → no gain");
	assert.equal(tidyTried("a=>b"), "a → b");
});

test("addTriedLine puts the newest line on top of ## Tried", () => {
	const note = "## Vision\nWhy\n\n## Tried\n- 2026-12-09 Graded similarity → slightly better\n\n## Literature\n- [[a]]\n";
	const out = addTriedLine(note, "2026-12-21", "Lowered threshold -> no gain");
	assert.equal(
		out,
		"## Vision\nWhy\n\n## Tried\n- 2026-12-21 Lowered threshold → no gain\n- 2026-12-09 Graded similarity → slightly better\n\n## Literature\n- [[a]]\n"
	);
});

test("addTriedLine keeps a line of text under the heading above the list, and makes the section if missing", () => {
	assert.equal(addTriedLine("## Tried\nOnly what I might try again.\n- old\n", "2026-12-21", "new"), "## Tried\nOnly what I might try again.\n- 2026-12-21 new\n- old\n");
	assert.equal(addTriedLine("## Tried\n", "2026-12-21", "first"), "## Tried\n- 2026-12-21 first\n");
	assert.equal(addTriedLine("## Tasks\n- [ ] x\n", "2026-12-21", "first"), "## Tasks\n- [ ] x\n\n## Tried\n- 2026-12-21 first\n");
});

test("parseTried reads dates and results, and keeps lines without them", () => {
	const note = "## Tried\n- 2026-12-21 Lowered threshold → no gain, best 0.84\n- tried tau = 2 -> worse\n- just a note\n\n## Literature\n- [[a]]\n";
	const t = parseTried(note);
	assert.equal(t.length, 3);
	assert.deepEqual(
		{ date: t[0].date, tried: t[0].tried, result: t[0].result, line: t[0].line },
		{ date: "2026-12-21", tried: "Lowered threshold", result: "no gain, best 0.84", line: 1 }
	);
	assert.deepEqual({ date: t[1].date, tried: t[1].tried, result: t[1].result }, { date: undefined, tried: "tried tau = 2", result: "worse" });
	assert.deepEqual({ tried: t[2].tried, result: t[2].result }, { tried: "just a note", result: undefined });
	assert.deepEqual(parseTried("## Tasks\n- [ ] x\n"), []);
});

test("titleFromText takes the first line, cleaned and short", () => {
	assert.equal(titleFromText("\n- What if we bind [[Muto 2013|Muto]] reactions **first**\nmore"), "What if we bind Muto reactions first");
	const long = titleFromText("graded similarity could replace exact matching of reactions in the alignment of whole pathways");
	assert.ok(long.length <= 60 && !long.endsWith(" "));
});

test("Today picks follow a renamed note or folder", () => {
	const keys = ["Projects/A/A.md::Do x", "Projects/A/Log.md::Do y", "Projects/B.md::Do z"];
	assert.deepEqual(renamePickKeys(keys, "Projects/A/Log.md", "Projects/A/Lab log.md"), [
		"Projects/A/A.md::Do x",
		"Projects/A/Lab log.md::Do y",
		"Projects/B.md::Do z",
	]);
	assert.deepEqual(renamePickKeys(keys, "Projects/A", "Projects/HDC"), ["Projects/HDC/A.md::Do x", "Projects/HDC/Log.md::Do y", "Projects/B.md::Do z"]);
});

test("an empty result gives a dated line to finish in the note", () => {
	assert.equal(addTriedLine("## Tried\n- 2026-12-09 old\n", "2026-12-21", ""), "## Tried\n- 2026-12-21 \n- 2026-12-09 old\n");
});
