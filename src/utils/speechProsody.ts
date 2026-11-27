import type { IntonationPresetId } from '../types/book';

export type SpeechLanguage = 'id-ID' | 'en-US';

export interface SpokenClause {
  text: string;
  pauseAfterMs: number;
  isHeading: boolean;
  isDialogue: boolean;
  isQuestion: boolean;
  isExclamation: boolean;
}

export interface BrowserProsodyParams {
  rate: number;
  pitch: number;
  pauseMs: number;
}

export interface MinimalBrowserVoice {
  voiceURI: string;
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const INDONESIAN_STOPWORDS =
  /\b(yang|dan|di|ke|dari|ini|itu|dengan|untuk|tidak|pada|adalah|dalam|akan|atau|kita|saya|kami|bab|bagian|tetapi|namun|karena|seperti|ketika|sambil|oleh|juga|sudah|masih|lebih|saat|menjadi|mereka|seorang|halaman)\b/gi;

const ENGLISH_STOPWORDS =
  /\b(the|and|of|to|in|that|is|was|for|with|as|his|her|they|this|from|have|had|were|their|would|about|chapter|which|into|through|across|morning|quietly)\b/gi;

export function detectSpeechLanguage(text: string): SpeechLanguage {
  const idMatches = text.match(INDONESIAN_STOPWORDS)?.length ?? 0;
  const enMatches = text.match(ENGLISH_STOPWORDS)?.length ?? 0;
  if (enMatches >= 3 && enMatches > idMatches * 1.4) {
    return 'en-US';
  }
  return 'id-ID';
}

export function prepareTextForNaturalSpeech(text: string): string {
  if (!text) return '';

  let out = text
    // Remove inline numeric footnotes/citations like [1], [12, 13]
    .replace(/\[\s*\d+(?:\s*[-,–]\s*\d+)*\s*\]/g, '')
    // Remove decorative separators & bullet glyphs
    .replace(/[•▪◦●■◆▶►]/g, '')
    .replace(/(?:^|\s)[-*_=~]{3,}(?:\s|$)/g, ' ')
    // Turn em-dash / en-dash between phrases into natural breathing pause
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+--\s+/g, ', ')
    // Normalize ellipsis
    .replace(/…|\.{3,}/g, '...')
    // Remove markdown stray emphasis if any survived
    .replace(/[_*`#]+/g, '')
    // Expand common Indonesian abbreviations so TTS pronounces them smoothly
    .replace(/\bhlm\.\s*/gi, 'halaman ')
    .replace(/\bhal\.\s*/gi, 'halaman ')
    .replace(/\bdkk\.(?!\w)/gi, 'dan kawan-kawan')
    .replace(/\bdll\.(?!\w)/gi, 'dan lain-lain')
    .replace(/\bdsb\.(?!\w)/gi, 'dan sebagainya')
    .replace(/\btsb\.(?!\w)/gi, 'tersebut')
    .replace(/\bs\.d\.(?!\w)/gi, 'sampai dengan')
    .replace(/\byth\.\s*/gi, 'Yang Terhormat ')
    .replace(/\bNo\.\s*(?=\d)/g, 'Nomor ')
    // Make chapter colons pause warmly (e.g. "Bab 1: Kabut" -> "Bab 1, Kabut")
    .replace(/\b(Bab|Bagian|Chapter|Part)\s+([0-9IVXLCDM]+)\s*:\s*/gi, '$1 $2, ')
    // Normalize quotation marks and whitespace
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:!?])([^\s"'”’)\].0-9])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();

  // Avoid double commas produced by dash replacement next to commas
  out = out.replace(/,\s*,+/g, ',').replace(/^,\s*/, '').trim();
  return out;
}

const ABBREV_PROTECT = /\b(Dr|Prof|Ir|Mr|Mrs|Ms|St|Jl|No|S\.H|M\.Si|Ph\.D)\.$/i;

function splitIntoSentences(text: string): string[] {
  const sentences: string[] = [];
  let current = '';

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    current += ch;

    const isEndPunct = ch === '.' || ch === '!' || ch === '?';
    if (!isEndPunct) continue;

    // Keep consecutive punctuation like "..." or "?!" together
    while (i + 1 < text.length && (text[i + 1] === '.' || text[i + 1] === '!' || text[i + 1] === '?')) {
      i++;
      current += text[i];
    }
    // Include closing quote or parenthesis right after sentence punctuation
    while (i + 1 < text.length && /["')\]”’]/.test(text[i + 1])) {
      i++;
      current += text[i];
    }

    const nextChar = text[i + 1];
    const atBoundary = nextChar === undefined || /\s/.test(nextChar);
    if (!atBoundary) continue;

    const trimmed = current.trim();
    if (ch === '.' && ABBREV_PROTECT.test(trimmed)) {
      continue;
    }

    if (trimmed) {
      sentences.push(trimmed);
      current = '';
    }
  }

  if (current.trim()) {
    sentences.push(current.trim());
  }
  return sentences;
}

function splitLongSentenceAtClauses(sentence: string, maxChars = 135): string[] {
  if (sentence.length <= maxChars) return [sentence];

  const parts = sentence.split(/(?<=[,;:])\s+/);
  if (parts.length <= 1) return [sentence];

  const grouped: string[] = [];
  let buf = '';
  for (const part of parts) {
    if (!buf) {
      buf = part;
    } else if (buf.length + 1 + part.length <= maxChars) {
      buf = `${buf} ${part}`;
    } else {
      grouped.push(buf.trim());
      buf = part;
    }
  }
  if (buf.trim()) grouped.push(buf.trim());
  return grouped;
}

export function splitIntoNaturalClauses(text: string, isHeading = false): SpokenClause[] {
  const cleaned = prepareTextForNaturalSpeech(text);
  if (!cleaned) return [];

  if (isHeading) {
    return [
      {
        text: cleaned,
        pauseAfterMs: 620,
        isHeading: true,
        isDialogue: false,
        isQuestion: cleaned.endsWith('?'),
        isExclamation: cleaned.endsWith('!'),
      },
    ];
  }

  const sentences = splitIntoSentences(cleaned);
  const clauses: SpokenClause[] = [];

  for (const sentence of sentences) {
    const subClauses = splitLongSentenceAtClauses(sentence, 135);
    subClauses.forEach((piece, idx) => {
      const isLastInSentence = idx === subClauses.length - 1;
      const stripped = piece.replace(/["')\]”’]+$/g, '');
      const isQuestion = stripped.endsWith('?');
      const isExclamation = stripped.endsWith('!');
      const isEllipsis = stripped.endsWith('...');
      const isDialogue = /"[^"]{3,}"/.test(piece) || /^"/.test(piece);

      let pauseAfterMs = 175;
      if (isEllipsis) {
        pauseAfterMs = 480;
      } else if (isLastInSentence) {
        pauseAfterMs = isQuestion || isExclamation ? 390 : 340;
      }

      clauses.push({
        text: piece,
        pauseAfterMs,
        isHeading: false,
        isDialogue,
        isQuestion,
        isExclamation,
      });
    });
  }

  return clauses;
}

const PRESET_PAUSE_SCALE: Record<IntonationPresetId, number> = {
  audiobook_warm: 1.05,
  storyteller_expressive: 1.1,
  academic_clear: 1.0,
  bedtime_calm: 1.25,
  documentary_crisp: 1.1,
};

export function getBrowserProsodyParams(
  presetId: IntonationPresetId,
  basePlaybackRate: number,
  clause: SpokenClause
): BrowserProsodyParams {
  const pauseMultiplier = PRESET_PAUSE_SCALE[presetId] ?? 1.05;

  // Keep original voice pitch (1.0) and natural rate without artificial distortion
  const rate = presetId === 'bedtime_calm' ? basePlaybackRate * 0.92 : basePlaybackRate;
  const pitch = 1.0;
  let pauseMs = clause.pauseAfterMs * pauseMultiplier;

  if (clause.isHeading) {
    pauseMs = Math.max(pauseMs, 560);
  }

  const rateScale = Math.max(0.65, Math.min(1.5, basePlaybackRate));
  pauseMs = Math.round(pauseMs / Math.sqrt(rateScale));

  return {
    rate: Number(Math.max(0.65, Math.min(1.65, rate)).toFixed(3)),
    pitch,
    pauseMs: Math.max(110, Math.min(900, pauseMs)),
  };
}

export function scoreBrowserVoice(
  voice: MinimalBrowserVoice,
  preferredLang: SpeechLanguage
): number {
  const langLower = (voice.lang || '').toLowerCase();
  const nameLower = (voice.name || '').toLowerCase();
  const prefPrefix = preferredLang.slice(0, 2).toLowerCase();
  let score = 0;

  if (langLower === preferredLang.toLowerCase()) {
    score += 120;
  } else if (langLower.startsWith(prefPrefix)) {
    score += 100;
  } else if (preferredLang === 'id-ID' && langLower.startsWith('ms')) {
    score += 40;
  }

  // Keep Google Bahasa Indonesia / natural Indonesian voices consistently first
  if (/google/i.test(nameLower) && langLower.startsWith(prefPrefix)) {
    score += 80;
  }
  if (/(natural|neural|wavenet|studio|premium|enhanced|siri)/i.test(nameLower)) {
    score += 65;
  }
  if (/(gadis|ardi|damayanti|aria|jenny|guy|ava|andrew)/i.test(nameLower)) {
    score += 35;
  }
  if (voice.localService === false) {
    score += 10;
  }

  if (/(espeak|compact|festival|mbrola|flite|eloquence|zarvox|trinoids|boing|albert|bad news)/i.test(nameLower)) {
    score -= 80;
  }

  if (voice.default) {
    score += 5;
  }

  return score;
}

export function rankBrowserVoices<T extends MinimalBrowserVoice>(
  voices: readonly T[],
  preferredLang: SpeechLanguage
): T[] {
  return [...voices].sort(
    (a, b) => scoreBrowserVoice(b, preferredLang) - scoreBrowserVoice(a, preferredLang)
  );
}

export function formatBrowserVoiceLabel(voice: MinimalBrowserVoice): string {
  const cleanName = voice.name
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s+-\s+Indonesian\s*\(Indonesia\)/i, '')
    .replace(/\s+\(Indonesia\)/i, '')
    .trim();
  return `${cleanName} (${voice.lang})`;
}

export function wrapPcm16ToWav(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Uint8Array {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBytes.byteLength;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      out[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  out.set(pcmBytes, 44);
  return out;
}

export interface VerbatimCheckResult {
  isVerbatim: boolean;
  wordRecall: number;
  lengthRatio: number;
  hasConversationalPrefix: boolean;
}

const CONVERSATIONAL_PREFIX_WORDS = new Set([
  'baik',
  'baiklah',
  'tentu',
  'oke',
  'okay',
  'halo',
  'hai',
  'berikut',
  'silakan',
  'sure',
  'certainly',
  'here',
]);

function tokenizeWords(input: string): string[] {
  const matches = input.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return matches ?? [];
}

export function evaluateVerbatimMatch(expected: string, actual: string): VerbatimCheckResult {
  const expectedWords = tokenizeWords(expected);
  const actualWords = tokenizeWords(actual);

  if (expectedWords.length === 0 || actualWords.length === 0) {
    return {
      isVerbatim: true,
      wordRecall: 1,
      lengthRatio: 1,
      hasConversationalPrefix: false,
    };
  }

  const firstActual = actualWords[0];
  const firstExpected = expectedWords[0];
  const hasConversationalPrefix =
    firstActual !== firstExpected && CONVERSATIONAL_PREFIX_WORDS.has(firstActual);

  const actualCounts = new Map<string, number>();
  for (const w of actualWords) {
    actualCounts.set(w, (actualCounts.get(w) ?? 0) + 1);
  }

  let matched = 0;
  for (const w of expectedWords) {
    const remaining = actualCounts.get(w) ?? 0;
    if (remaining > 0) {
      matched += 1;
      actualCounts.set(w, remaining - 1);
    }
  }

  const wordRecall = Number((matched / expectedWords.length).toFixed(3));
  const lengthRatio = Number((actualWords.length / expectedWords.length).toFixed(3));

  // Short headings (<= 5 words) tolerate slightly wider length variance from ASR tokenization
  const maxRatio = expectedWords.length <= 5 ? 1.5 : 1.32;
  const minRatio = expectedWords.length <= 5 ? 0.65 : 0.72;
  const minRecall = expectedWords.length <= 5 ? 0.7 : 0.78;

  const isVerbatim =
    !hasConversationalPrefix &&
    wordRecall >= minRecall &&
    lengthRatio >= minRatio &&
    lengthRatio <= maxRatio;

  return {
    isVerbatim,
    wordRecall,
    lengthRatio,
    hasConversationalPrefix,
  };
}

