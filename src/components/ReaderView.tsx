import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  List,
  Loader2,
  Minus,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  BookDocument,
  IntonationPresetId,
  NarratorVoiceId,
  ReadingTheme,
  VoiceSettings,
} from '../types/book';
import type { BookAudioPlayerState } from '../hooks/useBookAudioPlayer';
import { INTONATION_PRESETS, VOICE_OPTIONS } from '../utils/textChunker';

interface ReaderViewProps {
  book: BookDocument;
  activeSegmentIndex: number;
  voiceSettings: VoiceSettings;
  readingTheme: ReadingTheme;
  fontSize: number;
  player: BookAudioPlayerState;
  onBackToLibrary: () => void;
  onSelectSegment: (index: number, autoPlay: boolean) => void;
  onToggleBookmark: (segmentIndex: number) => void;
  onChangeVoiceSettings: (next: Partial<VoiceSettings>) => void;
  onChangeReadingTheme: (theme: ReadingTheme) => void;
  onChangeFontSize: (size: number) => void;
  onAnalyzeIntonation: () => Promise<void>;
  isAnalyzingIntonation: boolean;
  analysisError: string | null;
}

export function ReaderView({
  book,
  activeSegmentIndex,
  voiceSettings,
  readingTheme,
  fontSize,
  player,
  onBackToLibrary,
  onSelectSegment,
  onToggleBookmark,
  onChangeVoiceSettings,
  onChangeReadingTheme,
  onChangeFontSize,
  onAnalyzeIntonation,
  isAnalyzingIntonation,
  analysisError,
}: ReaderViewProps) {
  const [leftTab, setLeftTab] = useState<'chapters' | 'bookmarks'>('chapters');
  const [inBookQuery, setInBookQuery] = useState('');
  const [mobilePanel, setMobilePanel] = useState<'none' | 'toc' | 'voice'>('none');
  const segmentRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Smoothly scroll active spoken paragraph into comfortable reading center
  useEffect(() => {
    const el = segmentRefs.current[activeSegmentIndex];
    if (el && (player.isPlaying || player.isLoading)) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSegmentIndex, player.isPlaying, player.isLoading]);

  const activeSegment = book.segments[activeSegmentIndex];
  const currentChapterIndex = activeSegment?.chapterIndex ?? 0;

  const searchMatches = useMemo(() => {
    const q = inBookQuery.trim().toLowerCase();
    if (!q) return null;
    return book.segments
      .map((seg, idx) => ({ seg, idx }))
      .filter(({ seg }) => seg.text.toLowerCase().includes(q));
  }, [book.segments, inBookQuery]);

  const paperStyles =
    readingTheme === 'sepia'
      ? 'bg-[#F5EFE4] text-[#2A221B] border-[#E3D8C5]'
      : readingTheme === 'night'
        ? 'bg-[#181B1A] text-[#E6E6E1] border-white/[0.08]'
        : 'bg-white text-[#1A1D1B] border-black/[0.08]';

  const mutedTextClass =
    readingTheme === 'sepia'
      ? 'text-[#6D5E4F]'
      : readingTheme === 'night'
        ? 'text-[#9CA39F]'
        : 'text-[#555B58]';

  const activeHighlightClass =
    readingTheme === 'sepia'
      ? 'bg-[#145345]/[0.09] ring-1 ring-[#145345]/25'
      : readingTheme === 'night'
        ? 'bg-[#66C2AA]/[0.12] ring-1 ring-[#66C2AA]/30'
        : 'bg-[#145345]/[0.07] ring-1 ring-[#145345]/20';

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-28 pt-5 sm:px-6 lg:px-10">
      {/* Sub-toolbar: Back link, reading display controls, mobile drawers */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-4 dark:border-white/[0.08]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 bg-white px-3 py-1.5 text-xs font-medium text-[#171918] transition-colors hover:bg-[#F3F3EF] whitespace-nowrap shrink-0 dark:border-white/12 dark:bg-[#1A1D1B] dark:text-[#ECECE8] dark:hover:bg-[#232826]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pustaka</span>
          </button>

          <div className="min-w-0">
            <h1 className="truncate font-serif text-base font-semibold text-[#171918] sm:text-lg dark:text-[#ECECE8]">
              {book.title}
            </h1>
            <p className="truncate text-xs text-[#555B58] dark:text-[#9CA39F]">
              <span>{book.author}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono">{book.format}</span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{book.wordCount.toLocaleString('id-ID')} kata</span>
            </p>
          </div>
        </div>

        {/* Display & Mobile Drawer Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Paper theme switcher */}
          <div
            role="group"
            aria-label="Tema kertas baca"
            className="flex items-center gap-0.5 rounded-lg bg-[#EAEAE5] p-1 dark:bg-[#1E2220]"
          >
            {(
              [
                { id: 'paper', label: 'Kertas' },
                { id: 'sepia', label: 'Sepia' },
                { id: 'night', label: 'Malam' },
              ] as Array<{ id: ReadingTheme; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeReadingTheme(t.id)}
                aria-pressed={readingTheme === t.id}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  readingTheme === t.id
                    ? 'bg-white text-[#171918] shadow-xs dark:bg-[#2D3330] dark:text-[#ECECE8]'
                    : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F] dark:hover:text-[#ECECE8]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Font size adjuster */}
          <div
            role="group"
            aria-label="Ukuran huruf baca"
            className="hidden items-center rounded-lg border border-black/12 bg-white sm:flex dark:border-white/12 dark:bg-[#1A1D1B]"
          >
            <button
              type="button"
              onClick={() => onChangeFontSize(Math.max(15, fontSize - 1))}
              aria-label="Perkecil huruf"
              className="px-2 py-1.5 text-[#404643] hover:bg-black/[0.05] dark:text-[#C5CBC7] dark:hover:bg-white/[0.07]"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="px-2 font-mono text-xs tabular-nums text-[#555B58] dark:text-[#9CA39F]">
              {fontSize}px
            </span>
            <button
              type="button"
              onClick={() => onChangeFontSize(Math.min(24, fontSize + 1))}
              aria-label="Perbesar huruf"
              className="px-2 py-1.5 text-[#404643] hover:bg-black/[0.05] dark:text-[#C5CBC7] dark:hover:bg-white/[0.07]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Mobile Drawer Triggers */}
          <button
            type="button"
            onClick={() => setMobilePanel((p) => (p === 'toc' ? 'none' : 'toc'))}
            aria-label="Daftar bab dan pencarian"
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 bg-white px-2.5 py-1.5 text-xs font-medium text-[#171918] lg:hidden dark:border-white/12 dark:bg-[#1A1D1B] dark:text-[#ECECE8]"
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bab</span>
          </button>

          <button
            type="button"
            onClick={() => setMobilePanel((p) => (p === 'voice' ? 'none' : 'voice'))}
            aria-label="Pengaturan suara dan intonasi"
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 bg-white px-2.5 py-1.5 text-xs font-medium text-[#171918] xl:hidden dark:border-white/12 dark:bg-[#1A1D1B] dark:text-[#ECECE8]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Suara AI</span>
          </button>
        </div>
      </div>

      {/* Main 3-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT RAIL: TOC, Bookmarks, In-Book Search */}
        <aside
          aria-label="Navigasi dokumen"
          className={`${
            mobilePanel === 'toc' ? 'block' : 'hidden'
          } lg:col-span-3 lg:block xl:col-span-3`}
        >
          <div className="sticky top-20 max-h-[calc(100vh-11.5rem)] overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-[#1A1D1B]">
            <div className="flex items-center justify-between lg:hidden mb-3">
              <span className="text-xs font-semibold text-[#171918] dark:text-[#ECECE8]">
                Navigasi Dokumen
              </span>
              <button
                type="button"
                onClick={() => setMobilePanel('none')}
                aria-label="Tutup panel daftar bab"
                className="p-1 text-[#555B58]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* In-book search */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B726E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={inBookQuery}
                onChange={(e) => setInBookQuery(e.target.value)}
                placeholder="Cari kalimat dalam buku..."
                aria-label="Cari teks di dalam dokumen"
                className="w-full rounded-lg border border-black/12 bg-[#F8F8F6] py-1.5 pl-8 pr-3 text-xs text-[#171918] placeholder:text-[#787F7B] focus:border-[#145345] focus:outline-none dark:border-white/12 dark:bg-[#121413] dark:text-[#ECECE8]"
              />
            </div>

            {searchMatches ? (
              <div className="mt-3 max-h-[60vh] space-y-1.5 overflow-y-auto">
                <p className="text-[11px] font-medium text-[#555B58] dark:text-[#9CA39F]">
                  <span className="tabular-nums">{searchMatches.length}</span> kecocokan ditemukan
                </p>
                {searchMatches.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#555B58] dark:text-[#9CA39F]">
                    Kata tidak ditemukan di dokumen ini.
                  </p>
                ) : (
                  searchMatches.slice(0, 40).map(({ seg, idx }) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => {
                        onSelectSegment(idx, false);
                        setMobilePanel('none');
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left text-xs text-[#171918] transition-colors hover:bg-[#F3F3EF] dark:text-[#ECECE8] dark:hover:bg-[#232826]"
                    >
                      <span className="block font-mono text-[10px] text-[#145345] dark:text-[#66C2AA]">
                        Paragraf {idx + 1}
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-[#555B58] dark:text-[#A0A7A3]">
                        {seg.text}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <>
                {/* Tabs: Daftar Bab / Penanda */}
                <div className="mt-3 flex gap-1 rounded-lg bg-[#EAEAE5] p-1 dark:bg-[#121413]">
                  <button
                    type="button"
                    onClick={() => setLeftTab('chapters')}
                    className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      leftTab === 'chapters'
                        ? 'bg-white text-[#171918] shadow-xs dark:bg-[#252A28] dark:text-[#ECECE8]'
                        : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F]'
                    }`}
                  >
                    Daftar Bab ({book.chapters.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('bookmarks')}
                    className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      leftTab === 'bookmarks'
                        ? 'bg-white text-[#171918] shadow-xs dark:bg-[#252A28] dark:text-[#ECECE8]'
                        : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F]'
                    }`}
                  >
                    Penanda ({book.bookmarks.length})
                  </button>
                </div>

                <div className="mt-3 max-h-[60vh] space-y-1 overflow-y-auto pr-1">
                  {leftTab === 'chapters' ? (
                    book.chapters.map((chapter) => {
                      const isActiveChapter = chapter.index === currentChapterIndex;
                      return (
                        <button
                          key={`${chapter.index}-${chapter.title}`}
                          type="button"
                          onClick={() => {
                            onSelectSegment(chapter.startSegmentIndex, false);
                            setMobilePanel('none');
                          }}
                          className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                            isActiveChapter
                              ? 'bg-[#145345]/10 font-semibold text-[#145345] dark:bg-[#66C2AA]/15 dark:text-[#66C2AA]'
                              : 'text-[#3F4542] hover:bg-black/[0.04] dark:text-[#B8BFBB] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="line-clamp-2 leading-snug">{chapter.title}</span>
                          <span className="mt-0.5 block font-mono text-[10px] tabular-nums opacity-70">
                            {chapter.segmentCount} bagian
                          </span>
                        </button>
                      );
                    })
                  ) : book.bookmarks.length === 0 ? (
                    <div className="px-3 py-8 text-center">
                      <Bookmark
                        className="mx-auto h-5 w-5 text-[#8A918D]"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-xs text-[#555B58] dark:text-[#9CA39F]">
                        Belum ada penanda. Klik ikon penanda pada paragraf untuk menyimpannya.
                      </p>
                    </div>
                  ) : (
                    book.bookmarks.map((segIdx) => {
                      const seg = book.segments[segIdx];
                      if (!seg) return null;
                      return (
                        <button
                          key={segIdx}
                          type="button"
                          onClick={() => {
                            onSelectSegment(segIdx, false);
                            setMobilePanel('none');
                          }}
                          className="w-full rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                        >
                          <span className="font-mono text-[10px] font-medium text-[#145345] dark:text-[#66C2AA]">
                            Bagian {segIdx + 1}
                          </span>
                          <p className="mt-0.5 line-clamp-2 text-[#404643] dark:text-[#C5CBC7]">
                            {seg.text}
                          </p>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </aside>

        {/* CENTER: Editorial Book Reading Canvas */}
        <main className="lg:col-span-9 xl:col-span-6">
          <article
            className={`rounded-xl border px-6 py-8 sm:px-10 sm:py-11 ${paperStyles}`}
          >
            {/* Book Header inside Paper */}
            <header className="mb-8 border-b border-current/10 pb-6">
              <p className={`text-xs font-medium ${mutedTextClass}`}>
                <span>{book.format}</span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">{book.estimatedMinutes} menit dengar</span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">{book.segments.length} bagian</span>
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight sm:text-3xl">
                {book.title}
              </h2>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>{book.author}</p>

              {book.aiSummary && (
                <div className="mt-4 rounded-lg border border-current/10 bg-current/[0.03] px-4 py-3">
                  <p className="text-xs font-semibold opacity-80">Ringkasan Dokumen</p>
                  <p className={`mt-1 text-xs leading-relaxed ${mutedTextClass}`}>
                    {book.aiSummary}
                  </p>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void player.togglePlay()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#145345] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0F4035] whitespace-nowrap shrink-0 dark:bg-[#1E6E5B] dark:hover:bg-[#26826D]"
                >
                  {player.isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {player.isPlaying
                      ? 'Sedang Dibacakan — Jeda'
                      : activeSegmentIndex > 0
                        ? `Lanjutkan dari Bagian ${activeSegmentIndex + 1}`
                        : 'Mulai Bacakan dengan Suara AI'}
                  </span>
                </button>
                <span className={`text-xs ${mutedTextClass}`}>
                  Klik paragraf mana saja untuk langsung mendengarkannya
                </span>
              </div>
            </header>

            {/* Interactive Paragraphs */}
            <div
              data-testid="reader-segments-list"
              className="mx-auto max-w-[65ch] space-y-4 font-serif"
              style={{ fontSize: `${fontSize}px`, lineHeight: 1.78 }}
            >
              {book.segments.map((segment, idx) => {
                const isActive = idx === activeSegmentIndex;
                const isBookmarked = book.bookmarks.includes(idx);

                return (
                  <div
                    key={segment.id}
                    ref={(el) => {
                      segmentRefs.current[idx] = el;
                    }}
                    data-active-segment={isActive ? 'true' : 'false'}
                    className={`group relative rounded-lg px-3.5 py-2.5 transition-colors ${
                      isActive
                        ? activeHighlightClass
                        : 'hover:bg-current/[0.03]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectSegment(idx, true)}
                        className="flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345]"
                        aria-label={`Bacakan bagian ${idx + 1}: ${segment.text.slice(0, 60)}`}
                      >
                        {segment.isHeading ? (
                          <span className="block pt-2 font-serif text-[1.22em] font-semibold leading-snug">
                            {segment.text}
                          </span>
                        ) : (
                          <span className="block">{segment.text}</span>
                        )}
                      </button>

                      {/* Quiet paragraph affordance buttons */}
                      <div
                        className={`flex shrink-0 items-center gap-1 pt-1 transition-opacity ${
                          isActive || isBookmarked
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectSegment(idx, true)}
                          aria-label={`Putar narasi bagian ${idx + 1}`}
                          className="rounded-md p-1.5 text-current/60 hover:bg-current/[0.08] hover:text-[#145345] dark:hover:text-[#66C2AA]"
                        >
                          {isActive && player.isLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(idx)}
                          aria-label={
                            isBookmarked
                              ? `Hapus penanda bagian ${idx + 1}`
                              : `Tandai bagian ${idx + 1}`
                          }
                          aria-pressed={isBookmarked}
                          className={`rounded-md p-1.5 transition-colors hover:bg-current/[0.08] ${
                            isBookmarked
                              ? 'text-[#145345] dark:text-[#66C2AA]'
                              : 'text-current/50'
                          }`}
                        >
                          <Bookmark
                            className="h-3.5 w-3.5"
                            fill={isBookmarked ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </article>
        </main>

        {/* RIGHT INSPECTOR: AI Narrator & Natural Intonation Studio */}
        <aside
          aria-label="Pengaturan narator dan intonasi AI"
          className={`${
            mobilePanel === 'voice' ? 'block' : 'hidden'
          } lg:col-span-12 xl:col-span-3 xl:block`}
        >
          <div className="sticky top-20 max-h-[calc(100vh-11.5rem)] space-y-4 overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-[#1A1D1B]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen
                  className="h-4 w-4 text-[#145345] dark:text-[#66C2AA]"
                  aria-hidden="true"
                />
                <h2 className="font-serif text-base font-semibold text-[#171918] dark:text-[#ECECE8]">
                  Narator &amp; Intonasi AI
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMobilePanel('none')}
                aria-label="Tutup panel suara AI"
                className="p-1 text-[#555B58] xl:hidden"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Voice Engine Selector (Gemini AI vs Device Speech) */}
            <div
              role="group"
              aria-label="Mesin suara narator"
              className="flex items-center gap-1 rounded-lg bg-[#EAEAE5] p-1 dark:bg-[#121413]"
            >
              <button
                type="button"
                onClick={() => onChangeVoiceSettings({ engine: 'gemini' })}
                aria-pressed={voiceSettings.engine !== 'browser'}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  voiceSettings.engine !== 'browser'
                    ? 'bg-white text-[#171918] shadow-xs dark:bg-[#252A28] dark:text-[#ECECE8]'
                    : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F]'
                }`}
              >
                Suara AI Gemini
              </button>
              <button
                type="button"
                onClick={() => onChangeVoiceSettings({ engine: 'browser' })}
                aria-pressed={voiceSettings.engine === 'browser'}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  voiceSettings.engine === 'browser'
                    ? 'bg-white text-[#171918] shadow-xs dark:bg-[#252A28] dark:text-[#ECECE8]'
                    : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F]'
                }`}
              >
                Suara Perangkat
              </button>
            </div>

            {/* Automatic Intonation Recommendation Button */}
            <div className="border-b border-black/[0.06] pb-3 dark:border-white/[0.06]">
              <button
                type="button"
                disabled={isAnalyzingIntonation}
                onClick={() => void onAnalyzeIntonation()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#145345]/30 bg-[#145345]/[0.06] px-3 py-2 text-xs font-medium text-[#145345] transition-colors hover:bg-[#145345]/[0.12] disabled:opacity-60 dark:border-[#66C2AA]/35 dark:bg-[#66C2AA]/10 dark:text-[#66C2AA] dark:hover:bg-[#66C2AA]/15"
              >
                {isAnalyzingIntonation ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isAnalyzingIntonation
                    ? 'Menganalisis nuansa teks...'
                    : 'Sesuaikan Intonasi Otomatis'}
                </span>
              </button>

              {book.aiIntonationNote && (
                <p className="mt-2 text-[11px] leading-relaxed text-[#555B58] dark:text-[#9CA39F]">
                  <span className="font-medium text-[#171918] dark:text-[#ECECE8]">
                    Arahan AI:{' '}
                  </span>
                  {book.aiIntonationNote}
                </p>
              )}

              {analysisError && (
                <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
                  {analysisError}
                </p>
              )}
            </div>

            {/* Optional Device Voice Selector when temporarily using Suara Perangkat */}
            {voiceSettings.engine === 'browser' && (
              <div>
                <label
                  htmlFor="browser-voice-select"
                  className="block text-xs font-semibold text-[#171918] dark:text-[#ECECE8]"
                >
                  Pilihan Suara Perangkat
                </label>
                <select
                  id="browser-voice-select"
                  value={voiceSettings.browserVoiceURI ?? ''}
                  onChange={(e) =>
                    onChangeVoiceSettings({
                      browserVoiceURI: e.target.value || undefined,
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-xs text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
                >
                  <option value="">Otomatis (Suara Natural Terbaik)</option>
                  {player.availableBrowserVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.isNatural ? `${v.label} — Natural` : v.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Original 5 Gemini AI Narrator Voices (always visible; clicking returns to Gemini AI) */}
            <div>
              <span className="block text-xs font-semibold text-[#171918] dark:text-[#ECECE8]">
                Karakter Suara AI
              </span>
              <div className="mt-1.5 space-y-1" role="radiogroup" aria-label="Pilih karakter suara">
                {VOICE_OPTIONS.map((voice) => {
                  const selected =
                    voiceSettings.engine !== 'browser' && voiceSettings.voiceId === voice.id;
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        onChangeVoiceSettings({
                          engine: 'gemini',
                          voiceId: voice.id as NarratorVoiceId,
                        })
                      }
                      className={`w-full rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                        selected
                          ? 'border-[#145345] bg-[#145345]/[0.07] dark:border-[#66C2AA] dark:bg-[#66C2AA]/12'
                          : 'border-black/[0.08] hover:bg-black/[0.03] dark:border-white/[0.08] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#171918] dark:text-[#ECECE8]">
                          {voice.name}
                        </span>
                        <span className="text-[11px] text-[#555B58] dark:text-[#9CA39F]">
                          {voice.character}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Natural Intonation Preset Selector */}
            <div>
              <label
                htmlFor="intonation-preset-select"
                className="block text-xs font-semibold text-[#171918] dark:text-[#ECECE8]"
              >
                Gaya Intonasi Natural
              </label>
              <select
                id="intonation-preset-select"
                value={voiceSettings.presetId}
                onChange={(e) =>
                  onChangeVoiceSettings({
                    presetId: e.target.value as IntonationPresetId,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-xs text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
              >
                {INTONATION_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#555B58] dark:text-[#9CA39F]">
                {INTONATION_PRESETS.find((p) => p.id === voiceSettings.presetId)?.shortDesc}
              </p>
            </div>

            {/* Custom Intonation Prompt */}
            <div>
              <label
                htmlFor="custom-intonation-input"
                className="block text-xs font-semibold text-[#171918] dark:text-[#ECECE8]"
              >
                Arahan Intonasi Tambahan (Opsional)
              </label>
              <input
                id="custom-intonation-input"
                type="text"
                value={voiceSettings.customStyle}
                onChange={(e) => onChangeVoiceSettings({ customStyle: e.target.value })}
                placeholder="Misal: Lebih tenang saat dialog, jeda panjang..."
                className="mt-1.5 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-xs text-[#171918] placeholder:text-[#787F7B] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
              />
            </div>

            {/* Playback Continuity Checkboxes */}
            <div className="space-y-2.5 border-t border-black/[0.06] pt-4 dark:border-white/[0.06]">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#3F4542] dark:text-[#C5CBC7]">
                <span>Lanjut paragraf otomatis</span>
                <input
                  type="checkbox"
                  checked={voiceSettings.autoAdvance}
                  onChange={(e) => onChangeVoiceSettings({ autoAdvance: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#145345] dark:accent-[#66C2AA]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#3F4542] dark:text-[#C5CBC7]">
                <span>Siapkan audio berikutnya di latar</span>
                <input
                  type="checkbox"
                  checked={voiceSettings.prefetchNext}
                  onChange={(e) => onChangeVoiceSettings({ prefetchNext: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#145345] dark:accent-[#66C2AA]"
                />
              </label>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
