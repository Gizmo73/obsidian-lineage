import { marriagesOf } from "./marriages";
import { PersonId } from "./types";
import type { VaultIndex } from "./vault-index";

/** Someone in a family. `path` is null when their note doesn't exist yet. */
export interface Relative {
	name: string;
	path: string | null;
	/** The year of the marriage, or of the child's birth. */
	year: number | null;
}

/**
 * For other plugins, as `app.plugins.plugins["lineage-family-tree"].api`. People are given by their note's path.
 * Everything else in this plugin may change without notice.
 */
export interface LineageApi {
	/** Oldest marriage first, from either person's note. */
	marriages(path: string): Relative[];
	/** Everyone whose mother or father is this person, oldest first. */
	children(path: string): Relative[];
	/** Calls back when any family changes. Returns a function that stops it. */
	onChange(listener: () => void): () => void;
}

export function createApi(index: VaultIndex): LineageApi {
	const read = <T>(get: () => T): T => {
		index.ensureBuilt();
		return get();
	};
	const child = (id: PersonId): Relative => {
		const { name, path, born } = index.store.info(id);
		return { name, path, year: born };
	};
	return {
		marriages: (path) => read(() => marriagesOf(index.store, path).map(({ name, path: note, year }) => ({ name, path: note, year }))),
		children: (path) => read(() => index.store.children(path).map(child).sort(byYear)),
		onChange: (listener) => index.subscribe(listener),
	};
}

/** Oldest first, unknown years last, then by name. */
function byYear(a: Relative, b: Relative): number {
	return (a.year ?? Infinity) === (b.year ?? Infinity) ? a.name.localeCompare(b.name) : (a.year ?? Infinity) - (b.year ?? Infinity);
}
