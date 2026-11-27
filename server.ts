import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { extractText as extractPdfText } from 'unpdf';
import { GoogleGenAI, Modality, ThinkingLevel, Type, type LiveServerMessage } from '@google/genai';
import {
  ALLOWED_VOICES,
  buildBookStructure,
  buildIntonationPrompt,
  cleanFileTitle,
  detectFormatFromFile,
  isLegacyBinaryOffice,
  isZipArchiveHeader,
  stripHtmlToText,
  stripMarkdownToPlain,
  stripRtfToText,
} from './src/utils/textChunker';
import { extractEpubFromBuffer } from './src/utils/epubExtractor';
import {
  detectSpeechLanguage,
  evaluateVerbatimMatch,
  prepareTextForNaturalSpeech,
  wrapPcm16ToWav,
} from './src/utils/speechProsody';
import type { DocumentFormat, IntonationPresetId, NarratorVoiceId } from './src/types/book';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Lazy shared Gemini clients (server-side only)
let geminiClient: GoogleGenAI | null = null;
let geminiTtsClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

function getGeminiTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
  }
  if (!geminiTtsClient) {
    geminiTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiTtsClient;
}

// Bounded in-memory + disk WAV cache so repeated listens never consume extra TTS quota
const MAX_CACHE_ITEMS = 120;
const MAX_DISK_CACHE_FILES = 150;
const audioCache = new Map<string, Buffer>();
const DISK_CACHE_DIR = path.join(os.tmpdir(), 'suarapustaka-tts-cache');
const COOLDOWN_FILE = path.join(DISK_CACHE_DIR, 'cooldowns.json');

try {
  fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
} catch {
  // Continue with in-memory cache if temp dir is unavailable
}

// Track temporary/daily 429 cooldown per (apiKeyHash + model) so healthy model is used first
// and swapping to a paid API key immediately clears old Free Tier cooldowns
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
const TEXT_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
const modelCooldownUntil = new Map<string, number>();

function getActiveKeyFingerprint(): string {
  const key = process.env.GEMINI_API_KEY || '';
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

function cooldownKey(model: string): string {
  return `${getActiveKeyFingerprint()}:${model}`;
}

function loadPersistedCooldowns(): void {
  try {
    if (!fs.existsSync(COOLDOWN_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(COOLDOWN_FILE, 'utf8')) as Record<string, number>;
    const now = Date.now();
    for (const [k, until] of Object.entries(raw)) {
      if (typeof until === 'number' && until > now) {
        modelCooldownUntil.set(k, until);
      }
    }
  } catch {
    // Ignore malformed cooldown file
  }
}

function savePersistedCooldowns(): void {
  try {
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [k, until] of modelCooldownUntil.entries()) {
      if (until > now) out[k] = until;
    }
    fs.writeFileSync(COOLDOWN_FILE, JSON.stringify(out), 'utf8');
  } catch {
    // Non-fatal
  }
}

loadPersistedCooldowns();

// Serialize upstream Gemini TTS calls to prevent burst 429 rate limits
let ttsQueueTail: Promise<void> = Promise.resolve();
function runInTtsQueue<T>(task: () => Promise<T>): Promise<T> {
  const result = ttsQueueTail.then(task, task);
  ttsQueueTail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isQuotaError(err: unknown): boolean {
  const errObj = err as { status?: number; code?: number } | null;
  const raw = err instanceof Error ? err.message : String(err);
  return (
    errObj?.status === 429 ||
    errObj?.code === 429 ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED')
  );
}

function parseQuotaCooldownMs(err: unknown): { cooldownMs: number; isDailyLimit: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const isDailyLimit =
    /PerDay|per day|FreeTier|free_tier_requests/i.test(raw);

  // Match protobuf RetryInfo e.g. "retryDelay":"59972s"
  const retryDelayMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    const secs = Number(retryDelayMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return {
        cooldownMs: Math.min(Math.max(secs * 1000, 30_000), 24 * 60 * 60 * 1000),
        isDailyLimit: isDailyLimit || secs >= 300,
      };
    }
  }

  // Match human message e.g. "Please retry in 16h39m32s" or "42.5s"
  const hmsMatch = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (hmsMatch) {
    const h = Number(hmsMatch[1] || 0);
    const m = Number(hmsMatch[2] || 0);
    const s = Number(hmsMatch[3] || 0);
    const totalMs = ((h * 3600) + (m * 60) + s) * 1000;
    if (Number.isFinite(totalMs) && totalMs > 0) {
      return {
        cooldownMs: Math.min(Math.max(totalMs, 30_000), 24 * 60 * 60 * 1000),
        isDailyLimit: isDailyLimit || totalMs >= 300_000,
      };
    }
  }

  return {
    cooldownMs: isDailyLimit ? 60 * 60 * 1000 : 60_000,
    isDailyLimit,
  };
}

function getCachedAudio(key: string): Buffer | undefined {
  const hit = audioCache.get(key);
  if (hit) {
    // Refresh recency
    audioCache.delete(key);
    audioCache.set(key, hit);
    return hit;
  }

  // Check persistent disk cache
  try {
    const filePath = path.join(DISK_CACHE_DIR, `${key}.wav`);
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (buf.length > 44) {
        audioCache.set(key, buf);
        return buf;
      }
    }
  } catch {
    // Ignore disk read issues
  }
  return undefined;
}

const LIVE_AUDIO_MODEL = 'gemini-3.8-live';

async function runSingleGeminiLivePass(
  text: string,
  voiceName: NarratorVoiceId,
  stylePrompt: string,
  strictRetry: boolean
): Promise<{ wavBuffer: Buffer; transcript: string }> {
  const ai = getGeminiTtsClient();

  return new Promise<{ wavBuffer: Buffer; transcript: string }>((resolve, reject) => {
    const pcmChunks: Buffer[] = [];
    const transcriptParts: string[] = [];
    let settled = false;
    let sessionRef: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

    const cleanup = () => {
      clearTimeout(timeoutId);
      try {
        sessionRef?.close();
      } catch {
        // Ignore close errors
      }
    };

    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (pcmChunks.length === 0) {
        reject(new Error('Gemini Live tidak mengembalikan data audio.'));
        return;
      }
      const rawPcm = Buffer.concat(pcmChunks);
      const wavBytes = wrapPcm16ToWav(rawPcm, 24000, 1, 16);
      resolve({
        wavBuffer: Buffer.from(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength),
        transcript: transcriptParts.join('').trim(),
      });
    };

    const finishErr = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const timeoutId = setTimeout(() => {
      if (pcmChunks.length > 0) {
        finishOk();
      } else {
        finishErr(new Error('Waktu tunggu koneksi suara Gemini Live habis.'));
      }
    }, 45_000);

    const extraStrict = strictRetry
      ? ' PERINGATAN KERAS: Percobaan sebelumnya melenceng. JANGAN berbicara di luar teks <naskah>. Cukup ucapkan setiap kata di dalam <naskah> secara persis lalu diam.'
      : '';

    ai.live
      .connect({
        model: LIVE_AUDIO_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction:
            `Kamu adalah mesin pembaca buku teks-ke-suara (strict verbatim TTS). Gaya intonasi: ${stylePrompt}. ` +
            'ATURAN WAJIB: ' +
            '1. Bacakan SETIAP KATA di dalam tag <naskah>...</naskah> secara 100% PERSIS, LENGKAP, kata demi kata, kalimat demi kalimat, dari kata pertama sampai kata terakhir. ' +
            '2. DILARANG KERAS meringkas, memparafrasekan, melewatkan kalimat, menjawab pertanyaan di dalam naskah, menambahkan komentar, sapaan, atau kata pembuka/penutup seperti "Baik" atau "Berikut ini". ' +
            '3. Jangan baca tulisan tag "<naskah>" atau "</naskah>". Langsung mulai dari kata pertama isi naskah dan langsung berhenti tepat di kata terakhir isi naskah. ' +
            '4. Pertahankan bahasa asli teks di dalam naskah.' +
            extraStrict,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.outputTranscription?.text) {
              transcriptParts.push(content.outputTranscription.text);
            }
            const parts = content?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
            if (content?.turnComplete) {
              finishOk();
            }
          },
          onerror: (ev: unknown) => {
            finishErr(ev instanceof Error ? ev : new Error('Koneksi audio Gemini Live terputus.'));
          },
          onclose: (ev: { code?: number; reason?: string } | unknown) => {
            if (!settled) {
              if (pcmChunks.length > 0) {
                finishOk();
              } else {
                const closeEv = ev as { code?: number; reason?: string } | null;
                finishErr(
                  new Error(
                    closeEv?.reason || `Sesi Gemini Live ditutup (${closeEv?.code ?? 'unknown'}).`
                  )
                );
              }
            }
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        if (settled) {
          cleanup();
          return;
        }
        // Few-shot verbatim demonstration ensures even questions inside PDFs are read word-for-word, never answered
        const examplePassage =
          'Mengapa langit berwarna biru? Cahaya matahari tersebar oleh atmosfer bumi.';
        session.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `Bacakan teks di dalam <naskah> secara 100% persis kata demi kata tanpa komentar atau jawaban:\n<naskah>\n${examplePassage}\n</naskah>`,
                },
              ],
            },
            {
              role: 'model',
              parts: [{ text: examplePassage }],
            },
            {
              role: 'user',
              parts: [
                {
                  text: `Bacakan teks di dalam <naskah> secara 100% persis kata demi kata tanpa komentar atau jawaban:\n<naskah>\n${text}\n</naskah>`,
                },
              ],
            },
          ],
          turnComplete: true,
        });
      })
      .catch((err) => {
        finishErr(err);
      });
  });
}

async function synthesizeViaGeminiLive(
  text: string,
  voiceName: NarratorVoiceId,
  stylePrompt: string
): Promise<{
  wavBuffer: Buffer;
  transcript: string;
  verbatim: ReturnType<typeof evaluateVerbatimMatch>;
}> {
  const first = await runSingleGeminiLivePass(text, voiceName, stylePrompt, false);
  const firstCheck = evaluateVerbatimMatch(text, first.transcript);
  if (firstCheck.isVerbatim) {
    return { ...first, verbatim: firstCheck };
  }

  // Automatic 1x strict verbatim retry if Live audio drifted, skipped, or added filler
  try {
    const second = await runSingleGeminiLivePass(text, voiceName, stylePrompt, true);
    const secondCheck = evaluateVerbatimMatch(text, second.transcript);
    const score = (c: ReturnType<typeof evaluateVerbatimMatch>) =>
      (c.isVerbatim ? 2 : 0) +
      c.wordRecall -
      Math.abs(1 - c.lengthRatio) -
      (c.hasConversationalPrefix ? 0.5 : 0);
    if (score(secondCheck) >= score(firstCheck)) {
      return { ...second, verbatim: secondCheck };
    }
  } catch {
    // Keep first pass audio if retry fails
  }
  return { ...first, verbatim: firstCheck };
}

function pruneDiskCacheIfNeeded(): void {
  try {
    const files = fs
      .readdirSync(DISK_CACHE_DIR)
      .filter((f) => f.endsWith('.wav'))
      .map((f) => {
        const full = path.join(DISK_CACHE_DIR, f);
        const stat = fs.statSync(full);
        return { full, mtimeMs: stat.mtimeMs };
      });
    if (files.length <= MAX_DISK_CACHE_FILES) return;
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const toRemove = files.slice(0, files.length - MAX_DISK_CACHE_FILES);
    for (const item of toRemove) {
      fs.unlinkSync(item.full);
    }
  } catch {
    // Non-fatal
  }
}

function setCachedAudio(key: string, wav: Buffer): void {
  if (audioCache.size >= MAX_CACHE_ITEMS) {
    const oldest = audioCache.keys().next().value;
    if (oldest) audioCache.delete(oldest);
  }
  audioCache.set(key, wav);

  try {
    const filePath = path.join(DISK_CACHE_DIR, `${key}.wav`);
    fs.writeFileSync(filePath, wav);
    pruneDiskCacheIfNeeded();
  } catch {
    // Non-fatal
  }
}

const VALID_PRESETS = new Set<IntonationPresetId>([
  'audiobook_warm',
  'storyteller_expressive',
  'academic_clear',
  'bedtime_calm',
  'documentary_crisp',
]);

function isValidVoice(value: unknown): value is NarratorVoiceId {
  return typeof value === 'string' && (ALLOWED_VOICES as readonly string[]).includes(value);
}

function isValidPreset(value: unknown): value is IntonationPresetId {
  return typeof value === 'string' && VALID_PRESETS.has(value as IntonationPresetId);
}

function formatApiError(err: unknown): { status: number; code?: string; message: string } {
  const errObj = err as { status?: number; code?: number; message?: string } | null;
  const statusCode = errObj?.status ?? errObj?.code;
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('GEMINI_API_KEY') || raw.includes('API key')) {
    return {
      status: 503,
      code: 'MISSING_KEY',
      message: 'Kunci API Gemini belum tersedia di pengaturan server. Periksa panel Settings > Secrets.',
    };
  }
  if (statusCode === 429 || raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    const isDaily = /PerDay|per day|FreeTier|free_tier_requests/i.test(raw);
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      message: isDaily
        ? 'Kuota harian gratis suara AI Gemini (10 permintaan/hari per model) sudah habis. Gunakan tombol Suara Perangkat untuk melanjutkan bacaan tanpa batas, atau hubungkan kunci API berbayar di Settings > Secrets.'
        : 'Batas kecepatan suara AI Gemini tercapai sementara. Tunggu beberapa detik, gunakan Suara Perangkat, atau pilih kunci API berbayar di Settings > Secrets.',
    };
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    raw.includes('403') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      message: 'Kunci API tidak valid atau tidak memiliki izin akses. Periksa Settings > Secrets.',
    };
  }
  if (statusCode === 400 || raw.includes('INVALID_ARGUMENT')) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message: 'Permintaan narasi tidak valid. Coba perpendek teks atau ubah gaya intonasi.',
    };
  }
  if (statusCode === 404 || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Model suara AI tidak ditemukan atau belum tersedia untuk kunci API ini.',
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Gagal memproses permintaan suara AI. Silakan coba lagi.',
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB limit
    files: 1,
  },
});

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Respons JSON analisis tidak valid.');
  }
}

async function extractTextFromScannedPdfWithGemini(buffer: Buffer): Promise<string> {
  const ai = getGeminiClient();
  const base64Pdf = buffer.toString('base64');
  let lastErr: unknown = null;

  for (const model of TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: base64Pdf,
              },
            },
            {
              text: 'Ekstrak SELURUH teks dari SEMUA halaman (halaman 1 hingga halaman terakhir) dokumen PDF ini secara LENGKAP dan PERSIS kata demi kata tanpa meringkas, tanpa mengubah kata, dan tanpa melewatkan satu halaman atau paragraf pun. Jangan tambahkan komentar, pembuka, atau penjelasan tambahan—kembalikan hanya isi teks asli dokumennya.',
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 65536,
        },
      });
      const text = response.text?.trim() ?? '';
      if (text.length > 0) return text;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return '';
}

function decodeUploadedFilename(rawName: string | undefined): string {
  if (!rawName) return 'dokumen.txt';
  let name = rawName;
  // Recover UTF-8 filenames if busboy/multer decoded them as latin1
  try {
    const recovered = Buffer.from(rawName, 'latin1').toString('utf8');
    if (!recovered.includes('\uFFFD') && recovered.length > 0) {
      name = recovered;
    }
  } catch {
    // Keep original
  }
  return path.basename(name).trim() || 'dokumen.txt';
}

async function detectZipDocumentFormat(buffer: Buffer): Promise<DocumentFormat | null> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    if (zip.file('word/document.xml')) return 'DOCX';
    if (zip.file('META-INF/container.xml')) return 'EPUB';
    const mimetypeEntry = zip.file('mimetype');
    if (mimetypeEntry) {
      const mime = (await mimetypeEntry.async('string')).toLowerCase();
      if (mime.includes('epub')) return 'EPUB';
    }
  } catch {
    // Not a valid zip document
  }
  return null;
}

async function parseUploadedDocument(
  buffer: Buffer,
  rawFileName: string | undefined,
  mimeType: string | undefined
) {
  const safeFileName = decodeUploadedFilename(rawFileName);
  const headerSlice = new Uint8Array(buffer.subarray(0, Math.min(buffer.length, 64)));

  if (isLegacyBinaryOffice(headerSlice) || safeFileName.toLowerCase().endsWith('.doc')) {
    return {
      status: 400 as const,
      error:
        'Format Microsoft Word lama (.doc) belum didukung langsung. Simpan ulang dokumen sebagai .docx atau .pdf terlebih dahulu.',
    };
  }

  let format = detectFormatFromFile(safeFileName, mimeType, headerSlice);
  if (!format && isZipArchiveHeader(headerSlice)) {
    format = await detectZipDocumentFormat(buffer);
  }

  // If still unknown, check if it looks like valid UTF-8 plain text (no null bytes)
  if (!format) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 2048));
    const hasNullBytes = sample.includes(0);
    if (!hasNullBytes && sample.length > 0) {
      format = 'TXT';
    }
  }

  if (!format) {
    return {
      status: 400 as const,
      error:
        'Format berkas belum didukung. Gunakan PDF, DOCX, EPUB, TXT, Markdown (.md), HTML, atau RTF.',
    };
  }

  let extractedTitle = cleanFileTitle(safeFileName);
  let extractedAuthor = 'Penulis Dokumen';
  let rawText = '';
  let explicitChapters: Array<{ title: string; text: string }> | undefined;

  if (format === 'PDF') {
    const uint8 = new Uint8Array(buffer);
    let pdfTotalPages = 1;
    let emptyPages = 0;
    try {
      const pdfResult = await extractPdfText(uint8, { mergePages: false });
      const pages = Array.isArray(pdfResult.text)
        ? pdfResult.text
        : [String(pdfResult.text || '')];
      pdfTotalPages = Math.max(1, Number(pdfResult.totalPages) || pages.length);
      emptyPages = pages.filter((p) => p.replace(/\s+/g, '').length < 15).length;
      rawText = pages.map((p) => p.trim()).filter(Boolean).join('\n\n');
    } catch (pdfErr) {
      console.warn(
        'Primary PDF parser fallback triggered:',
        pdfErr instanceof Error ? pdfErr.message : pdfErr
      );
      rawText = '';
    }

    // Fallback for scanned image PDFs or hybrid PDFs where many pages are scanned images (<= 18 MB)
    const compactChars = rawText.replace(/\s+/g, '').length;
    const avgCharsPerPage = compactChars / pdfTotalPages;
    const manyEmptyPages = pdfTotalPages > 1 && emptyPages >= Math.ceil(pdfTotalPages * 0.4);
    const needsOcr =
      compactChars < 40 || (pdfTotalPages > 1 && avgCharsPerPage < 60) || manyEmptyPages;
    if (needsOcr && buffer.length <= 18 * 1024 * 1024 && process.env.GEMINI_API_KEY) {
      try {
        const ocrText = await extractTextFromScannedPdfWithGemini(buffer);
        if (ocrText.replace(/\s+/g, '').length > compactChars) {
          rawText = ocrText;
        }
      } catch (ocrErr) {
        console.warn('OCR fallback failed:', ocrErr instanceof Error ? ocrErr.message : ocrErr);
      }
    }
  } else if (format === 'DOCX') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || '';
  } else if (format === 'EPUB') {
    const epub = await extractEpubFromBuffer(buffer);
    if (epub.title) extractedTitle = epub.title;
    if (epub.author) extractedAuthor = epub.author;
    explicitChapters = epub.chapters;
    rawText = epub.chapters.map((c) => `${c.title}\n\n${c.text}`).join('\n\n');
  } else if (format === 'HTML') {
    rawText = stripHtmlToText(buffer.toString('utf8'));
  } else if (format === 'MD') {
    rawText = stripMarkdownToPlain(buffer.toString('utf8'));
  } else if (format === 'RTF') {
    rawText = stripRtfToText(buffer.toString('utf8'));
  } else {
    rawText = buffer.toString('utf8');
  }

  const structure = buildBookStructure(rawText, extractedTitle, explicitChapters);
  if (structure.segments.length === 0) {
    return {
      status: 422 as const,
      error:
        'Tidak ditemukan teks yang dapat dibaca pada dokumen ini. Pastikan berkas tidak terkunci kata sandi atau kosong.',
    };
  }

  return {
    status: 200 as const,
    document: {
      id: `doc-${crypto.randomUUID()}`,
      title: extractedTitle,
      author: extractedAuthor,
      format,
      fileName: safeFileName,
      addedAt: new Date().toISOString(),
      wordCount: structure.wordCount,
      estimatedMinutes: structure.estimatedMinutes,
      chapters: structure.chapters,
      segments: structure.segments,
      lastSegmentIndex: 0,
      bookmarks: [],
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1a. Multi-format document upload & parser (multipart/form-data)
  app.post('/api/documents/parse', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Pilih dokumen terlebih dahulu sebelum mengunggah.' });
        return;
      }

      const parsed = await parseUploadedDocument(file.buffer, file.originalname, file.mimetype);
      if (parsed.status !== 200) {
        res.status(parsed.status).json({ error: parsed.error });
        return;
      }

      res.json(parsed.document);
    } catch (err) {
      console.error('Document parse error:', err);
      res.status(422).json({
        error: 'Dokumen gagal dibaca. Pastikan berkas tidak rusak dan sesuai format yang didukung.',
      });
    }
  });

  // 1b. Raw binary upload fallback (resilient against strict multipart proxies)
  app.post(
    '/api/documents/parse-raw',
    express.raw({ type: '*/*', limit: '25mb' }),
    async (req: Request, res: Response) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
        if (buffer.length === 0) {
          res.status(400).json({ error: 'Berkas kosong atau gagal diterima server.' });
          return;
        }
        const rawHeaderName = req.header('x-file-name');
        const decodedName = rawHeaderName ? decodeURIComponent(rawHeaderName) : 'dokumen.pdf';
        const mimeType = req.header('x-file-type') || undefined;

        const parsed = await parseUploadedDocument(buffer, decodedName, mimeType);
        if (parsed.status !== 200) {
          res.status(parsed.status).json({ error: parsed.error });
          return;
        }

        res.json(parsed.document);
      } catch (err) {
        console.error('Raw document parse error:', err);
        res.status(422).json({
          error: 'Dokumen gagal dibaca. Pastikan berkas tidak rusak dan sesuai format yang didukung.',
        });
      }
    }
  );

  // 2. Gemini Natural Intonation TTS endpoint
  app.post('/api/tts/speak', async (req: Request, res: Response) => {
    try {
      const { text, voiceName, presetId, customStyle, isHeading } = req.body ?? {};

      if (typeof text !== 'string' || text.trim().length === 0) {
        res.status(400).json({ error: 'Teks yang akan dibacakan tidak boleh kosong.' });
        return;
      }
      const cleanText = prepareTextForNaturalSpeech(text.trim().slice(0, 4000));
      if (!cleanText) {
        res.status(400).json({ error: 'Teks yang akan dibacakan tidak boleh kosong.' });
        return;
      }
      const detectedLang = detectSpeechLanguage(cleanText);
      const selectedVoice: NarratorVoiceId = isValidVoice(voiceName) ? voiceName : 'Kore';
      const selectedPreset: IntonationPresetId = isValidPreset(presetId)
        ? presetId
        : 'audiobook_warm';
      const safeCustomStyle =
        typeof customStyle === 'string' ? customStyle.trim().slice(0, 240) : '';
      const headingFlag = Boolean(isHeading);

      const stylePrompt = buildIntonationPrompt(
        selectedPreset,
        safeCustomStyle,
        headingFlag,
        detectedLang
      );
      const cacheKey = crypto
        .createHash('sha256')
        .update(`v3-verbatim|${selectedVoice}|${stylePrompt}|${cleanText}`)
        .digest('hex');

      const cached = getCachedAudio(cacheKey);
      if (cached) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-Audio-Cache', 'HIT');
        res.send(cached);
        return;
      }

      const ai = getGeminiTtsClient();
      const ttsConfig = {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: selectedVoice,
            },
          },
        },
      };

      const callModelOnce = async (model: string) => {
        try {
          return await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: cleanText,
                    speechMetadata: {
                      style: stylePrompt,
                    },
                  },
                ],
              },
            ],
            config: ttsConfig,
          });
        } catch (primaryErr) {
          const errStatus = (primaryErr as { status?: number } | null)?.status;
          const errMsg = primaryErr instanceof Error ? primaryErr.message : '';
          if (
            errStatus === 400 ||
            errMsg.includes('INVALID_ARGUMENT') ||
            errMsg.includes('speechMetadata')
          ) {
            const directionPrefix =
              detectedLang === 'id-ID'
                ? `Bacakan dengan suara narator alami (${stylePrompt}):`
                : `Say naturally (${stylePrompt}):`;
            return await ai.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `${directionPrefix}\n\n${cleanText}`,
                    },
                  ],
                },
              ],
              config: ttsConfig,
            });
          }
          throw primaryErr;
        }
      };

      const { wavBuffer, usedModel, verbatim } = await runInTtsQueue(async () => {
        // Re-check cache in case a queued identical request just populated it
        const cachedAfterQueue = getCachedAudio(cacheKey);
        if (cachedAfterQueue) {
          return { wavBuffer: cachedAfterQueue, usedModel: 'cache', verbatim: undefined };
        }

        const now = Date.now();
        // Only try standard TTS models not currently in active cooldown (respects daily RetryInfo)
        const availableModels = TTS_MODELS.filter(
          (m) => (modelCooldownUntil.get(cooldownKey(m)) ?? 0) <= now
        );

        let lastErr: unknown = null;
        for (const model of availableModels) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const response = await callModelOnce(model);
              const base64Audio =
                response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
              if (!base64Audio) {
                throw new Error('Model suara AI tidak mengembalikan data audio.');
              }
              modelCooldownUntil.delete(cooldownKey(model));
              savePersistedCooldowns();
              const buf = Buffer.from(base64Audio, 'base64');
              setCachedAudio(cacheKey, buf);
              return { wavBuffer: buf, usedModel: model, verbatim: undefined };
            } catch (err) {
              lastErr = err;
              if (isQuotaError(err)) {
                const { cooldownMs } = parseQuotaCooldownMs(err);
                modelCooldownUntil.set(cooldownKey(model), Date.now() + cooldownMs);
                savePersistedCooldowns();
                break;
              }
              const status = (err as { status?: number } | null)?.status;
              if (attempt === 0 && (status === 500 || status === 502 || status === 503)) {
                await sleep(900);
                continue;
              }
              break;
            }
          }
        }

        // 3rd-tier Gemini native audio fallback via gemini-3.8-live (same 5 voices, separate quota pool)
        const liveInCooldown = (modelCooldownUntil.get(cooldownKey(LIVE_AUDIO_MODEL)) ?? 0) > now;
        if (!liveInCooldown) {
          try {
            const liveResult = await synthesizeViaGeminiLive(cleanText, selectedVoice, stylePrompt);
            modelCooldownUntil.delete(cooldownKey(LIVE_AUDIO_MODEL));
            savePersistedCooldowns();
            setCachedAudio(cacheKey, liveResult.wavBuffer);
            return {
              wavBuffer: liveResult.wavBuffer,
              usedModel: LIVE_AUDIO_MODEL,
              verbatim: liveResult.verbatim,
            };
          } catch (liveErr) {
            lastErr = liveErr;
            if (isQuotaError(liveErr)) {
              const { cooldownMs } = parseQuotaCooldownMs(liveErr);
              modelCooldownUntil.set(cooldownKey(LIVE_AUDIO_MODEL), Date.now() + cooldownMs);
              savePersistedCooldowns();
            } else {
              console.warn(
                'Gemini Live audio fallback failed:',
                liveErr instanceof Error ? liveErr.message : liveErr
              );
            }
          }
        }

        if (!lastErr) {
          const allModels = [...TTS_MODELS, LIVE_AUDIO_MODEL];
          const earliestUntil = Math.min(
            ...allModels.map((m) => modelCooldownUntil.get(cooldownKey(m)) ?? now + 60_000)
          );
          const retrySecs = Math.max(1, Math.ceil((earliestUntil - now) / 1000));
          const quotaErr = new Error(
            `429 RESOURCE_EXHAUSTED GenerateRequestsPerDayPerProjectPerModel-FreeTier retryDelay:${retrySecs}s`
          ) as Error & { status?: number; retryAfterSeconds?: number };
          quotaErr.status = 429;
          quotaErr.retryAfterSeconds = retrySecs;
          throw quotaErr;
        }
        throw lastErr;
      });

      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Audio-Cache', usedModel === 'cache' ? 'HIT' : 'MISS');
      res.setHeader('X-TTS-Model', usedModel);
      if (verbatim) {
        res.setHeader('X-TTS-Verbatim', verbatim.isVerbatim ? '1' : '0');
        res.setHeader('X-TTS-Word-Recall', String(verbatim.wordRecall));
        res.setHeader('X-TTS-Length-Ratio', String(verbatim.lengthRatio));
      }
      res.send(wavBuffer);
    } catch (err) {
      const formatted = formatApiError(err);
      if (formatted.status === 429) {
        const retrySecs = (err as { retryAfterSeconds?: number } | null)?.retryAfterSeconds;
        if (retrySecs) {
          res.setHeader('Retry-After', String(retrySecs));
        }
        console.warn(`TTS quota limit reached (${formatted.code}); client advised to switch engine or upgrade key.`);
      } else {
        console.error('TTS generation error:', err);
      }
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // 3. Automatic intonation & voice recommendation for a book excerpt
  app.post('/api/tts/analyze-intonation', async (req: Request, res: Response) => {
    try {
      const { title, excerpt } = req.body ?? {};
      if (typeof excerpt !== 'string' || excerpt.trim().length < 20) {
        res.status(400).json({ error: 'Cuplikan teks terlalu pendek untuk dianalisis.' });
        return;
      }

      const ai = getGeminiClient();
      const safeTitle = typeof title === 'string' ? title.trim().slice(0, 140) : 'Dokumen';
      const safeExcerpt = excerpt.trim().slice(0, 2400);

      let parsed: Record<string, unknown> | null = null;
      let usedModel = '';
      let lastErr: unknown = null;

      for (const model of TEXT_MODELS) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: `Analisis judul dan cuplikan buku/dokumen berikut untuk menentukan suara narator dan gaya intonasi baca paling alami dalam bahasa Indonesia.\n\nJudul: ${safeTitle}\n\nCuplikan:\n${safeExcerpt}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  recommendedVoice: {
                    type: Type.STRING,
                    description: 'Pilih tepat satu dari: Kore, Charon, Puck, Fenrir, Zephyr',
                  },
                  recommendedPreset: {
                    type: Type.STRING,
                    description:
                      'Pilih tepat satu dari: audiobook_warm, storyteller_expressive, academic_clear, bedtime_calm, documentary_crisp',
                  },
                  intonationNote: {
                    type: Type.STRING,
                    description:
                      'Arahan singkat intonasi natural (maksimal 20 kata, bahasa Indonesia) sesuai suasana teks.',
                  },
                  summary: {
                    type: Type.STRING,
                    description:
                      'Ringkasan singkat isi buku/dokumen dalam 2 kalimat bahasa Indonesia.',
                  },
                },
                required: ['recommendedVoice', 'recommendedPreset', 'intonationNote', 'summary'],
              },
            },
          });

          parsed = extractJsonObject(response.text ?? '{}');
          usedModel = model;
          break;
        } catch (err) {
          lastErr = err;
          console.warn(`Intonation analysis failed on ${model}:`, err instanceof Error ? err.message : err);
        }
      }

      if (!parsed) {
        throw lastErr ?? new Error('Gagal menganalisis intonasi dokumen.');
      }

      const recommendedVoice: NarratorVoiceId = isValidVoice(parsed.recommendedVoice)
        ? parsed.recommendedVoice
        : 'Kore';
      const recommendedPreset: IntonationPresetId = isValidPreset(parsed.recommendedPreset)
        ? parsed.recommendedPreset
        : 'audiobook_warm';

      res.setHeader('X-Analysis-Model', usedModel);
      res.json({
        recommendedVoice,
        recommendedPreset,
        intonationNote:
          typeof parsed.intonationNote === 'string'
            ? parsed.intonationNote.trim().slice(0, 220)
            : 'Baca dengan tempo tenang dan jeda natural di akhir kalimat.',
        summary:
          typeof parsed.summary === 'string'
            ? parsed.summary.trim().slice(0, 420)
            : '',
      });
    } catch (err) {
      console.error('Intonation analysis error:', err);
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Multer / payload / API JSON error handler (never emit HTML on /api/* errors)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Ukuran dokumen maksimal 25 MB.' });
        return;
      }
      res.status(400).json({ error: 'Gagal menerima unggahan berkas. Silakan pilih ulang berkas Anda.' });
      return;
    }
    const errWithStatus = err as { status?: number; type?: string } | null;
    if (errWithStatus?.type === 'entity.too.large' || errWithStatus?.status === 413) {
      res.status(413).json({ error: 'Ukuran dokumen terlalu besar (maksimal 25 MB).' });
      return;
    }
    if (req.path.startsWith('/api/')) {
      console.error('API middleware error:', err);
      res.status(500).json({ error: 'Terjadi gangguan saat memproses berkas di server.' });
      return;
    }
    next(err);
  });

  // Vite middleware (dev) or static dist serving (prod)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output tidak ditemukan.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SuaraPustaka server aktif di http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
