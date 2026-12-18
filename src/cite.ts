// Small helpers for papers and citekeys. No Obsidian imports, so they can be unit-tested.

export type CiteFormat = "latex" | "pandoc";

/** Property names that literature notes (e.g. from Zotero Integration) use for the citekey. */
const CITEKEY_FIELDS = ["citekey", "citeKey", "citationKey", "citation-key", "citation_key", "citationkey"];

/**
 * The citekey of a literature note: from its properties if there, otherwise its file name
 * (without a leading @, as some templates name notes "@segler2018planning").
 */
export function citekeyOf(frontmatter: Record<string, unknown> | undefined | null, basename: string): string {
	for (const f of CITEKEY_FIELDS) {
		const v = frontmatter?.[f];
		if (typeof v === "string" && v.trim()) return v.trim().replace(/^@/, "");
	}
	return basename.trim().replace(/^@/, "");
}

/** Does this note's properties say it is a paper (has a citekey field)? */
export function hasCitekeyField(frontmatter: Record<string, unknown> | undefined | null): boolean {
	return CITEKEY_FIELDS.some((f) => typeof frontmatter?.[f] === "string" && String(frontmatter?.[f]).trim() !== "");
}

/** Citekeys ready to paste: \cite{a, b} for LaTeX, [@a; @b] for Pandoc/Markdown. */
export function citeString(keys: string[], format: CiteFormat): string {
	const ks = [...new Set(keys)];
	if (format === "pandoc") return `[${ks.map((k) => "@" + k).join("; ")}]`;
	return `\\cite{${ks.join(", ")}}`;
}

/** A minimal LaTeX .aux file: one \citation line per key. Better BibTeX's AUX scanner reads this. */
export function auxContent(keys: string[]): string {
	return [...new Set(keys)].map((k) => `\\citation{${k}}`).join("\n") + "\n";
}

/**
 * The Zotero collection path for a project, in Better BibTeX's format:
 * "//Orbit/QDsynthesis" means the collection QDsynthesis inside Orbit, in your own library.
 */
export function collectionPath(parent: string, project: string): string {
	const clean = (s: string) => s.replace(/\//g, "-").trim();
	const parts = [...parent.split("/").map(clean).filter(Boolean), clean(project)];
	return "//" + parts.join("/");
}

/** "Segler, Preuss, Waller" or ["Segler", "Preuss"] -> "Segler et al." (short, for lists). */
export function shortAuthors(authors: unknown): string {
	const list = Array.isArray(authors)
		? authors.map(String)
		: typeof authors === "string"
			? authors.split(/;|,| and /).map((s) => s.trim())
			: [];
	const names = list.filter(Boolean).map((a) => a.replace(/^\[\[|\]\]$/g, ""));
	if (!names.length) return "";
	const last = (n: string) => n.split(" ").filter(Boolean).pop() ?? n;
	if (names.length === 1) return last(names[0]);
	if (names.length === 2) return `${last(names[0])} & ${last(names[1])}`;
	return `${last(names[0])} et al.`;
}
