import { test } from "node:test";
import assert from "node:assert/strict";
import { addLiteratureLink, fillTemplate, hasLinkTo, meetingFileName, noteBody, safeFileName, splitNames } from "../src/notetext";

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
