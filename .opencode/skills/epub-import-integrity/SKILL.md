---
name: epub-import-integrity
description: Check that Boolog's EPUB import pipeline preserves title, spine order, chapter labels, grouping, and TOC for valid EPUB 2 and EPUB 3 packages. Use when changing rclient/src/features/epub/epubUtils.js or the EPUB file conversion in features/files/fileUtils.js, or before shipping an EPUB reader/import change.
---

# EPUB import integrity

## Property and harm

- **Property:** For every generated EPUB package in the scope below, `processEpub` returns without throwing and produces the package title, reading order, rendered chapter content, chapter labels, chapter grouping counts, and table-of-contents order defined by the package, with the spine ending at the last real chapter (no end-of-book entry at parse time). `attachEndPage` then appends exactly one runtime end entry to any spine that does not already end with a runtime end entry (an `isEndPage` entry); a spine ending with a legacy baked-in `End`/Fin entry gets the runtime entry appended after it, so a legacy book shows Fin followed by The End. It never mutates its input and never touches `chapterMeta`.
- **Harm if broken:** A valid EPUB fails to import or opens with missing/misordered chapters, wrong chapter labels, broken next/previous boundaries, or a wrong table of contents, so the user cannot read the book correctly. A duplicated end entry (a legacy spine re-attached on every open) or a missing one (no end page to close the book from) breaks the end of the book.

This is a generated-input property check over the real browser code, not a full proof. The EPUB parser depends on `DOMParser`, and this repo has no JavaScript formal verifier wired in. The check serves the real `rclient/src` modules over localhost and runs the actual `processEpub` in headless Chromium (`playwright-core` 1.66.1) on deterministic generated packages built with the same `fast-xml-parser` version and options as `convertXMLFileToObject`. It tests the code itself, not a hand-written model of the function.

## Run the check

From the repo root:

```sh
cd /workspace/boolog/.opencode/skills/epub-import-integrity
sh scripts/check.sh
```

The command is self-contained apart from Node, Chromium, and npm network access when dependencies are missing. It does not need the web app, Express, or MongoDB. Exit code `0` means all generated cases passed; exit code `1` means at least one property violation or page error occurred, and each violation is printed with its case id. Dependencies are pinned in `scripts/package.json` (`playwright-core` 1.66.1); the generator reads `fast-xml-parser` from `rclient/node_modules`.

Optional environment knobs:

- `BOOLOG_FV_SEED` — PRNG seed for the generated matrix (default `1337`). Different seeds generate different spellings/labels/orders within the same bounds; the known findings appear for every seed.
- `BOOLOG_FV_NODE` — Node executable (default `/opt/node22/bin/node`, then `node` on `PATH`). Node 22 is what this runtime uses.
- `BOOLOG_FV_CHROMIUM` — Chromium executable (otherwise `/usr/bin/chromium`, `/usr/bin/chromium-browser`, `/usr/bin/google-chrome`).

Setup steps this stand-in proof did not perform on a fresh target (unverified there): installing Node 22 at `/opt/node22`, installing Chromium/OS packages, and allowing npm registry access for automatic dependency installation. `check.sh` automatically runs `npm install` for `scripts/` and for `rclient/` if `playwright-core` or `fast-xml-parser` is missing; the manual Node/Chromium provisioning from this run is the target-specific part.

## Scope and assumptions

Generated inputs are valid, unencrypted EPUB packages with these bounds:

- 1 to 4 chapters.
- Path styles `chapterN.xhtml`, `OEBPS/chapterN.xhtml`, and `text/chapterN.xhtml`.
- OPF 2.0 packages with NCX: 120 `core` cases. They vary chapter count, labels (including repeated `Shared Chapter` labels), spine permutation, NCX `playOrder` permutation, path style, and include a `cover` `<meta>`.
- Valid OPF 2.0 packages with no `<meta>` elements in `<metadata>` (the required title, language, identifier, manifest, spine, and NCX are present): 16 `no-meta` cases.
- Valid OPF 3.0 packages with a `properties="nav"` navigation document and no NCX: 16 `no-ncx` cases.

The generator mirrors the `epubObject` shape produced by `rclient/src/features/files/fileUtils.js::convertZipFileToObjectResource` (HTML/CSS/images strings, parsed `opf` and `ncx`), and parses XML with `new XMLParser({ ignoreAttributes: false }).parse(xml, true)`, matching `convertXMLFileToObject`. It directly invokes `rclient/src/features/epub/epubUtils.js::processEpub` and `rclient/src/features/epub/endPage.js::attachEndPage`/`isEndPageEntry` in Chromium.

What is not covered:

- ZIP reading, file-entry conversion, and `addEpub` storage in `fileUtils.js` are simulated in shape, not executed.
- The check server serves `rclient/src` to Chromium as native ES modules; `api/IndexedDB/config.js` is CommonJS, so the server rewrites its `module.exports` object literal into named exports on the fly. Nothing else in the import graph reachable from `epubUtils.js` and `endPage.js` uses CommonJS or bare npm specifiers.
- Malformed packages, encrypted/DRM books, image/CSS media handling, cover extraction, nested duplicate basenames, EPUB 3 nav parsing details beyond the generated nav document, and the React reader UI/IndexedDB are outside this check. Use the `verify` skill for the reader UI and end-to-end import proof.
- This is a bounded generated-input check (152 cases by default), not exhaustive proof over all EPUB bytes.

## Coverage record and sync commit

Verified production code:

- `rclient/src/features/epub/epubUtils.js::processEpub` (lines 107–396 at the sync commit): manifest/HTML extraction, spine order, NCX label mapping, `playOrder` TOC ordering, chapter grouping and front/back counts, metadata. The spine ends at the last real chapter; the end page is attached at runtime, not at parse time.
- `rclient/src/features/epub/endPage.js::attachEndPage` / `isEndPageEntry` / `createEndPageEntry` (added with the runtime end page): appends one runtime end entry whenever the spine tail is not already a runtime `isEndPage` entry — including after a legacy baked-in Fin entry — returns the input unchanged when the tail already carries the marker, and leaves `chapterMeta` untouched.
- `rclient/src/features/epub/epubUtils.js::getEpubValueFromPath` (lines 82–105 at the sync commit): checked indirectly by asserting `spineIndexMap` resolves every spine href to its index.

Modeled but not executed:

- `rclient/src/features/files/fileUtils.js::convertZipFileToObjectResource` and `convertXMLFileToObject`: shape and XML parser options are mirrored in `scripts/check.mjs`.

Sync commit: `f2cf55e76e034c3b2e4a246b953ba5244ac02574` (tip of `feat/runtime-end-card` when this check was confirmed). At that commit the covered files matched the worktree when this check was confirmed. Move the sync commit forward only after checking that this verification still describes the covered code at the new commit; if the API, object shape, metadata/TOC parsing, EPUB version handling, or the runtime end-page contract changes, update `scripts/check.mjs` or the scope above, rerun the check, and redo the scratch-break proof. The covered files are `rclient/src/features/epub/epubUtils.js`, `rclient/src/features/epub/endPage.js`, and `rclient/src/features/files/fileUtils.js`.

## Current findings (keep them as findings)

Baseline with seed `1337` reports `152` cases and `32` failures: `core 0/120`, `no-meta 16/16`, `no-ncx 16/16`. Exit code is `1` because these are real findings in the current code.

1. **Valid EPUB 2 without any `<meta>` element crashes import.**
   - Trigger: a valid OPF 2.0 package with required `dc:title`, `dc:language`, `dc:identifier`, NCX, chapters, and no optional `<meta>` elements (for example no `cover` meta).
   - Counterexample: `no-meta-0` (one chapter) throws `TypeError: Cannot read properties of undefined (reading '@_refines')`.
   - Code path: at `epubUtils.js:290`, `forceValueAsArray(contentMeta, "meta")` turns a missing `meta` into `[undefined]`. When parsing a metadata value that has `@_id` (the required `dc:identifier`), `epubUtils.js:307-308` calls `contentMeta.meta?.filter((obj) => obj["@_refines"]?.endsWith(...))` and dereferences `@_refines` on that `undefined` entry.
   - User impact: a valid EPUB 2 book with no `<meta>` children cannot be imported at all.

2. **Valid EPUB 3 with a nav document and no NCX crashes import.**
   - Trigger: a valid OPF 3.0 package with a manifest `nav` document (`properties="nav"`), no `.ncx` file, and therefore no `epubObject.ncx`.
   - Counterexample: `no-ncx-0` throws `TypeError: Cannot read properties of undefined (reading 'navPoint')`.
   - Code path: `epubUtils.js:112` sets `tocRef = epubObject["ncx"]?.ncx ?? {}`; then `epubUtils.js:197-198` sees `tocRef.navMap?.navPoint` is not an array and executes `tocRef.navMap.navPoint = [tocRef.navMap.navPoint]` while `tocRef.navMap` is undefined.
   - User impact: a valid EPUB 3 book that uses the standard navigation document instead of the legacy NCX cannot be imported.

Do not weaken the assertions or delete `no-meta`/`no-ncx` cases to make the check pass. If a failure is new, first verify the generated package is valid and the expected metadata/TOC/spine matches the code's contract, then report the code defect with its case id and counterexample. Do not change product code unless the user asks; if the user asks for a fix, rerun this check and update the findings and sync commit in this skill only after confirming the new behavior.

## Proof that the check can fail

The generated-input check was re-proven on the real `processEpub` and `attachEndPage` on 2026-12-28, under the append-after-legacy-Fin end-page contract:

1. Baseline run saved in `evidence/baseline.txt`: 152 cases, 32 failures (core 0/120, no-meta 16/16, no-ncx 16/16), exit `1`.
2. Scratch change A in `rclient/src/features/epub/endPage.js`: restored the label-based skip (`isEndPageEntry` matching `label === "End"` again), so a legacy Fin tail is left alone instead of getting the runtime entry appended after it. Run saved in `evidence/scratch-break.txt`: 152/152 failed, including all 120 `core` cases (`legacy tail: attached spine length 2, expected 3 (runtime end entry after the legacy Fin entry)`), exit `1`.
3. Scratch change B in `rclient/src/features/epub/endPage.js`: removed the runtime-end-entry guard from `attachEndPage` so it always appends. Run also saved in `evidence/scratch-break.txt`: 152/152 failed, including all 120 `core` cases (`attachEndPage appended a duplicate end entry`), exit `1`.
4. Reverted both scratch changes to their intended bytes. Run saved in `evidence/baseline-after-revert.txt`: identical to baseline (32 failures, only the two findings above), exit `1`.

This shows the check catches a break in each covered contract and returns to the pre-existing findings after reverting the scratch changes. Rerun this proof whenever the verification or covered code changes.

## Maintenance handoff

Use `/maintain-formal-verification-skill` after code changes that did not run this check, to compare the covered files from the sync commit onward, update the model or assertions if needed, and move the sync commit only after re-proving the check. If a failure is production behavior rather than a modeling error, report it as a finding with the counterexample before changing anything.
