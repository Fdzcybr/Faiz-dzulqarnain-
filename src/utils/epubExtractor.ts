import JSZip from 'jszip';
import { decodeHtmlEntities, stripHtmlToText } from './textChunker';

const MAX_EPUB_ENTRIES = 500;
const MAX_TOTAL_TEXT_BYTES = 25 * 1024 * 1024; // 25 MB uncompressed guard

export interface ExtractedEpub {
  title?: string;
  author?: string;
  chapters: Array<{ title: string; text: string }>;
}

function resolveRelativePath(baseDir: string, href: string): string {
  const cleanHref = href.split('#')[0].split('?')[0];
  const combined = baseDir ? `${baseDir}/${cleanHref}` : cleanHref;
  const segments = combined.split('/').filter((seg) => seg.length > 0 && seg !== '.');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  return resolved.join('/');
}

function extractTitleFromHtml(html: string, fallback: string): string {
  const hMatch = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  if (hMatch && hMatch[1]) {
    const clean = decodeHtmlEntities(hMatch[1].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length >= 2 && clean.length <= 110) return clean;
  }
  const tMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (tMatch && tMatch[1]) {
    const clean = decodeHtmlEntities(tMatch[1].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length >= 2 && clean.length <= 110 && clean.toLowerCase() !== 'untitled') {
      return clean;
    }
  }
  return fallback;
}

export async function extractEpubFromBuffer(buffer: Buffer): Promise<ExtractedEpub> {
  const zip = await JSZip.loadAsync(buffer);
  const allFileNames = Object.keys(zip.files);

  if (allFileNames.length > MAX_EPUB_ENTRIES) {
    throw new Error('Berkas EPUB memiliki terlalu banyak entri internal.');
  }

  let totalBytesRead = 0;
  const readZipText = async (filePath: string): Promise<string | null> => {
    const entry = zip.file(filePath) ?? zip.file(decodeURIComponent(filePath));
    if (!entry || entry.dir) return null;
    const content = await entry.async('string');
    totalBytesRead += Buffer.byteLength(content, 'utf8');
    if (totalBytesRead > MAX_TOTAL_TEXT_BYTES) {
      throw new Error('Ukuran konten EPUB melebihi batas aman pemrosesan.');
    }
    return content;
  };

  let opfPath: string | null = null;
  const containerXml = await readZipText('META-INF/container.xml');
  if (containerXml) {
    const rootMatch = containerXml.match(/full-path=["']([^"']+)["']/i);
    if (rootMatch && rootMatch[1]) {
      opfPath = rootMatch[1];
    }
  }

  if (!opfPath) {
    opfPath = allFileNames.find((name) => name.toLowerCase().endsWith('.opf')) ?? null;
  }

  let title: string | undefined;
  let author: string | undefined;
  const orderedHtmlPaths: string[] = [];

  if (opfPath) {
    const opfXml = await readZipText(opfPath);
    if (opfXml) {
      const titleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
      if (titleMatch?.[1]) {
        title = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')).trim();
      }
      const authorMatch = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
      if (authorMatch?.[1]) {
        author = decodeHtmlEntities(authorMatch[1].replace(/<[^>]+>/g, '')).trim();
      }

      const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
      const manifest = new Map<string, { href: string; mediaType: string }>();

      const itemRegex = /<item\b([^>]+)\/?>/gi;
      let match: RegExpExecArray | null;
      while ((match = itemRegex.exec(opfXml)) !== null) {
        const attrs = match[1];
        const idM = attrs.match(/\bid=["']([^"']+)["']/i);
        const hrefM = attrs.match(/\bhref=["']([^"']+)["']/i);
        const typeM = attrs.match(/\bmedia-type=["']([^"']+)["']/i);
        if (idM && hrefM) {
          manifest.set(idM[1], {
            href: hrefM[1],
            mediaType: typeM?.[1] ?? '',
          });
        }
      }

      const spineRegex = /<itemref\b[^>]*\bidref=["']([^"']+)["'][^>]*>/gi;
      while ((match = spineRegex.exec(opfXml)) !== null) {
        const item = manifest.get(match[1]);
        if (
          item &&
          (item.mediaType.includes('html') || /\.(xhtml|html|htm)$/i.test(item.href))
        ) {
          orderedHtmlPaths.push(resolveRelativePath(opfDir, item.href));
        }
      }
    }
  }

  // Fallback if OPF spine was missing
  if (orderedHtmlPaths.length === 0) {
    allFileNames
      .filter((name) => /\.(xhtml|html|htm)$/i.test(name) && !name.toLowerCase().includes('nav'))
      .sort()
      .forEach((name) => orderedHtmlPaths.push(name));
  }

  const chapters: Array<{ title: string; text: string }> = [];
  for (let i = 0; i < orderedHtmlPaths.length; i++) {
    const html = await readZipText(orderedHtmlPaths[i]);
    if (!html) continue;
    const plain = stripHtmlToText(html);
    if (plain.length < 20) continue;
    const chapTitle = extractTitleFromHtml(html, `Bab ${chapters.length + 1}`);
    chapters.push({ title: chapTitle, text: plain });
  }

  return { title, author, chapters };
}
