import { Plugin } from "obsidian";
import { createApi, LineageApi } from "./api";
import { LineageBlock } from "./block";
import { insertFamilyTree } from "./insert-command";
import { HOVER_SOURCE } from "./links";
import { DEFAULT_SETTINGS, LineageSettings, LineageSettingTab } from "./settings";
import { VaultIndex } from "./vault-index";

export default class LineagePlugin extends Plugin {
	settings: LineageSettings = { ...DEFAULT_SETTINGS };
	index!: VaultIndex;
	/** For other plugins. */
	api!: LineageApi;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.index = new VaultIndex(this.app, () => this.settings);
		this.api = createApi(this.index);

		this.registerEvent(this.app.metadataCache.on("changed", (file, _data, cache) => this.index.onMetadataChanged(file, cache)));
		this.registerEvent(this.app.metadataCache.on("resolved", () => this.index.onResolved()));
		this.registerEvent(this.app.vault.on("rename", () => this.index.invalidate()));
		this.registerEvent(this.app.vault.on("delete", () => this.index.invalidate()));

		this.registerHoverLinkSource(HOVER_SOURCE, { display: "Lineage family trees", defaultMod: false });
		this.registerMarkdownCodeBlockProcessor("lineage", (source, el, ctx) => {
			ctx.addChild(new LineageBlock(this, el, source, ctx));
		});
		this.addCommand({
			id: "insert-family-tree",
			name: "Insert family tree",
			editorCallback: (editor, ctx) => insertFamilyTree(this, editor, ctx.file?.path ?? ""),
		});
		this.addSettingTab(new LineageSettingTab(this.app, this));
	}

	async loadSettings(): Promise<void> {
		// Only the settings there still are.
		const saved = ((await this.loadData()) ?? {}) as Partial<LineageSettings>;
		const known = Object.keys(DEFAULT_SETTINGS).filter((key) => key in saved);
		this.settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(known.map((key) => [key, saved[key as keyof LineageSettings]])) };
	}

	/** Pass true when property names changed, so the index is rebuilt. */
	async saveSettings(reindex: boolean): Promise<void> {
		await this.saveData(this.settings);
		if (reindex) this.index.invalidate();
	}
}
