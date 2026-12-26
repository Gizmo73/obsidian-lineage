import { App, debounce, PluginSettingTab, Setting } from "obsidian";
import type LineagePlugin from "./main";
import { PdfPageSize } from "./pdf";
import { PropertyNames } from "./store";

export interface LineageSettings extends PropertyNames {
	pdfPageSize: PdfPageSize;
}

export const DEFAULT_SETTINGS: LineageSettings = {
	mother: "Mother",
	father: "Father",
	spouse: "Spouse",
	married: "Married",
	raisedBy: "Raised by",
	born: "Born",
	died: "Died",
	pdfPageSize: "fit",
};

const PROPERTIES: [keyof PropertyNames, string][] = [
	["mother", "A link to the mother's note."],
	["father", "A link to the father's note."],
	["spouse", "A link, or a list of links for remarriage."],
	["married", "Year of marriage. For several spouses, a list of years in the same order; use ? for an unknown year."],
	["raisedBy", "A link, or a list of links, to adoptive, foster or on-paper parents. Drawn as a dotted line."],
	["born", "Year of birth, as a whole number."],
	["died", "Year of death, as a whole number."],
];

export class LineageSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: LineagePlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl, plugin } = this;
		const { settings } = plugin;
		containerEl.empty();

		new Setting(containerEl)
			.setName("PDF page size")
			.setDesc("Fit to tree makes one page the size of the tree. A4 and A3 scale the tree to fit one landscape page.")
			.addDropdown((d) =>
				d
					.addOptions({ fit: "Fit to tree", a4: "A4 landscape", a3: "A3 landscape" })
					.setValue(settings.pdfPageSize)
					.onChange(async (v) => {
						settings.pdfPageSize = v as PdfPageSize;
						await plugin.saveSettings(false);
					}),
			);

		const names = containerEl.createEl("details", { cls: "lineage-property-names" });
		names.createEl("summary", { text: "Property names" });
		names.createEl("p", {
			cls: "setting-item-description",
			text: "Only needed if your notes use other names. Capitals don't matter.",
		});
		// Not on every key: each change reads the whole vault again.
		const save = debounce(() => plugin.saveSettings(true), 500, true);
		for (const [key, desc] of PROPERTIES) {
			new Setting(names)
				.setName(DEFAULT_SETTINGS[key])
				.setDesc(desc)
				.addText((t) =>
					t
						.setPlaceholder(DEFAULT_SETTINGS[key])
						.setValue(settings[key] === DEFAULT_SETTINGS[key] ? "" : settings[key])
						.onChange((v) => {
							settings[key] = v.trim() || DEFAULT_SETTINGS[key];
							save();
						}),
				);
		}
	}
}
