import { useRef, useState, type DragEvent } from 'react';
import {
  BookOpen,
  FileText,
  Headphones,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookDocument, DocumentFormat } from '../types/book';
import { HERO_DESK_IMAGE } from '../data/sampleBooks';

interface LibraryViewProps {
  books: BookDocument[];
  activeBookId: string | null;
  isUploading: boolean;
  uploadingFileName: string | null;
  uploadError: string | null;
  onUploadFile: (file: File) => Promise<void>;
  onCreateFromText: (title: string, author: string, text: string) => void;
  onOpenBook: (bookId: string, autoPlay?: boolean) => void;
  onDeleteBook: (bookId: string) => void;
  onClearUploadError: () => void;
}

const FORMAT_FILTERS: Array<{ id: 'ALL' | DocumentFormat; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'PDF', label: 'PDF' },
  { id: 'DOCX', label: 'DOCX' },
  { id: 'EPUB', label: 'EPUB' },
  { id: 'TXT', label: 'TXT / MD' },
];

export function LibraryView({
  books,
  activeBookId,
  isUploading,
  uploadingFileName,
  uploadError,
  onUploadFile,
  onCreateFromText,
  onOpenBook,
  onDeleteBook,
  onClearUploadError,
}: LibraryViewProps) {
  const dropInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'ALL' | DocumentFormat>('ALL');
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteAuthor, setPasteAuthor] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await onUploadFile(file);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onUploadFile(file);
      e.target.value = '';
    }
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanText = pasteText.trim();
    if (cleanText.length < 20) {
      setPasteError('Masukkan minimal 20 karakter teks agar dapat dibacakan.');
      return;
    }
    setPasteError(null);
    onCreateFromText(
      pasteTitle.trim() || 'Catatan Bacaan Baru',
      pasteAuthor.trim() || 'Teks Tempelan',
      cleanText
    );
    setPasteTitle('');
    setPasteAuthor('');
    setPasteText('');
    setShowPastePanel(false);
  };

  const filteredBooks = books.filter((book) => {
    const matchesSearch =
      !searchQuery.trim() ||
      book.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      book.author.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesFormat =
      formatFilter === 'ALL'
        ? true
        : formatFilter === 'TXT'
          ? book.format === 'TXT' ||
            book.format === 'MD' ||
            book.format === 'HTML' ||
            book.format === 'RTF'
          : book.format === formatFilter;

    return matchesSearch && matchesFormat;
  });

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 pb-12 border-b border-black/[0.08] lg:grid-cols-12 lg:gap-12 dark:border-white/[0.08]">
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#145345] dark:text-[#66C2AA]">
              Pembaca Buku &amp; Dokumen Suara AI
            </p>
            <h1 className="mt-3 font-serif text-3xl font-semibold leading-[1.15] tracking-tight text-[#171918] sm:text-4xl lg:text-[2.85rem] dark:text-[#ECECE8]">
              Pilih PDF atau dokumen, dengarkan dengan intonasi alami
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#555B58] dark:text-[#A0A7A3]">
              Unggah buku, makalah, atau naskah Anda dalam format PDF, DOCX, EPUB, TXT,
              Markdown, HTML, maupun RTF. SuaraPustaka memecahnya per bab dan membacakannya
              dengan jeda napas dan penekanan kalimat yang natural.
            </p>
          </div>

          {/* Primary Interactive Upload Dropzone */}
          <div className="mt-8">
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative rounded-xl border border-dashed p-6 transition-colors ${
                isDragging
                  ? 'border-[#145345] bg-[#145345]/[0.06] dark:border-[#66C2AA] dark:bg-[#66C2AA]/10'
                  : 'border-black/15 bg-[#EFEFEB]/70 hover:border-[#145345]/50 dark:border-white/15 dark:bg-[#1A1D1B]'
              }`}
            >
              <input
                ref={dropInputRef}
                type="file"
                disabled={isUploading}
                onChange={handleFileChange}
                className="pointer-events-none absolute h-0 w-0 opacity-0"
                id="library-file-upload"
                aria-label="Pilih file PDF atau dokumen lainnya"
              />

              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#171918] dark:text-[#ECECE8]">
                    {isUploading
                      ? `Sedang mengekstrak ${uploadingFileName ? `"${uploadingFileName}"` : 'dokumen'}...`
                      : 'Tarik berkas ke sini atau pilih dari perangkat Anda'}
                  </p>
                  <p className="mt-1 text-xs text-[#555B58] dark:text-[#9CA39F]">
                    Mendukung PDF · DOCX · EPUB · TXT · MD · HTML · RTF — maks. 25 MB
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <label
                    htmlFor="library-file-upload"
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        dropInputRef.current?.click();
                      }
                    }}
                    aria-disabled={isUploading}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#145345] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0F4035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345] whitespace-nowrap shrink-0 dark:bg-[#1E6E5B] dark:hover:bg-[#26826D] ${
                      isUploading ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    {isUploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isUploading ? 'Memproses...' : 'Pilih Berkas'}</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowPastePanel((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3.5 py-2.5 text-sm font-medium text-[#171918] transition-colors hover:bg-[#F3F3EF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345] whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-[#222624] dark:text-[#ECECE8] dark:hover:bg-[#2A2F2C]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Tempel Teks</span>
                  </button>
                </div>
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
                >
                  <span>{uploadError}</span>
                  <button
                    type="button"
                    onClick={onClearUploadError}
                    className="text-xs font-semibold underline underline-offset-2 hover:opacity-80 shrink-0"
                  >
                    Tutup
                  </button>
                </div>
              )}
            </div>

            {/* Optional Paste Text Drawer */}
            {showPastePanel && (
              <form
                onSubmit={handlePasteSubmit}
                className="mt-4 rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#1A1D1B]"
              >
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-serif text-lg font-semibold text-[#171918] dark:text-[#ECECE8]">
                    Buat Bacaan dari Teks
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowPastePanel(false)}
                    className="text-xs font-medium text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F] dark:hover:text-[#ECECE8]"
                  >
                    Batal
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="paste-title"
                      className="block text-xs font-medium text-[#555B58] dark:text-[#9CA39F]"
                    >
                      Judul Dokumen
                    </label>
                    <input
                      id="paste-title"
                      type="text"
                      value={pasteTitle}
                      onChange={(e) => setPasteTitle(e.target.value)}
                      placeholder="Contoh: Ringkasan Bab 3"
                      className="mt-1 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-sm text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="paste-author"
                      className="block text-xs font-medium text-[#555B58] dark:text-[#9CA39F]"
                    >
                      Penulis / Sumber
                    </label>
                    <input
                      id="paste-author"
                      type="text"
                      value={pasteAuthor}
                      onChange={(e) => setPasteAuthor(e.target.value)}
                      placeholder="Opsional"
                      className="mt-1 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-sm text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
                    />
                  </div>
                </div>

                <div className="mt-3">
                  <label
                    htmlFor="paste-body"
                    className="block text-xs font-medium text-[#555B58] dark:text-[#9CA39F]"
                  >
                    Isi Teks atau Naskah
                  </label>
                  <textarea
                    id="paste-body"
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Tempelkan paragraf buku, artikel, atau catatan di sini..."
                    className="mt-1 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-sm text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
                  />
                </div>

                {pasteError && (
                  <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
                    {pasteError}
                  </p>
                )}

                <div className="mt-4 flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-[#145345] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F4035] dark:bg-[#1E6E5B] dark:hover:bg-[#26826D]"
                  >
                    Simpan &amp; Buka Ruang Baca
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Right Editorial Image Frame */}
        <div className="lg:col-span-5">
          <div className="relative h-64 w-full overflow-hidden rounded-xl border border-black/[0.08] bg-[#E8E7E1] lg:h-full lg:min-h-[340px] dark:border-white/[0.08] dark:bg-[#1A1D1B]">
            {!heroImgFailed ? (
              <img
                src={HERO_DESK_IMAGE}
                alt="Buku terbuka di meja kayu hangat di samping headphone studio"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-center">
                <Headphones className="h-10 w-10 text-[#145345] dark:text-[#66C2AA]" />
                <p className="font-serif text-lg text-[#171918] dark:text-[#ECECE8]">
                  Ruang Dengar Sastra &amp; Dokumen
                </p>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-5">
              <p className="text-xs font-medium text-white/85">
                5 Karakter Narator · 5 Gaya Intonasi · Analisis Nada Otomatis
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Library Bookshelf Section */}
      <section className="pt-10" aria-labelledby="library-heading">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="library-heading"
              className="font-serif text-2xl font-semibold text-[#171918] dark:text-[#ECECE8]"
            >
              Koleksi Pustaka Anda
            </h2>
            <p className="mt-1 text-sm text-[#555B58] dark:text-[#9CA39F]">
              <span className="tabular-nums">{books.length}</span> dokumen tersimpan lokal · klik
              judul untuk membaca atau langsung mendengarkan
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {/* Search input */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B726E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul atau penulis..."
                aria-label="Cari buku di pustaka"
                className="w-full rounded-lg border border-black/12 bg-white py-2 pl-9 pr-3 text-sm text-[#171918] placeholder:text-[#787F7B] focus:border-[#145345] focus:outline-none sm:w-56 dark:border-white/12 dark:bg-[#1A1D1B] dark:text-[#ECECE8]"
              />
            </div>

            {/* Interactive format filter segmented control */}
            <div
              role="group"
              aria-label="Filter format dokumen"
              className="flex items-center gap-1 rounded-lg bg-[#EAEAE5] p-1 dark:bg-[#1E2220]"
            >
              {FORMAT_FILTERS.map((f) => {
                const active = formatFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormatFilter(f.id)}
                    aria-pressed={active}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#171918] shadow-xs dark:bg-[#2C322F] dark:text-[#ECECE8]'
                        : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F] dark:hover:text-[#ECECE8]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Empty filter state */}
        {filteredBooks.length === 0 ? (
          <div className="mt-8 rounded-xl border border-black/10 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[#1A1D1B]">
            <FileText
              className="mx-auto h-8 w-8 text-[#787F7B]"
              aria-hidden="true"
            />
            <p className="mt-3 font-serif text-lg font-medium text-[#171918] dark:text-[#ECECE8]">
              Tidak ada dokumen yang cocok
            </p>
            <p className="mt-1 text-sm text-[#555B58] dark:text-[#9CA39F]">
              Ubah kata kunci pencarian atau unggah dokumen baru dari perangkat Anda.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFormatFilter('ALL');
              }}
              className="mt-4 rounded-lg border border-black/15 px-4 py-2 text-xs font-medium text-[#171918] hover:bg-[#F3F3EF] dark:border-white/15 dark:text-[#ECECE8] dark:hover:bg-[#242926]"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div
            data-testid="book-library-grid"
            className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
          >
            {filteredBooks.map((book) => {
              const progressPct =
                book.segments.length > 0
                  ? Math.round(((book.lastSegmentIndex + 1) / book.segments.length) * 100)
                  : 0;
              const isCurrent = book.id === activeBookId;
              const coverBroken = Boolean(failedCovers[book.id]);

              return (
                <article
                  key={book.id}
                  className={`group flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors dark:bg-[#1A1D1B] ${
                    isCurrent
                      ? 'border-[#145345] dark:border-[#66C2AA]'
                      : 'border-black/[0.08] hover:border-black/20 dark:border-white/[0.08] dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex gap-4">
                    {/* Book Cover Thumbnail (3:4 portrait) */}
                    <div className="h-32 w-24 shrink-0 overflow-hidden rounded-lg border border-black/[0.08] bg-[#EAEAE4] dark:border-white/[0.08] dark:bg-[#232826]">
                      {book.coverImage && !coverBroken ? (
                        <img
                          src={book.coverImage}
                          alt={`Sampul ${book.title}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedCovers((prev) => ({ ...prev, [book.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full flex-col justify-between p-2.5 text-white"
                          style={{
                            backgroundColor: book.coverAccent || '#1F3A4B',
                          }}
                        >
                          <span className="font-mono text-[10px] tracking-wider opacity-80">
                            {book.format}
                          </span>
                          <p className="line-clamp-3 font-serif text-xs font-semibold leading-snug">
                            {book.title}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Metadata & Title — strictly zero-pill unboxed typography */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs text-[#555B58] dark:text-[#9CA39F]">
                          <span className="font-mono font-medium text-[#145345] dark:text-[#66C2AA]">
                            {book.format}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{book.chapters.length} bab</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{book.estimatedMinutes} mnt</span>
                        </div>

                        <h3 className="mt-1.5 line-clamp-2 font-serif text-lg font-semibold leading-snug text-[#171918] dark:text-[#ECECE8]">
                          {book.title}
                        </h3>
                        <p className="mt-0.5 truncate text-xs text-[#555B58] dark:text-[#9CA39F]">
                          {book.author}
                        </p>
                      </div>

                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[11px] text-[#555B58] dark:text-[#9CA39F]">
                          <span>Progres baca</span>
                          <span className="font-mono tabular-nums">{progressPct}%</span>
                        </div>
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.1]">
                          <div
                            className="h-full rounded-full bg-[#145345] transition-all dark:bg-[#66C2AA]"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-4 dark:border-white/[0.06]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenBook(book.id, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#145345] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0F4035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345] whitespace-nowrap shrink-0 dark:bg-[#1E6E5B] dark:hover:bg-[#26826D]"
                      >
                        <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Dengarkan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenBook(book.id, false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 px-3 py-2 text-xs font-medium text-[#171918] transition-colors hover:bg-[#F3F3EF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345] whitespace-nowrap shrink-0 dark:border-white/12 dark:text-[#ECECE8] dark:hover:bg-[#252A28]"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Buka Teks</span>
                      </button>
                    </div>

                    {!book.isSample && (
                      <button
                        type="button"
                        onClick={() => onDeleteBook(book.id)}
                        aria-label={`Hapus dokumen ${book.title}`}
                        className="rounded-lg p-2 text-[#6B726E] transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-[#145345] dark:text-[#9CA39F] dark:hover:bg-red-950/40 dark:hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
