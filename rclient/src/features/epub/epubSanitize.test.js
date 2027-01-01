import { XMLParser } from "fast-xml-parser";
import { processEpub } from "./epubUtils";

const parseDoc = (xml) =>
  new XMLParser({ ignoreAttributes: false }).parse(xml, true);

const makeNcx = (chapterSrc) => `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
 <head><meta name="dtb:uid" content="urn:uuid:default"/></head>
 <navMap><navPoint id="np1" playOrder="1"><navLabel><text>Mal Chapter</text></navLabel><content src="${chapterSrc}"/></navPoint></navMap>
</ncx>`;

const makePackage = (chapterHref, mediaType) => `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" unique-identifier="bookid">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>Sanitize Fixture</dc:title>
  <dc:identifier id="bookid">urn:uuid:sf</dc:identifier>
  <dc:language>en</dc:language>
 </metadata>
 <manifest>
  <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
  <item id="ch1" href="${chapterHref}" media-type="${mediaType}"/>
 </manifest>
 <spine toc="ncx"><itemref idref="ch1"/></spine>
</package>`;

const runChapter = (
  chapterHtml,
  { fileName = "chapter1.xhtml", mediaType = "application/xhtml+xml" } = {}
) =>
  processEpub({
    opf: parseDoc(makePackage(fileName, mediaType)),
    ncx: parseDoc(makeNcx(fileName)),
    html: { [fileName]: chapterHtml },
    images: {},
    css: {},
  }).spine[0].element;

const MALICIOUS_CHAPTER = `<html><head><title>Mal</title></head><body>
<script>window.__xssFired = true;</script>
<h1 id="top">Mal Chapter</h1>
<p onclick="alert(1)" onmouseover="alert(2)">safe text worda wordb</p>
<img src="x.png" onerror="alert(3)"/>
<a href="javascript:alert(4)">bad link</a>
<a href="https://example.com/">good link</a>
<iframe src="https://evil.example/"></iframe>
<object data="evil.swf"></object>
<embed src="evil.swf"/>
<form action="https://evil.example/"><input name="a"/></form>
<div></div>
<table><tr><td></td><td>cell two</td></tr></table>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(5)"><image xlink:href="svg.png" width="10" height="10"/><defs><linearGradient id="g"><stop/></linearGradient></defs><circle r="1" fill="url(#g)"/></svg>
<p style="color:red">styled</p>
</body></html>`;

test("processEpub strips scripts, event handlers, javascript URLs, iframes, objects, embeds, and forms from chapter HTML", () => {
  const element = runChapter(MALICIOUS_CHAPTER);
  expect(element).not.toMatch(/<script/i);
  expect(element).not.toContain("window.__xssFired");
  expect(element).not.toMatch(/\son[a-z]+\s*=/i);
  expect(element).not.toMatch(/javascript:/i);
  expect(element).not.toMatch(/<iframe/i);
  expect(element).not.toMatch(/<object/i);
  expect(element).not.toMatch(/<embed/i);
  expect(element).not.toMatch(/<form/i);
  expect(element).not.toMatch(/<input/i);
});

test("processEpub keeps legitimate content, links, images, svg, and formatting", () => {
  const element = runChapter(MALICIOUS_CHAPTER);
  expect(element).toContain("Mal Chapter");
  expect(element).toContain("safe text worda wordb");
  expect(element).toContain("cell two");
  expect(element).toContain('linkto="https://example.com/"');
  expect(element).toContain("ogsrc=");
  expect(element).toContain("<svg");
  expect(element).toContain("circle");
  expect(element).toContain("linearGradient");
  expect(element).toContain('xlink:href="svg.png"');
  expect(element).toMatch(/style="[^"]*color:\s*red/i);
});

test("processEpub keeps nodeid and epub-node anchors so annotations still attach", () => {
  const element = runChapter(MALICIOUS_CHAPTER);
  expect(element).toMatch(/nodeid="\d+"/);
  expect(element).toContain("epub-node");
});

test("processEpub does not keep a script-bearing chapter as executable markup", () => {
  const element = runChapter(MALICIOUS_CHAPTER);
  const container = document.createElement("div");
  container.innerHTML = element;
  expect(container.querySelector("script")).toBeNull();
  expect(
    [...container.querySelectorAll("*")].filter((node) =>
      [...node.attributes].some((attribute) => /^on/i.test(attribute.name))
    )
  ).toEqual([]);
});

test("processEpub strips the same vectors from non-XHTML chapters", () => {
  const element = runChapter(MALICIOUS_CHAPTER, {
    fileName: "chapter1.html",
    mediaType: "application/html",
  });
  expect(element).not.toMatch(/<script/i);
  expect(element).not.toContain("window.__xssFired");
  expect(element).not.toMatch(/\son[a-z]+\s*=/i);
  expect(element).not.toMatch(/javascript:/i);
  expect(element).not.toMatch(/<iframe/i);
  expect(element).not.toMatch(/<object/i);
  expect(element).not.toMatch(/<embed/i);
  expect(element).not.toMatch(/<form/i);
  expect(element).not.toMatch(/<input/i);
});