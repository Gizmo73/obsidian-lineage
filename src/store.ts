import { GraphSource, LineageWarning, missingId, PersonId, PersonInfo } from "./types";

export interface PropertyNames {
	mother: string;
	father: string;
	spouse: string;
	/** Year of marriage, or a list of years in the same order as the spouse links. */
	married: string;
	/** People who raised this person in place of, or as well as, their parents. */
	raisedBy: string;
	born: string;
	died: string;
}

export interface PersonRecord {
	path: string;
	name: string;
	mother: PersonId | null;
	father: PersonId | null;
	spouses: PersonId[];
	/** Known marriage years from this note, as [spouse, year]. */
	marriedYears: [PersonId, number][];
	/** Adoptive, foster or "on paper" parents. */
	raisedBy: PersonId[];
	born: number | null;
	died: number | null;
	issues: LineageWarning[];
	/** Display names for the missing notes this record links to. */
	missingNames: [PersonId, string][];
}

/** Resolves link text to a note; null when no such note exists. */
export type Resolver = (linkpath: string, sourcePath: string) => { path: string } | null;

/** Case-insensitive frontmatter lookup. */
export function getProp(fm: Record<string, unknown> | undefined, key: string): unknown {
	if (!fm) return undefined;
	if (key in fm) return fm[key];
	const lower = key.toLowerCase();
	for (const k of Object.keys(fm)) if (k.toLowerCase() === lower) return fm[k];
	return undefined;
}

/** One person named in a frontmatter value: the target of a wikilink, or just text. */
type Entry = { link: string } | { text: string };

/** What people write for "nobody" or "not known", which is no mistake. */
const NOBODY = /^([^\p{L}\p{N}]*|unknown|none|n\/?a|nobody|tb[ac])$/iu;

/**
 * The people in a frontmatter value, in order. Also accepts the common unquoted
 * mistake `Mother: [[X]]`, which YAML reads as a nested list ["X"].
 */
export function readEntries(value: unknown): Entry[] {
	const out: Entry[] = [];
	const target = (link: string) => link.split("|")[0].split("#")[0].trim();
	const visit = (v: unknown) => {
		if (typeof v === "string" || typeof v === "number") {
			const text = String(v).trim();
			const links = Array.from(text.matchAll(/\[\[([^\]]+?)\]\]/g), (m) => target(m[1])).filter(Boolean);
			if (links.length) out.push(...links.map((link) => ({ link })));
			else if (text) out.push({ text });
		} else if (Array.isArray(v)) {
			// [[X]] unquoted parses as [["X"]]: an array whose only item is an array of one string.
			if (v.length === 1 && Array.isArray(v[0]) && v[0].length === 1 && typeof v[0][0] === "string") {
				const link = target(v[0][0]);
				if (link) out.push({ link });
			} else {
				v.forEach(visit);
			}
		}
	};
	visit(value);
	return out;
}

/** Returns the year, null when absent, or "bad" when present but not an integer. */
export function parseYear(value: unknown): number | null | "bad" {
	if (value === undefined || value === null || value === "") return null;
	if (typeof value === "number") return Number.isInteger(value) ? value : "bad";
	if (typeof value === "string" && /^\s*-?\d+\s*$/.test(value)) return parseInt(value, 10);
	return "bad";
}

export function basename(path: string): string {
	const file = path.split("/").pop() ?? path;
	return file.replace(/\.md$/i, "");
}

export function parseRecord(
	path: string,
	fm: Record<string, unknown> | undefined,
	props: PropertyNames,
	resolve: Resolver,
): PersonRecord {
	const name = basename(path);
	const issues: LineageWarning[] = [];
	const missingNames: [PersonId, string][] = [];
	const warn = (message: string) => issues.push({ message, path, name });

	const toId = (text: string, role: string): PersonId | null => {
		const target = resolve(text, path);
		if (!target) {
			const id = missingId(text);
			missingNames.push([id, basename(text)]);
			return id;
		}
		if (target.path === path) {
			warn(`${name} lists themselves as ${role}. Ignored.`);
			return null;
		}
		return target.path;
	};

	/** Links are how people are found, so say when there's a name without one. */
	const plain = (key: string, text: string) => {
		if (!NOBODY.test(text)) warn(`${key} is "${text}", which isn't a link, so they aren't in the tree. Write it as "[[${text}]]".`);
	};

	const links = (key: string): string[] =>
		readEntries(getProp(fm, key)).flatMap((entry) => {
			if ("link" in entry) return [entry.link];
			plain(key, entry.text);
			return [];
		});

	const single = (key: string, role: string): PersonId | null => {
		const texts = links(key);
		if (texts.length > 1) warn(`${name} has more than one ${role} link. Only the first is used.`);
		return texts.length ? toId(texts[0], role) : null;
	};

	const mother = single(props.mother, "mother");
	const father = single(props.father, "father");
	if (father && father === mother) warn(`${name} has the same person as ${props.mother} and ${props.father}. Only ${props.mother} is used.`);

	// Marriage years pair with spouse links by position: the first year goes
	// with the first spouse, and so on. A blank or "?" entry is an unknown year.
	// An empty property (as a note template leaves it) means no years at all.
	const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());
	const rawMarried = getProp(fm, props.married);
	const marriedList: unknown[] = Array.isArray(rawMarried) ? rawMarried : blank(rawMarried) ? [] : [rawMarried];
	// Blank entries at the end of a list stand for no spouse at all, so they don't count.
	while (marriedList.length && blank(marriedList[marriedList.length - 1])) marriedList.pop();
	const marriedAt: (number | null)[] = marriedList.map((v) => {
		if (typeof v === "string" && v.trim() === "?") return null;
		const y = parseYear(v);
		if (y === "bad") {
			warn(`${props.married} value "${String(v)}" is not a whole year. Treated as unknown.`);
			return null;
		}
		return y;
	});

	// A spouse without a link still takes their year, so the others keep theirs.
	const spouseEntries = readEntries(getProp(fm, props.spouse));
	if (marriedAt.length > spouseEntries.length) {
		const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
		warn(
			`${name} has ${n(marriedAt.length, `${props.married} year`)} but ${n(spouseEntries.length, "spouse")}. ` +
				`Years are matched to spouses in order, so the extra ones are ignored.`,
		);
	}
	const spouses: PersonId[] = [];
	const marriedYears: [PersonId, number][] = [];
	spouseEntries.forEach((entry, i) => {
		if ("text" in entry) return plain(props.spouse, entry.text);
		const id = toId(entry.link, "spouse");
		if (!id || spouses.includes(id)) return;
		spouses.push(id);
		const y = marriedAt[i];
		if (y !== null && y !== undefined) marriedYears.push([id, y]);
	});

	const raisedBy: PersonId[] = [];
	for (const t of links(props.raisedBy)) {
		const id = toId(t, "raised by");
		if (!id || raisedBy.includes(id)) continue;
		if (id === mother || id === father) {
			warn(`${name} lists ${basename(t)} as both a parent and ${props.raisedBy}. The ${props.raisedBy} link is ignored.`);
			continue;
		}
		raisedBy.push(id);
	}

	const year = (key: string): number | null => {
		const raw = getProp(fm, key);
		const y = parseYear(raw);
		if (y === "bad") {
			warn(`${key} value "${String(raw)}" is not a whole year. Treated as unknown.`);
			return null;
		}
		return y;
	};

	return {
		path,
		name,
		mother,
		father: father === mother ? null : father,
		spouses,
		marriedYears,
		raisedBy,
		born: year(props.born),
		died: year(props.died),
		issues,
		missingNames,
	};
}

/** Relationship data comparable across updates, to skip redraws for unrelated edits. */
export function recordSignature(r: PersonRecord): string {
	return JSON.stringify([
		r.mother,
		r.father,
		r.spouses,
		r.marriedYears,
		r.raisedBy,
		r.born,
		r.died,
		r.issues.map((i) => i.message),
	]);
}

/** In-memory index with reverse lookups for children and spouses. */
export class RelationshipStore implements GraphSource {
	private records = new Map<string, PersonRecord>();
	private childrenRev = new Map<PersonId, Set<string>>();
	private spouseRev = new Map<PersonId, Set<string>>();
	private raisedRev = new Map<PersonId, Set<string>>();
	private missingNames = new Map<PersonId, string>();

	clear(): void {
		this.records.clear();
		this.childrenRev.clear();
		this.spouseRev.clear();
		this.raisedRev.clear();
		this.missingNames.clear();
	}

	get(path: string): PersonRecord | undefined {
		return this.records.get(path);
	}

	set(record: PersonRecord): void {
		this.remove(record.path);
		this.records.set(record.path, record);
		for (const p of [record.mother, record.father]) if (p) addTo(this.childrenRev, p, record.path);
		for (const s of record.spouses) addTo(this.spouseRev, s, record.path);
		for (const r of record.raisedBy) addTo(this.raisedRev, r, record.path);
		for (const [id, name] of record.missingNames) this.missingNames.set(id, name);
	}

	remove(path: string): void {
		const old = this.records.get(path);
		if (!old) return;
		this.records.delete(path);
		for (const p of [old.mother, old.father]) if (p) this.childrenRev.get(p)?.delete(path);
		for (const s of old.spouses) this.spouseRev.get(s)?.delete(path);
		for (const r of old.raisedBy) this.raisedRev.get(r)?.delete(path);
	}

	info(id: PersonId): PersonInfo {
		const r = this.records.get(id);
		if (r) return { id, name: r.name, path: r.path, born: r.born, died: r.died };
		if (id.startsWith("missing:")) {
			return { id, name: this.missingNames.get(id) ?? id.slice(8), path: null, born: null, died: null };
		}
		return { id, name: basename(id), path: id, born: null, died: null };
	}

	parents(id: PersonId): PersonId[] {
		const r = this.records.get(id);
		if (!r) return [];
		return [r.mother, r.father].filter((p): p is PersonId => !!p);
	}

	children(id: PersonId): PersonId[] {
		return Array.from(this.childrenRev.get(id) ?? []);
	}

	raisedBy(id: PersonId): PersonId[] {
		return this.records.get(id)?.raisedBy ?? [];
	}

	raisedChildren(id: PersonId): PersonId[] {
		return Array.from(this.raisedRev.get(id) ?? []);
	}

	spouses(id: PersonId): PersonId[] {
		const out = new Set(this.records.get(id)?.spouses ?? []);
		for (const s of this.spouseRev.get(id) ?? []) if (s !== id) out.add(s);
		return Array.from(out);
	}

	/** Whether anyone is recorded as this person's parent, child or spouse, or raised by or raising them. */
	hasFamily(id: PersonId): boolean {
		return [this.parents(id), this.raisedBy(id), this.spouses(id), this.children(id), this.raisedChildren(id)].some((list) => list.length > 0);
	}

	issues(id: PersonId): LineageWarning[] {
		return this.records.get(id)?.issues ?? [];
	}

	marriedYear(id: PersonId, spouse: PersonId): number | null {
		const hit = this.records.get(id)?.marriedYears.find(([s]) => s === spouse);
		return hit ? hit[1] : null;
	}
}

function addTo(map: Map<PersonId, Set<string>>, key: PersonId, value: string) {
	let s = map.get(key);
	if (!s) map.set(key, (s = new Set()));
	s.add(value);
}
