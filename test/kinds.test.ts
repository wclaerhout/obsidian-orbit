import { test } from "node:test";
import assert from "node:assert/strict";
import { addKind, compareKinds, kindChoices, kindLabel, normalizeKind, parseKinds } from "../src/kinds";

test("parseKinds trims, lowercases and drops doubles", () => {
	assert.deepEqual(parseKinds("Main, tool,, side , teaching, main"), ["main", "tool", "side", "teaching"]);
	assert.deepEqual(parseKinds(""), []);
});

test("normalizeKind and kindLabel", () => {
	assert.equal(normalizeKind("  Teaching "), "teaching");
	assert.equal(normalizeKind(""), undefined);
	assert.equal(normalizeKind(null), undefined);
	assert.equal(normalizeKind(["main"]), undefined);
	assert.equal(kindLabel("teaching"), "Teaching");
});

test("addKind appends once", () => {
	assert.equal(addKind("main, tool", "Teaching"), "main, tool, teaching");
	assert.equal(addKind("main, tool", "TOOL"), "main, tool");
	assert.equal(addKind("main", "  "), "main");
});

test("compareKinds: listed kinds in order, then unlisted, then none", () => {
	const order = ["main", "tool", "side", "teaching"];
	const list = [undefined, "side", "zeta", "main", "teaching", "alpha", "tool"];
	const sorted = [...list].sort((a, b) => compareKinds(order, a, b));
	assert.deepEqual(sorted, ["main", "tool", "side", "teaching", "alpha", "zeta", undefined]);
});

test("kindChoices adds the project's own kind if it is not listed", () => {
	assert.deepEqual(kindChoices(["main"], "hobby"), ["main", "hobby"]);
	assert.deepEqual(kindChoices(["main"], "main"), ["main"]);
	assert.deepEqual(kindChoices(["main"], undefined), ["main"]);
});

test("sectionTitle and kindsInUse", async () => {
	const { sectionTitle, kindsInUse } = await import("../src/kinds");
	assert.equal(sectionTitle("main"), "Main work");
	assert.equal(sectionTitle("hobby"), "Hobby");
	assert.equal(sectionTitle(undefined), "Other");
	assert.deepEqual(kindsInUse(["main", "teaching", "tool"], ["tool", undefined, "main", "hobby", "main"]), ["main", "tool", "hobby", undefined]);
});
