import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Play, Square, Volume2 } from 'lucide-react';
import type { IntonationPresetId, NarratorVoiceId, VoiceSettings } from '../types/book';
import { INTONATION_PRESETS, VOICE_OPTIONS } from '../utils/textChunker';
import {
  detectSpeechLanguage,
  getBrowserProsodyParams,
  rankBrowserVoices,
  splitIntoNaturalClauses,
} from '../utils/speechProsody';

interface VoiceStudioViewProps {
  voiceSettings: VoiceSettings;
  onUpdateVoiceSettings: (next: Partial<VoiceSettings>) => void;
}

const SAMPLE_PASSAGES = [
  {
    id: 'sastra',
    label: 'Prosa Sastra',
    text: 'Hujan sore itu turun perlahan membasahi halaman tua perpustakaan. Di balik jendela kaca, lampu-lampu kota mulai menyala satu per satu, mengiringi kalimat demi kalimat yang mengalun hangat.',
  },
  {
    id: 'nonfiksi',
    label: 'Nonfiksi & Akademik',
    text: 'Membaca dengan bantuan narasi suara alami membantu otak memproses struktur argumen secara lebih utuh. Jeda yang tepat pada tanda baca memberi ruang bagi pendengar untuk mencerna gagasan utama.',
  },
  {
    id: 'english',
    label: 'English Literature',
    text: 'Morning light spilled quietly across the wooden desk as she turned to the opening chapter. Every well-read page carries a subtle rhythm—measured, calm, and unmistakably human.',
  },
];

export function VoiceStudioView({
  voiceSettings,
  onUpdateVoiceSettings,
}: VoiceStudioViewProps) {
  const [sampleText, setSampleText] = useState(SAMPLE_PASSAGES[0].text);
  const [playingVoice, setPlayingVoice] = useState<NarratorVoiceId | null>(null);
  const [loadingVoice, setLoadingVoice] = useState<NarratorVoiceId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentUrlRef = useRef<string | null>(null);
  const previewTokenRef = useRef(0);
  const previewTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      previewTokenRef.current += 1;
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
      }
      audioRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
      }
    };
  }, []);

  const stopPreview = () => {
    previewTokenRef.current += 1;
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingVoice(null);
  };

  const auditionVoice = async (voiceId: NarratorVoiceId) => {
    if (playingVoice === voiceId) {
      stopPreview();
      return;
    }
    const trimmed = sampleText.trim();
    if (!trimmed) {
      setError('Masukkan teks uji coba terlebih dahulu.');
      return;
    }

    stopPreview();
    setError(null);

    if (voiceSettings.engine === 'browser') {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setError('Peramban ini tidak mendukung Suara Perangkat.');
        return;
      }
      const clauses = splitIntoNaturalClauses(trimmed, false);
      if (!clauses.length) return;

      const token = previewTokenRef.current;
      const lang = detectSpeechLanguage(trimmed);
      const voices = window.speechSynthesis.getVoices();
      const chosen =
        (voiceSettings.browserVoiceURI
          ? voices.find((v) => v.voiceURI === voiceSettings.browserVoiceURI)
          : undefined) ?? rankBrowserVoices(voices, lang)[0];

      setPlayingVoice(voiceId);
      const speakIdx = (idx: number) => {
        if (previewTokenRef.current !== token) return;
        const clause = clauses[idx];
        if (!clause) {
          setPlayingVoice(null);
          return;
        }
        const prosody = getBrowserProsodyParams(
          voiceSettings.presetId,
          voiceSettings.playbackRate,
          clause
        );
        const utterance = new SpeechSynthesisUtterance(clause.text);
        if (chosen) {
          utterance.voice = chosen;
          utterance.lang = chosen.lang;
        } else {
          utterance.lang = lang;
        }
        utterance.rate = prosody.rate;
        utterance.pitch = prosody.pitch;
        utterance.onend = () => {
          if (previewTokenRef.current !== token) return;
          if (idx + 1 < clauses.length) {
            previewTimerRef.current = window.setTimeout(() => speakIdx(idx + 1), prosody.pauseMs);
          } else {
            setPlayingVoice(null);
          }
        };
        utterance.onerror = () => {
          if (previewTokenRef.current === token) setPlayingVoice(null);
        };
        window.speechSynthesis.speak(utterance);
      };

      speakIdx(0);
      return;
    }

    setLoadingVoice(voiceId);

    try {
      const res = await fetch('/api/tts/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          voiceName: voiceId,
          presetId: voiceSettings.presetId,
          customStyle: voiceSettings.customStyle,
          isHeading: false,
        }),
      });

      if (!res.ok) {
        let msg = 'Gagal memutar pratinjau suara.';
        try {
          const body = (await res.json()) as { error?: string };
          if (body.error) msg = body.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const arrayBuffer = await res.arrayBuffer();
      const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      currentUrlRef.current = url;

      const audio = new Audio(url);
      audio.playbackRate = voiceSettings.playbackRate;
      audioRef.current = audio;
      audio.onended = () => setPlayingVoice(null);
      audio.onerror = () => {
        setPlayingVoice(null);
        setError('Gagal memutar berkas audio pratinjau.');
      };
      await audio.play();
      setPlayingVoice(voiceId);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setError('Browser memblokir pemutaran otomatis. Klik Dengar Contoh sekali lagi.');
      } else {
        setError(err instanceof Error ? err.message : 'Gagal memutar pratinjau suara.');
      }
    } finally {
      setLoadingVoice(null);
    }
  };

  return (
    <main className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <header className="border-b border-black/[0.08] pb-8 dark:border-white/[0.08]">
        <p className="text-xs font-medium text-[#145345] dark:text-[#66C2AA]">
          Studio Suara &amp; Intonasi
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-[#171918] sm:text-4xl dark:text-[#ECECE8]">
          Pilih karakter narator dan uji intonasi alami
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#555B58] dark:text-[#A0A7A3]">
          Dengarkan langsung setiap karakter suara AI sebelum membacakan buku atau PDF Anda.
          Pengaturan yang dipilih otomatis diterapkan ke seluruh koleksi pustaka.
        </p>
      </header>

      {/* Audition Text & Global Intonation Controls */}
      <section className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="studio-sample-text"
              className="text-sm font-semibold text-[#171918] dark:text-[#ECECE8]"
            >
              Teks Uji Coba Narasi
            </label>
            <div className="flex items-center gap-1 rounded-lg bg-[#EAEAE5] p-1 dark:bg-[#1E2220]">
              {SAMPLE_PASSAGES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSampleText(p.text)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    sampleText === p.text
                      ? 'bg-white text-[#171918] shadow-xs dark:bg-[#2C322F] dark:text-[#ECECE8]'
                      : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="studio-sample-text"
            rows={4}
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            className="mt-3 w-full rounded-xl border border-black/12 bg-white p-4 font-serif text-base leading-relaxed text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/12 dark:bg-[#1A1D1B] dark:text-[#ECECE8]"
          />

          {error && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
            >
              <span className="flex-1 leading-relaxed">{error}</span>
              {voiceSettings.engine === 'gemini' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onUpdateVoiceSettings({ engine: 'browser' });
                  }}
                  className="shrink-0 rounded-md bg-red-800 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-900 dark:bg-red-200 dark:text-red-950"
                >
                  Gunakan Suara Perangkat
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-xl border border-black/[0.08] bg-white p-5 lg:col-span-5 dark:border-white/[0.08] dark:bg-[#1A1D1B]">
          <div>
            <label
              htmlFor="studio-preset"
              className="block text-xs font-semibold text-[#171918] dark:text-[#ECECE8]"
            >
              Gaya Intonasi Utama
            </label>
            <select
              id="studio-preset"
              value={voiceSettings.presetId}
              onChange={(e) =>
                onUpdateVoiceSettings({
                  presetId: e.target.value as IntonationPresetId,
                })
              }
              className="mt-1.5 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-sm text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
            >
              {INTONATION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-[#555B58] dark:text-[#9CA39F]">
              {INTONATION_PRESETS.find((p) => p.id === voiceSettings.presetId)?.shortDesc}
            </p>
          </div>

          <div>
            <label
              htmlFor="studio-custom-style"
              className="block text-xs font-semibold text-[#171918] dark:text-[#ECECE8]"
            >
              Catatan Gaya Kustom (Opsional)
            </label>
            <input
              id="studio-custom-style"
              type="text"
              value={voiceSettings.customStyle}
              onChange={(e) => onUpdateVoiceSettings({ customStyle: e.target.value })}
              placeholder="Contoh: Bacakan dengan nada hangat dan sedikit lambat"
              className="mt-1.5 w-full rounded-lg border border-black/15 bg-[#F8F8F6] px-3 py-2 text-xs text-[#171918] focus:border-[#145345] focus:outline-none dark:border-white/15 dark:bg-[#121413] dark:text-[#ECECE8]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#171918] dark:text-[#ECECE8]">
                Kecepatan Putar Bawaan
              </span>
              <span className="font-mono tabular-nums text-[#145345] dark:text-[#66C2AA]">
                {voiceSettings.playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
              </span>
            </div>
            <div className="mt-2 flex items-center gap-1 rounded-lg bg-[#EAEAE5] p-1 dark:bg-[#121413]">
              {[0.75, 1.0, 1.15, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdateVoiceSettings({ playbackRate: rate })}
                  className={`flex-1 rounded-md py-1.5 font-mono text-xs tabular-nums transition-colors ${
                    voiceSettings.playbackRate === rate
                      ? 'bg-white font-semibold text-[#171918] shadow-xs dark:bg-[#252A28] dark:text-[#ECECE8]'
                      : 'text-[#555B58] hover:text-[#171918] dark:text-[#9CA39F]'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Voice Gallery Cards */}
      <section className="mt-10" aria-labelledby="voice-list-heading">
        <h2
          id="voice-list-heading"
          className="font-serif text-2xl font-semibold text-[#171918] dark:text-[#ECECE8]"
        >
          Daftar Narator AI
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {VOICE_OPTIONS.map((voice) => {
            const isSelected = voiceSettings.voiceId === voice.id;
            const isLoading = loadingVoice === voice.id;
            const isPlaying = playingVoice === voice.id;

            return (
              <div
                key={voice.id}
                className={`flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors dark:bg-[#1A1D1B] ${
                  isSelected
                    ? 'border-[#145345] dark:border-[#66C2AA]'
                    : 'border-black/[0.08] dark:border-white/[0.08]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#555B58] dark:text-[#9CA39F]">
                      {voice.toneTag}
                    </span>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#145345] dark:text-[#66C2AA]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Aktif
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 font-serif text-xl font-semibold text-[#171918] dark:text-[#ECECE8]">
                    {voice.name} — {voice.character}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#555B58] dark:text-[#A0A7A3]">
                    {voice.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-black/[0.06] pt-4 dark:border-white/[0.06]">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void auditionVoice(voice.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3.5 py-2 text-xs font-medium text-[#171918] transition-colors hover:bg-[#F3F3EF] disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-white/15 dark:text-[#ECECE8] dark:hover:bg-[#252A28]"
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : isPlaying ? (
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{isLoading ? 'Memuat...' : isPlaying ? 'Hentikan' : 'Dengar Contoh'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateVoiceSettings({ voiceId: voice.id })}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[#145345]/10 text-[#145345] dark:bg-[#66C2AA]/15 dark:text-[#66C2AA]'
                        : 'bg-[#145345] text-white hover:bg-[#0F4035] dark:bg-[#1E6E5B] dark:hover:bg-[#26826D]'
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSelected ? 'Narator Aktif' : 'Pilih Narator'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
