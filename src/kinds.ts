/**
 * Project kinds: your own labels such as "main", "tool", "side" or "teaching".
 * The order of the list in the settings is the order of the board: projects of the first kind
 * come first. A project picks its kind with `kind:` in its frontmatter.
 * (No Obsidian imports here, so this file can be unit-tested.)
 */

/** "main, tool, side" -> ["main", "tool", "side"]: trimmed, lower case, no empties or doubles. */
export function parseKinds(list: string): string[] {
	const out: string[] = [];
	for (const k of list.split(",")) {
		const v = normalizeKind(k);
		if (v && !out.includes(v)) out.push(v);
	}
	return out;
}

/** A frontmatter value as a kind: "  Teaching " -> "teaching"; anything empty or not text -> undefined. */
export function normalizeKind(value: unknown): string | undefined {
	if (typeof value !== "string" && typeof value !== "number") return undefined;
	const v = String(value).trim().toLowerCase().replace(/\s+/g, " ");
	return v || undefined;
}

/** How a kind is shown: first letter upper case ("teaching" -> "Teaching"). */
export function kindLabel(kind: string): string {
	return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** Add a kind to the end of the list in the settings, unless it is already there. */
export function addKind(list: string, kind: string): string {
	const kinds = parseKinds(list);
	const k = normalizeKind(kind);
	if (!k || kinds.includes(k)) return kinds.join(", ");
	return [...kinds, k].join(", ");
}

/**
 * Where a kind sorts on the board: kinds from the list in their order, then kinds that are
 * not in the list (alphabetically, after all listed ones), then projects without a kind.
 */
export function compareKinds(order: string[], a: string | undefined, b: string | undefined): number {
	const rank = (k: string | undefined) => (k === undefined ? order.length + 1 : order.includes(k) ? order.indexOf(k) : order.length);
	const ra = rank(a);
	const rb = rank(b);
	if (ra !== rb) return ra - rb;
	if (ra === order.length && a !== b) return (a ?? "").localeCompare(b ?? "");
	return 0;
}

/** The kinds to offer in the project panel: the list from the settings, plus the project's own if it is not listed. */
export function kindChoices(order: string[], current: string | undefined): string[] {
	return current && !order.includes(current) ? [...order, current] : order;
}

/** Section titles for the default kinds; other kinds show as written ("hobby" -> "Hobby"). */
const SECTION_TITLES: Record<string, string> = { main: "Main work", teaching: "Teaching", tool: "Tools", side: "Side projects" };

/** The title of a board section or filter button for a kind; no kind -> "Other". */
export function sectionTitle(kind: string | undefined): string {
	if (!kind) return "Other";
	return SECTION_TITLES[kind] ?? kindLabel(kind);
}

/**
 * The kinds that have projects, in board order: listed kinds first (in the order of the
 * settings), then other kinds alphabetically, then "no kind" (undefined) last.
 */
export function kindsInUse(order: string[], kinds: (string | undefined)[]): (string | undefined)[] {
	const uniq = [...new Set(kinds)];
	return uniq.sort((a, b) => compareKinds(order, a, b));
}
