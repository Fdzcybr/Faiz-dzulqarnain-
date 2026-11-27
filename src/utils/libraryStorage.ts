import type { BookDocument, ReadingTheme, VoiceSettings } from '../types/book';
import { SAMPLE_BOOKS } from '../data/sampleBooks';

const BOOKS_KEY = 'suarapustaka.books.v1';
const SETTINGS_KEY = 'suarapustaka.voiceSettings.v1';
const THEME_KEY = 'suarapustaka.readingTheme.v1';
const FONT_SIZE_KEY = 'suarapustaka.fontSize.v1';

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  engine: 'gemini',
  voiceId: 'Kore',
  presetId: 'audiobook_warm',
  customStyle: '',
  playbackRate: 1.0,
  autoAdvance: true,
  prefetchNext: false,
};

export function loadLibraryBooks(): BookDocument[] {
  try {
    const raw = window.localStorage.getItem(BOOKS_KEY);
    if (!raw) return SAMPLE_BOOKS;
    const parsed = JSON.parse(raw) as BookDocument[];
    if (!Array.isArray(parsed) || parsed.length === 0) return SAMPLE_BOOKS;

    // Ensure sample book cover paths stay up to date
    const sampleById = new Map(SAMPLE_BOOKS.map((b) => [b.id, b]));
    return parsed.map((book) => {
      const sample = sampleById.get(book.id);
      if (sample) {
        return { ...book, coverImage: sample.coverImage };
      }
      return book;
    });
  } catch {
    return SAMPLE_BOOKS;
  }
}

export function saveLibraryBooks(books: BookDocument[]): void {
  try {
    window.localStorage.setItem(BOOKS_KEY, JSON.stringify(books));
  } catch {
    // If quota is exceeded due to very large uploaded books, keep latest user books + samples
    try {
      const trimmed = books.slice(0, 8);
      window.localStorage.setItem(BOOKS_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}

export function loadVoiceSettings(): VoiceSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    const migratedPrefetch =
      parsed.engine === undefined ? false : Boolean(parsed.prefetchNext);
    return {
      ...DEFAULT_VOICE_SETTINGS,
      ...parsed,
      // Always start on the original Gemini AI voice so users never get stuck on fallback device voice
      engine: 'gemini',
      prefetchNext: migratedPrefetch,
    };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadReadingTheme(): ReadingTheme {
  try {
    const val = window.localStorage.getItem(THEME_KEY);
    if (val === 'paper' || val === 'sepia' || val === 'night') return val;
    return 'paper';
  } catch {
    return 'paper';
  }
}

export function saveReadingTheme(theme: ReadingTheme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function loadFontSize(): number {
  try {
    const val = Number(window.localStorage.getItem(FONT_SIZE_KEY));
    if (Number.isFinite(val) && val >= 15 && val <= 24) return val;
    return 18;
  } catch {
    return 18;
  }
}

export function saveFontSize(size: number): void {
  try {
    window.localStorage.setItem(FONT_SIZE_KEY, String(size));
  } catch {
    // Ignore
  }
}
