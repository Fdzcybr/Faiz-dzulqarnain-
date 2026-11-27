import {
  Download,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  AlertCircle,
  X,
} from 'lucide-react';
import type { BookDocument, VoiceSettings } from '../types/book';
import type { BookAudioPlayerState } from '../hooks/useBookAudioPlayer';
import { formatDuration } from '../utils/textChunker';

interface AudioPlayerBarProps {
  book: BookDocument;
  activeSegmentIndex: number;
  player: BookAudioPlayerState;
  voiceSettings: VoiceSettings;
  onChangePlaybackRate: (rate: number) => void;
  onSwitchToBrowserVoice: () => void;
}

const SPEED_OPTIONS = [0.75, 1.0, 1.15, 1.25, 1.5];

export function AudioPlayerBar({
  book,
  activeSegmentIndex,
  player,
  voiceSettings,
  onChangePlaybackRate,
  onSwitchToBrowserVoice,
}: AudioPlayerBarProps) {
  const activeSegment = book.segments[activeSegmentIndex];
  const activeChapter = book.chapters.find(
    (c) => c.index === (activeSegment?.chapterIndex ?? 0)
  );

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(voiceSettings.playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onChangePlaybackRate(next);
  };

  return (
    <div
      role="region"
      aria-label="Pemutar narasi audio"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-black/10 bg-[#F8F8F6]/96 backdrop-blur-md dark:border-white/10 dark:bg-[#141716]/96"
    >
      {/* Inline error notification bar (never silent failure) */}
      {player.error && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="leading-snug">{player.error}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {voiceSettings.engine === 'gemini' && (
                <button
                  type="button"
                  onClick={onSwitchToBrowserVoice}
                  className="rounded-md bg-red-800 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-900 dark:bg-red-200 dark:text-red-950"
                >
                  Gunakan Suara Perangkat
                </button>
              )}
              <button
                type="button"
                onClick={() => void player.playSegment(activeSegmentIndex)}
                className="font-semibold underline underline-offset-2 hover:opacity-80"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={player.clearError}
                aria-label="Tutup pesan kesalahan audio"
                className="p-0.5 hover:opacity-75"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-10">
        {/* Left: Current chapter & paragraph context */}
        <div className="hidden min-w-0 flex-1 sm:block lg:max-w-xs">
          <p className="truncate font-serif text-sm font-semibold text-[#171918] dark:text-[#ECECE8]">
            {book.title}
          </p>
          <p className="truncate text-xs text-[#555B58] dark:text-[#9CA39F]">
            <span>{activeChapter?.title || 'Bagian 1'}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">
              {activeSegmentIndex + 1}/{book.segments.length}
            </span>
          </p>
        </div>

        {/* Center: Transport controls + progress scrubber */}
        <div className="flex flex-1 flex-col items-center gap-1 sm:max-w-xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void player.prevSegment()}
              disabled={activeSegmentIndex === 0 && player.currentTime < 1}
              aria-label="Paragraf sebelumnya"
              className="rounded-lg p-2 text-[#404643] transition-colors hover:bg-black/[0.06] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-[#145345] dark:text-[#C5CBC7] dark:hover:bg-white/[0.08]"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void player.togglePlay()}
              disabled={player.isLoading}
              aria-label={player.isPlaying ? 'Jeda narasi' : 'Putar narasi AI'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#145345] text-white transition-colors hover:bg-[#0F4035] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#145345] dark:bg-[#1E6E5B] dark:hover:bg-[#26826D]"
            >
              {player.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : player.isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 translate-x-[1px]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void player.nextSegment()}
              disabled={activeSegmentIndex >= book.segments.length - 1}
              aria-label="Paragraf berikutnya"
              className="rounded-lg p-2 text-[#404643] transition-colors hover:bg-black/[0.06] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-[#145345] dark:text-[#C5CBC7] dark:hover:bg-white/[0.08]"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex w-full items-center gap-2.5">
            <span className="w-9 text-right font-mono text-[11px] tabular-nums text-[#555B58] dark:text-[#9CA39F]">
              {formatDuration(player.currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, player.duration || 1)}
              step={0.1}
              value={Math.min(player.currentTime, player.duration || 0)}
              onChange={(e) => player.seek(Number(e.target.value))}
              disabled={!player.hasAudioReady}
              aria-label="Posisi audio paragraf saat ini"
              className="h-1 flex-1 cursor-pointer accent-[#145345] disabled:cursor-default disabled:opacity-40 dark:accent-[#66C2AA]"
            />
            <span className="w-9 font-mono text-[11px] tabular-nums text-[#555B58] dark:text-[#9CA39F]">
              {formatDuration(player.duration)}
            </span>
          </div>
        </div>

        {/* Right: Speed, Volume, Export WAV */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2 lg:flex-1 lg:max-w-xs">
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Kecepatan baca ${voiceSettings.playbackRate}x, klik untuk ubah`}
            className="rounded-md border border-black/12 px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums text-[#171918] transition-colors hover:bg-black/[0.05] whitespace-nowrap shrink-0 dark:border-white/15 dark:text-[#ECECE8] dark:hover:bg-white/[0.07]"
          >
            {voiceSettings.playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
          </button>

          <div className="hidden items-center gap-1.5 md:flex">
            <button
              type="button"
              onClick={player.toggleMute}
              aria-label={player.isMuted ? 'Aktifkan suara' : 'Bisukan suara'}
              className="rounded-lg p-2 text-[#404643] hover:bg-black/[0.06] dark:text-[#C5CBC7] dark:hover:bg-white/[0.08]"
            >
              {player.isMuted || player.volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={player.isMuted ? 0 : player.volume}
              onChange={(e) => player.setVolume(Number(e.target.value))}
              aria-label="Volume suara"
              className="h-1 w-16 cursor-pointer accent-[#145345] dark:accent-[#66C2AA]"
            />
          </div>

          <button
            type="button"
            onClick={() => void player.downloadCurrentAudio()}
            disabled={player.isLoading}
            aria-label="Unduh audio WAV bagian ini"
            title="Unduh audio WAV paragraf ini"
            className="hidden rounded-lg p-2 text-[#404643] transition-colors hover:bg-black/[0.06] disabled:opacity-40 sm:inline-flex dark:text-[#C5CBC7] dark:hover:bg-white/[0.08]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
