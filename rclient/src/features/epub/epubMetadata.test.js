import { XMLParser } from "fast-xml-parser";
import { processEpub } from "./epubUtils";

const parseDoc = (xml) =>
  new XMLParser({ ignoreAttributes: false }).parse(xml, true);

const DEFAULT_NCX = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
 <head><meta name="dtb:uid" content="urn:uuid:default"/></head>
 <navMap><navPoint id="np1" playOrder="1"><navLabel><text>Chapter One</text></navLabel><content src="chapter1.xhtml"/></navPoint></navMap>
</ncx>`;

const packageDoc = (uid, metadataXml) => `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" unique-identifier="${uid}">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
${metadataXml}
 </metadata>
 <manifest>
  <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
  <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  <item id="coverimg" href="cover.jpg" media-type="image/jpeg"/>
 </manifest>
 <spine toc="ncx"><itemref idref="ch1"/></spine>
</package>`;

const run = (uid, metadataXml, { ncx = true } = {}) => {
  const epubObject = {
    opf: parseDoc(packageDoc(uid, metadataXml)),
    html: {},
    images: {},
    css: {},
  };
  if (ncx) epubObject.ncx = parseDoc(DEFAULT_NCX);
  return processEpub(epubObject);
};

const COVER_META = `  <meta name="cover" content="coverimg"/>`;

test("a bare single creator becomes an author", () => {
  const result = run(
    "bookid",
    `  <dc:title>Creator Bare</dc:title>
  <dc:identifier id="bookid">urn:uuid:cb</dc:identifier>
  <dc:creator>Single Person</dc:creator>
${COVER_META}`
  );
  expect(result.metadata.common.authors.value).toEqual(["Single Person"]);
});

test("multiple bare creators become authors in document order", () => {
  const result = run(
    "bookid",
    `  <dc:title>Creator Multi Bare</dc:title>
  <dc:identifier id="bookid">urn:uuid:cmb</dc:identifier>
  <dc:creator>First Person</dc:creator>
  <dc:creator>Second Person</dc:creator>
${COVER_META}`
  );
  expect(result.metadata.common.authors.value).toEqual([
    "First Person",
    "Second Person",
  ]);
});

test("EPUB 2 creators with opf:role attributes become authors", () => {
  const result = run(
    "bookid",
    `  <dc:title>Creator Opf Attr</dc:title>
  <dc:identifier id="bookid">urn:uuid:cora</dc:identifier>
  <dc:creator opf:role="aut" opf:file-as="Smith, John">Smith, John</dc:creator>
${COVER_META}`
  );
  expect(result.metadata.common.authors.value).toEqual(["Smith, John"]);
});

test("EPUB 3 role-refined creators keep display-seq ordering and labels", () => {
  const result = run(
    "bookid",
    `  <dc:title>Creator Roles</dc:title>
  <dc:identifier id="bookid">urn:uuid:cr</dc:identifier>
  <dc:creator id="c1">Author Person</dc:creator>
  <dc:creator id="c2">Illustrator Person</dc:creator>
  <meta refines="#c1" property="role" scheme="marc:relators">aut</meta>
  <meta refines="#c1" property="display-seq">1</meta>
  <meta refines="#c2" property="role" scheme="marc:relators">ill</meta>
  <meta refines="#c2" property="display-seq">2</meta>
${COVER_META}`
  );
  expect(result.metadata.common.authors.value).toEqual([
    "Author Person",
    "Illustrator Person",
  ]);
  expect(result.metadata.common.author.value).toBe("Author Person");
});

test("role-tagged creators without display-seq keep document order", () => {
  const result = run(
    "bookid",
    `  <dc:title>Creator Roles No Seq</dc:title>
  <dc:identifier id="bookid">urn:uuid:crns</dc:identifier>
  <dc:creator id="c1">First Person</dc:creator>
  <dc:creator id="c2">Second Person</dc:creator>
  <meta refines="#c1" property="role" scheme="marc:relators">aut</meta>
  <meta refines="#c2" property="role" scheme="marc:relators">aut</meta>
${COVER_META}`
  );
  expect(result.metadata.common.authors.value).toEqual([
    "First Person",
    "Second Person",
  ]);
});

test("a valid package with no meta element imports", () => {
  const result = run(
    "bookid",
    `  <dc:title>No Meta Title</dc:title>
  <dc:language>en</dc:language>
  <dc:identifier id="bookid">urn:uuid:nometa</dc:identifier>
  <dc:creator>Someone</dc:creator>`
  );
  expect(result.metadata.common.title.value).toBe("No Meta Title");
  expect(result.metadata.common.authors.value).toEqual(["Someone"]);
  expect(result.metadata.common.cover.value).toBeNull();
});

test("a valid package with no NCX imports", () => {
  const result = run(
    "bookid",
    `  <dc:title>No Ncx Title</dc:title>
  <dc:identifier id="bookid">urn:uuid:nncx</dc:identifier>
${COVER_META}`,
    { ncx: false }
  );
  expect(result.toc).toEqual([]);
  expect(result.metadata.common.title.value).toBe("No Ncx Title");
});

test("a unique-identifier that matches no identifier does not crash", () => {
  const result = run(
    "missing-id",
    `  <dc:title>Ident Unmatched</dc:title>
  <dc:identifier id="a">urn:uuid:a</dc:identifier>
  <dc:identifier id="b">urn:uuid:b</dc:identifier>
${COVER_META}`
  );
  expect(result.metadata.common.uId.value).toBeNull();
});

test("an empty dc:title falls back to Untitled", () => {
  const result = run(
    "bookid",
    `  <dc:title></dc:title>
  <dc:identifier id="bookid">urn:uuid:te</dc:identifier>
${COVER_META}`
  );
  expect(result.metadata.common.title.value).toBe("Untitled");
});

test("an EPUB 3 nav document provides chapter labels and toc", () => {
  const epubObject = {
    opf: parseDoc(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" unique-identifier="bookid">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>Nav Title</dc:title>
  <dc:identifier id="bookid">urn:uuid:nav</dc:identifier>
 </metadata>
 <manifest>
  <item id="c1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
 </manifest>
 <spine><itemref idref="c1"/></spine>
</package>`),
    html: {
      "chapter1.xhtml":
        '<html><body><h1>One</h1><p>worda wordb</p></body></html>',
      "nav.xhtml":
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="chapter1.xhtml">Chapter One</a></li></ol></nav></body></html>',
    },
    images: {},
    css: {},
  };
  const result = processEpub(epubObject);
  expect(result.toc).toEqual([
    { src: "chapter1.xhtml", label: "Chapter One", playOrder: null },
  ]);
  expect(result.spine[0].label).toBe("Chapter One");
});

test("nav links with OEBPS-prefixed hrefs resolve to spine chapters", () => {
  const epubObject = {
    opf: parseDoc(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" unique-identifier="bookid">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>Oebps Title</dc:title>
  <dc:identifier id="bookid">urn:uuid:oebps</dc:identifier>
 </metadata>
 <manifest>
  <item id="c1" href="OEBPS/chapter1.xhtml" media-type="application/xhtml+xml"/>
  <item id="nav" href="OEBPS/nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
 </manifest>
 <spine><itemref idref="c1"/></spine>
</package>`),
    html: {
      "chapter1.xhtml":
        '<html><body><h1>One</h1><p>worda wordb</p></body></html>',
      "nav.xhtml":
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="OEBPS/chapter1.xhtml#top">Chapter One</a></li></ol></nav></body></html>',
    },
    images: {},
    css: {},
  };
  const result = processEpub(epubObject);
  expect(result.toc).toEqual([
    { src: "chapter1.xhtml", label: "Chapter One", playOrder: null },
  ]);
  expect(result.spine[0].label).toBe("Chapter One");
});

test("a chapter that fails to parse is skipped, not fatal", () => {
  const epubObject = {
    opf: parseDoc(packageDoc(
      "bookid",
      `  <dc:title>Bad Chapter</dc:title>
  <dc:identifier id="bookid">urn:uuid:bc</dc:identifier>
${COVER_META}`
    )),
    html: { "chapter1.xhtml": "<html><body><h1>unclosed</p></body></html>" },
    images: {},
    css: {},
  };
  const result = processEpub(epubObject);
  expect(result.spine).toEqual([]);
});

test("multiple dc:title elements fall back to Untitled", () => {
  const result = run(
    "bookid",
    `  <dc:title>First Title</dc:title>
  <dc:title>Second Title</dc:title>
  <dc:identifier id="bookid">urn:uuid:tm</dc:identifier>
${COVER_META}`
  );
  expect(result.metadata.common.title.value).toBe("Untitled");
});