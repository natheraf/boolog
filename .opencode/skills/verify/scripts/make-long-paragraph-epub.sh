#!/bin/sh
# Builds the long-paragraph EPUB fixture used by search-iterator verification.
set -eu
DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
SKILL=$(CDPATH= cd -- "$DIR/.." && pwd)
OUT="${1:-$SKILL/fixtures/long-paragraph.epub}"
if ! command -v zip >/dev/null 2>&1; then
  echo "ERROR: zip not found (install zip to regenerate the fixture)" >&2
  exit 1
fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/META-INF" "$TMP/OEBPS"
printf '%s' 'application/epub+zip' > "$TMP/mimetype"
cat > "$TMP/META-INF/container.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
 <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
EOF
cat > "$TMP/OEBPS/content.opf" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="2.0">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:identifier id="bookid">urn:uuid:verify-long-para-1</dc:identifier>
  <dc:title>Verify Long Paragraph</dc:title>
  <dc:creator>Verifier</dc:creator>
  <dc:language>en</dc:language>
  <meta name="cover" content="none"/>
 </metadata>
 <manifest>
  <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
  <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
 </manifest>
 <spine toc="ncx">
  <itemref idref="ch1"/>
 </spine>
</package>
EOF
cat > "$TMP/OEBPS/toc.ncx" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
 <head><meta name="dtb:uid" content="urn:uuid:verify-long-para-1"/></head>
 <docTitle><text>Verify Long Paragraph</text></docTitle>
 <docAuthor><text>Verifier</text></docAuthor>
 <navMap>
  <navPoint id="np1" playOrder="1"><navLabel><text>Chapter One</text></navLabel><content src="chapter1.xhtml"/></navPoint>
 </navMap>
</ncx>
EOF
PARA="BEGINNING_OF_LONG_PARAGRAPH_XYZ."
i=1
while [ "$i" -le 60 ]; do
  PARA="$PARA The quick brown fox jumps over the lazy dog while the reading application measures how much text fits upon a single page of the digital bookshelf."
  i=$((i + 1))
done
PARA="$PARA END_OF_LONG_PARAGRAPH_XYZ."
{
  printf '%s\n' '<?xml version="1.0" encoding="utf-8"?>'
  printf '%s\n' '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter One</title></head><body>'
  printf '%s\n' '<h1>Chapter One</h1>'
  printf '%s\n' '<p>Short intro paragraph so the chapter has structure.</p>'
  printf '<p id="longpara">%s</p>\n' "$PARA"
  printf '%s' '</body></html>'
} > "$TMP/OEBPS/chapter1.xhtml"
mkdir -p "$(dirname "$OUT")"
rm -f "$OUT"
(cd "$TMP" && zip -q -X -0 "$OUT" mimetype && zip -q -X -r "$OUT" META-INF OEBPS)
echo "wrote $OUT"