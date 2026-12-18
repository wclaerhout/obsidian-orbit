import { test } from "node:test";
import assert from "node:assert/strict";
import { auxContent, citeString, citekeyOf, collectionPath, hasCitekeyField, shortAuthors } from "../src/cite";

test("citekeyOf reads the property, else the file name", () => {
	assert.equal(citekeyOf({ citekey: "segler2018planning" }, "Planning chemical syntheses"), "segler2018planning");
	assert.equal(citekeyOf({ citationKey: "@mouret2015" }, "x"), "mouret2015");
	assert.equal(citekeyOf({}, "@pugh2016qd"), "pugh2016qd");
	assert.equal(citekeyOf(undefined, "lehman2011novelty"), "lehman2011novelty");
	assert.ok(hasCitekeyField({ "citation-key": "a2020" }));
	assert.ok(!hasCitekeyField({ title: "x" }));
});

test("citeString for LaTeX and Pandoc, without duplicates", () => {
	assert.equal(citeString(["a", "b", "a"], "latex"), "\\cite{a, b}");
	assert.equal(citeString(["a", "b"], "pandoc"), "[@a; @b]");
});

test("auxContent is one \\citation per key", () => {
	assert.equal(auxContent(["a", "b", "a"]), "\\citation{a}\n\\citation{b}\n");
});

test("collectionPath uses Better BibTeX's path format", () => {
	assert.equal(collectionPath("Orbit", "QDsynthesis"), "//Orbit/QDsynthesis");
	assert.equal(collectionPath("Projects/Orbit", "A/B"), "//Projects/Orbit/A-B");
	assert.equal(collectionPath("", "QDsynthesis"), "//QDsynthesis");
});

test("shortAuthors", () => {
	assert.equal(shortAuthors("Marwin Segler, Mike Preuss, Mark Waller"), "Segler et al.");
	assert.equal(shortAuthors(["Jean-Baptiste Mouret", "Jeff Clune"]), "Mouret & Clune");
	assert.equal(shortAuthors("Lehman"), "Lehman");
	assert.equal(shortAuthors(undefined), "");
});
