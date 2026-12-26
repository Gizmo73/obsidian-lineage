import { App, Editor, FuzzyMatch, FuzzySuggestModal, Notice, renderResults, TFile } from "obsidian";
import { formatBlock, placeBlock, sortPeople } from "./insert";
import type LineagePlugin from "./main";

/** Pick a person and insert their family tree at the cursor. */
export function insertFamilyTree(plugin: LineagePlugin, editor: Editor, sourcePath: string): void {
	const { app, index, settings } = plugin;
	index.ensureBuilt();
	const people = sortPeople(
		app.vault.getMarkdownFiles().filter((f) => index.store.hasFamily(f.path)),
		sourcePath,
	);
	if (!people.length) {
		const [mother, father, spouse] = [settings.mother, settings.father, settings.spouse].map((p) => p.toLowerCase());
		new Notice(`There are no families yet. Give a person's note a ${mother}, ${father} or ${spouse} property that links to another note, such as "[[Ann]]".`, 10000);
		return;
	}
	new PersonModal(app, people, (person) => {
		const link = person.path === sourcePath ? undefined : app.metadataCache.fileToLinktext(person, sourcePath, true);
		const at = (which: "from" | "to") => editor.posToOffset(editor.getCursor(which));
		const { from, to, text } = placeBlock(editor.getValue(), at("from"), at("to"), formatBlock(link));
		editor.replaceRange(text, editor.offsetToPos(from), editor.offsetToPos(to));
		editor.setCursor(editor.offsetToPos(from + text.length));
		editor.focus();
	}).open();
}

/** Lists people with a parent, child, spouse or someone who raised them. */
class PersonModal extends FuzzySuggestModal<TFile> {
	private duplicates = new Set<string>();

	constructor(
		app: App,
		private people: TFile[],
		private onPick: (file: TFile) => void,
	) {
		super(app);
		this.setPlaceholder("Whose family?");
		this.emptyStateText = "Nobody by that name has any family yet.";
		const seen = new Set<string>();
		for (const f of people) {
			const key = f.basename.toLowerCase();
			if (seen.has(key)) this.duplicates.add(key);
			seen.add(key);
		}
	}

	getItems(): TFile[] {
		return this.people;
	}

	getItemText(file: TFile): string {
		return file.basename;
	}

	renderSuggestion(item: FuzzyMatch<TFile>, el: HTMLElement): void {
		renderResults(el.createDiv(), item.item.basename, item.match);
		// Only show the folder when two notes share a name.
		if (this.duplicates.has(item.item.basename.toLowerCase()) && item.item.parent && !item.item.parent.isRoot()) {
			el.createDiv({ cls: "lineage-suggest-note", text: item.item.parent.path });
		}
	}

	onChooseItem(file: TFile): void {
		this.onPick(file);
	}
}
