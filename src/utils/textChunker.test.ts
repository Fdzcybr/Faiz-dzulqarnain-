import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  buildBookStructure,
  buildIntonationPrompt,
  detectFormatFromFile,
  detectFormatFromFilename,
  formatDuration,
  isLegacyBinaryOffice,
  normalizeDocumentText,
  splitLongParagraph,
  stripHtmlToText,
  stripMarkdownToPlain,
  stripRtfToText,
} from './textChunker';
import { extractEpubFromBuffer } from './epubExtractor';

test('detectFormatFromFilename supports PDF and other document formats', () => {
  assert.equal(detectFormatFromFilename('Novel_Senja.pdf'), 'PDF');
  assert.equal(detectFormatFromFilename('Laporan.DOCX'), 'DOCX');
  assert.equal(detectFormatFromFilename('ebook.epub'), 'EPUB');
  assert.equal(detectFormatFromFilename('catatan.md'), 'MD');
  assert.equal(detectFormatFromFilename('artikel.html'), 'HTML');
  assert.equal(detectFormatFromFilename('naskah.rtf'), 'RTF');
  assert.equal(detectFormatFromFilename('catatan.txt'), 'TXT');
  assert.equal(detectFormatFromFilename('foto.png'), null);
});

test('detectFormatFromFile detects PDF, RTF, and MIME types even without filename extension', () => {
  const pdfHeader = new TextEncoder().encode('%PDF-1.7\n1 0 obj');
  assert.equal(detectFormatFromFile('document_without_ext', 'application/octet-stream', pdfHeader), 'PDF');

  const rtfHeader = new TextEncoder().encode('{\\rtf1\\ansi Hello}');
  assert.equal(detectFormatFromFile('unnamed', '', rtfHeader), 'RTF');

  assert.equal(
    detectFormatFromFile('file_dari_drive', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    'DOCX'
  );
  assert.equal(detectFormatFromFile('file_ebook', 'application/epub+zip'), 'EPUB');

  const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.equal(isLegacyBinaryOffice(ole2), true);
  assert.equal(isLegacyBinaryOffice(pdfHeader), false);
});

test('normalizeDocumentText repairs PDF hyphenated line breaks', () => {
  const raw = 'Perkem-\nbangan teknologi suara AI sangat pesat.\r\n\r\n\r\nParagraf kedua.';
  const normalized = normalizeDocumentText(raw);
  assert.equal(normalized, 'Perkembangan teknologi suara AI sangat pesat.\n\nParagraf kedua.');
});

test('stripHtmlToText removes scripts, styles, and decodes entities', () => {
  const html = `
    <html>
      <head><style>body { color: red; }</style></head>
      <body>
        <h1>Bab 1: Pagi di Pelabuhan</h1>
        <p>Matahari terbit &mdash; angin berembus lembut.</p>
        <script>alert('xss')</script>
      </body>
    </html>
  `;
  const text = stripHtmlToText(html);
  assert.ok(text.includes('Bab 1: Pagi di Pelabuhan'));
  assert.ok(text.includes('Matahari terbit — angin berembus lembut.'));
  assert.ok(!text.includes('alert'));
  assert.ok(!text.includes('color: red'));
});

test('stripMarkdownToPlain removes markdown syntax while keeping readable prose', () => {
  const md = '# Bab 1\n\nIni **teks tebal** dengan [tautan](https://example.com) dan *miring*.';
  const plain = stripMarkdownToPlain(md);
  assert.ok(plain.includes('Bab 1'));
  assert.ok(plain.includes('Ini teks tebal dengan tautan dan miring.'));
  assert.ok(!plain.includes('https://example.com'));
});

test('stripRtfToText extracts plain paragraphs from RTF markup', () => {
  const rtf = '{\\rtf1\\ansi{\\fonttbl\\f0 Times;}Halo dunia.\\par Ini paragraf kedua.}';
  const plain = stripRtfToText(rtf);
  assert.ok(plain.includes('Halo dunia.'));
  assert.ok(plain.includes('Ini paragraf kedua.'));
  assert.ok(!plain.includes('fonttbl'));
});

test('splitLongParagraph splits long blocks on sentence boundaries within budget', () => {
  const longPara =
    'Kalimat pertama menjelaskan suasana pagi yang cerah di pegunungan. ' +
    'Kalimat kedua menggambarkan kabut tipis yang perlahan menghilang tertiup angin selatan. ' +
    'Kalimat ketiga menceritakan langkah para pendaki yang mulai menyusuri jalan setapak berbatu.';
  const chunks = splitLongParagraph(longPara, 160);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 160, `Chunk exceeded budget: ${chunk.length}`);
  }
});

test('buildBookStructure detects chapters and creates ordered readable segments', () => {
  const sample = `
Bab 1: Awal Perjalanan

Langit masih gelap ketika kereta malam meninggalkan stasiun kecil itu. Suara roda besi beradu dengan rel menciptakan irama yang menenangkan.

Bab 2: Kota Pelabuhan

Di kejauhan, lampu mercusuar berkedip pelan menyambut kapal nelayan yang pulang menjelang fajar.
  `;
  const built = buildBookStructure(sample, 'Buku Uji');
  assert.equal(built.chapters.length, 2);
  assert.equal(built.chapters[0].title, 'Bab 1: Awal Perjalanan');
  assert.equal(built.chapters[1].title, 'Bab 2: Kota Pelabuhan');
  assert.ok(built.segments.length >= 4);
  assert.ok(built.wordCount > 25);
  assert.ok(built.estimatedMinutes >= 1);
});

test('buildIntonationPrompt includes preset guidance, heading poise, and custom instructions', () => {
  const prompt = buildIntonationPrompt('storyteller_expressive', 'Lebih lambat saat dialog', true);
  assert.ok(prompt.includes('storyteller'));
  assert.ok(prompt.includes('heading'));
  assert.ok(prompt.includes('Lebih lambat saat dialog'));
});

test('formatDuration renders mm:ss cleanly', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(602), '10:02');
  assert.equal(formatDuration(-5), '0:00');
});

test('extractEpubFromBuffer parses OPF metadata and chapter spine safely', async () => {
  const zip = new JSZip();
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`
  );
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0"?>
     <package>
       <metadata><dc:title>Kisah Nusantara</dc:title><dc:creator>A. R. Wijaya</dc:creator></metadata>
       <manifest>
         <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
       </manifest>
       <spine><itemref idref="c1"/></spine>
     </package>`
  );
  zip.file(
    'OEBPS/ch1.xhtml',
    `<html><body><h1>Bab 1: Ombak Tenang</h1><p>Air laut memantulkan cahaya senja dengan lembut di sepanjang dermaga kayu tua.</p></body></html>`
  );

  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const extracted = await extractEpubFromBuffer(buffer);
  assert.equal(extracted.title, 'Kisah Nusantara');
  assert.equal(extracted.author, 'A. R. Wijaya');
  assert.equal(extracted.chapters.length, 1);
  assert.equal(extracted.chapters[0].title, 'Bab 1: Ombak Tenang');
  assert.ok(extracted.chapters[0].text.includes('Air laut memantulkan cahaya senja'));
});
