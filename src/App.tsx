import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BookDocument,
  IntonationPresetId,
  NarratorVoiceId,
  ReadingTheme,
  VoiceSettings,
} from './types/book';
import {
  loadFontSize,
  loadLibraryBooks,
  loadReadingTheme,
  loadVoiceSettings,
  saveFontSize,
  saveLibraryBooks,
  saveReadingTheme,
  saveVoiceSettings,
} from './utils/libraryStorage';
import { buildBookStructure } from './utils/textChunker';
import { useBookAudioPlayer } from './hooks/useBookAudioPlayer';
import { TopNav, type AppView } from './components/TopNav';
import { LibraryView } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { VoiceStudioView } from './components/VoiceStudioView';
import { AudioPlayerBar } from './components/AudioPlayerBar';

const COVER_ACCENTS = ['#145345', '#1F3A4B', '#3E4A3D', '#4A3B31', '#2B3A42'];

export default function App() {
  const [books, setBooks] = useState<BookDocument[]>(() => loadLibraryBooks());
  const [activeBookId, setActiveBookId] = useState<string | null>(
    () => loadLibraryBooks()[0]?.id ?? null
  );
  const [activeView, setActiveView] = useState<AppView>('library');
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() =>
    loadVoiceSettings()
  );
  const [readingTheme, setReadingTheme] = useState<ReadingTheme>(() =>
    loadReadingTheme()
  );
  const [fontSize, setFontSize] = useState<number>(() => loadFontSize());

  const [isUploading, setIsUploading] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isAnalyzingIntonation, setIsAnalyzingIntonation] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const pendingAutoPlayRef = useRef(false);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId]
  );

  const activeSegmentIndex = activeBook?.lastSegmentIndex ?? 0;

  // Sync dark mode class on <html> when readingTheme is 'night'
  useEffect(() => {
    const root = document.documentElement;
    if (readingTheme === 'night') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveReadingTheme(readingTheme);
  }, [readingTheme]);

  useEffect(() => {
    saveLibraryBooks(books);
  }, [books]);

  useEffect(() => {
    saveVoiceSettings(voiceSettings);
  }, [voiceSettings]);

  useEffect(() => {
    saveFontSize(fontSize);
  }, [fontSize]);

  const updateActiveBook = useCallback(
    (updater: (book: BookDocument) => BookDocument) => {
      if (!activeBookId) return;
      setBooks((prev) =>
        prev.map((book) => (book.id === activeBookId ? updater(book) : book))
      );
    },
    [activeBookId]
  );

  const handleSegmentChange = useCallback(
    (nextIndex: number) => {
      updateActiveBook((book) => ({
        ...book,
        lastSegmentIndex: Math.max(0, Math.min(book.segments.length - 1, nextIndex)),
      }));
    },
    [updateActiveBook]
  );

  const player = useBookAudioPlayer({
    book: activeBook,
    activeSegmentIndex,
    onSegmentChange: handleSegmentChange,
    voiceSettings,
  });

  // Trigger autoplay if user clicked "Dengarkan" from library card
  useEffect(() => {
    if (pendingAutoPlayRef.current && activeBook && activeView === 'reader') {
      pendingAutoPlayRef.current = false;
      void player.playSegment(activeBook.lastSegmentIndex);
    }
  }, [activeBook, activeView, player]);

  const parseResponseSafely = async (res: Response) => {
    const text = await res.text();
    try {
      return { ok: res.ok, status: res.status, json: JSON.parse(text) as Record<string, unknown> };
    } catch {
      return { ok: false, status: res.status, json: null, rawText: text };
    }
  };

  const handleUploadFile = async (file: File) => {
    if (!file) return;
    if (file.size === 0) {
      setUploadError('Berkas yang dipilih kosong (0 byte). Pilih berkas lain.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setUploadError('Ukuran berkas melebihi batas maksimal 25 MB.');
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    setUploadingFileName(file.name);
    try {
      let parsedData: Record<string, unknown> | null = null;
      let lastErrorMsg = 'Dokumen gagal diproses.';

      // Primary path: standard multipart/form-data upload
      try {
        const formData = new FormData();
        formData.append('file', file, file.name);
        const res = await fetch('/api/documents/parse', {
          method: 'POST',
          body: formData,
        });
        const parsed = await parseResponseSafely(res);
        if (parsed.ok && parsed.json) {
          parsedData = parsed.json;
        } else if (parsed.json && typeof parsed.json.error === 'string') {
          lastErrorMsg = parsed.json.error;
          // Only stop retrying if it is a definitive client-side content/format validation error (422 or 413)
          if (parsed.status === 422 || parsed.status === 413) {
            throw new Error(lastErrorMsg);
          }
        }
      } catch (primaryErr) {
        if (
          primaryErr instanceof Error &&
          (primaryErr.message === lastErrorMsg &&
            (lastErrorMsg.includes('maksimal 25 MB') ||
              lastErrorMsg.includes('Tidak ditemukan teks') ||
              lastErrorMsg.includes('Format Microsoft Word lama')))
        ) {
          throw primaryErr;
        }
      }

      // Secondary fallback path: raw binary upload (resilient if multipart is blocked by a proxy)
      if (!parsedData) {
        const arrayBuf = await file.arrayBuffer();
        const rawRes = await fetch('/api/documents/parse-raw', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
            'X-File-Type': file.type || 'application/octet-stream',
          },
          body: arrayBuf,
        });
        const rawParsed = await parseResponseSafely(rawRes);
        if (rawParsed.ok && rawParsed.json) {
          parsedData = rawParsed.json;
        } else if (rawParsed.json && typeof rawParsed.json.error === 'string') {
          throw new Error(rawParsed.json.error);
        } else {
          throw new Error(lastErrorMsg);
        }
      }

      const newBook: BookDocument = {
        ...(parsedData as unknown as BookDocument),
        coverAccent: COVER_ACCENTS[books.length % COVER_ACCENTS.length],
      };

      setBooks((prev) => [newBook, ...prev]);
      setActiveBookId(newBook.id);
      setActiveView('reader');
      setAnalysisError(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal mengunggah dan membaca dokumen.'
      );
    } finally {
      setIsUploading(false);
      setUploadingFileName(null);
    }
  };

  const handleCreateFromText = (title: string, author: string, text: string) => {
    const built = buildBookStructure(text, title);
    const newBook: BookDocument = {
      id: `note-${Date.now()}`,
      title,
      author,
      format: 'TXT',
      fileName: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.txt`,
      addedAt: new Date().toISOString(),
      coverAccent: COVER_ACCENTS[books.length % COVER_ACCENTS.length],
      wordCount: built.wordCount,
      estimatedMinutes: built.estimatedMinutes,
      chapters: built.chapters,
      segments: built.segments,
      lastSegmentIndex: 0,
      bookmarks: [],
    };
    setBooks((prev) => [newBook, ...prev]);
    setActiveBookId(newBook.id);
    setActiveView('reader');
    setAnalysisError(null);
  };

  const handleOpenBook = (bookId: string, autoPlay = false) => {
    const target = books.find((b) => b.id === bookId);
    if (!target) return;
    if (target.recommendedVoice || target.recommendedPreset) {
      setVoiceSettings((prev) => ({
        ...prev,
        voiceId: target.recommendedVoice ?? prev.voiceId,
        presetId: target.recommendedPreset ?? prev.presetId,
      }));
    }
    setActiveBookId(bookId);
    setActiveView('reader');
    setAnalysisError(null);
    if (autoPlay) {
      pendingAutoPlayRef.current = true;
    }
  };

  const handleDeleteBook = (bookId: string) => {
    setBooks((prev) => {
      const next = prev.filter((b) => b.id !== bookId);
      if (activeBookId === bookId) {
        player.stop();
        setActiveBookId(next[0]?.id ?? null);
        if (activeView === 'reader') {
          setActiveView('library');
        }
      }
      return next;
    });
  };

  const handleSelectSegment = (index: number, autoPlay: boolean) => {
    if (autoPlay) {
      void player.playSegment(index);
    } else {
      handleSegmentChange(index);
    }
  };

  const handleToggleBookmark = (segmentIndex: number) => {
    updateActiveBook((book) => {
      const exists = book.bookmarks.includes(segmentIndex);
      const bookmarks = exists
        ? book.bookmarks.filter((i) => i !== segmentIndex)
        : [...book.bookmarks, segmentIndex].sort((a, b) => a - b);
      return { ...book, bookmarks };
    });
  };

  const handleChangeVoiceSettings = (patch: Partial<VoiceSettings>) => {
    if (patch.engine && patch.engine !== voiceSettings.engine) {
      player.stop();
      player.clearError();
    } else if (patch.voiceId || patch.browserVoiceURI !== undefined) {
      player.clearError();
    }
    setVoiceSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleAnalyzeIntonation = async () => {
    if (!activeBook) return;
    setIsAnalyzingIntonation(true);
    setAnalysisError(null);
    try {
      const excerpt = activeBook.segments
        .slice(0, 8)
        .map((s) => s.text)
        .join('\n\n');

      const res = await fetch('/api/tts/analyze-intonation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeBook.title,
          excerpt,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Analisis intonasi gagal dijalankan.');
      }

      const recVoice = data.recommendedVoice as NarratorVoiceId;
      const recPreset = data.recommendedPreset as IntonationPresetId;

      setVoiceSettings((prev) => ({
        ...prev,
        voiceId: recVoice,
        presetId: recPreset,
        customStyle: data.intonationNote || prev.customStyle,
      }));

      updateActiveBook((book) => ({
        ...book,
        recommendedVoice: recVoice,
        recommendedPreset: recPreset,
        aiIntonationNote: data.intonationNote,
        aiSummary: data.summary || book.aiSummary,
      }));
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Gagal menganalisis intonasi dokumen.'
      );
    } finally {
      setIsAnalyzingIntonation(false);
    }
  };

  const handleGlobalFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleUploadFile(file);
      e.target.value = '';
    }
  };

  return (
    <div className="relative min-h-screen bg-[#F8F8F6] text-[#171918] dark:bg-[#121413] dark:text-[#ECECE8]">
      {/* Native global file input bound directly to TopNav label */}
      <input
        id="global-file-upload"
        type="file"
        disabled={isUploading}
        onChange={handleGlobalFileInput}
        className="pointer-events-none fixed left-0 top-0 h-0 w-0 opacity-0"
        aria-label="Unggah dokumen dari bilah navigasi"
      />

      <TopNav
        activeView={activeView}
        onNavigate={(view) => setActiveView(view)}
        uploadInputId="global-file-upload"
        isUploading={isUploading}
        hasActiveBook={Boolean(activeBook)}
      />

      {/* Global upload status/error banner when uploading outside Library view */}
      {activeView !== 'library' && (isUploading || uploadError) && (
        <div className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-10">
          {isUploading ? (
            <div className="rounded-lg border border-[#145345]/25 bg-[#145345]/[0.06] px-4 py-2.5 text-xs font-medium text-[#145345] dark:border-[#66C2AA]/30 dark:bg-[#66C2AA]/10 dark:text-[#66C2AA]">
              Sedang mengunggah dan mengekstrak{' '}
              {uploadingFileName ? `"${uploadingFileName}"` : 'dokumen'}...
            </div>
          ) : uploadError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
            >
              <span>{uploadError}</span>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                className="font-semibold underline underline-offset-2 shrink-0"
              >
                Tutup
              </button>
            </div>
          ) : null}
        </div>
      )}

      {activeView === 'library' && (
        <LibraryView
          books={books}
          activeBookId={activeBookId}
          isUploading={isUploading}
          uploadingFileName={uploadingFileName}
          uploadError={uploadError}
          onUploadFile={handleUploadFile}
          onCreateFromText={handleCreateFromText}
          onOpenBook={handleOpenBook}
          onDeleteBook={handleDeleteBook}
          onClearUploadError={() => setUploadError(null)}
        />
      )}

      {activeView === 'reader' && activeBook && (
        <ReaderView
          book={activeBook}
          activeSegmentIndex={activeSegmentIndex}
          voiceSettings={voiceSettings}
          readingTheme={readingTheme}
          fontSize={fontSize}
          player={player}
          onBackToLibrary={() => setActiveView('library')}
          onSelectSegment={handleSelectSegment}
          onToggleBookmark={handleToggleBookmark}
          onChangeVoiceSettings={handleChangeVoiceSettings}
          onChangeReadingTheme={setReadingTheme}
          onChangeFontSize={setFontSize}
          onAnalyzeIntonation={handleAnalyzeIntonation}
          isAnalyzingIntonation={isAnalyzingIntonation}
          analysisError={analysisError}
        />
      )}

      {activeView === 'voices' && (
        <VoiceStudioView
          voiceSettings={voiceSettings}
          onUpdateVoiceSettings={handleChangeVoiceSettings}
        />
      )}

      {/* Docked audio player visible in Reader view or while audio is actively playing */}
      {activeBook && (activeView === 'reader' || player.isPlaying || player.isLoading) && (
        <AudioPlayerBar
          book={activeBook}
          activeSegmentIndex={activeSegmentIndex}
          player={player}
          voiceSettings={voiceSettings}
          onChangePlaybackRate={(rate) => handleChangeVoiceSettings({ playbackRate: rate })}
          onSwitchToBrowserVoice={() => {
            handleChangeVoiceSettings({ engine: 'browser' });
            void player.playSegment(activeSegmentIndex, 'browser');
          }}
        />
      )}
    </div>
  );
}
