import { Loader2, Upload } from 'lucide-react';

export type AppView = 'library' | 'reader' | 'voices';

interface TopNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  uploadInputId: string;
  isUploading: boolean;
  hasActiveBook: boolean;
}

export function TopNav({
  activeView,
  onNavigate,
  uploadInputId,
  isUploading,
  hasActiveBook,
}: TopNavProps) {
  const navItems: Array<{ id: AppView; label: string; disabled?: boolean }> = [
    { id: 'library', label: 'Pustaka' },
    { id: 'reader', label: 'Ruang Baca', disabled: !hasActiveBook },
    { id: 'voices', label: 'Studio Suara' },
  ];

  const handleLabelKeyDown = (e: React.KeyboardEvent<HTMLLabelElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const input = document.getElementById(uploadInputId) as HTMLInputElement | null;
      input?.click();
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-black/[0.08] bg-[#F8F8F6]/95 backdrop-blur-sm dark:border-white/[0.08] dark:bg-[#121413]/95">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6 md:gap-8 lg:px-10">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="font-serif text-lg font-semibold tracking-tight text-[#171918] transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#145345] whitespace-nowrap shrink-0 sm:text-xl dark:text-[#ECECE8]"
        >
          SuaraPustaka
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Navigasi utama"
          className="flex items-center gap-3 text-xs font-medium sm:gap-7 sm:text-sm"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const mobileShortLabel =
              item.id === 'reader' ? 'Baca' : item.id === 'voices' ? 'Suara' : item.label;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#145345] ${
                  item.disabled
                    ? 'cursor-not-allowed text-[#9BA19E] dark:text-[#555B58]'
                    : isActive
                      ? 'text-[#145345] dark:text-[#66C2AA]'
                      : 'text-[#555B58] hover:text-[#171918] dark:text-[#A0A7A3] dark:hover:text-[#ECECE8]'
                }`}
              >
                <span className="sm:hidden">{mobileShortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#145345] dark:bg-[#66C2AA]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action via native label for 100% reliable file picking */}
        <div className="flex items-center shrink-0">
          <label
            htmlFor={uploadInputId}
            role="button"
            tabIndex={0}
            onKeyDown={handleLabelKeyDown}
            aria-label="Unggah Dokumen"
            aria-disabled={isUploading}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#145345] px-2.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0F4035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345] whitespace-nowrap shrink-0 sm:gap-2 sm:px-4 sm:text-sm dark:bg-[#1E6E5B] dark:hover:bg-[#26826D] ${
              isUploading ? 'pointer-events-none opacity-65' : ''
            }`}
          >
            {isUploading ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {isUploading ? 'Mengunggah...' : 'Unggah Dokumen'}
            </span>
            <span className="sm:hidden">{isUploading ? 'Proses...' : 'Unggah'}</span>
          </label>
        </div>
      </div>
    </header>
  );
}
