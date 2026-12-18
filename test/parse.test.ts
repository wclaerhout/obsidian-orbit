import { test } from "node:test";
import assert from "node:assert/strict";
import {
	addDays,
	compareTasks,
	daysBetween,
	insertTask,
	makeTaskLine,
	parseTaskLine,
	parseTasks,
	setTaskDone,
	markWaiting,
	extractSection,
	ParsedTask,
} from "../src/parse";

test("plain checkbox", () => {
	const t = parseTaskLine("- [ ] Write intro")!;
	assert.equal(t.status, "open");
	assert.equal(t.text, "Write intro");
	assert.equal(t.priority, 2);
});

test("not a task", () => {
	assert.equal(parseTaskLine("- just a bullet"), null);
	assert.equal(parseTaskLine("Some [ ] text"), null);
});

test("statuses and bullet styles", () => {
	assert.equal(parseTaskLine("* [x] a")!.status, "done");
	assert.equal(parseTaskLine("  + [X] a")!.status, "done");
	assert.equal(parseTaskLine("1. [/] a")!.status, "in-progress");
	assert.equal(parseTaskLine("- [-] a")!.status, "cancelled");
	assert.equal(parseTaskLine("- [ ]")!.text, "");
});

test("Tasks plugin emojis", () => {
	const t = parseTaskLine("- [ ] Submit GECCO paper ⏫ 🛫 2026-12-01 ⏳ 2026-12-10 📅 2027-01-28 #paper ^abc-1")!;
	assert.equal(t.due, "2027-01-28");
	assert.equal(t.scheduled, "2026-12-10");
	assert.equal(t.start, "2026-12-01");
	assert.equal(t.priority, 4);
	assert.equal(t.text, "Submit GECCO paper #paper");
	assert.deepEqual(t.tags, ["#paper"]);
});

test("Dataview fields", () => {
	const t = parseTaskLine("- [x] Run baseline [due:: 2026-12-20] [priority:: high] [completion:: 2026-12-17]")!;
	assert.equal(t.due, "2026-12-20");
	assert.equal(t.completed, "2026-12-17");
	assert.equal(t.priority, 4);
	assert.equal(t.text, "Run baseline");
});

test("recurrence and @due are hidden", () => {
	const t = parseTaskLine("- [ ] Weekly sync 🔁 every week 📅 2026-12-21")!;
	assert.equal(t.text, "Weekly sync");
	assert.equal(t.due, "2026-12-21");
	assert.equal(parseTaskLine("- [ ] X @due(2026-12-24)")!.due, "2026-12-24");
});

test("tasks in code blocks are skipped, line numbers kept", () => {
	const md = "# P\n- [ ] one\n```\n- [ ] not a task\n```\n- [x] two\r\n";
	const tasks = parseTasks(md);
	assert.deepEqual(
		tasks.map((t) => [t.line, t.text]),
		[
			[1, "one"],
			[5, "two"],
		]
	);
});

test("setTaskDone adds and removes the done date", () => {
	const raw = "  - [ ] Fix bug 📅 2026-12-20 ^id1";
	const done = setTaskDone(raw, true, "2026-12-17", "tasks");
	assert.equal(done, "  - [x] Fix bug 📅 2026-12-20 ✅ 2026-12-17 ^id1");
	assert.equal(setTaskDone(done, false, "2026-12-17", "tasks"), raw);
	assert.equal(
		setTaskDone("- [ ] A", true, "2026-12-17", "dataview"),
		"- [x] A [completion:: 2026-12-17]"
	);
	assert.equal(setTaskDone("- [ ] A", true, "2026-12-17", "none"), "- [x] A");
	assert.equal(setTaskDone("- [/] A", true, "2026-12-17", "none"), "- [x] A");
});

test("makeTaskLine", () => {
	assert.equal(makeTaskLine(" Read paper ", "2026-12-20", "tasks"), "- [ ] Read paper 📅 2026-12-20");
	assert.equal(makeTaskLine("Read", "2026-12-20", "dataview"), "- [ ] Read [due:: 2026-12-20]");
	assert.equal(makeTaskLine("Read", undefined, "tasks"), "- [ ] Read");
});

test("insertTask under existing heading", () => {
	const md = "# Proj\n\n## Tasks\n- [ ] a\n- [ ] b\n\n## Notes\ntext\n";
	assert.equal(insertTask(md, "- [ ] c", "tasks"), "# Proj\n\n## Tasks\n- [ ] a\n- [ ] b\n- [ ] c\n\n## Notes\ntext\n");
});

test("insertTask keeps sub-headings inside the section", () => {
	const md = "## Tasks\n### Now\n- [ ] a\n## Log";
	assert.equal(insertTask(md, "- [ ] c", "Tasks"), "## Tasks\n### Now\n- [ ] a\n- [ ] c\n## Log");
});

test("insertTask creates heading when missing", () => {
	assert.equal(insertTask("# Proj\nhello\n\n", "- [ ] c", "Tasks"), "# Proj\nhello\n\n## Tasks\n- [ ] c\n");
	assert.equal(insertTask("", "- [ ] c", "Tasks"), "## Tasks\n- [ ] c\n");
});

test("dates", () => {
	assert.equal(addDays("2026-12-30", 3), "2027-01-02");
	assert.equal(daysBetween("2026-12-17", "2026-12-20"), 3);
	assert.equal(daysBetween("2026-12-17", "2026-11-30"), -17);
	assert.equal(daysBetween("2027-02-27", "2027-03-01"), 2);
});

test("ordering: urgent first, then priority", () => {
	const mk = (text: string, extra: Partial<ParsedTask>): ParsedTask => ({
		line: 0,
		raw: "",
		status: "open",
		text,
		priority: 2,
		tags: [],
		indent: 0,
		ordered: false,
		...extra,
	});
	const tasks = [
		mk("later normal", { due: "2027-03-01" }),
		mk("no date", {}),
		mk("high prio", { priority: 4 }),
		mk("due soon", { due: "2026-12-20" }),
		mk("overdue", { due: "2026-12-01" }),
		mk("doing", { status: "in-progress" }),
	];
	tasks.sort(compareTasks("2026-12-17", 7));
	assert.deepEqual(
		tasks.map((t) => t.text),
		["overdue", "due soon", "high prio", "doing", "later normal", "no date"]
	);
});

// ---------- Steps and start dates ----------

/** Visible (not waiting) open tasks, by text. */
const visible = (md: string, today = "2026-12-18") =>
	markWaiting(parseTasks(md), today)
		.filter((t) => (t.status === "open" || t.status === "in-progress") && !t.waiting)
		.map((t) => t.text);

test("numbered list: only the first open step is visible", () => {
	const md = "## Tasks\n- [ ] Read paper\n1. [ ] Run experiments\n2. [ ] Make figures\n3. [ ] Write results\n";
	assert.deepEqual(visible(md), ["Read paper", "Run experiments"]);
	const tasks = markWaiting(parseTasks(md), "2026-12-18");
	assert.deepEqual(tasks[1].step, { index: 1, count: 3, seq: 0 });
	assert.deepEqual(tasks[2].waiting, { kind: "step", after: "Run experiments" });
});

test("ticking a step makes the next one visible", () => {
	const md = "1. [x] Run experiments\n2. [ ] Make figures\n3. [ ] Write results\n";
	assert.deepEqual(visible(md), ["Make figures"]);
	const allDone = "1. [x] A\n2. [-] B\n3. [ ] C\n";
	assert.deepEqual(visible(allDone), ["C"], "cancelled steps count as finished");
});

test("bullets stay independent", () => {
	assert.deepEqual(visible("- [ ] A\n- [ ] B\n- [ ] C\n"), ["A", "B", "C"]);
});

test("a parent with numbered steps waits for them, and steps show the parent", () => {
	const md = "- [ ] Submit paper\n    1. [ ] Run experiments\n    2. [ ] Make figures\n- [ ] Other thing\n";
	const tasks = markWaiting(parseTasks(md), "2026-12-18");
	assert.deepEqual(visible(md), ["Run experiments", "Other thing"]);
	assert.equal(tasks[1].parentText, "Submit paper");
	assert.deepEqual(tasks[0].waiting, { kind: "steps" });
	const finished = "- [ ] Submit paper\n    1. [x] Run experiments\n    2. [x] Make figures\n";
	assert.deepEqual(visible(finished), ["Submit paper"]);
});

test("a parent with bullet sub-tasks stays visible", () => {
	assert.deepEqual(visible("- [ ] Parent\n    - [ ] child a\n    - [ ] child b\n"), ["Parent", "child a", "child b"]);
});

test("nested sequences: sub-steps of a later step wait too", () => {
	const md = [
		"1. [ ] Build",
		"    1. [ ] Design",
		"    2. [ ] Code",
		"2. [ ] Release",
		"    1. [ ] Tag",
		"    2. [ ] Announce",
	].join("\n");
	assert.deepEqual(visible(md), ["Design"]);
	const tasks = markWaiting(parseTasks(md), "2026-12-18");
	const tag = tasks.find((t) => t.text === "Tag")!;
	assert.deepEqual(tag.waiting, { kind: "step", after: "Build" });
	assert.deepEqual(tasks.find((t) => t.text === "Release")!.step, { index: 2, count: 2, seq: 0 });
});

test("start date in the future hides a task until that day", () => {
	const md = "- [ ] Ask for feedback [start:: 2027-01-10]\n- [ ] Now 🛫 2026-12-18\n";
	assert.deepEqual(visible(md, "2026-12-18"), ["Now"]);
	assert.deepEqual(visible(md, "2027-01-10"), ["Ask for feedback", "Now"]);
	const t = markWaiting(parseTasks(md), "2026-12-18")[0];
	assert.deepEqual(t.waiting, { kind: "start", date: "2027-01-10" });
});

test("a first step with a later start date holds back the rest", () => {
	const md = "1. [ ] A [start:: 2027-01-10]\n2. [ ] B\n";
	assert.deepEqual(visible(md), []);
	const tasks = markWaiting(parseTasks(md), "2026-12-18");
	assert.deepEqual(tasks[1].waiting, { kind: "step", after: "A" });
});

test("headings and bullets end a numbered sequence", () => {
	assert.deepEqual(visible("1. [ ] A\n2. [ ] B\n## Later\n1. [ ] C\n2. [ ] D\n"), ["A", "C"]);
	assert.deepEqual(visible("1. [ ] A\n- [ ] bullet\n2. [ ] B\n"), ["A", "bullet", "B"]);
});

test("numbered items with a paragraph in between still form one sequence", () => {
	const md = "1. [ ] A\n\n    Some notes on A.\n\n2. [ ] B\n";
	assert.deepEqual(visible(md), ["A"]);
});

test("extractSection reads the Vision until the next heading", () => {
	const md = "---\na: 1\n---\n## Vision\nBet on diverse routes.\n\n- open question\n### Detail\nmore\n## Tasks\n- [ ] x\n";
	assert.equal(extractSection(md, "vision"), "Bet on diverse routes.\n\n- open question\n### Detail\nmore");
	assert.equal(extractSection("## Vision\n\n## Tasks", "Vision"), undefined);
	assert.equal(extractSection("# P\ntext", "Vision"), undefined);
	assert.equal(extractSection("## Vision\nLast section", "Vision"), "Last section");
});
