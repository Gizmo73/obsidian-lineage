import assert from "node:assert/strict";
import { test } from "node:test";
import { createApi } from "../src/api";
import { VaultIndex } from "../src/vault-index";
import { fakeApp, TFile } from "./obsidian-mock";
import { DEFAULT_PROPS } from "./vault";

test("other plugins get marriages and children, oldest first, and hear of changes", () => {
	const notes: Record<string, Record<string, unknown>> = {
		"A.md": { spouse: ["[[C]]", "[[Gone]]"], married: ["?", 1410] },
		"B.md": { spouse: "[[A]]", married: 1400 },
		"C.md": {},
		"Young.md": { mother: "[[A]]", born: 1420 },
		"Old.md": { father: "[[A]]", born: 1402 },
		"Undated.md": { mother: "[[A]]" },
		"Ward.md": { "raised by": "[[A]]" },
	};
	const index = new VaultIndex(fakeApp(notes) as any, () => DEFAULT_PROPS);
	const api = createApi(index);
	assert.deepEqual(api.marriages("A.md"), [
		{ name: "B", path: "B.md", year: 1400 },
		{ name: "Gone", path: null, year: 1410 },
		{ name: "C", path: "C.md", year: null },
	]);
	assert.deepEqual(api.children("A.md").map((c) => `${c.name} ${c.year}`), ["Old 1402", "Young 1420", "Undated null"]);
	assert.deepEqual([api.marriages("Nobody.md"), api.children("Nobody.md")], [[], []]);

	let calls = 0;
	const stop = api.onChange(() => calls++);
	notes["Ward.md"] = { mother: "[[A]]", born: 1390 };
	index.onMetadataChanged(new TFile("Ward.md") as any, { frontmatter: notes["Ward.md"] } as any);
	assert.equal(calls, 1);
	assert.equal(api.children("A.md")[0].name, "Ward");
	stop();
	index.invalidate();
	assert.equal(calls, 1);
});
