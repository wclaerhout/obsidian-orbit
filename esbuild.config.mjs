import esbuild from "esbuild";
import builtins from "builtin-modules";

const mode = process.argv[2];

if (mode === "test") {
	// Bundle the unit tests (parse.ts has no Obsidian imports).
	await esbuild.build({
		entryPoints: ["test/parse.test.ts", "test/cite.test.ts", "test/kinds.test.ts", "test/meetings.test.ts", "test/notetext.test.ts"],
		bundle: true,
		platform: "node",
		format: "esm",
		outdir: ".test-build",
		outExtension: { ".js": ".mjs" },
		logLevel: "info",
	});
	process.exit(0);
}

const prod = mode === "production";

const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: [
		"obsidian",
		"electron",
		"@codemirror/autocomplete",
		"@codemirror/collab",
		"@codemirror/commands",
		"@codemirror/language",
		"@codemirror/lint",
		"@codemirror/search",
		"@codemirror/state",
		"@codemirror/view",
		"@lezer/common",
		"@lezer/highlight",
		"@lezer/lr",
		...builtins,
	],
	format: "cjs",
	target: "es2020",
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	treeShaking: true,
	outfile: "main.js",
	minify: prod,
});

if (prod) {
	await context.rebuild();
	process.exit(0);
} else {
	await context.watch();
}
