import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";

const BASE_URL = process.env.BOOLOG_VERIFY_URL ?? "http://localhost:3000";
const CHROMIUM = process.env.BOOLOG_VERIFY_CHROMIUM ?? "/usr/bin/chromium";
const EPUB = fileURLToPath(new URL("../fixtures/long-paragraph.epub", import.meta.url));
const TITLE = "Verify Long Paragraph";

const log = (...a) => console.log(...a);

const browser = await chromium.launch({
  executablePath: CHROMIUM,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
let pageErrors = 0;
page.on("pageerror", (e) => { pageErrors++; log("PAGEERROR:", e.message); });

const readCurrentPage = () =>
  page.evaluate(() => {
    const content = document.getElementById("content");
    if (!content) return { error: "no content" };
    const cs = getComputedStyle(content);
    const m = cs.transform.match(/matrix\(([^)]+)\)/);
    const tx = m ? parseFloat(m[1].split(",")[4]) : 0;
    const parent = content.parentElement;
    const pageWidth = parent ? parent.clientWidth : 700;
    const step = pageWidth + 1;
    return { currentPage: Math.round(-tx / step), translateX: tx, step };
  });

const tempMarkInfo = () =>
  page.evaluate(() => {
    const marks = [...document.getElementsByClassName("temporary-mark")];
    return marks.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: el.textContent.slice(-40),
        id: el.id || null,
        rect: { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
      };
    });
  });

const iteratorState = () =>
  page.evaluate(() => {
    const p = document.getElementById("search-iterator");
    if (!p) return { present: false };
    const text = p.textContent;
    const m = text.match(/(\d+)\s*\/\s*(\d+)/);
    return {
      present: true,
      visible: getComputedStyle(p).visibility !== "hidden" && p.getBoundingClientRect().height > 0,
      current: m ? parseInt(m[1]) : null,
      total: m ? parseInt(m[2]) : null,
    };
  });

const clickIteratorButton = async (testid) => {
  const visible = await page.locator(`#search-iterator svg[data-testid="${testid}"]`).isVisible().catch(() => false);
  if (visible) {
    await page.locator(`#search-iterator svg[data-testid="${testid}"]`).click();
    return "real";
  }
  await page.evaluate((tid) => {
    const svg = document.querySelector(`#search-iterator svg[data-testid="${tid}"]`);
    svg?.closest("button")?.click();
  }, testid);
  return "synthetic";
};

try {
  await page.goto(BASE_URL + "/books", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  let cover = page.locator(`img[alt="cover for ${TITLE}"]`);
  if (!(await cover.isVisible().catch(() => false))) {
    await page.locator('input[type=file]').setInputFiles(EPUB);
    await page.waitForSelector(`img[alt="cover for ${TITLE}"]`, { timeout: 45000 });
    cover = page.locator(`img[alt="cover for ${TITLE}"]`);
  }
  await cover.first().click();
  await page.waitForSelector("[role=dialog]", { timeout: 20000 });
  await page.waitForTimeout(3500);
  log("ITER1 reader open");

  await page.click("#open-search-button");
  await page.waitForTimeout(500);
  await page.fill("#search-text-field", "bookshelf");
  await page.waitForTimeout(300);
  await page.press("#search-text-field", "Enter");
  await page.waitForTimeout(800);
  const jumpBtn = page.locator('[role=dialog] svg[data-testid="LinkIcon"]');
  if ((await jumpBtn.count()) === 0) {
    await page.locator('[role=dialog] .MuiAccordionSummary-root').first().click();
    await page.waitForTimeout(400);
  }
  await jumpBtn.first().click();
  await page.waitForTimeout(900);
  const marksAfterResultClick = await tempMarkInfo();
  const pageAfterResultClick = await readCurrentPage();
  log("ITER2 after result click: temp marks:", marksAfterResultClick.length, "page:", JSON.stringify(pageAfterResultClick));

  await page.mouse.move(640, 795);
  await page.waitForTimeout(400);
  const iter0 = await iteratorState();
  log("ITER3 iterator:", JSON.stringify(iter0));

  const before = marksAfterResultClick[0] ?? null;
  const how1 = await clickIteratorButton("NavigateNextIcon");
  await page.waitForTimeout(900);
  const marksAfterNext = await tempMarkInfo();
  const iter1 = await iteratorState();
  const after1 = marksAfterNext[0] ?? null;
  log("ITER4 after Next (" + how1 + "): temp marks:", marksAfterNext.length, "iterator:", JSON.stringify(iter1));
  log("ITER4 mark id changed:", before?.id !== after1?.id, "| before:", before?.id, "after:", after1?.id);
  log("ITER4 page:", JSON.stringify(await readCurrentPage()));

  const how2 = await clickIteratorButton("NavigateBeforeIcon");
  await page.waitForTimeout(900);
  const marksAfterPrev = await tempMarkInfo();
  const iter2 = await iteratorState();
  log("ITER5 after Prev (" + how2 + "): temp marks:", marksAfterPrev.length, "iterator:", JSON.stringify(iter2));

  const how3 = await clickIteratorButton("MyLocationIcon");
  await page.waitForTimeout(900);
  const marksAfterLocate = await tempMarkInfo();
  const iter3 = await iteratorState();
  const after3 = marksAfterLocate[0] ?? null;
  log("ITER6 after MyLocation (" + how3 + "): temp marks:", marksAfterLocate.length, "iterator:", JSON.stringify(iter3));
  log("ITER6 mark id changed vs prev-jump:", after3?.id !== marksAfterPrev[0]?.id);

  log("=== VERDICT ===");
  log("result click left single mark:", marksAfterResultClick.length === 1);
  log("iterator present with total > 1:", iter0.present && (iter0.total ?? 0) > 1, "total:", iter0.total);
  log("Next advanced to result 2:", iter1.current === 2);
  log("Next left single mark with new id:", marksAfterNext.length === 1 && before?.id !== after1?.id);
  log("Prev went back to result 1:", iter2.current === 1);
  log("Prev left single mark:", marksAfterPrev.length === 1);
  log("MyLocation re-jumped with single mark + new id:", marksAfterLocate.length === 1 && after3?.id !== marksAfterPrev[0]?.id);
  log("page errors:", pageErrors);
  const pass = iter1.current === 2 && marksAfterNext.length === 1 && before?.id !== after1?.id && iter2.current === 1 && marksAfterPrev.length === 1 && marksAfterLocate.length === 1 && pageErrors === 0;
  log(pass ? "SEARCH-ITERATOR PASS" : "SEARCH-ITERATOR FAIL");
  process.exitCode = pass ? 0 : 1;
} catch (e) {
  log("FATAL:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}