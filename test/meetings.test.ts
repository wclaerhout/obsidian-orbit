import { test } from "node:test";
import assert from "node:assert/strict";
import { attendeesOf, cleanName, hasMeetingTag, inMeetingFolder, normalizeTime, readMeeting, titleFromName } from "../src/meetings";
import { collectEvents, weekStart } from "../src/agenda";

const base = { fm: undefined, tags: [] as string[], inMeetingFolder: false, meetingTag: "meeting", date: undefined };

test("a note in the Meetings folder with a dated file name is a meeting", () => {
	const m = readMeeting({ ...base, basename: "2027-01-08 Promotor meeting", inMeetingFolder: true });
	assert.deepEqual(m, { date: "2027-01-08", time: undefined, title: "Promotor meeting", attendees: [] });
});

test("the meeting tag works anywhere; the date property wins over the file name", () => {
	const m = readMeeting({
		...base,
		basename: "2026-12-01 Old name",
		tags: ["#meeting"],
		fm: { time: "14:00", attendees: ["[[Michiel Stock]]", "Maxime Van Haeverbeke"] },
		date: "2027-01-08",
	});
	assert.equal(m?.date, "2027-01-08");
	assert.equal(m?.time, "14:00");
	assert.deepEqual(m?.attendees, ["Michiel Stock", "Maxime Van Haeverbeke"]);
});

test("not a meeting: no tag and not in the folder, or no date at all", () => {
	assert.equal(readMeeting({ ...base, basename: "2027-01-08 Notes" }), null);
	assert.equal(readMeeting({ ...base, basename: "Promotor meeting", inMeetingFolder: true }), null);
});

test("a title property is used, and an empty name falls back to Meeting", () => {
	assert.equal(readMeeting({ ...base, basename: "2027-01-08", inMeetingFolder: true })?.title, "Meeting");
	assert.equal(readMeeting({ ...base, basename: "x", inMeetingFolder: true, fm: { title: "Kick-off" }, date: "2027-02-01" })?.title, "Kick-off");
});

test("tags: with or without #, any case, nested", () => {
	assert.ok(hasMeetingTag(["#Meeting"], "meeting"));
	assert.ok(hasMeetingTag(["meeting/promotor"], "#meeting"));
	assert.ok(!hasMeetingTag(["meetings"], "meeting"));
	assert.ok(!hasMeetingTag(["meeting"], ""));
});

test("times in several shapes", () => {
	assert.equal(normalizeTime("9:30"), "09:30");
	assert.equal(normalizeTime("14h00"), "14:00");
	assert.equal(normalizeTime(840), "14:00");
	assert.equal(normalizeTime("2027-01-08T10:15"), "10:15");
	assert.equal(normalizeTime("2027-01-08"), undefined);
	assert.equal(normalizeTime("25:00"), undefined);
});

test("names, attendees, titles and folders", () => {
	assert.equal(cleanName("[[people/Maxime|Maxime]]"), "Maxime");
	assert.equal(cleanName("[[people/Jana Weber]]"), "Jana Weber");
	assert.deepEqual(attendeesOf("Michiel, Maxime"), ["Michiel", "Maxime"]);
	assert.deepEqual(attendeesOf(undefined), []);
	assert.equal(titleFromName("2027-01-08 - Promotor"), "Promotor");
	assert.ok(inMeetingFolder(["Meetings", "2027"], "meetings"));
	assert.ok(!inMeetingFolder(["Notes"], "Meetings"));
});

test("collectEvents: in range, sorted by date, then meeting, deadline, task", () => {
	const p = {
		name: "QDsynthesis",
		deadline: "2027-01-10",
		tasks: [
			{ task: 1, text: "Write", due: "2027-01-10" },
			{ task: 2, text: "Old", due: "2026-01-01" },
			{ task: 3, text: "No date" },
		],
		meetings: [{ meeting: "m", date: "2027-01-10", time: "14:00", title: "Promotor" }],
	};
	const ev = collectEvents([p], "2027-01-01", "2027-02-01");
	assert.deepEqual(
		ev.map((e) => e.type + ":" + e.title),
		["meeting:Promotor", "deadline:QDsynthesis deadline", "task:Write"]
	);
});

test("weekStart gives the Monday", () => {
	assert.equal(weekStart("2026-12-19"), "2026-12-14");
	assert.equal(weekStart("2026-12-21"), "2026-12-21");
	assert.equal(weekStart("2027-01-03"), "2026-12-28");
});
