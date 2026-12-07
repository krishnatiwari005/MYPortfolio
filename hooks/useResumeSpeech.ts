'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ORPHEUS_VOICE,
  OrpheusVoiceId,
  splitTextForOrpheus,
} from '@/lib/voice';

export type SpeakOutcome = 'completed' | 'aborted' | 'blocked';

interface SpeakCallbacks {
  onProgress?: (ratio: number) => void;
}

/**
 * Shared client-side speech synthesizer using Groq Orpheus TTS (/api/voice/tts)
 * with seamless prefetching and Web Speech API fallback on rate limits.
 */
export function useResumeSpeech() {
  const [voice, setVoice] = useState<OrpheusVoiceId>(DEFAULT_ORPHEUS_VOICE);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  const voiceRef = useRef<OrpheusVoiceId>(voice);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const unmountedRef = useRef(false);
  const orpheusDisabledRef = useRef(false);

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  const stop = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    utteranceRef.current = null;
    setIsSpeaking(false);
  }, []);

  // Ensure any leftover browser speech from before a refresh is stopped on mount,
  // and stop all audio/speech immediately on refresh, tab close, or navigation.
  useEffect(() => {
    unmountedRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    const handleUnload = () => {
      stop();
    };

    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      stop();
    };
  }, [stop]);

  const speakWithBrowserFallback = useCallback(
    async (
      text: string,
      signal: AbortSignal,
      onProgress?: (ratio: number) => void
    ): Promise<SpeakOutcome> => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || signal.aborted) {
        return 'aborted';
      }

      const sentenceChunks = splitTextForOrpheus(text, 170);
      if (sentenceChunks.length === 0) {
        onProgress?.(1);
        return 'completed';
      }

      window.speechSynthesis.cancel();
      const totalChars = sentenceChunks.reduce((sum, s) => sum + s.length, 0) || 1;
      let spokenChars = 0;

      const speakSingleUtterance = (chunkText: string, checkWatchdog: boolean) =>
        new Promise<SpeakOutcome>((resolve) => {
          if (signal.aborted || unmountedRef.current) {
            resolve('aborted');
            return;
          }

          const utterance = new SpeechSynthesisUtterance(chunkText);
          utterance.lang = 'en-US';
          utterance.rate = 1.02;
          utterance.pitch = 1.0;
          utteranceRef.current = utterance;

          const voices = window.speechSynthesis.getVoices();
          const preferred =
            voices.find(
              (v) => v.lang.startsWith('en') && /natural|google|samantha|daniel|aria/i.test(v.name)
            ) || voices.find((v) => v.lang.startsWith('en'));
          if (preferred) utterance.voice = preferred;

          let started = false;
          let settled = false;
          let speakTimer: ReturnType<typeof setTimeout> | null = null;
          let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

          const cleanup = () => {
            if (speakTimer) {
              clearTimeout(speakTimer);
              speakTimer = null;
            }
            if (watchdogTimer) {
              clearTimeout(watchdogTimer);
              watchdogTimer = null;
            }
            signal.removeEventListener('abort', onAbort);
            if (utteranceRef.current === utterance) {
              utteranceRef.current = null;
            }
          };

          const finish = (outcome: SpeakOutcome) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(outcome);
          };

          const onAbort = () => {
            window.speechSynthesis.cancel();
            finish('aborted');
          };
          signal.addEventListener('abort', onAbort, { once: true });

          utterance.onstart = () => {
            started = true;
            const overall = (spokenChars + chunkText.length * 0.05) / totalChars;
            onProgress?.(Math.min(0.98, overall));
          };

          utterance.onboundary = (event) => {
            if (chunkText.length > 0 && typeof event.charIndex === 'number') {
              const chunkRatio = Math.min(0.98, Math.max(0.05, event.charIndex / chunkText.length));
              const overall = (spokenChars + chunkText.length * chunkRatio) / totalChars;
              onProgress?.(Math.min(0.98, overall));
            }
          };

          utterance.onend = () => {
            finish('completed');
          };

          utterance.onerror = (event) => {
            if (event.error === 'not-allowed') {
              finish('blocked');
            } else {
              finish(signal.aborted ? 'aborted' : 'completed');
            }
          };

          speakTimer = setTimeout(() => {
            speakTimer = null;
            if (signal.aborted || unmountedRef.current) {
              finish('aborted');
              return;
            }
            if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
            window.speechSynthesis.speak(utterance);

            if (checkWatchdog) {
              // If browser silently blocks speechSynthesis before user gesture, detect within 1.5s
              watchdogTimer = setTimeout(() => {
                if (
                  !started &&
                  !window.speechSynthesis.speaking &&
                  !window.speechSynthesis.pending &&
                  !signal.aborted
                ) {
                  window.speechSynthesis.cancel();
                  finish('blocked');
                }
              }, 1500);
            }
          }, checkWatchdog ? 40 : 15);
        });

      for (let idx = 0; idx < sentenceChunks.length; idx++) {
        const chunkText = sentenceChunks[idx];
        const outcome = await speakSingleUtterance(chunkText, idx === 0);
        if (outcome !== 'completed') {
          return outcome;
        }
        spokenChars += chunkText.length;
        onProgress?.(Math.min(1, spokenChars / totalChars));
      }

      onProgress?.(1);
      return 'completed';
    },
    []
  );

  const fetchOrpheusAudioBlob = useCallback(
    async (
      chunk: string,
      selectedVoice: OrpheusVoiceId,
      signal: AbortSignal
    ): Promise<
      | { ok: true; blob: Blob }
      | { ok: false; aborted: boolean; status?: number; code?: string; message: string }
    > => {
      try {
        const res = await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: chunk, voice: selectedVoice }),
          signal,
        });

        if (!res.ok) {
          let code = 'TTS_ERROR';
          let message = 'TTS failed';
          try {
            const data = await res.json();
            code = data.code || code;
            message = data.error || message;
          } catch {
            // ignore non-JSON error
          }
          return { ok: false, aborted: false, status: res.status, code, message };
        }

        const blob = await res.blob();
        return { ok: true, blob };
      } catch (err: unknown) {
        if (signal.aborted || (err as Error)?.name === 'AbortError') {
          return { ok: false, aborted: true, message: 'Aborted' };
        }
        return {
          ok: false,
          aborted: false,
          message: err instanceof Error ? err.message : 'TTS network error',
        };
      }
    },
    []
  );

  const playAudioBlob = useCallback(
    (
      blob: Blob,
      signal: AbortSignal,
      onChunkProgress?: (ratio: number) => void
    ): Promise<SpeakOutcome> => {
      return new Promise((resolve, reject) => {
        if (signal.aborted) {
          resolve('aborted');
          return;
        }

        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;

        const cleanup = () => {
          signal.removeEventListener('abort', onAbort);
          audio.ontimeupdate = null;
          if (audioRef.current === audio) {
            audioRef.current = null;
          }
          if (audioUrlRef.current === url) {
            URL.revokeObjectURL(url);
            audioUrlRef.current = null;
          } else {
            URL.revokeObjectURL(url);
          }
        };

        const onAbort = () => {
          audio.pause();
          cleanup();
          resolve('aborted');
        };

        signal.addEventListener('abort', onAbort, { once: true });

        audio.ontimeupdate = () => {
          if (audio.duration > 0 && Number.isFinite(audio.duration)) {
            onChunkProgress?.(Math.min(1, audio.currentTime / audio.duration));
          }
        };

        audio.onended = () => {
          cleanup();
          onChunkProgress?.(1);
          resolve('completed');
        };

        audio.onerror = () => {
          cleanup();
          reject(new Error('Audio playback error'));
        };

        audio.play().catch((err: unknown) => {
          cleanup();
          if (err instanceof Error && err.name === 'NotAllowedError') {
            resolve('blocked');
          } else {
            reject(err);
          }
        });
      });
    },
    []
  );

  const speak = useCallback(
    async (text: string, callbacks?: SpeakCallbacks): Promise<SpeakOutcome> => {
      stop();

      const chunks = splitTextForOrpheus(text, 190);
      if (chunks.length === 0) {
        callbacks?.onProgress?.(1);
        return 'completed';
      }

      const abortController = new AbortController();
      abortRef.current = abortController;
      setIsSpeaking(true);
      setTtsNotice(null);

      try {
        if (orpheusDisabledRef.current) {
          setTtsNotice('Using browser voice (accept Orpheus terms in Groq Console for Groq TTS)');
          return await speakWithBrowserFallback(text, abortController.signal, callbacks?.onProgress);
        }

        let prefetchedPromise: ReturnType<typeof fetchOrpheusAudioBlob> | null = null;
        const totalChars = chunks.reduce((sum, c) => sum + c.length, 0) || 1;
        let completedChars = 0;

        for (let i = 0; i < chunks.length; i++) {
          if (abortController.signal.aborted || unmountedRef.current) {
            return 'aborted';
          }

          const chunk = chunks[i];
          const result = prefetchedPromise
            ? await prefetchedPromise
            : await fetchOrpheusAudioBlob(chunk, voiceRef.current, abortController.signal);
          prefetchedPromise = null;

          if (
            abortController.signal.aborted ||
            unmountedRef.current ||
            (!result.ok && result.aborted)
          ) {
            return 'aborted';
          }

          if (result.ok) {
            if (i + 1 < chunks.length) {
              prefetchedPromise = fetchOrpheusAudioBlob(
                chunks[i + 1],
                voiceRef.current,
                abortController.signal
              );
            }

            try {
              const outcome = await playAudioBlob(
                result.blob,
                abortController.signal,
                (chunkRatio) => {
                  const overall = (completedChars + chunk.length * chunkRatio) / totalChars;
                  callbacks?.onProgress?.(Math.min(1, overall));
                }
              );
              if (outcome === 'aborted' || outcome === 'blocked') {
                return outcome;
              }
              completedChars += chunk.length;
            } catch {
              if (abortController.signal.aborted) return 'aborted';
              const remainingText = chunks.slice(i).join(' ');
              return await speakWithBrowserFallback(remainingText, abortController.signal, (r) => {
                const overall = (completedChars + (totalChars - completedChars) * r) / totalChars;
                callbacks?.onProgress?.(Math.min(1, overall));
              });
            }
          } else {
            if (result.code === 'model_terms_required') {
              orpheusDisabledRef.current = true;
              setTtsNotice('Using browser voice (accept Orpheus terms in Groq Console for Groq TTS)');
            } else if (result.status === 429 || result.code === 'RATE_LIMIT') {
              setTtsNotice('Groq TTS limit reached — using browser voice');
            }
            const remainingText = chunks.slice(i).join(' ');
            return await speakWithBrowserFallback(remainingText, abortController.signal, (r) => {
              const overall = (completedChars + (totalChars - completedChars) * r) / totalChars;
              callbacks?.onProgress?.(Math.min(1, overall));
            });
          }
        }

        callbacks?.onProgress?.(1);
        return 'completed';
      } finally {
        if (abortRef.current === abortController) {
          abortRef.current = null;
        }
        setIsSpeaking(false);
      }
    },
    [fetchOrpheusAudioBlob, playAudioBlob, speakWithBrowserFallback, stop]
  );

  return useMemo(
    () => ({
      voice,
      setVoice,
      isSpeaking,
      ttsNotice,
      speak,
      stop,
    }),
    [voice, isSpeaking, ttsNotice, speak, stop]
  );
}
