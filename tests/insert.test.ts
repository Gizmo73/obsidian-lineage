import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBlock, placeBlock, sortPeople } from "../src/insert";
import { parseBlockOptions } from "../src/options";

const file = (path: string) => ({ path, basename: (path.split("/").pop() ?? "").replace(/\.md$/, "") });

test("people are listed by name, with the current note first", () => {
	const files = ["People/Wren.md", "People/Hale/Aldric.md", "People/Maren.md"].map(file);
	const names = (list: { basename: string }[]) => list.map((f) => f.basename);
	assert.deepEqual(names(sortPeople(files)), ["Aldric", "Maren", "Wren"]);
	assert.deepEqual(names(sortPeople(files, "People/Wren.md")), ["Wren", "Aldric", "Maren"]);
	assert.deepEqual(names(sortPeople(files, "Places/Ashgrove.md")), ["Aldric", "Maren", "Wren"]);
});

test("the inserted block shows the whole family, and only names someone else", () => {
	assert.equal(formatBlock(), "```lineage\n```");
	const block = formatBlock("People/Aelira Thornvale");
	assert.equal(block, "```lineage\nseed: [[People/Aelira Thornvale]]\n```");
	const opts = parseBlockOptions(block.split("\n").slice(1, -1).join("\n"));
	assert.deepEqual(opts, { seed: "People/Aelira Thornvale", height: 500, generations: null, problems: [] });
});

test("the block gets its own lines, below the properties", () => {
	const put = (note: string, from: number, to = from) => {
		const at = placeBlock(note, from, to, "B");
		return note.slice(0, at.from) + at.text + note.slice(at.to);
	};
	assert.equal(put("", 0), "B\n");
	assert.equal(put("Some text", 9), "Some text\nB\n");
	assert.equal(put("Some text", 5), "Some \nB\ntext");
	assert.equal(put("a\n\nb", 2), "a\nB\nb");
	assert.equal(put("a xx b", 2, 4), "a \nB\n b", "a selection is replaced");
	const note = "---\nborn: 1400\n---\nText";
	assert.equal(put(note, 0), "---\nborn: 1400\n---\nB\nText");
	assert.equal(put(note, 6, 22), "---\nborn: 1400\n---\nB\nText", "nothing is replaced from the properties");
	assert.equal(put("---\nborn: 1400\n---", 5), "---\nborn: 1400\n---\nB\n");
});
