// Pure helpers for the Insert family tree command, kept free of Obsidian runtime imports so they run in Node tests.

/** Notes sorted by name, with the note being edited first so its own tree is one keypress away. */
export function sortPeople<T extends { path: string; basename: string }>(files: T[], currentPath?: string): T[] {
	const list = [...files].sort((a, b) => a.basename.localeCompare(b.basename) || a.path.localeCompare(b.path));
	const i = list.findIndex((f) => f.path === currentPath);
	if (i > 0) list.unshift(...list.splice(i, 1));
	return list;
}

/** The lineage block. Without a link it shows the family of the note it's in, which also survives a rename. */
export function formatBlock(seedLinktext?: string): string {
	return ["```lineage", ...(seedLinktext ? [`seed: [[${seedLinktext}]]`] : []), "```"].join("\n");
}

/**
 * The part of the note to replace with the block, so its fences are on their
 * own lines. A selection is replaced, but the note's properties never are: from
 * there, the block goes below them.
 */
export function placeBlock(note: string, from: number, to: number, block: string): { from: number; to: number; text: string } {
	const properties = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(note)?.[0].length ?? 0;
	if (from < properties) from = to = properties;
	const before = from > 0 && note[from - 1] !== "\n" ? "\n" : "";
	const after = note.slice(to).startsWith("\n") ? "" : "\n";
	return { from, to, text: `${before}${block}${after}` };
}
