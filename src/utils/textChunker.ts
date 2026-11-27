import type {
  BookChapter,
  BookSegment,
  DocumentFormat,
  IntonationPreset,
  IntonationPresetId,
  NarratorVoiceId,
  VoiceOption,
} from '../types/book';

export const ALLOWED_VOICES: readonly NarratorVoiceId[] = [
  'Kore',
  'Charon',
  'Puck',
  'Fenrir',
  'Zephyr',
] as const;

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'Kore',
    name: 'Kore',
    character: 'Hangat & Jernih',
    description: 'Artikulasi halus dengan jeda napas alami, ideal untuk novel, esai, dan bacaan harian.',
    toneTag: 'Suara Netral Hangat',
  },
  {
    id: 'Charon',
    name: 'Charon',
    character: 'Berwibawa & Tenang',
    description: 'Timbre rendah yang stabil dan meyakinkan untuk sejarah, biografi, dan nonfiksi mendalam.',
    toneTag: 'Bariton Tenang',
  },
  {
    id: 'Puck',
    name: 'Puck',
    character: 'Cerah & Ekspresif',
    description: 'Dinamis dengan variasi nada hidup, cocok untuk cerita fiksi, dialog, dan artikel populer.',
    toneTag: 'Cerah Lincah',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    character: 'Dalam & Dramatis',
    description: 'Resonansi kuat penuh penghayatan untuk sastra epik, misteri, dan kisah petualangan.',
    toneTag: 'Dalam Ekspresif',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    character: 'Lembut & Meditatif',
    description: 'Ritme perlahan dan teduh untuk puisi, refleksi filosofis, dan bacaan sebelum tidur.',
    toneTag: 'Lembut Teduh',
  },
];

export const INTONATION_PRESETS: IntonationPreset[] = [
  {
    id: 'audiobook_warm',
    label: 'Narator Buku Hangat',
    shortDesc: 'Ritme bercerita stabil dengan penekanan alami pada koma dan akhir kalimat.',
    stylePrompt: 'Warm, natural audiobook narrator with gentle pacing and authentic pauses',
  },
  {
    id: 'storyteller_expressive',
    label: 'Pencerita Ekspresif',
    shortDesc: 'Intonasi emosional yang menghidupkan dialog, suasana, dan klimaks cerita.',
    stylePrompt: 'Expressive literary storyteller with rich emotional nuance and natural dialogue flow',
  },
  {
    id: 'academic_clear',
    label: 'Akademik & Jernih',
    shortDesc: 'Pelafalan presisi dan terstruktur untuk makalah, buku teks, dan laporan PDF.',
    stylePrompt: 'Clear, articulate academic lecturer with measured and crisp pronunciation',
  },
  {
    id: 'bedtime_calm',
    label: 'Tenang Sebelum Tidur',
    shortDesc: 'Tempo melambat yang menenangkan tanpa lonjakan nada mendadak.',
    stylePrompt: 'Soothing, slow, calm late-night storyteller with soft reassuring tone',
  },
  {
    id: 'documentary_crisp',
    label: 'Dokumenter Tegas',
    shortDesc: 'Gaya narasi film dokumenter yang berwibawa dan penuh bobot.',
    stylePrompt: 'Authoritative, composed documentary narrator with resonant deliberate pacing',
  },
];

const SUPPORTED_EXTENSIONS: Record<string, DocumentFormat> = {
  '.pdf': 'PDF',
  '.docx': 'DOCX',
  '.epub': 'EPUB',
  '.txt': 'TXT',
  '.md': 'MD',
  '.markdown': 'MD',
  '.html': 'HTML',
  '.htm': 'HTML',
  '.rtf': 'RTF',
};

const MIME_TO_FORMAT: Record<string, DocumentFormat> = {
  'application/pdf': 'PDF',
  'application/x-pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/epub+zip': 'EPUB',
  'application/x-epub+zip': 'EPUB',
  'text/plain': 'TXT',
  'text/markdown': 'MD',
  'text/x-markdown': 'MD',
  'text/html': 'HTML',
  'application/xhtml+xml': 'HTML',
  'application/rtf': 'RTF',
  'text/rtf': 'RTF',
};

export function detectFormatFromFilename(fileName: string): DocumentFormat | null {
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const ext = lower.slice(dotIdx);
  return SUPPORTED_EXTENSIONS[ext] ?? null;
}

export function isLegacyBinaryOffice(bytes?: Uint8Array): boolean {
  if (!bytes || bytes.length < 8) return false;
  // OLE2 Compound Document header: D0 CF 11 E0 A1 B1 1A E1 (.doc, .xls, .ppt)
  return (
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

export function isZipArchiveHeader(bytes?: Uint8Array): boolean {
  if (!bytes || bytes.length < 4) return false;
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export function detectFormatFromFile(
  fileName: string,
  mimeType?: string,
  headerBytes?: Uint8Array
): DocumentFormat | null {
  // 1. Magic-byte detection for PDF (most reliable even when mobile strips extension)
  if (headerBytes && headerBytes.length >= 5) {
    const asciiPrefix = String.fromCharCode(...headerBytes.slice(0, Math.min(headerBytes.length, 64)));
    if (asciiPrefix.includes('%PDF-')) return 'PDF';
    const trimmedPrefix = asciiPrefix.trimStart().toLowerCase();
    if (trimmedPrefix.startsWith('{\\rtf')) return 'RTF';
    if (trimmedPrefix.startsWith('<!doctype html') || trimmedPrefix.startsWith('<html')) {
      return 'HTML';
    }
  }

  // 2. Filename extension
  const byName = detectFormatFromFilename(fileName);
  if (byName) return byName;

  // 3. MIME type fallback
  if (mimeType) {
    const baseMime = mimeType.split(';')[0].trim().toLowerCase();
    if (MIME_TO_FORMAT[baseMime]) {
      return MIME_TO_FORMAT[baseMime];
    }
  }

  return null;
}

export function cleanFileTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  const spaced = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return 'Dokumen Tanpa Judul';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<(h[1-6]|p|div|li|blockquote|section|article|tr|br)\b[^>]*>/gi, '\n\n')
    .replace(/<\/(h[1-6]|p|div|li|blockquote|section|article|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');

  text = decodeHtmlEntities(text);
  return normalizeDocumentText(text);
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '...',
    '&lsquo;': '‘',
    '&rsquo;': '’',
    '&ldquo;': '“',
    '&rdquo;': '”',
  };

  return input
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => {
      if (named[entity]) return named[entity];
      if (entity.startsWith('&#x') || entity.startsWith('&#X')) {
        const code = parseInt(entity.slice(3, -1), 16);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : ' ';
      }
      if (entity.startsWith('&#')) {
        const code = parseInt(entity.slice(2, -1), 10);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : ' ';
      }
      return entity;
    });
}

export function stripMarkdownToPlain(markdown: string): string {
  if (!markdown) return '';
  const cleaned = markdown
    .replace(/\r\n/g, '\n')
    // Preserve heading lines cleanly without hashes
    .replace(/^#{1,6}\s+(.+)$/gm, '\n\n$1\n\n')
    // Remove fenced code block markers
    .replace(/```[\s\S]*?```/g, (block) => {
      const inner = block.replace(/^```[^\n]*\n?/, '').replace(/```$/, '').trim();
      return inner ? `\n\n${inner}\n\n` : '';
    })
    // Convert images to alt text or remove
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    // Convert links [label](url) to label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove emphasis markers
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    // Remove blockquote prefix
    .replace(/^\s*>\s?/gm, '')
    // Remove horizontal rules
    .replace(/^\s*([-*_]){3,}\s*$/gm, '\n');

  return normalizeDocumentText(cleaned);
}

export function stripRtfToText(rtf: string): string {
  if (!rtf) return '';
  let text = rtf
    // Remove fonttbl / colortbl / stylesheet / info / pict groups while preserving boundary space
    .replace(/\{\\\*(?:[^{}]|\{[^{}]*\})*\}/g, ' ')
    .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict)(?:[^{}]|\{[^{}]*\})*\}/gi, ' ')
    // Convert paragraph / line commands
    .replace(/\\(?:par|line)\b\s?/gi, '\n\n')
    .replace(/\\tab\b\s?/gi, ' ')
    // Decode hex escapes like \'e9
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    // Remove remaining RTF control words
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '');

  return normalizeDocumentText(text);
}

export function normalizeDocumentText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Fix hyphenated line-breaks common in PDFs (e.g. "perkem-\nbangan")
    .replace(/([A-Za-zÀ-ÿ])-\n([A-Za-zÀ-ÿ])/g, '$1$2')
    // Collapse trailing spaces per line
    .replace(/[ \t]+\n/g, '\n')
    // Collapse 3+ newlines into paragraph break
    .replace(/\n{3,}/g, '\n\n')
    // Collapse excessive inline spaces
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const HEADING_PATTERNS = [
  /^(bab|chapter|bagian|part|prolog|epilog|pendahuluan|penutup|daftar isi|kata pengantar|ringkasan|kesimpulan)\b/i,
  /^(?:[IVXLCDM]+|\d{1,2})\.\s+[A-ZÀ-Ý]/,
];

export function isLikelyHeading(paragraph: string): boolean {
  const trimmed = paragraph.trim();
  if (!trimmed || trimmed.length > 95) return false;
  if (/[.?!,;:]$/.test(trimmed) && !/^(bab|chapter|bagian|part)\b/i.test(trimmed)) {
    return false;
  }
  if (HEADING_PATTERNS.some((rx) => rx.test(trimmed))) {
    return true;
  }
  const words = trimmed.split(/\s+/);
  // Short title-like line without ending punctuation
  if (words.length >= 1 && words.length <= 8 && trimmed.length >= 4 && trimmed.length <= 65) {
    const upperRatio =
      trimmed.replace(/[^A-ZÀ-Ý]/g, '').length / Math.max(1, trimmed.replace(/[^A-Za-zÀ-ÿ]/g, '').length);
    if (upperRatio > 0.7) return true;
  }
  return false;
}

export function splitIntoSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?…]+(?:[.!?…]+["”’')]*|$)/g);
  if (!parts) return [cleaned];
  return parts.map((s) => s.trim()).filter(Boolean);
}

export function splitLongParagraph(paragraph: string, maxChars = 480): string[] {
  const trimmed = paragraph.replace(/\s+/g, ' ').trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const sentences = splitIntoSentences(trimmed);
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (!current) {
      if (sentence.length <= maxChars) {
        current = sentence;
      } else {
        // Hard-split extremely long run-on sentence on comma or space
        const subParts = splitOversizedSentence(sentence, maxChars);
        chunks.push(...subParts.slice(0, -1));
        current = subParts[subParts.length - 1] ?? '';
      }
      continue;
    }

    if (current.length + 1 + sentence.length <= maxChars) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      if (sentence.length <= maxChars) {
        current = sentence;
      } else {
        const subParts = splitOversizedSentence(sentence, maxChars);
        chunks.push(...subParts.slice(0, -1));
        current = subParts[subParts.length - 1] ?? '';
      }
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function splitOversizedSentence(sentence: string, maxChars: number): string[] {
  const words = sentence.split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= maxChars) {
      line = `${line} ${word}`;
    } else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  return out;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function buildBookStructure(
  rawText: string,
  fallbackTitle: string,
  explicitChapters?: Array<{ title: string; text: string }>
): {
  chapters: BookChapter[];
  segments: BookSegment[];
  wordCount: number;
  estimatedMinutes: number;
} {
  const chapters: BookChapter[] = [];
  const segments: BookSegment[] = [];

  if (explicitChapters && explicitChapters.length > 0) {
    explicitChapters.forEach((chap, cIdx) => {
      const normalized = normalizeDocumentText(chap.text);
      if (!normalized) return;
      const chapterIndex = chapters.length;
      const startSegmentIndex = segments.length;

      // Add chapter title as heading segment
      const titleText = chap.title.trim() || `Bagian ${chapterIndex + 1}`;
      segments.push({
        id: `seg-${segments.length}`,
        chapterIndex,
        text: titleText,
        isHeading: true,
        wordCount: countWords(titleText),
      });

      const rawParas = normalized
        .split(/\n{2,}/)
        .map((p) => p.replace(/\n+/g, ' ').trim())
        .filter((p) => p.length > 0);

      for (const para of rawParas) {
        if (para.toLowerCase() === titleText.toLowerCase()) continue;
        const pieces = splitLongParagraph(para, 460);
        for (const piece of pieces) {
          segments.push({
            id: `seg-${segments.length}`,
            chapterIndex,
            text: piece,
            isHeading: false,
            wordCount: countWords(piece),
          });
        }
      }

      const segmentCount = segments.length - startSegmentIndex;
      if (segmentCount > 0) {
        chapters.push({
          index: chapterIndex,
          title: titleText,
          startSegmentIndex,
          segmentCount,
        });
      }
    });
  } else {
    const normalized = normalizeDocumentText(rawText);
    // Split on double newlines; if PDF only has single newlines, merge lines intelligently
    let rawParagraphs = normalized
      .split(/\n{2,}/)
      .map((block) => block.replace(/\n+/g, ' ').trim())
      .filter(Boolean);

    // If a PDF extracted as one giant single-newline blob, split on single newlines where line ends with punctuation or looks like heading
    if (rawParagraphs.length <= 2 && normalized.includes('\n')) {
      const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
      const rebuilt: string[] = [];
      let buffer = '';
      for (const line of lines) {
        if (isLikelyHeading(line)) {
          if (buffer) {
            rebuilt.push(buffer.trim());
            buffer = '';
          }
          rebuilt.push(line);
        } else {
          buffer = buffer ? `${buffer} ${line}` : line;
          if (/[.!?…”"]$/.test(line) && buffer.length >= 220) {
            rebuilt.push(buffer.trim());
            buffer = '';
          }
        }
      }
      if (buffer) rebuilt.push(buffer.trim());
      if (rebuilt.length > rawParagraphs.length) {
        rawParagraphs = rebuilt;
      }
    }

    let currentChapterIndex = -1;

    const ensureInitialChapter = (title: string) => {
      if (currentChapterIndex === -1) {
        currentChapterIndex = 0;
        chapters.push({
          index: 0,
          title,
          startSegmentIndex: segments.length,
          segmentCount: 0,
        });
      }
    };

    for (const para of rawParagraphs) {
      if (isLikelyHeading(para)) {
        const nextIdx = chapters.length;
        currentChapterIndex = nextIdx;
        chapters.push({
          index: nextIdx,
          title: para,
          startSegmentIndex: segments.length,
          segmentCount: 1,
        });
        segments.push({
          id: `seg-${segments.length}`,
          chapterIndex: currentChapterIndex,
          text: para,
          isHeading: true,
          wordCount: countWords(para),
        });
      } else {
        ensureInitialChapter(fallbackTitle || 'Bagian 1');
        const pieces = splitLongParagraph(para, 460);
        for (const piece of pieces) {
          segments.push({
            id: `seg-${segments.length}`,
            chapterIndex: currentChapterIndex,
            text: piece,
            isHeading: false,
            wordCount: countWords(piece),
          });
          chapters[currentChapterIndex].segmentCount += 1;
        }
      }
    }
  }

  // Fallback if empty
  const totalWords = segments.reduce((acc, s) => acc + s.wordCount, 0);
  const estimatedMinutes = Math.max(1, Math.round(totalWords / 155));

  return {
    chapters,
    segments,
    wordCount: totalWords,
    estimatedMinutes,
  };
}

export function buildIntonationPrompt(
  presetId: IntonationPresetId,
  customStyle?: string,
  isHeading?: boolean,
  _language: 'id-ID' | 'en-US' = 'id-ID'
): string {
  const preset =
    INTONATION_PRESETS.find((p) => p.id === presetId) ?? INTONATION_PRESETS[0];

  const parts: string[] = [preset.stylePrompt];
  if (isHeading) {
    parts.push('Read this chapter or section heading with gentle poise and a brief natural pause afterward.');
  }
  if (customStyle && customStyle.trim().length > 0) {
    parts.push(`Additional delivery direction: ${customStyle.trim().slice(0, 220)}`);
  }
  return parts.join(' ');
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
