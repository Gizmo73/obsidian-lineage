# Lineage Family Tree

Data-driven family trees for Obsidian. Put a `lineage` code block in any note and it draws a family tree built entirely from `Mother`, `Father` and `Spouse` frontmatter on your person notes. Nothing is positioned by hand: add a note with a `Mother` property and every open tree that includes her updates itself.

- Children and siblings are derived automatically.
- Spouses are shown as people in the tree, joined by a solid marriage line. Remarriages get one line per union.
- Parents who share a child but are not listed as each other's `Spouse` are joined by a dashed line instead, the usual convention for an unmarried couple.
- Whoever raised someone (an adoptive, foster or on-paper parent) can be linked with `Raised by` and is drawn with a dotted line, alongside the real parents' solid one. One tree can show both the truth and the story everyone believes.
- Pan and zoom inside the note, on desktop and on iOS/Android.
- Export a clean black-on-white PDF or SVG straight into your vault (works on mobile).

## Install with BRAT

1. Install **Obsidian42 - BRAT** from Community plugins.
2. Run **BRAT: Add a beta plugin for testing** and enter `gizmo73/obsidian-lineage`.
3. Enable **Lineage Family Tree** in Community plugins.

## Person notes

```yaml
---
Mother: "[[Aelira Thornvale]]"
Father: "[[Corvin Thornvale]]"
Spouse:
  - "[[Mirela Ashgrove]]"
  - "[[Isolde Fenwick]]"
Married:
  - 1407
  - 1418
Born: 1385
Died: 1442
---
```

| Property | Value |
|---|---|
| `Mother`, `Father` | One wikilink each. Optional. |
| `Spouse` | A wikilink or a list of them. A marriage declared on one side only still counts. Co-parents without one are drawn with a dashed line. |
| `Married` | Optional. The year of marriage, shown as "m. 1407" above the marriage line. With several spouses, give a list in the same order as `Spouse`; use `?` for a year you don't know. Either spouse's note can hold it. A missing year just means the date is unknown, not that there was no marriage. |
| `Raised by` | Optional. A wikilink or a list of them: whoever raised this person in place of, or as well as, their `Mother` and `Father`. They are drawn a generation above with a dotted line. Someone with no parents in the tree sits under whoever raised them. |
| `Born`, `Died` | A whole year. Anything else is treated as unknown and flagged. |

Capitals in property names don't matter, and other names can be set under **Property names** in settings. Only frontmatter is read; Dataview inline fields are not.

## Add a tree

Run **Insert family tree** and pick a person. The list has everyone with a parent, child, spouse or someone who raised them, starting with the note you're in. Or write the block yourself. An empty one shows the family of the note it's in:

````markdown
```lineage
```
````

| Option | Default | Meaning |
|---|---|---|
| `seed` | this note | Whose family to show, such as `seed: [[Aelira Thornvale]]`. By name, path or alias. |
| `ancestors` | no limit | Generations up. |
| `descendants` | no limit | Generations down. |
| `height` | 500 | Height of the view in pixels. |

You get the **whole family**: everyone connected through parents, children, spouses or whoever raised them, including in-laws' families.

To show less, set `ancestors` and `descendants`, or use the controls in the tree. The tree goes up that many generations, then takes everyone descended from those ancestors, down to `descendants` generations below the seed. So `ancestors: 1` brings in siblings (and their children, if `descendants` allows), and `ancestors: 2` adds aunts, uncles and first cousins. Everyone's spouses are drawn, but not the spouses' own families. Whoever raised someone counts as a parent. If you give only one of the two, the other is 2.

If a child is in the tree with one of their parents, their other parent and whoever raised them are drawn too, even beyond the limits.

### Controls

| | Desktop | Mobile |
|---|---|---|
| Pan | Drag | One-finger drag |
| Zoom | Ctrl/Cmd + wheel, or trackpad pinch | Pinch |
| Open a person | Click a name (middle-click or Ctrl/Cmd-click for a new tab); hover for a preview | Tap a name |

The top-right corner has **Fit**, **Export PDF** and **Export SVG**. Plain mouse-wheel scrolling still scrolls the note.

The top-left corner has **Whole family**. Click it to choose generations up (↑) and down (↓) with − and + instead, and again to go back. The tree redraws straight away, and your choice is written into the block a moment later. If the block can't be found where it was (for example it was edited in the meantime, or it sits in a list or an embedded note), nothing is written and a notice says so.

### Warnings

Problems in the data never break the view. They are listed in a collapsible line under the tree, each linking to the note concerned:

- names without a `[[link]]`, which aren't in the tree ("Unknown", "None" and "?" are fine)
- people listed as their own parent, spouse or raiser
- someone listed as both a parent and `Raised by` (the `Raised by` link is ignored)
- ancestry loops (someone recorded as their own ancestor); one link in the loop is ignored so the tree can still be drawn
- years that are not whole numbers
- the same person as mother and father
- more `Married` years than spouses (years are matched in order, so the list is probably out of step)
- spouses whose notes give different marriage years
- partners who cannot share a generation because one descends from the other

A link to a note that doesn't exist yet is fine: the name is shown greyed out.

## Export

Exports contain only names, years and lines, in black on white, whatever your theme. Files are saved into the vault as `<seed> family tree.pdf` (or `.svg`), next to the note. A number is added if the name is taken.

PDF page size can be **Fit to tree** (one page exactly the size of the tree) or **A4 / A3 landscape** (scaled to fit one page).

## Known limitations

- **The `seed` link is not a real link to Obsidian.** Obsidian does not index links inside code blocks, so the seed does not appear in backlinks or the graph, and it is **not updated when you rename the note**. After a rename, edit the block. A block without a `seed`, in the person's own note, has no such problem.
- **PDF text uses the built-in Helvetica font**, which keeps text selectable and the file small but only covers Western European characters. Names in other scripts (for example Cyrillic, Greek, or Chinese) will not print correctly in the PDF. The SVG export is fine.
- Trees over 300 people are drawn, with a note under the view suggesting fewer generations.
- Relationships cannot be edited from the tree, and people cannot be dragged.
- The generation controls can only save into a block that sits directly in the note or inside a callout, not one inside a list or shown through an embed.

## For other plugins

`app.plugins.plugins["lineage-family-tree"].api` gives a note's marriages and children, and calls back when families change. See [src/api.ts](src/api.ts). [Campaign Infobox](https://github.com/Gizmo73/obsidian-infobox) uses it.

## Development

```bash
npm install
npm run dev     # watch build to main.js
npm test        # unit, fuzz and index tests (Node)
npm run build   # typecheck and production build
```

To try it, copy `main.js`, `manifest.json` and `styles.css` into `test-vault/.obsidian/plugins/lineage-family-tree/`, open `test-vault` as a vault, enable the plugin and open **Lineage demo**. The test vault covers three generations, a remarriage with half siblings, an intermarriage, a one-sided marriage, unmarried co-parents, a child raised by someone else alongside a foundling, a missing note, an ancestry cycle, mixed-case properties, and notes with no years, birth only and death only.

`scripts/harness/` has headless-Chromium checks used during development: `run.mjs` renders the demo trees to PNG and PDF, and `panzoom.mjs` drives pan, pinch and wheel input.

### Releasing

The version tag must match `manifest.json` exactly, with no `v` prefix.

```bash
npm version patch   # bumps package.json, manifest.json and versions.json, and tags
git push && git push --tags
```

Pushing the tag runs `.github/workflows/release.yml`, which tests, builds and publishes a GitHub release with `main.js`, `manifest.json` and `styles.css` attached. BRAT picks it up from there.

Creating the release on GitHub's release page instead also works: publishing it creates the tag, the workflow runs, and the built files are attached to that release rather than a new one being made.
