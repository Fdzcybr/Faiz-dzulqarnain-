import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookDocument, VoiceSettings } from '../types/book';
import {
  detectSpeechLanguage,
  formatBrowserVoiceLabel,
  getBrowserProsodyParams,
  rankBrowserVoices,
  splitIntoNaturalClauses,
} from '../utils/speechProsody';

interface UseBookAudioPlayerParams {
  book: BookDocument | null;
  activeSegmentIndex: number;
  onSegmentChange: (nextIndex: number) => void;
  voiceSettings: VoiceSettings;
}

export interface BrowserVoiceChoice {
  voiceURI: string;
  label: string;
  lang: string;
  isNatural: boolean;
}

export interface BookAudioPlayerState {
  isPlaying: boolean;
  isLoading: boolean;
  isPrefetching: boolean;
  error: string | null;
  errorCode: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  hasAudioReady: boolean;
  availableBrowserVoices: BrowserVoiceChoice[];
  playSegment: (index: number, overrideEngine?: VoiceSettings['engine']) => Promise<void>;
  togglePlay: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  nextSegment: () => Promise<void>;
  prevSegment: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  downloadCurrentAudio: () => Promise<void>;
  clearError: () => void;
}

const MAX_CLIENT_CACHE = 50;

function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  text: string,
  preferredURI?: string
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI);
    if (exact) return exact;
  }

  const lang = detectSpeechLanguage(text);
  const ranked = rankBrowserVoices(voices, lang);
  return ranked[0] ?? null;
}

export function useBookAudioPlayer({
  book,
  activeSegmentIndex,
  onSegmentChange,
  voiceSettings,
}: UseBookAudioPlayerParams): BookAudioPlayerState {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<string>>>(new Map());
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeUrlKeyRef = useRef<string | null>(null);
  const speechTokenRef = useRef(0);
  const pauseTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const browserVoicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isPrefetching, setIsPrefetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.95);
  const [isMuted, setIsMuted] = useState(false);
  const [hasAudioReady, setHasAudioReady] = useState(false);
  const [availableBrowserVoices, setAvailableBrowserVoices] = useState<BrowserVoiceChoice[]>([]);

  const bookRef = useRef(book);
  const activeIndexRef = useRef(activeSegmentIndex);
  const settingsRef = useRef(voiceSettings);
  const onSegmentChangeRef = useRef(onSegmentChange);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);

  useEffect(() => {
    bookRef.current = book;
  }, [book]);

  useEffect(() => {
    activeIndexRef.current = activeSegmentIndex;
  }, [activeSegmentIndex]);

  useEffect(() => {
    settingsRef.current = voiceSettings;
    if (audioRef.current) {
      audioRef.current.playbackRate = voiceSettings.playbackRate;
    }
  }, [voiceSettings]);

  useEffect(() => {
    onSegmentChangeRef.current = onSegmentChange;
  }, [onSegmentChange]);

  useEffect(() => {
    volumeRef.current = volume;
    isMutedRef.current = isMuted;
  }, [volume, isMuted]);

  // Subscribe to SpeechSynthesis voices so neural/natural Indonesian voices load asynchronously
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const refreshVoices = () => {
      const rawVoices = window.speechSynthesis.getVoices();
      if (!rawVoices.length) return;
      browserVoicesRef.current = rawVoices;

      const sampleText = bookRef.current?.segments[0]?.text ?? 'Bahasa Indonesia';
      const preferredLang = detectSpeechLanguage(sampleText);
      const ranked = rankBrowserVoices(rawVoices, preferredLang);
      const relevant = ranked.filter((v) => {
        const l = v.lang.toLowerCase();
        return l.startsWith('id') || l.startsWith('ms') || l.startsWith('en');
      });
      const list = relevant.length > 0 ? relevant : ranked.slice(0, 12);

      setAvailableBrowserVoices(
        list.slice(0, 18).map((v) => ({
          voiceURI: v.voiceURI,
          label: formatBrowserVoiceLabel(v),
          lang: v.lang,
          isNatural: /(natural|neural|google|gadis|ardi|damayanti|enhanced|premium|siri)/i.test(
            v.name
          ),
        }))
      );
    };

    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, [book?.id]);

  const clearTimers = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const cancelBrowserSpeech = useCallback(() => {
    speechTokenRef.current += 1;
    clearTimers();
    activeUtteranceRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    }
  }, [clearTimers]);

  const makeCacheKey = useCallback(
    (doc: BookDocument, index: number, settings: VoiceSettings) => {
      const seg = doc.segments[index];
      const textSnippet = seg ? seg.text.slice(0, 48) : '';
      return `${doc.id}|${index}|${settings.voiceId}|${settings.presetId}|${settings.customStyle}|${textSnippet}`;
    },
    []
  );

  const fetchAudioBlobUrl = useCallback(
    async (
      doc: BookDocument,
      index: number,
      settings: VoiceSettings,
      signal?: AbortSignal
    ): Promise<string> => {
      const segment = doc.segments[index];
      if (!segment) {
        throw new Error('Paragraf tidak ditemukan.');
      }

      const key = makeCacheKey(doc, index, settings);
      const cached = blobCacheRef.current.get(key);
      if (cached) {
        blobCacheRef.current.delete(key);
        blobCacheRef.current.set(key, cached);
        return cached;
      }

      const existingFlight = inFlightRef.current.get(key);
      if (existingFlight) {
        return existingFlight;
      }

      const requestPromise = (async () => {
        const res = await fetch('/api/tts/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            text: segment.text,
            voiceName: settings.voiceId,
            presetId: settings.presetId,
            customStyle: settings.customStyle,
            isHeading: Boolean(segment.isHeading),
          }),
        });

        if (!res.ok) {
          let message = 'Gagal menghasilkan suara narasi AI.';
          let code = 'TTS_ERROR';
          try {
            const payload = (await res.json()) as { error?: string; code?: string };
            if (payload.error) message = payload.error;
            if (payload.code) code = payload.code;
          } catch {
            // Keep fallback message
          }
          const err = new Error(message) as Error & { code?: string };
          err.code = code;
          throw err;
        }

        const buffer = await res.arrayBuffer();
        if (buffer.byteLength === 0) {
          throw new Error('Data audio kosong dari server.');
        }

        const blob = new Blob([buffer], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        if (blobCacheRef.current.size >= MAX_CLIENT_CACHE) {
          const oldestKey = blobCacheRef.current.keys().next().value;
          if (oldestKey) {
            const oldUrl = blobCacheRef.current.get(oldestKey);
            if (oldUrl && oldUrl !== audioRef.current?.src) {
              URL.revokeObjectURL(oldUrl);
            }
            blobCacheRef.current.delete(oldestKey);
          }
        }
        blobCacheRef.current.set(key, url);
        return url;
      })();

      inFlightRef.current.set(key, requestPromise);
      try {
        return await requestPromise;
      } finally {
        inFlightRef.current.delete(key);
      }
    },
    [makeCacheKey]
  );

  const prefetchNextSegment = useCallback(
    (doc: BookDocument, currentIndex: number, settings: VoiceSettings) => {
      if (settings.engine !== 'gemini' || !settings.prefetchNext) return;
      const nextIdx = currentIndex + 1;
      if (nextIdx >= doc.segments.length) return;
      const key = makeCacheKey(doc, nextIdx, settings);
      if (blobCacheRef.current.has(key) || inFlightRef.current.has(key)) return;

      setIsPrefetching(true);
      fetchAudioBlobUrl(doc, nextIdx, settings)
        .catch(() => {
          // Prefetch failure is non-blocking
        })
        .finally(() => {
          setIsPrefetching(false);
        });
    },
    [fetchAudioBlobUrl, makeCacheKey]
  );

  const speakWithBrowserVoice = useCallback(
    (doc: BookDocument, index: number, playNextFn: (nextIdx: number) => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setError('Peramban ini tidak mendukung Suara Perangkat.');
        setErrorCode('UNSUPPORTED_BROWSER_TTS');
        setIsPlaying(false);
        return;
      }

      const segment = doc.segments[index];
      if (!segment) return;

      cancelBrowserSpeech();
      const token = speechTokenRef.current;

      const clauses = splitIntoNaturalClauses(segment.text, Boolean(segment.isHeading));
      if (clauses.length === 0) {
        const nextIdx = index + 1;
        if (settingsRef.current.autoAdvance && nextIdx < doc.segments.length) {
          playNextFn(nextIdx);
        }
        return;
      }

      const allVoices =
        browserVoicesRef.current.length > 0
          ? browserVoicesRef.current
          : window.speechSynthesis.getVoices();
      const chosenVoice = pickBestBrowserVoice(
        allVoices,
        segment.text,
        settingsRef.current.browserVoiceURI
      );
      const detectedLang = detectSpeechLanguage(segment.text);

      const approxDuration = Math.max(
        1,
        Math.round(segment.wordCount / 2.25 / settingsRef.current.playbackRate)
      );
      const startedAt = Date.now();
      setDuration(approxDuration);
      setCurrentTime(0);
      setHasAudioReady(false);
      setIsPlaying(true);
      setIsLoading(false);

      progressTimerRef.current = window.setInterval(() => {
        if (speechTokenRef.current !== token) return;
        const elapsed = (Date.now() - startedAt) / 1000;
        setCurrentTime(Math.min(approxDuration, elapsed));
      }, 250);

      const speakClauseAt = (clauseIndex: number, useDefaultVoiceFallback = false) => {
        if (speechTokenRef.current !== token) return;
        const clause = clauses[clauseIndex];
        if (!clause) {
          clearTimers();
          activeUtteranceRef.current = null;
          setIsPlaying(false);
          setCurrentTime(approxDuration);
          const nextIdx = index + 1;
          if (settingsRef.current.autoAdvance && nextIdx < doc.segments.length) {
            const interParagraphPause = segment.isHeading ? 650 : 460;
            advanceTimerRef.current = window.setTimeout(() => {
              if (speechTokenRef.current !== token) return;
              playNextFn(nextIdx);
            }, interParagraphPause);
          }
          return;
        }

        const prosody = getBrowserProsodyParams(
          settingsRef.current.presetId,
          settingsRef.current.playbackRate,
          clause
        );

        const utterance = new SpeechSynthesisUtterance(clause.text);
        if (!useDefaultVoiceFallback && chosenVoice) {
          utterance.voice = chosenVoice;
          utterance.lang = chosenVoice.lang;
        } else {
          utterance.lang = detectedLang;
        }
        utterance.rate = prosody.rate;
        utterance.pitch = prosody.pitch;
        utterance.volume = isMutedRef.current ? 0 : volumeRef.current;

        // Hold reference so Chrome GC does not drop utterance mid-sentence
        activeUtteranceRef.current = utterance;

        utterance.onend = () => {
          if (speechTokenRef.current !== token) return;
          if (clauseIndex + 1 < clauses.length) {
            pauseTimerRef.current = window.setTimeout(() => {
              speakClauseAt(clauseIndex + 1, useDefaultVoiceFallback);
            }, prosody.pauseMs);
          } else {
            speakClauseAt(clauses.length, useDefaultVoiceFallback);
          }
        };

        utterance.onerror = (ev) => {
          if (
            speechTokenRef.current !== token ||
            ev.error === 'canceled' ||
            ev.error === 'interrupted'
          ) {
            return;
          }
          // If a specific/online voice fails (common in iframes or offline), retry once with default OS voice
          if (!useDefaultVoiceFallback && chosenVoice) {
            speakClauseAt(clauseIndex, true);
            return;
          }
          clearTimers();
          activeUtteranceRef.current = null;
          setIsPlaying(false);
          setError('Peramban tidak dapat memutar suara perangkat saat ini. Pastikan volume aktif atau coba buka di tab langsung.');
        };

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utterance);
        } catch {
          clearTimers();
          activeUtteranceRef.current = null;
          setIsPlaying(false);
          setError('Gagal memulai suara perangkat pada peramban ini.');
        }
      };

      speakClauseAt(0, false);
    },
    [cancelBrowserSpeech, clearTimers]
  );

  const playSegment = useCallback(
    async (index: number, overrideEngine?: VoiceSettings['engine']) => {
      const doc = bookRef.current;
      if (!doc || index < 0 || index >= doc.segments.length) return;

      activeAbortRef.current?.abort();
      cancelBrowserSpeech();

      onSegmentChangeRef.current(index);
      activeIndexRef.current = index;
      setError(null);
      setErrorCode(null);

      const audio = audioRef.current;
      if (audio) {
        audio.pause();
      }

      const effectiveEngine = overrideEngine ?? settingsRef.current.engine ?? 'gemini';

      if (effectiveEngine === 'browser') {
        speakWithBrowserVoice(doc, index, (nextIdx) => {
          void playSegment(nextIdx, 'browser');
        });
        return;
      }

      const controller = new AbortController();
      activeAbortRef.current = controller;
      setIsLoading(true);

      const settings = settingsRef.current;
      const targetKey = makeCacheKey(doc, index, settings);

      try {
        const blobUrl = await fetchAudioBlobUrl(doc, index, settings, controller.signal);
        if (controller.signal.aborted) return;

        if (!audioRef.current) return;
        const player = audioRef.current;
        player.src = blobUrl;
        player.playbackRate = settingsRef.current.playbackRate;
        player.volume = isMutedRef.current ? 0 : volumeRef.current;
        activeUrlKeyRef.current = targetKey;
        setHasAudioReady(true);
        setCurrentTime(0);

        try {
          await player.play();
          setIsPlaying(true);
          prefetchNextSegment(doc, index, settingsRef.current);
        } catch (playErr) {
          if (playErr instanceof DOMException && playErr.name === 'NotAllowedError') {
            setError('Browser memblokir putar otomatis. Klik tombol Putar untuk memulai audio.');
            setIsPlaying(false);
          } else {
            throw playErr;
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const errWithCode = err as Error & { code?: string };
        const msg =
          err instanceof Error ? err.message : 'Gagal memutar narasi suara AI.';
        setError(msg);
        setErrorCode(errWithCode?.code ?? 'TTS_ERROR');
        setIsPlaying(false);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [cancelBrowserSpeech, fetchAudioBlobUrl, makeCacheKey, prefetchNextSegment, speakWithBrowserVoice]
  );

  // Initialize single audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const handleLoadedMetadata = () => setDuration(audio.duration || 0);
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => {
      setIsPlaying(false);
      const doc = bookRef.current;
      const settings = settingsRef.current;
      const currentIdx = activeIndexRef.current;
      const nextIdx = currentIdx + 1;
      if (doc && settings.autoAdvance && nextIdx < doc.segments.length) {
        const currentSeg = doc.segments[currentIdx];
        const breathPause = currentSeg?.isHeading ? 680 : 420;
        advanceTimerRef.current = window.setTimeout(() => {
          void playSegment(nextIdx);
        }, breathPause);
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);

    return () => {
      activeAbortRef.current?.abort();
      cancelBrowserSpeech();
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      blobCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
      blobCacheRef.current.clear();
    };
  }, [cancelBrowserSpeech, playSegment]);

  // Stop audio when switching to another book
  const prevBookIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevBookIdRef.current !== (book?.id ?? null)) {
      prevBookIdRef.current = book?.id ?? null;
      activeAbortRef.current?.abort();
      cancelBrowserSpeech();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      }
      activeUrlKeyRef.current = null;
      setIsPlaying(false);
      setIsLoading(false);
      setCurrentTime(0);
      setDuration(0);
      setHasAudioReady(false);
      setError(null);
      setErrorCode(null);
    }
  }, [book?.id, cancelBrowserSpeech]);

  const togglePlay = useCallback(async () => {
    const doc = bookRef.current;
    const player = audioRef.current;
    if (!doc || !player) return;

    if (settingsRef.current.engine === 'browser') {
      if (isPlaying) {
        cancelBrowserSpeech();
        setIsPlaying(false);
      } else {
        await playSegment(activeIndexRef.current, 'browser');
      }
      return;
    }

    if (isPlaying) {
      clearTimers();
      player.pause();
      return;
    }

    const expectedKey = makeCacheKey(doc, activeIndexRef.current, settingsRef.current);
    if (activeUrlKeyRef.current === expectedKey && player.src) {
      try {
        player.playbackRate = settingsRef.current.playbackRate;
        await player.play();
        setIsPlaying(true);
        return;
      } catch {
        // Fall through to fresh playSegment
      }
    }

    await playSegment(activeIndexRef.current);
  }, [cancelBrowserSpeech, clearTimers, isPlaying, makeCacheKey, playSegment]);

  const pause = useCallback(() => {
    cancelBrowserSpeech();
    audioRef.current?.pause();
    setIsPlaying(false);
  }, [cancelBrowserSpeech]);

  const stop = useCallback(() => {
    activeAbortRef.current?.abort();
    cancelBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
  }, [cancelBrowserSpeech]);

  const nextSegment = useCallback(async () => {
    const doc = bookRef.current;
    if (!doc) return;
    const nextIdx = Math.min(doc.segments.length - 1, activeIndexRef.current + 1);
    if (nextIdx !== activeIndexRef.current) {
      await playSegment(nextIdx);
    }
  }, [playSegment]);

  const prevSegment = useCallback(async () => {
    const doc = bookRef.current;
    if (!doc) return;
    const prevIdx = Math.max(0, activeIndexRef.current - 1);
    if (prevIdx !== activeIndexRef.current) {
      await playSegment(prevIdx);
    } else if (audioRef.current) {
      audioRef.current.currentTime = 0;
    }
  }, [playSegment]);

  const seek = useCallback((seconds: number) => {
    if (!audioRef.current || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(audioRef.current.duration || 0, seconds));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.volume = next ? 0 : volumeRef.current;
      }
      return next;
    });
  }, []);

  const downloadCurrentAudio = useCallback(async () => {
    const doc = bookRef.current;
    if (!doc) return;
    setError(null);
    setErrorCode(null);
    setIsLoading(true);
    try {
      const url = await fetchAudioBlobUrl(doc, activeIndexRef.current, settingsRef.current);
      const a = document.createElement('a');
      const safeName = doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      a.href = url;
      a.download = `${safeName || 'narasi'}-bagian-${activeIndexRef.current + 1}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      const errWithCode = err as Error & { code?: string };
      setError(err instanceof Error ? err.message : 'Gagal mengunduh berkas audio.');
      setErrorCode(errWithCode?.code ?? 'TTS_ERROR');
    } finally {
      setIsLoading(false);
    }
  }, [fetchAudioBlobUrl]);

  const clearError = useCallback(() => {
    setError(null);
    setErrorCode(null);
  }, []);

  return {
    isPlaying,
    isLoading,
    isPrefetching,
    error,
    errorCode,
    currentTime,
    duration,
    volume,
    isMuted,
    hasAudioReady,
    availableBrowserVoices,
    playSegment,
    togglePlay,
    pause,
    stop,
    nextSegment,
    prevSegment,
    seek,
    setVolume,
    toggleMute,
    downloadCurrentAudio,
    clearError,
  };
}
