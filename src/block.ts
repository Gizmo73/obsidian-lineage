import {
	debounce,
	HoverParent,
	HoverPopover,
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
	MarkdownSectionInformation,
	Notice,
	setIcon,
	TAbstractFile,
	TFile,
} from "obsidian";
import { writeBlockBody } from "./block-edit";
import { exportTree } from "./export";
import { buildTree, Generations } from "./graph";
import { wireLinks } from "./links";
import { Layout, layoutTree, Measure, METRICS } from "./layout";
import type LineagePlugin from "./main";
import { PanZoom, ViewState } from "./panzoom";
import { buildViewSvg } from "./svg";
import { parseBlockOptions, START_LIMITS, withGenerations } from "./options";
import { LineageWarning } from "./types";

const LARGE_TREE = 300;
/** Wait for clicks on the generation controls to settle before rewriting the note. */
const SAVE_DELAY = 800;

/**
 * Pan and zoom handed from a block that just rewrote its source to the block
 * Obsidian draws in its place, keyed by note path and new source.
 */
const carriedViews = new Map<string, ViewState>();
const carryKey = (path: string, source: string) => `${path}\u0000${source}`;

/** One rendered `lineage` code block. Owns its listeners and cleans up on unload. */
export class LineageBlock extends MarkdownRenderChild implements HoverParent {
	hoverPopover: HoverPopover | null = null;
	private note: TAbstractFile | null;
	private panzoom: PanZoom | null = null;
	private lastSeed: string | null = null;
	private refreshSoon = debounce(() => this.render(false), 300, true);
	/** What the controls were set to, drawn at once and saved shortly after. Null limits are the whole family. */
	private chosen: { limits: Generations | null } | null = null;
	private saveTimer: number | null = null;
	/** Where the block was at the last click, in case it cannot be asked once unloading. */
	private lastSection: MarkdownSectionInformation | null = null;
	private saveFailed = false;
	private carried: ViewState | null = null;
	/** The control to focus again after a redraw, so repeated key presses keep working. */
	private focusStep: string | null = null;

	constructor(
		private plugin: LineagePlugin,
		containerEl: HTMLElement,
		private source: string,
		private ctx: MarkdownPostProcessorContext,
	) {
		super(containerEl);
		this.note = plugin.app.vault.getAbstractFileByPath(ctx.sourcePath);
	}

	/** Where the note is now: Obsidian may keep the block when the note is renamed. */
	private get notePath(): string {
		return this.note?.path ?? this.ctx.sourcePath;
	}

	onload(): void {
		// Stop Live Preview from switching the block to source when it is clicked.
		for (const type of ["click", "mousedown", "pointerdown"] as const) {
			this.registerDomEvent(this.containerEl, type, (e) => e.stopPropagation());
		}
		const key = carryKey(this.notePath, this.source);
		this.carried = carriedViews.get(key) ?? null;
		carriedViews.delete(key);
		this.render(true);
		this.register(this.plugin.index.subscribe(() => this.refreshSoon()));
	}

	onunload(): void {
		this.refreshSoon.cancel();
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
			void this.save();
		}
		this.panzoom?.destroy();
		this.panzoom = null;
	}

	private render(fit: boolean): void {
		// Keep the user's pan and zoom across live updates of the same tree.
		const previous: ViewState | null = !fit && this.panzoom?.touched ? { ...this.panzoom.state } : null;
		this.panzoom?.destroy();
		this.panzoom = null;
		const el = this.containerEl;
		el.empty();
		el.addClass("lineage-container");

		try {
			this.renderTree(el, previous);
		} catch (e) {
			console.error("Lineage failed to render", e);
			el.empty();
			el.createDiv({ cls: "lineage-error", text: `Lineage could not draw this tree: ${e instanceof Error ? e.message : String(e)}` });
		}
	}

	private renderTree(el: HTMLElement, previous: ViewState | null): void {
		const { index } = this.plugin;
		const opts = parseBlockOptions(this.source);
		index.ensureBuilt();
		const seedFile = opts.seed ? index.resolve(opts.seed, this.notePath) : this.note instanceof TFile ? this.note : null;
		if (!seedFile) {
			el.createDiv({ cls: "lineage-error", text: `There's no note called "${opts.seed ?? this.notePath}". Was it renamed? Change the seed line in this block.` });
			return;
		}
		if (!opts.seed && !index.store.hasFamily(seedFile.path) && !index.store.issues(seedFile.path).length) {
			const { mother, father, spouse } = this.plugin.settings;
			el.createDiv({
				cls: "lineage-error",
				text: `This note has no family yet. Give it a ${mother}, ${father} or ${spouse} property that links to another note, or add a line such as "seed: [[Ann]]" to this block to show someone else's.`,
			});
			return;
		}

		const limits = this.chosen ? this.chosen.limits : opts.generations;
		const tree = buildTree(index.store, seedFile.path, limits);
		const layout = layoutTree(tree, makeMeasure());
		const warnings: LineageWarning[] = [
			...opts.problems.map((message) => ({ message })),
			...tree.warnings,
			...layout.warnings,
		];

		const viewport = el.createDiv({ cls: "lineage-viewport" });
		viewport.style.height = `${opts.height}px`;
		const { svg, stage } = buildViewSvg(document, layout, tree.seed);
		viewport.appendChild(svg);
		wireLinks(this.plugin.app, svg, this, () => this.notePath);

		const panzoom = new PanZoom(viewport, stage, layout);
		this.panzoom = panzoom;
		// Controls first, so fitting can leave room for them.
		this.buildToolbar(viewport, layout, seedFile.basename);
		this.buildLimits(viewport, limits);
		if (previous && this.lastSeed === seedFile.path) panzoom.restore(previous);
		else if (this.carried) panzoom.restore(this.carried);
		else panzoom.fit();
		this.carried = null;
		this.lastSeed = seedFile.path;

		if (tree.persons.size > LARGE_TREE) {
			el.createDiv({
				cls: "lineage-notice",
				text: `This tree has ${tree.persons.size} people. Fewer generations will be quicker to draw and easier to read.`,
			});
		}
		if (warnings.length) this.buildWarnings(el, warnings);
	}

	private buildToolbar(viewport: HTMLElement, layout: Layout, seedName: string) {
		const bar = viewport.createDiv({ cls: "lineage-toolbar" });
		const button = (icon: string, label: string, onClick: () => void) => {
			const b = bar.createEl("button", { cls: "lineage-button clickable-icon", attr: { "aria-label": label } });
			setIcon(b, icon);
			b.addEventListener("click", (e) => {
				e.preventDefault();
				onClick();
			});
		};
		const { app } = this.plugin;
		button("maximize", "Fit to view", () => this.panzoom?.fit());
		button("file-down", "Export PDF", () =>
			exportTree(app, this.plugin.settings, layout, seedName, this.notePath, "pdf"),
		);
		button("file-image", "Export SVG", () =>
			exportTree(app, this.plugin.settings, layout, seedName, this.notePath, "svg"),
		);
	}

	/** In the top-left corner: the whole family, or how many generations up and down. */
	private buildLimits(viewport: HTMLElement, limits: Generations | null) {
		const box = viewport.createDiv({ cls: "lineage-limits" });
		const whole = box.createEl("button", {
			cls: "lineage-button lineage-whole clickable-icon",
			attr: { "aria-label": limits ? "Show the whole family" : "Showing the whole family. Click to choose how many generations.", "data-step": "whole" },
		});
		setIcon(whole.createSpan({ cls: "lineage-spin-icon" }), "users");
		whole.createSpan({ text: "Whole family" });
		whole.toggleClass("is-active", !limits);
		whole.setAttr("aria-pressed", String(!limits));
		whole.addEventListener("click", (e) => {
			e.preventDefault();
			this.choose(limits ? null : START_LIMITS, "whole", true);
		});
		if (limits) this.buildSteppers(box, limits);

		if (this.focusStep) {
			const buttons = Array.from(box.querySelectorAll<HTMLButtonElement>("button"));
			const target = buttons.find((b) => b.dataset.step === this.focusStep);
			// At 0 the minus button is disabled, so move to its plus button.
			const usable = target && !target.disabled ? target : target?.parentElement?.querySelector<HTMLButtonElement>("button:not([disabled])");
			usable?.focus({ preventScroll: true });
			this.focusStep = null;
		}
	}

	private buildSteppers(box: HTMLElement, shown: Generations) {
		const spin = (key: keyof Generations, icon: string, label: string) => {
			const group = box.createDiv({ cls: "lineage-spin", attr: { role: "group", "aria-label": label } });
			setIcon(group.createSpan({ cls: "lineage-spin-icon" }), icon);
			const step = (delta: number) => {
				const id = `${key}${delta}`;
				const b = group.createEl("button", {
					cls: "lineage-button clickable-icon",
					attr: { "aria-label": `${delta < 0 ? "Fewer" : "More"} ${label.toLowerCase()}`, "data-step": id },
				});
				setIcon(b, delta < 0 ? "minus" : "plus");
				b.disabled = shown[key] + delta < 0;
				b.addEventListener("click", (e) => {
					e.preventDefault();
					this.choose({ ...shown, [key]: Math.max(0, shown[key] + delta) }, id, false);
				});
			};
			step(-1);
			group.createSpan({ cls: "lineage-spin-value", text: String(shown[key]) });
			step(1);
		};
		spin("ancestors", "arrow-up", "Generations up");
		spin("descendants", "arrow-down", "Generations down");
	}

	private choose(limits: Generations | null, stepId: string, fit: boolean) {
		this.chosen = { limits };
		this.lastSection = this.ctx.getSectionInfo(this.containerEl) ?? this.lastSection;
		this.focusStep = stepId;
		this.render(fit);
		if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.save();
		}, SAVE_DELAY);
	}

	/** Write the choice into the note. */
	private async save(): Promise<void> {
		if (!this.chosen) return;
		const newSource = withGenerations(this.source, this.chosen.limits);
		if (newSource === this.source) return;
		const { app } = this.plugin;
		const info = this.ctx.getSectionInfo(this.containerEl) ?? this.lastSection;
		const file = this.note;
		const key = carryKey(this.notePath, newSource);
		// Saving redraws the block, so pass the pan and zoom on to its replacement.
		if (this.panzoom?.touched) carriedViews.set(key, { ...this.panzoom.state });
		let ok = false;
		try {
			if (info && file instanceof TFile) ok = await writeBlockBody(app, file, info.lineStart, info.lineEnd, this.source, newSource);
		} catch (e) {
			console.error("Lineage could not save generation limits", e);
		}
		if (ok) {
			this.source = newSource;
			this.lastSection = null;
			return;
		}
		carriedViews.delete(key);
		if (!this.saveFailed) {
			this.saveFailed = true;
			new Notice("Lineage couldn't save your choice into the note, because the block has moved or changed. Edit the block to keep it.");
		}
	}

	private buildWarnings(el: HTMLElement, warnings: LineageWarning[]) {
		const details = el.createEl("details", { cls: "lineage-warnings" });
		details.createEl("summary", { text: warnings.length === 1 ? "1 warning" : `${warnings.length} warnings` });
		const list = details.createEl("ul");
		wireLinks(this.plugin.app, list, this, () => this.notePath);
		for (const w of warnings) {
			const li = list.createEl("li");
			if (w.path) {
				li.createEl("a", { cls: "internal-link", text: w.name ?? w.path, href: w.path, attr: { "data-path": w.path } });
				li.appendText(": ");
			}
			li.appendText(w.message);
		}
	}
}

/** Text widths from a canvas, using the theme's actual text font. */
function makeMeasure(): Measure {
	const probe = document.body.createDiv({ attr: { style: "position:absolute;visibility:hidden;font-family:var(--font-text);" } });
	const family = getComputedStyle(probe).fontFamily || "sans-serif";
	probe.remove();
	const ctx = document.createElement("canvas").getContext("2d");
	const cache = new Map<string, number>();
	return (text, kind) => {
		const key = `${kind}\u0000${text}`;
		let w = cache.get(key);
		if (w === undefined) {
			const size = kind === "name" ? METRICS.nameSize : METRICS.yearsSize;
			if (ctx) {
				// Measure bold so the highlighted seed name never overflows its slot.
				ctx.font = `${kind === "name" ? "600 " : ""}${size}px ${family}`;
				w = ctx.measureText(text).width;
			} else {
				w = text.length * size * 0.6;
			}
			cache.set(key, w);
		}
		return w;
	};
}
