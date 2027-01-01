import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPTS_DIR, "../../../..");
const RCLIENT_SRC = path.join(ROOT, "rclient/src");
const RCLIENT_NODE_MODULES = path.join(ROOT, "rclient/node_modules");
const require = createRequire(import.meta.url);
const { XMLParser } = require(path.join(ROOT, "rclient/node_modules/fast-xml-parser"));
const xmlParser = new XMLParser({ ignoreAttributes: false });

const parseXmlLikeApp = (xml) => xmlParser.parse(xml, true);

const seed = Number(process.env.BOOLOG_FV_SEED || 1337);
if (!Number.isFinite(seed)) throw new Error("BOOLOG_FV_SEED must be a finite number");
const random = (() => {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
const pick = (arr) => arr[Math.floor(random() * arr.length)];
const shuffle = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const xmlEscape = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const makeChapterHref = (index, style) => {
  if (style === "oebps") return `OEBPS/chapter${index}.xhtml`;
  if (style === "text") return `text/chapter${index}.xhtml`;
  return `chapter${index}.xhtml`;
};

const stripOebps = (href) =>
  href.toUpperCase().startsWith("OEBPS/") ? href.substring(6) : href;

const makeCase = (id, family, spec) => {
  const {
    count,
    hrefStyle,
    labels,
    playOrders,
    spineOrder,
    includeNcx,
    includeMeta,
    title,
  } = spec;
  const hrefs = Array.from({ length: count }, (_, i) =>
    makeChapterHref(i + 1, hrefStyle)
  );
  const html = {};
  hrefs.forEach((href, i) => {
    const fileName = href.substring(href.lastIndexOf("/") + 1);
    const nextChapter = ((i + 1) % count) + 1;
    html[fileName] = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${xmlEscape(
      labels[i]
    )}</title></head><body><h1 id="top">${xmlEscape(
      labels[i]
    )}</h1><p>word${i + 1}a word${i + 1}b <a href="chapter${nextChapter}.xhtml#top">link</a></p></body></html>`;
  });

  const manifestItems = hrefs.map(
    (href, i) =>
      `  <item id="c${i + 1}" href="${href}" media-type="application/xhtml+xml"/>`
  );
  if (includeNcx) {
    manifestItems.push(
      '  <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
    );
  } else {
    manifestItems.push(
      '  <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
    );
    const navItems = hrefs
      .map(
        (href, i) =>
          `<li><a href="${href}">${xmlEscape(labels[i])}</a></li>`
      )
      .join("");
    html["nav.xhtml"] = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol>${navItems}</ol></nav></body></html>`;
  }

  const spineItems = spineOrder
    .map((chapterIndex) => `  <itemref idref="c${chapterIndex + 1}"/>`)
    .join("\n");
  const metadataMeta = includeMeta
    ? '  <meta name="cover" content="none"/>\n'
    : "";
  const opfXml = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="${
    includeNcx ? "2.0" : "3.0"
  }">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${xmlEscape(title)}</dc:title>
${metadataMeta}  <dc:identifier id="bookid">urn:uuid:${xmlEscape(
    id
  )}</dc:identifier>
  <dc:language>en</dc:language>
 </metadata>
 <manifest>
${manifestItems.join("\n")}
 </manifest>
 <spine${includeNcx ? ' toc="ncx"' : ""}>
${spineItems}
 </spine>
</package>`;

  const epubObject = {
    html,
    css: {},
    images: {},
    opf: parseXmlLikeApp(opfXml),
  };

  if (includeNcx) {
    const navPoints = hrefs
      .map((href, i) => {
        const order = playOrders?.[i] ?? String(i + 1);
        return `  <navPoint id="np${i + 1}" playOrder="${order}"><navLabel><text>${xmlEscape(
          labels[i]
        )}</text></navLabel><content src="${href}"/></navPoint>`;
      })
      .join("\n");
    const ncxXml = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
 <head><meta name="dtb:uid" content="urn:uuid:${xmlEscape(
   id
 )}"/></head>
 <docTitle><text>${xmlEscape(title)}</text></docTitle>
 <docAuthor><text>Verifier</text></docAuthor>
 <navMap>
${navPoints}
 </navMap>
</ncx>`;
    epubObject.ncx = parseXmlLikeApp(ncxXml);
  }

  const spine = spineOrder.map((chapterIndex) => ({
    href: stripOebps(hrefs[chapterIndex]),
    label: labels[chapterIndex],
    marker: `word${chapterIndex + 1}a`,
  }));

  const toc = includeNcx
    ? hrefs
        .map((href, i) => ({
          src: stripOebps(href),
          label: labels[i],
          order: Number(playOrders[i]),
          playOrder: String(playOrders[i]),
        }))
        .sort((a, b) => a.order - b.order)
        .map(({ src, label, playOrder }) => ({ src, label, playOrder }))
    : hrefs.map((href, i) => ({
        src: stripOebps(href),
        label: labels[i],
      }));

  return {
    id,
    family,
    epubObject,
    expected: {
      title,
      hasNcx: includeNcx,
      spine,
      toc,
    },
  };
};

const cases = [];

for (let i = 0; i < 120; i += 1) {
  const count = 1 + Math.floor(random() * 4);
  const labels = Array.from({ length: count }, (_, idx) =>
    random() < 0.25 ? "Shared Chapter" : `Chapter ${idx + 1}`
  );
  cases.push(
    makeCase(`core-${i}`, "core", {
      count,
      hrefStyle: pick(["plain", "oebps", "text"]),
      labels,
      playOrders: shuffle(Array.from({ length: count }, (_, idx) => String(idx + 1))),
      spineOrder: shuffle(Array.from({ length: count }, (_, idx) => idx)),
      includeNcx: true,
      includeMeta: true,
      title: `Title ${i}`,
    })
  );
}

for (let i = 0; i < 16; i += 1) {
  const count = 1 + Math.floor(random() * 3);
  const labels = Array.from(
    { length: count },
    (_, idx) => `Chapter ${idx + 1}`
  );
  cases.push(
    makeCase(`no-meta-${i}`, "no-meta", {
      count,
      hrefStyle: pick(["plain", "oebps"]),
      labels,
      playOrders: shuffle(Array.from({ length: count }, (_, idx) => String(idx + 1))),
      spineOrder: shuffle(Array.from({ length: count }, (_, idx) => idx)),
      includeNcx: true,
      includeMeta: false,
      title: `Title no meta ${i}`,
    })
  );
}

for (let i = 0; i < 16; i += 1) {
  const count = 1 + Math.floor(random() * 3);
  const labels = Array.from(
    { length: count },
    (_, idx) => `Chapter ${idx + 1}`
  );
  cases.push(
    makeCase(`no-ncx-${i}`, "no-ncx", {
      count,
      hrefStyle: pick(["plain", "oebps"]),
      labels,
      playOrders: shuffle(Array.from({ length: count }, (_, idx) => String(idx + 1))),
      spineOrder: shuffle(Array.from({ length: count }, (_, idx) => idx)),
      includeNcx: false,
      includeMeta: true,
      title: `Title no ncx ${i}`,
    })
  );
}

const checkCases = cases.map((entry) => ({
  id: entry.id,
  family: entry.family,
  epubObject: entry.epubObject,
  expected: entry.expected,
}));

const mimeFor = (file) =>
  file.endsWith(".html")
    ? "text/html; charset=utf-8"
    : "application/javascript; charset=utf-8";

const cjsLiteralToEsm = (source) => {
  const match = source.match(
    /^\s*module\.exports\s*=\s*(\{[\s\S]*?\})\s*;?\s*$/
  );
  if (match === null) return null;
  const values = new Function(`return ${match[1]}`)();
  return Object.entries(values)
    .map(([key, value]) => `export const ${key} = ${JSON.stringify(value)};`)
    .join("\n");
};

const HARNESS_HTML = `<!doctype html><html><head>
<script type="importmap">
{"imports":{"dompurify":"/node_modules/dompurify/dist/purify.es.mjs"}}
</script>
</head><body><div id='harness'>harness</div></body></html>`;

const server = http.createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent(
      new URL(req.url, "http://127.0.0.1").pathname
    );
    if (urlPath === "/" || urlPath === "/harness.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(HARNESS_HTML);
      return;
    }
    const fromNodeModules = urlPath.startsWith("/node_modules/");
    const serveRoot = fromNodeModules ? RCLIENT_NODE_MODULES : RCLIENT_SRC;
    const relativePath = fromNodeModules
      ? urlPath.substring("/node_modules".length)
      : urlPath;
    let target = path.resolve(serveRoot, `.${relativePath}`);
    if (!target.startsWith(serveRoot + path.sep)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    if (!path.extname(target)) target += ".js";
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": mimeFor(target) });
    const source = fs.readFileSync(target, "utf8");
    res.end(fromNodeModules ? source : (cjsLiteralToEsm(source) ?? source));
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
});

const chromiumPath = () => {
  const candidates = [
    process.env.BOOLOG_FV_CHROMIUM,
    process.env.BOOLOG_VERIFY_CHROMIUM,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean);
  for (const candidate of candidates)
    if (fs.existsSync(candidate)) return candidate;
  throw new Error(
    "No Chromium found; set BOOLOG_FV_CHROMIUM or install chromium"
  );
};

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({
  executablePath: chromiumPath(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

let failures = [];
let total = 0;
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`${baseUrl}/harness.html`, { waitUntil: "domcontentloaded" });
  const moduleTypes = await page.evaluate(async () => {
    const mod = await import("/features/epub/epubUtils.js");
    window.__epubImport = mod;
    const endPage = await import("/features/epub/endPage.js");
    window.__endPage = endPage;
    return {
      processEpub: typeof mod.processEpub,
      attachEndPage: typeof endPage.attachEndPage,
      isEndPageEntry: typeof endPage.isEndPageEntry,
    };
  });
  if (moduleTypes.processEpub !== "function")
    throw new Error("processEpub did not load");
  if (moduleTypes.attachEndPage !== "function")
    throw new Error("attachEndPage did not load");
  if (moduleTypes.isEndPageEntry !== "function")
    throw new Error("isEndPageEntry did not load");

  const results = await page.evaluate((inputCases) => {
    const checkOne = (entry) => {
      const violations = [];
      const { epubObject, expected } = entry;
      const expectedSpine = expected.spine;
      const chapterCount = expectedSpine.length;

      const expectedGroups = [];
      expectedSpine.forEach((entrySpine, index) => {
        const last = expectedGroups[expectedGroups.length - 1];
        if (!last || last.label !== entrySpine.label) {
          expectedGroups.push({
            label: entrySpine.label,
            spineStartIndex: index,
            lengthInSpine: 0,
          });
        }
        expectedGroups[expectedGroups.length - 1].lengthInSpine += 1;
      });

      const expectedCounts = expectedSpine.map((_, index) => {
        const group = expectedGroups.find(
          (candidate) =>
            index >= candidate.spineStartIndex &&
            index <
              candidate.spineStartIndex + candidate.lengthInSpine
        );
        return {
          frontCount:
            group.spineStartIndex + group.lengthInSpine - index - 1,
          backCount: index - group.spineStartIndex,
        };
      });

      let result;
      try {
        result = window.__epubImport.processEpub(
          JSON.parse(JSON.stringify(epubObject))
        );
      } catch (error) {
        return [
          `threw ${error?.name || "Error"}: ${error?.message || error}`,
        ];
      }
      if (!result || typeof result !== "object") {
        return ["returned non-object"];
      }
      if (!Array.isArray(result.spine)) {
        return ["spine is not an array"];
      }
      if (result.spine.length !== chapterCount) {
        violations.push(
          `spine length ${result.spine.length}, expected ${chapterCount} (end page is attached at runtime, not at parse time)`
        );
      }

      const { attachEndPage, isEndPageEntry } = window.__endPage;
      const attached = attachEndPage(result);
      if (attached.spine.length !== chapterCount + 1) {
        violations.push(
          `attached spine length ${attached.spine.length}, expected ${chapterCount + 1}`
        );
      } else {
        const endEntry = attached.spine[chapterCount];
        if (isEndPageEntry(endEntry) !== true) {
          violations.push(
            "attached end entry is not recognized as an end page"
          );
        }
        if (endEntry.label !== "End") {
          violations.push(
            `attached end label ${JSON.stringify(
              endEntry.label
            )}, expected "End"`
          );
        }
        if (
          typeof endEntry.element !== "string" ||
          !endEntry.element.includes("The End")
        ) {
          violations.push("attached end element does not contain The End");
        }
      }
      if (result.spine.length !== chapterCount) {
        violations.push(
          `attachEndPage mutated its input: spine length ${result.spine.length}, expected ${chapterCount}`
        );
      }
      if (attachEndPage(attached).spine.length !== chapterCount + 1) {
        violations.push("attachEndPage appended a duplicate end entry");
      }
      if (attached.chapterMeta?.length !== result.chapterMeta?.length) {
        violations.push("attachEndPage changed chapterMeta");
      }
      const legacy = {
        ...result,
        spine: [
          ...result.spine,
          {
            element: '<div id="inner-content"><h1>Fin</h1></div>',
            label: "End",
            onGoingWordCount: result.spine.reduce(
              (accumulator, entry) => accumulator + (entry.wordCount ?? 0),
              0
            ),
          },
        ],
      };
      const attachedLegacy = attachEndPage(legacy);
      if (attachedLegacy.spine.length !== chapterCount + 2) {
        violations.push(
          `legacy tail: attached spine length ${attachedLegacy.spine.length}, expected ${chapterCount + 2} (runtime end entry after the legacy Fin entry)`
        );
      } else {
        const legacyEndEntry = attachedLegacy.spine[chapterCount + 1];
        if (isEndPageEntry(legacyEndEntry) !== true) {
          violations.push(
            "legacy tail: appended entry is not a runtime end entry"
          );
        }
        if (legacyEndEntry.label !== "End") {
          violations.push(
            `legacy tail: appended entry label ${JSON.stringify(
              legacyEndEntry.label
            )}, expected "End"`
          );
        }
        if (
          typeof legacyEndEntry.element !== "string" ||
          !legacyEndEntry.element.includes("The End")
        ) {
          violations.push(
            "legacy tail: appended entry element does not contain The End"
          );
        }
      }
      if (
        legacy.spine.length !== chapterCount + 1 ||
        legacy.spine[chapterCount].element.includes("The End")
      ) {
        violations.push("attachEndPage mutated the legacy input spine");
      }

      const title = result.metadata?.common?.title?.value;
      if (
        typeof title !== "string" ||
        title.length === 0 ||
        title !== expected.title
      ) {
        violations.push(
          `metadata title ${JSON.stringify(
            title
          )}, expected ${JSON.stringify(expected.title)}`
        );
      }

      for (let i = 0; i < chapterCount; i += 1) {
        const spineEntry = result.spine[i];
        const expectedEntry = expectedSpine[i];
        if (!spineEntry) {
          violations.push(`missing spine entry ${i}`);
          continue;
        }
        if (
          typeof spineEntry.label !== "string" ||
          spineEntry.label.length === 0
        ) {
          violations.push(`spine[${i}].label empty`);
        } else if (spineEntry.label !== expectedEntry.label) {
          violations.push(
            `spine[${i}].label ${JSON.stringify(
              spineEntry.label
            )}, expected ${JSON.stringify(expectedEntry.label)}`
          );
        }
        if (
          !Number.isInteger(spineEntry.frontCount) ||
          spineEntry.frontCount !== expectedCounts[i].frontCount
        ) {
          violations.push(
            `spine[${i}].frontCount ${JSON.stringify(
              spineEntry.frontCount
            )}, expected ${expectedCounts[i].frontCount}`
          );
        }
        if (
          !Number.isInteger(spineEntry.backCount) ||
          spineEntry.backCount !== expectedCounts[i].backCount
        ) {
          violations.push(
            `spine[${i}].backCount ${JSON.stringify(
              spineEntry.backCount
            )}, expected ${expectedCounts[i].backCount}`
          );
        }
        if (
          typeof spineEntry.element !== "string" ||
          !spineEntry.element.includes(
            `>${expectedEntry.label}</h1>`
          ) ||
          !spineEntry.element.includes(expectedEntry.marker)
        ) {
          violations.push(
            `spine[${i}].element lacks chapter heading/content for ${expectedEntry.marker}`
          );
        }
        const mappedSpineIndex = window.__epubImport.getEpubValueFromPath(
          result.spineIndexMap,
          expectedEntry.href
        );
        if (mappedSpineIndex !== i) {
          violations.push(
            `spineIndexMap[${expectedEntry.href}] ${JSON.stringify(
              mappedSpineIndex
            )}, expected ${i}`
          );
        }
      }

      if (!Array.isArray(result.chapterMeta)) {
        violations.push("chapterMeta is not an array");
      } else {
        if (result.chapterMeta.length !== expectedGroups.length) {
          violations.push(
            `chapterMeta length ${result.chapterMeta.length}, expected ${expectedGroups.length}`
          );
        }
        expectedGroups.forEach((group, index) => {
          const actual = result.chapterMeta[index];
          if (!actual) {
            violations.push(`missing chapterMeta[${index}]`);
            return;
          }
          if (actual.label !== group.label) {
            violations.push(
              `chapterMeta[${index}].label ${JSON.stringify(
                actual.label
              )}, expected ${JSON.stringify(group.label)}`
            );
          }
          if (actual.spineStartIndex !== group.spineStartIndex) {
            violations.push(
              `chapterMeta[${index}].spineStartIndex ${JSON.stringify(
                actual.spineStartIndex
              )}, expected ${group.spineStartIndex}`
            );
          }
          if (actual.lengthInSpine !== group.lengthInSpine) {
            violations.push(
              `chapterMeta[${index}].lengthInSpine ${JSON.stringify(
                actual.lengthInSpine
              )}, expected ${group.lengthInSpine}`
            );
          }
        });
      }

      if (!Array.isArray(result.toc)) {
        violations.push("toc is not an array");
      } else {
        if (result.toc.length !== expected.toc.length) {
          violations.push(
            `toc length ${result.toc.length}, expected ${expected.toc.length}`
          );
        }
        expected.toc.forEach((expectedEntry, index) => {
          const actual = result.toc[index];
          if (!actual) {
            violations.push(`missing toc[${index}]`);
            return;
          }
          if (actual.src !== expectedEntry.src) {
            violations.push(
              `toc[${index}].src ${JSON.stringify(
                actual.src
              )}, expected ${JSON.stringify(expectedEntry.src)}`
            );
          }
          if (actual.label !== expectedEntry.label) {
            violations.push(
              `toc[${index}].label ${JSON.stringify(
                actual.label
              )}, expected ${JSON.stringify(expectedEntry.label)}`
            );
          }
          if (
            expected.hasNcx &&
            String(actual.playOrder) !== String(expectedEntry.playOrder)
          ) {
            violations.push(
              `toc[${index}].playOrder ${JSON.stringify(
                actual.playOrder
              )}, expected ${JSON.stringify(expectedEntry.playOrder)}`
            );
          }
        });
      }
      return violations;
    };

    return inputCases.map((entry) => ({
      id: entry.id,
      family: entry.family,
      violations: checkOne(entry),
    }));
  }, checkCases);

  total = results.length;
  failures = results.filter((result) => result.violations.length > 0);
  const byFamily = {};
  for (const result of results) {
    byFamily[result.family] ??= { total: 0, failed: 0 };
    byFamily[result.family].total += 1;
    if (result.violations.length > 0) byFamily[result.family].failed += 1;
  }
  console.log(
    `epub-import-integrity seed=${seed} cases=${total} failed=${failures.length}`
  );
  for (const [family, stats] of Object.entries(byFamily)) {
    console.log(`  ${family}: ${stats.failed}/${stats.total} failed`);
  }
  for (const family of Object.keys(byFamily)) {
    const first = failures.find((failure) => failure.family === family);
    if (first)
      console.log(
        `FIRST ${first.id} [${first.family}]: ${first.violations.join("; ")}`
      );
  }
  for (const failure of failures.slice(0, 12)) {
    console.log(
      `FAIL ${failure.id} [${failure.family}]: ${failure.violations.join("; ")}`
    );
  }
  if (failures.length > 12)
    console.log(`... ${failures.length - 12} more failures`);
  if (pageErrors.length > 0) {
    console.log(`page errors: ${pageErrors.join(" | ")}`);
    process.exitCode = 1;
  }
  if (failures.length > 0) process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
