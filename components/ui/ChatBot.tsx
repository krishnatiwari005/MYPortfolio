'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import {
  MessageSquare,
  X,
  Send,
  Bot,
  User,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  AudioLines,
  Square,
  Sparkles,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  DEFAULT_ORPHEUS_VOICE,
  ORPHEUS_VOICES,
  OrpheusVoiceId,
  sanitizeForSpeech,
  splitTextForOrpheus,
} from '@/lib/voice';

type Message = { id: string; role: 'user' | 'assistant'; content: string };
type AgentMode = 'chat' | 'talk';
type VoiceState = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking';

const SUPPORTED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function getAudioExtension(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'mp4';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('wav')) return 'wav';
  return 'webm';
}

export default function ChatBot() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [agentMode, setAgentMode] = useState<AgentMode>('chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [visibleGreetings, setVisibleGreetings] = useState<number[]>([]);

  // Voice agent states
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [selectedVoice, setSelectedVoice] = useState<OrpheusVoiceId>(DEFAULT_ORPHEUS_VOICE);
  const [handsFree, setHandsFree] = useState(true);
  const [autoVad, setAutoVad] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [isDictatingInChat, setIsDictatingInChat] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Voice refs to avoid stale closures in async loops & RAF
  const agentModeRef = useRef<AgentMode>(agentMode);
  const handsFreeRef = useRef<boolean>(handsFree);
  const autoVadRef = useRef<boolean>(autoVad);
  const selectedVoiceRef = useRef<OrpheusVoiceId>(selectedVoice);
  const messagesRef = useRef<Message[]>(messages);
  const voiceStateRef = useRef<VoiceState>(voiceState);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef<boolean>(false);
  const dictationTargetRef = useRef<'talk' | 'chat'>('talk');

  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const currentAudioUrlRef = useRef<string | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const sttAbortRef = useRef<AbortController | null>(null);
  const handsFreeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isUnmountedRef = useRef<boolean>(false);

  useEffect(() => {
    agentModeRef.current = agentMode;
  }, [agentMode]);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  useEffect(() => {
    autoVadRef.current = autoVad;
  }, [autoVad]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  const stopAudioPlayback = useCallback(() => {
    if (handsFreeTimeoutRef.current) {
      clearTimeout(handsFreeTimeoutRef.current);
      handsFreeTimeoutRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (currentAudioRef.current) {
      currentAudioRef.current.onended = null;
      currentAudioRef.current.onerror = null;
      currentAudioRef.current.pause();
      currentAudioRef.current.src = '';
      currentAudioRef.current = null;
    }
    if (currentAudioUrlRef.current) {
      URL.revokeObjectURL(currentAudioUrlRef.current);
      currentAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    activeUtteranceRef.current = null;
    setSpeakingMessageId(null);
  }, []);

  const stopMicResources = useCallback(() => {
    if (vadRafRef.current !== null) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const cancelAllVoiceActivity = useCallback(() => {
    discardRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    sttAbortRef.current?.abort();
    sttAbortRef.current = null;
    stopMicResources();
    stopAudioPlayback();
    abortControllerRef.current?.abort();
    setIsDictatingInChat(false);
    setVoiceState('idle');
  }, [stopAudioPlayback, stopMicResources]);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (isOpen && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        cancelAllVoiceActivity();
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, cancelAllVoiceActivity]);

  // Clean up on unmount
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      cancelAllVoiceActivity();
    };
  }, [cancelAllVoiceActivity]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: streamingMessageId ? 'auto' : 'smooth',
    });
  }, [messages, isLoading, streamingMessageId, agentMode]);

  // Helper for word-by-word incremental slicing with adaptive pace
  const getNextSlice = (target: string, current: string): string => {
    if (current.length >= target.length) return target;
    const remaining = target.slice(current.length);
    const backlog = remaining.length;

    let wordsToTake = 1;
    if (backlog > 200) wordsToTake = 4;
    else if (backlog > 90) wordsToTake = 3;
    else if (backlog > 40) wordsToTake = 2;

    let sub = remaining;
    let addedLength = 0;
    for (let i = 0; i < wordsToTake; i++) {
      const match = sub.match(/^(\s*[^\s]+(\s+|$))/);
      if (!match) {
        if (sub.length > 0 && addedLength === 0) addedLength = sub.length;
        break;
      }
      addedLength += match[0].length;
      sub = sub.slice(match[0].length);
    }

    return target.slice(0, current.length + (addedLength || 1));
  };

  // Greeting sequence animation when chatbot is closed
  useEffect(() => {
    if (isOpen) {
      return;
    }

    let isMounted = true;
    const timeouts: NodeJS.Timeout[] = [];

    const startSequence = () => {
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleGreetings([]); }, 0));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleGreetings([0]); }, 2000));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleGreetings([0, 1]); }, 4500));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleGreetings([0, 1, 2]); }, 7000));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleGreetings([]); }, 12000));
    };

    startSequence();
    const interval = setInterval(startSequence, 14000);

    return () => {
      isMounted = false;
      timeouts.forEach(clearTimeout);
      clearInterval(interval);
    };
  }, [isOpen]);

  // Browser Web Speech fallback when Groq Orpheus hits rate limit or needs terms acceptance
  const speakWithBrowserFallback = useCallback((text: string, signal: AbortSignal): Promise<void> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || signal.aborted) {
        resolve();
        return;
      }

      const clean = sanitizeForSpeech(text);
      if (!clean) {
        resolve();
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = 'en-US';
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      activeUtteranceRef.current = utterance;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.startsWith('en') && /natural|google|samantha|daniel|aria/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (preferred) utterance.voice = preferred;

      let speakTimer: ReturnType<typeof setTimeout> | null = null;
      const cleanup = () => {
        if (speakTimer) {
          clearTimeout(speakTimer);
          speakTimer = null;
        }
        signal.removeEventListener('abort', onAbort);
        if (activeUtteranceRef.current === utterance) {
          activeUtteranceRef.current = null;
        }
      };

      const onAbort = () => {
        cleanup();
        window.speechSynthesis.cancel();
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });

      utterance.onend = () => {
        cleanup();
        resolve();
      };
      utterance.onerror = () => {
        cleanup();
        resolve();
      };

      // Small delay after cancel() prevents Chrome from dropping the new utterance
      speakTimer = setTimeout(() => {
        speakTimer = null;
        if (signal.aborted) {
          cleanup();
          resolve();
          return;
        }
        window.speechSynthesis.speak(utterance);
      }, 40);
    });
  }, []);

  const fetchOrpheusAudioBlob = useCallback(
    async (
      chunk: string,
      voice: OrpheusVoiceId,
      signal: AbortSignal
    ): Promise<
      | { ok: true; blob: Blob }
      | { ok: false; aborted: boolean; status?: number; code?: string; message: string }
    > => {
      try {
        const res = await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: chunk, voice }),
          signal,
        });

        if (!res.ok) {
          let code = 'TTS_ERROR';
          let errMsg = 'TTS failed';
          try {
            const data = await res.json();
            code = data.code || code;
            errMsg = data.error || errMsg;
          } catch {
            // ignore
          }
          return { ok: false, aborted: false, status: res.status, code, message: errMsg };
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

  const playAudioBlob = useCallback((blob: Blob, signal: AbortSignal): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        resolve();
        return;
      }

      const url = URL.createObjectURL(blob);
      currentAudioUrlRef.current = url;
      const audio = new Audio(url);
      currentAudioRef.current = audio;

      const cleanup = () => {
        signal.removeEventListener('abort', onAbort);
        if (currentAudioRef.current === audio) {
          currentAudioRef.current = null;
        }
        if (currentAudioUrlRef.current === url) {
          URL.revokeObjectURL(url);
          currentAudioUrlRef.current = null;
        } else {
          URL.revokeObjectURL(url);
        }
      };

      const onAbort = () => {
        audio.pause();
        cleanup();
        resolve();
      };

      signal.addEventListener('abort', onAbort, { once: true });

      audio.onended = () => {
        cleanup();
        resolve();
      };

      audio.onerror = () => {
        cleanup();
        reject(new Error('Audio playback error'));
      };

      audio.play().catch((err) => {
        cleanup();
        reject(err);
      });
    });
  }, []);

  const startListeningRef = useRef<((target?: 'talk' | 'chat') => Promise<void>) | null>(null);

  const speakText = useCallback(
    async (text: string, messageId: string, options?: { autoListenAfter?: boolean }) => {
      stopAudioPlayback();

      const chunks = splitTextForOrpheus(text, 190);
      if (chunks.length === 0) {
        if (agentModeRef.current === 'talk') setVoiceState('idle');
        return;
      }

      const abortController = new AbortController();
      ttsAbortRef.current = abortController;
      setSpeakingMessageId(messageId);
      setTtsNotice(null);
      if (agentModeRef.current === 'talk') {
        setVoiceState('speaking');
      }

      try {
        let prefetchedPromise: ReturnType<typeof fetchOrpheusAudioBlob> | null = null;

        for (let i = 0; i < chunks.length; i++) {
          if (abortController.signal.aborted || isUnmountedRef.current) break;

          const result = prefetchedPromise
            ? await prefetchedPromise
            : await fetchOrpheusAudioBlob(chunks[i], selectedVoiceRef.current, abortController.signal);
          prefetchedPromise = null;

          if (abortController.signal.aborted || isUnmountedRef.current || (!result.ok && result.aborted)) {
            break;
          }

          if (result.ok) {
            // Prefetch next chunk only once current chunk succeeded
            if (i + 1 < chunks.length) {
              prefetchedPromise = fetchOrpheusAudioBlob(
                chunks[i + 1],
                selectedVoiceRef.current,
                abortController.signal
              );
            }
            try {
              await playAudioBlob(result.blob, abortController.signal);
            } catch {
              if (abortController.signal.aborted) break;
              const remainingText = chunks.slice(i).join(' ');
              await speakWithBrowserFallback(remainingText, abortController.signal);
              break;
            }
          } else {
            // Fallback to browser SpeechSynthesis for remaining text on rate limit / terms / TTS error
            if (result.code === 'model_terms_required') {
              setTtsNotice('Using browser voice (accept Orpheus terms in Groq Console for Groq TTS)');
            } else if (result.status === 429 || result.code === 'RATE_LIMIT') {
              setTtsNotice('Groq TTS limit reached — using browser voice');
            }
            const remainingText = chunks.slice(i).join(' ');
            await speakWithBrowserFallback(remainingText, abortController.signal);
            break;
          }
        }
      } finally {
        if (ttsAbortRef.current === abortController) {
          ttsAbortRef.current = null;
        }
        setSpeakingMessageId((prev) => (prev === messageId ? null : prev));

        if (
          !abortController.signal.aborted &&
          !isUnmountedRef.current &&
          agentModeRef.current === 'talk'
        ) {
          if (options?.autoListenAfter && handsFreeRef.current) {
            setVoiceState('idle');
            handsFreeTimeoutRef.current = setTimeout(() => {
              if (
                !isUnmountedRef.current &&
                agentModeRef.current === 'talk' &&
                handsFreeRef.current &&
                voiceStateRef.current === 'idle'
              ) {
                startListeningRef.current?.('talk');
              }
            }, 350);
          } else {
            setVoiceState('idle');
          }
        }
      }
    },
    [fetchOrpheusAudioBlob, playAudioBlob, speakWithBrowserFallback, stopAudioPlayback]
  );

  const sendVoiceQuery = useCallback(
    async (spokenText: string) => {
      const trimmed = spokenText.trim();
      if (!trimmed || isUnmountedRef.current) {
        setVoiceState('idle');
        return;
      }

      const userMsg: Message = { id: Date.now().toString(), role: 'user', content: trimmed };
      const updatedMessages = [...messagesRef.current, userMsg];
      setMessages(updatedMessages);
      setVoiceState('thinking');
      setVoiceError(null);

      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      const assistantMsgId = (Date.now() + 1).toString();

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'voice',
            messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
          }),
          signal: abortController.signal,
        });

        if (!response.ok) {
          let errMessage = 'Unable to reach KrisNova right now.';
          try {
            const errData = await response.json();
            if (errData.error) errMessage = errData.error;
          } catch {
            // ignore
          }
          throw new Error(errMessage);
        }

        if (!response.body) {
          throw new Error('ReadableStream not supported');
        }

        setMessages((prev) => [...prev, { id: assistantMsgId, role: 'assistant', content: '' }]);
        setStreamingMessageId(assistantMsgId);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullTargetText = '';
        let currentDisplayedText = '';
        let isStreamDone = false;
        let speakPromise: Promise<void> | null = null;

        const readStream = async () => {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                isStreamDone = true;
                break;
              }
              fullTargetText += decoder.decode(value, { stream: true });
            }
          } catch (err: unknown) {
            if ((err as Error)?.name !== 'AbortError') {
              console.error('Voice stream reader error:', err);
            }
            isStreamDone = true;
          }
        };

        const streamPromise = readStream();

        // Word-by-word streaming typewriter loop, starting TTS as soon as network stream completes
        while (true) {
          if (abortController.signal.aborted) break;

          if (
            isStreamDone &&
            !speakPromise &&
            fullTargetText.trim() &&
            agentModeRef.current === 'talk'
          ) {
            speakPromise = speakText(fullTargetText, assistantMsgId, { autoListenAfter: true });
          }

          if (currentDisplayedText.length < fullTargetText.length) {
            currentDisplayedText = getNextSlice(fullTargetText, currentDisplayedText);
            const textToShow = currentDisplayedText;

            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, content: textToShow } : m))
            );

            const backlog = fullTargetText.length - currentDisplayedText.length;
            const delay = backlog > 120 ? 16 : backlog > 50 ? 22 : 30;
            await new Promise((r) => setTimeout(r, delay));
          } else if (isStreamDone) {
            if (currentDisplayedText !== fullTargetText) {
              currentDisplayedText = fullTargetText;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, content: fullTargetText } : m))
              );
            }
            break;
          } else {
            await new Promise((r) => setTimeout(r, 20));
          }
        }

        await streamPromise;
        setStreamingMessageId(null);

        if (!abortController.signal.aborted && !fullTargetText.trim()) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, content: 'Sorry, I received an empty response. Please try again.' }
                : m
            )
          );
          setVoiceError('Received an empty response. Please try again.');
          setVoiceState('idle');
        } else if (speakPromise) {
          await speakPromise;
        } else if (!abortController.signal.aborted && fullTargetText.trim() && agentModeRef.current === 'talk') {
          await speakText(fullTargetText, assistantMsgId, { autoListenAfter: true });
        } else if (agentModeRef.current === 'talk') {
          setVoiceState('idle');
        }
      } catch (err: unknown) {
        setStreamingMessageId(null);
        if ((err as Error)?.name !== 'AbortError') {
          const msg = err instanceof Error ? err.message : 'Something went wrong.';
          setVoiceError(msg);
          setVoiceState('idle');
        }
      } finally {
        if (abortControllerRef.current === abortController) {
          abortControllerRef.current = null;
        }
      }
    },
    [speakText]
  );

  const transcribeAndHandle = useCallback(
    async (audioBlob: Blob, mimeType: string, target: 'talk' | 'chat') => {
      if (audioBlob.size < 800) {
        setVoiceError('No speech detected. Tap the mic and speak clearly.');
        setVoiceState('idle');
        setIsDictatingInChat(false);
        return;
      }

      if (target === 'talk') {
        setVoiceState('transcribing');
      }

      sttAbortRef.current?.abort();
      const sttAbort = new AbortController();
      sttAbortRef.current = sttAbort;

      try {
        const ext = getAudioExtension(mimeType);
        const formData = new FormData();
        formData.append('audio', new File([audioBlob], `speech.${ext}`, { type: mimeType }));
        formData.append('language', 'en');

        const res = await fetch('/api/voice/stt', {
          method: 'POST',
          body: formData,
          signal: sttAbort.signal,
        });

        const data = (await res.json()) as { text?: string; error?: string };

        if (!res.ok) {
          throw new Error(data.error || 'Could not transcribe audio');
        }

        if (sttAbort.signal.aborted || isUnmountedRef.current) return;

        const transcript = (data.text || '').trim();
        if (!transcript) {
          setVoiceError("Didn't catch that. Please try speaking again.");
          setVoiceState('idle');
          setIsDictatingInChat(false);
          return;
        }

        if (target === 'chat') {
          if (agentModeRef.current === 'chat') {
            setInput((prev) => (prev ? `${prev.trim()} ${transcript}` : transcript));
          }
          setIsDictatingInChat(false);
          setVoiceState('idle');
        } else if (agentModeRef.current === 'talk') {
          await sendVoiceQuery(transcript);
        } else {
          setVoiceState('idle');
        }
      } catch (err: unknown) {
        if ((err as Error)?.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Transcription failed';
        setVoiceError(msg);
        setVoiceState('idle');
        setIsDictatingInChat(false);
      } finally {
        if (sttAbortRef.current === sttAbort) {
          sttAbortRef.current = null;
        }
      }
    },
    [sendVoiceQuery]
  );

  const stopRecordingAndSend = useCallback(() => {
    discardRecordingRef.current = false;
    stopMicResources();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        setVoiceState('idle');
        setIsDictatingInChat(false);
      }
    }
  }, [stopMicResources]);

  const startListening = useCallback(
    async (target: 'talk' | 'chat' = 'talk') => {
      if (isUnmountedRef.current) return;

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setVoiceError('Microphone access is not supported in this browser.');
        return;
      }

      stopAudioPlayback();
      stopMicResources();
      setVoiceError(null);
      setTtsNotice(null);
      discardRecordingRef.current = false;
      dictationTargetRef.current = target;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (isUnmountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;
        const mimeType =
          SUPPORTED_AUDIO_MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || 'audio/webm';
        const recorder = new MediaRecorder(stream, { mimeType });
        mediaRecorderRef.current = recorder;
        audioChunksRef.current = [];

        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        recorder.onstop = () => {
          const chunks = audioChunksRef.current;
          audioChunksRef.current = [];
          const shouldDiscard = discardRecordingRef.current;
          const recordedTarget = dictationTargetRef.current;
          stopMicResources();

          if (shouldDiscard || isUnmountedRef.current) {
            setIsDictatingInChat(false);
            setVoiceState('idle');
            return;
          }

          const audioBlob = new Blob(chunks, { type: mimeType });
          void transcribeAndHandle(audioBlob, mimeType, recordedTarget);
        };

        recorder.start(200);

        if (target === 'chat') {
          setIsDictatingInChat(true);
        } else {
          setVoiceState('listening');
        }

        // Audio level visualization + optional smart silence detection (VAD)
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          audioContextRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.fftSize);
          const SPEECH_THRESHOLD = 0.032;
          const SILENCE_MS = 1650;
          const MAX_RECORDING_MS = 45000;
          const startedAt = performance.now();
          let speechStarted = false;
          let speechFrames = 0;
          let silenceStart: number | null = null;

          const tick = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
              return;
            }
            analyser.getByteTimeDomainData(dataArray);
            let sumSquares = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const normalized = (dataArray[i] - 128) / 128;
              sumSquares += normalized * normalized;
            }
            const rms = Math.sqrt(sumSquares / dataArray.length);
            setMicLevel(Math.min(1, rms * 5.5));

            const now = performance.now();
            if (now - startedAt > MAX_RECORDING_MS) {
              stopRecordingAndSend();
              return;
            }

            if (autoVadRef.current && target === 'talk') {
              if (rms > SPEECH_THRESHOLD) {
                speechFrames += 1;
                if (speechFrames >= 4) {
                  speechStarted = true;
                }
                silenceStart = null;
              } else if (speechStarted) {
                if (silenceStart === null) {
                  silenceStart = now;
                } else if (now - silenceStart >= SILENCE_MS) {
                  stopRecordingAndSend();
                  return;
                }
              }
            }

            vadRafRef.current = requestAnimationFrame(tick);
          };

          vadRafRef.current = requestAnimationFrame(tick);
        }
      } catch (err: unknown) {
        stopMicResources();
        setIsDictatingInChat(false);
        setVoiceState('idle');
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone permission denied. Please allow mic access in your browser.'
            : 'Could not access microphone.';
        setVoiceError(msg);
      }
    },
    [stopAudioPlayback, stopMicResources, stopRecordingAndSend, transcribeAndHandle]
  );

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const handleModeSwitch = (nextMode: AgentMode) => {
    if (nextMode === agentMode) return;
    cancelAllVoiceActivity();
    setVoiceError(null);
    setTtsNotice(null);
    setAgentMode(nextMode);
  };

  const handlePrimaryVoiceAction = () => {
    if (voiceState === 'listening') {
      stopRecordingAndSend();
    } else if (voiceState === 'speaking') {
      stopAudioPlayback();
      setVoiceState('idle');
      void startListening('talk');
    } else if (voiceState === 'idle') {
      void startListening('talk');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input?.trim() || isLoading || streamingMessageId) return;

    if (isDictatingInChat) {
      discardRecordingRef.current = true;
      stopRecordingAndSend();
      setIsDictatingInChat(false);
    }

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: input.trim() };
    const currentMessages = [...messages, userMsg];
    setMessages(currentMessages);
    setInput('');
    setIsLoading(true);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const assistantMsgId = (Date.now() + 1).toString();

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'chat',
          messages: currentMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        let errMessage = 'Unable to reach KrisNova right now.';
        try {
          const errData = await response.json();
          if (errData.error) errMessage = errData.error;
        } catch {
          // ignore
        }
        throw new Error(errMessage);
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      setMessages((prev) => [...prev, { id: assistantMsgId, role: 'assistant', content: '' }]);
      setIsLoading(false);
      setStreamingMessageId(assistantMsgId);

      let fullTargetText = '';
      let currentDisplayedText = '';
      let isStreamDone = false;

      const readStream = async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              isStreamDone = true;
              break;
            }
            fullTargetText += decoder.decode(value, { stream: true });
          }
        } catch (err: unknown) {
          if ((err as Error)?.name !== 'AbortError') {
            console.error('Stream reader error:', err);
          }
          isStreamDone = true;
        }
      };

      const streamPromise = readStream();

      while (true) {
        if (abortController.signal.aborted) break;

        if (currentDisplayedText.length < fullTargetText.length) {
          currentDisplayedText = getNextSlice(fullTargetText, currentDisplayedText);
          const textToShow = currentDisplayedText;

          setMessages((prev) =>
            prev.map((msg) => (msg.id === assistantMsgId ? { ...msg, content: textToShow } : msg))
          );

          if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({ behavior: 'auto' });
          }

          const backlog = fullTargetText.length - currentDisplayedText.length;
          const delay = backlog > 120 ? 16 : backlog > 50 ? 24 : 32;
          await new Promise((r) => setTimeout(r, delay));
        } else if (isStreamDone) {
          if (currentDisplayedText !== fullTargetText) {
            currentDisplayedText = fullTargetText;
            setMessages((prev) =>
              prev.map((msg) => (msg.id === assistantMsgId ? { ...msg, content: fullTargetText } : msg))
            );
          }
          break;
        } else {
          await new Promise((r) => setTimeout(r, 20));
        }
      }

      await streamPromise;

      if (!abortController.signal.aborted && !fullTargetText.trim()) {
        throw new Error('KrisNova returned an empty response. Please try again.');
      }
    } catch (error: unknown) {
      if ((error as Error)?.name !== 'AbortError') {
        console.error('Chat error:', error);
        setMessages((prev) => {
          const exists = prev.some((m) => m.id === assistantMsgId);
          if (exists) {
            return prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, content: m.content || 'Sorry, I encountered an error. Please try again.' }
                : m
            );
          }
          return [
            ...prev,
            {
              id: Date.now().toString(),
              role: 'assistant',
              content: 'Sorry, I encountered an error. Please try again.',
            },
          ];
        });
      }
    } finally {
      setIsLoading(false);
      setStreamingMessageId(null);
      abortControllerRef.current = null;
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const voiceStatusLabel: Record<VoiceState, string> = {
    idle: 'Tap KrisNova to speak',
    listening: autoVad ? 'Listening...' : 'Listening... tap to send',
    transcribing: 'Understanding...',
    thinking: 'Thinking...',
    speaking: 'Speaking...',
  };

  if (pathname?.startsWith('/resume')) {
    return null;
  }

  return (
    <div ref={containerRef} className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-x-3 bottom-20 sm:absolute sm:inset-auto sm:bottom-16 sm:right-0 w-auto sm:w-[490px] h-[75vh] sm:h-[560px] max-h-[650px] rounded-2xl flex flex-col overflow-hidden shadow-[0_0_40px_rgba(0,229,255,0.2),0_0_80px_rgba(6,182,212,0.1)]"
            style={{
              background: 'linear-gradient(160deg, #001f3f 0%, #000d1a 60%, #001a2e 100%)',
              border: '1px solid rgba(0,229,255,0.3)',
            }}
          >
            {/* Header with Chat / Talk Mode Switcher */}
            <div
              className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
              style={{
                background: 'linear-gradient(90deg, rgba(0,229,255,0.15), rgba(6,182,212,0.1))',
                borderBottom: '1px solid rgba(0,229,255,0.25)',
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative shrink-0 w-8 h-8 rounded-full overflow-hidden ring-1 ring-cyan-400/50 bg-[#040d1a]">
                  <img
                    src="/krisnova-avatar.jpg"
                    alt="KrisNova"
                    className="w-full h-full object-cover scale-[1.21]"
                  />
                  {agentMode === 'talk' && (
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#00152a]" />
                  )}
                </div>
                <div className="min-w-0">
                  <span
                    className="font-bold leading-none text-sm block truncate"
                    style={{
                      background: 'linear-gradient(90deg, #e0f7fa, #06b6d4)',
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                    }}
                  >
                    KrisNova
                  </span>
                  <p className="text-[9px] text-cyan-300/70 leading-none mt-0.5 truncate">
                    {agentMode === 'talk' ? 'Voice Portfolio Agent' : 'Personal Portfolio Assistant'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Chat / Talk Mode Toggle */}
                <div
                  className="flex items-center p-0.5 rounded-full border border-[#00e5ff]/25 bg-[#000d1a]/80"
                  role="tablist"
                  aria-label="KrisNova Interaction Mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={agentMode === 'chat'}
                    onClick={() => handleModeSwitch('chat')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                      agentMode === 'chat'
                        ? 'bg-gradient-to-r from-[#00e5ff] to-[#06b6d4] text-[#000d1a] shadow-[0_0_12px_rgba(0,229,255,0.4)]'
                        : 'text-cyan-200/70 hover:text-cyan-100'
                    }`}
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Chat</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={agentMode === 'talk'}
                    onClick={() => handleModeSwitch('talk')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                      agentMode === 'talk'
                        ? 'bg-gradient-to-r from-[#00e5ff] to-[#06b6d4] text-[#000d1a] shadow-[0_0_12px_rgba(0,229,255,0.4)]'
                        : 'text-cyan-200/70 hover:text-cyan-100'
                    }`}
                  >
                    <AudioLines className="w-3 h-3" />
                    <span>Talk</span>
                  </button>
                </div>

                <button
                  onClick={() => {
                    cancelAllVoiceActivity();
                    setIsOpen(false);
                  }}
                  className="p-1 rounded-lg text-cyan-300/70 hover:text-cyan-200 hover:bg-cyan-500/10 transition-colors"
                  aria-label="Close KrisNova"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {agentMode === 'chat' ? (
              <>
                {/* CHAT MODE BODY */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-[#00e5ff]/20 scrollbar-track-transparent">
                  {messages.length === 0 && (
                    <div className="flex flex-col items-center text-center mt-4 sm:mt-6 px-2 gap-3">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden ring-2 ring-cyan-500/50 shadow-[0_0_20px_rgba(0,229,255,0.4)] bg-[#040d1a]">
                        <img src="/krisnova-avatar.jpg" alt="KrisNova" className="w-full h-full object-cover scale-[1.21]" />
                      </div>
                      <div className="bg-[#001f3f] border border-[#00e5ff]/20 rounded-2xl px-4 py-3 text-xs sm:text-sm text-[#e0f7fa] leading-relaxed shadow-lg">
                        <p className="font-semibold text-[#00e5ff] mb-1">
                          👋 Hi there! I&apos;m <span className="font-bold">KrisNova</span> — Krishna Tiwari&apos;s Personal Assistant.
                        </p>
                        <p className="text-[#80deea]">
                          Feel free to ask me anything about his{' '}
                          <span className="text-[#e0f7fa] font-medium">portfolio</span>,{' '}
                          <span className="text-[#e0f7fa] font-medium">tech stack</span>,{' '}
                          <span className="text-[#e0f7fa] font-medium">projects</span>, or{' '}
                          <span className="text-[#e0f7fa] font-medium">experience</span>. Switch to{' '}
                          <button
                            type="button"
                            onClick={() => handleModeSwitch('talk')}
                            className="text-[#00e5ff] underline underline-offset-2 font-semibold hover:text-white transition-colors"
                          >
                            Talk mode
                          </button>{' '}
                          to have a live voice conversation! 🚀
                        </p>
                      </div>
                    </div>
                  )}

                  {messages.map((message) => (
                    <div
                      key={message.id}
                      className={`flex gap-2.5 sm:gap-3 ${
                        message.role === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {message.role === 'assistant' && (
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden ring-1 ring-cyan-400/40 shrink-0 bg-[#040d1a]">
                          <img src="/krisnova-avatar.jpg" alt="KrisNova" className="w-full h-full object-cover scale-[1.21]" />
                        </div>
                      )}
                      <div
                        className={`max-w-[88%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm break-words overflow-wrap-anywhere ${
                          message.role === 'user'
                            ? 'bg-[#00e5ff] text-[#000d1a] rounded-tr-sm font-medium shadow-md'
                            : 'bg-[#001f3f] text-[#e0f7fa] border border-[#00e5ff]/20 rounded-tl-sm shadow-md'
                        }`}
                        style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}
                      >
                        {message.role === 'assistant' ? (
                          <div>
                            {message.content ? (
                              <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                  p: ({ children }) => (
                                    <p className="mb-2 last:mb-0 leading-relaxed text-[#e0f7fa]">{children}</p>
                                  ),
                                  strong: ({ children }) => (
                                    <strong className="font-semibold text-[#00e5ff]">{children}</strong>
                                  ),
                                  em: ({ children }) => (
                                    <em className="text-[#80deea] not-italic font-medium">{children}</em>
                                  ),
                                  ul: ({ children }) => <ul className="my-2 space-y-1.5 list-none pl-0">{children}</ul>,
                                  ol: ({ children }) => (
                                    <ol className="my-2 space-y-1.5 list-decimal pl-4 text-[#e0f7fa]">{children}</ol>
                                  ),
                                  li: ({ children }) => (
                                    <li className="flex gap-2 items-start text-[#e0f7fa]">
                                      <span className="text-[#00e5ff] mt-0.5 shrink-0 text-xs">▸</span>
                                      <div className="flex-1 leading-snug">{children}</div>
                                    </li>
                                  ),
                                  code: ({ children }) => (
                                    <code className="bg-[#00e5ff]/10 text-[#00e5ff] px-1.5 py-0.5 rounded text-xs font-mono border border-[#00e5ff]/20">
                                      {children}
                                    </code>
                                  ),
                                  h1: ({ children }) => (
                                    <h1 className="font-bold text-base text-[#00e5ff] mb-2 pb-1 border-b border-[#00e5ff]/25">
                                      {children}
                                    </h1>
                                  ),
                                  h2: ({ children }) => (
                                    <h2 className="font-semibold text-sm text-[#00e5ff] mb-1.5">{children}</h2>
                                  ),
                                  h3: ({ children }) => (
                                    <h3 className="font-medium text-xs text-[#80deea] mb-1">{children}</h3>
                                  ),
                                  blockquote: ({ children }) => (
                                    <blockquote className="border-l-2 border-[#00e5ff] pl-3 py-1 my-2 bg-[#00e5ff]/5 rounded-r-lg text-xs italic text-[#b2ebf2]">
                                      {children}
                                    </blockquote>
                                  ),
                                  table: ({ children }) => (
                                    <div className="w-full my-2.5 overflow-x-auto rounded-xl border border-[#00e5ff]/25 bg-[#001020]/90 shadow-md">
                                      <table className="w-full text-xs text-left border-collapse">{children}</table>
                                    </div>
                                  ),
                                  thead: ({ children }) => (
                                    <thead className="bg-[#002244] text-[#00e5ff] font-bold border-b border-[#00e5ff]/30 text-[11px] uppercase tracking-wider">
                                      {children}
                                    </thead>
                                  ),
                                  tbody: ({ children }) => (
                                    <tbody className="divide-y divide-[#00e5ff]/10">{children}</tbody>
                                  ),
                                  tr: ({ children }) => (
                                    <tr className="hover:bg-[#00e5ff]/5 transition-colors">{children}</tr>
                                  ),
                                  th: ({ children }) => (
                                    <th className="px-3 py-2 font-semibold text-[#00e5ff] whitespace-nowrap">
                                      {children}
                                    </th>
                                  ),
                                  td: ({ children }) => (
                                    <td className="px-3 py-2 text-[#e0f7fa] align-top text-xs leading-relaxed">
                                      {children}
                                    </td>
                                  ),
                                  a: ({ href, children }) => (
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[#00e5ff] underline underline-offset-2 decoration-[#00e5ff]/40 hover:decoration-[#00e5ff] hover:text-white font-medium transition-colors break-all"
                                    >
                                      <span>{children}</span>
                                      <span className="text-[10px] opacity-70">↗</span>
                                    </a>
                                  ),
                                }}
                              >
                                {message.content}
                              </ReactMarkdown>
                            ) : null}
                            {streamingMessageId === message.id && (
                              <span className="inline-block w-1.5 h-3.5 bg-[#00e5ff] shadow-[0_0_8px_#00e5ff] rounded-xs ml-1 animate-pulse align-middle" />
                            )}
                            {streamingMessageId !== message.id && message.content && (
                              <div className="mt-2 pt-1.5 border-t border-[#00e5ff]/10 flex items-center justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (speakingMessageId === message.id) {
                                      stopAudioPlayback();
                                    } else {
                                      void speakText(message.content, message.id, { autoListenAfter: false });
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 text-[10px] text-cyan-300/70 hover:text-[#00e5ff] transition-colors"
                                  aria-label={
                                    speakingMessageId === message.id ? 'Stop reading aloud' : 'Read message aloud'
                                  }
                                >
                                  {speakingMessageId === message.id ? (
                                    <>
                                      <VolumeX className="w-3 h-3" />
                                      <span>Stop</span>
                                    </>
                                  ) : (
                                    <>
                                      <Volume2 className="w-3 h-3" />
                                      <span>Listen</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          message.content
                        )}
                      </div>
                      {message.role === 'user' && (
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#00e5ff] flex items-center justify-center shrink-0">
                          <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#000d1a]" />
                        </div>
                      )}
                    </div>
                  ))}

                  {isLoading && (
                    <div className="flex gap-2.5 sm:gap-3 justify-start">
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#00e5ff]/10 flex items-center justify-center shrink-0">
                        <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#00e5ff]" />
                      </div>
                      <div className="bg-[#001f3f] border border-[#00e5ff]/20 rounded-2xl rounded-tl-sm px-4 py-2.5 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 text-[#00e5ff] animate-spin" />
                        <span className="text-xs text-[#80deea]/80">KrisNova is thinking...</span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* CHAT MODE INPUT */}
                <div
                  className="p-3 border-t shrink-0"
                  style={{ background: '#000d1a', borderColor: 'rgba(0,229,255,0.2)' }}
                >
                  {voiceError && (
                    <p className="text-[11px] text-rose-400 mb-1.5 px-2 truncate">{voiceError}</p>
                  )}
                  <form onSubmit={handleSubmit} className="flex items-center gap-2 relative">
                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={isDictatingInChat ? 'Listening... tap mic to stop' : 'Ask KrisNova anything...'}
                      className="w-full text-[#e0f7fa] rounded-full px-4 py-2.5 pr-20 focus:outline-none transition-colors text-xs sm:text-sm"
                      style={{
                        background: 'rgba(0,229,255,0.05)',
                        border: '1px solid rgba(0,229,255,0.25)',
                        color: '#e0f7fa',
                      }}
                      onFocus={(e) => (e.currentTarget.style.border = '1px solid rgba(0,229,255,0.5)')}
                      onBlur={(e) => (e.currentTarget.style.border = '1px solid rgba(0,229,255,0.25)')}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (isDictatingInChat) {
                          stopRecordingAndSend();
                        } else {
                          void startListening('chat');
                        }
                      }}
                      disabled={isLoading || !!streamingMessageId}
                      className={`absolute right-11 p-2 rounded-full transition-all disabled:opacity-40 ${
                        isDictatingInChat
                          ? 'bg-rose-500 text-white animate-pulse'
                          : 'text-cyan-300/80 hover:text-[#00e5ff] hover:bg-[#00e5ff]/10'
                      }`}
                      aria-label={isDictatingInChat ? 'Stop voice dictation' : 'Dictate message'}
                      title={isDictatingInChat ? 'Stop dictation' : 'Voice input'}
                    >
                      {isDictatingInChat ? (
                        <Square className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      )}
                    </button>
                    <button
                      type="submit"
                      disabled={isLoading || !!streamingMessageId || !input?.trim()}
                      className="absolute right-1.5 p-2 rounded-full text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95"
                      style={{ background: 'linear-gradient(135deg, #00e5ff, #06b6d4)' }}
                      aria-label="Send message"
                    >
                      <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                  </form>
                </div>
              </>
            ) : (
              /* TALK (ALEXA-STYLE VOICE AGENT) MODE */
              <div className="flex-1 flex flex-col overflow-hidden relative">
                {/* Centered Alexa-Style Voice Orb Stage */}
                <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 py-4 relative overflow-hidden">
                  {/* Ambient State Glow Backdrop */}
                  <motion.div
                    animate={{
                      opacity: voiceState === 'idle' ? 0.38 : 0.85,
                      scale:
                        voiceState === 'listening'
                          ? 1 + micLevel * 0.25
                          : voiceState === 'speaking'
                            ? [1, 1.14, 1.03, 1.18, 1]
                            : 1,
                    }}
                    transition={
                      voiceState === 'listening'
                        ? { duration: 0.08 }
                        : { duration: 2.2, repeat: Infinity, ease: 'easeInOut' }
                    }
                    className="absolute rounded-full pointer-events-none blur-2xl"
                    style={{
                      width: 280,
                      height: 280,
                      background:
                        voiceState === 'listening'
                          ? 'radial-gradient(circle, rgba(16,185,129,0.32) 0%, rgba(0,229,255,0.14) 48%, transparent 74%)'
                          : voiceState === 'speaking'
                            ? 'radial-gradient(circle, rgba(0,229,255,0.38) 0%, rgba(56,189,248,0.16) 48%, transparent 74%)'
                            : 'radial-gradient(circle, rgba(0,229,255,0.22) 0%, rgba(6,182,212,0.08) 52%, transparent 75%)',
                    }}
                  />

                  {/* Main Circular Light-Ring, Radial Equalizer & Avatar Assembly */}
                  <div
                    className="relative flex items-center justify-center shrink-0"
                    style={{ width: 224, height: 224 }}
                  >
                    {/* Concentric Sonic Ripples (Listening / Speaking) */}
                    {(voiceState === 'listening' || voiceState === 'speaking') && (
                      <>
                        <motion.span
                          initial={{ scale: 0.72, opacity: 0.6 }}
                          animate={{ scale: 1.16, opacity: 0 }}
                          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                          className={`absolute inset-2 rounded-full border pointer-events-none ${
                            voiceState === 'listening' ? 'border-emerald-400/55' : 'border-[#00e5ff]/60'
                          }`}
                        />
                        <motion.span
                          initial={{ scale: 0.72, opacity: 0.55 }}
                          animate={{ scale: 1.16, opacity: 0 }}
                          transition={{ duration: 1.8, delay: 0.9, repeat: Infinity, ease: 'easeOut' }}
                          className={`absolute inset-2 rounded-full border pointer-events-none ${
                            voiceState === 'listening' ? 'border-cyan-400/45' : 'border-sky-300/45'
                          }`}
                        />
                      </>
                    )}

                    {/* 24-Bar Circular Audio Visualizer Dial */}
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                      {Array.from({ length: 24 }).map((_, idx) => {
                        const angle = idx * 15;
                        const waveHeight =
                          voiceState === 'listening'
                            ? 6 + Math.round(micLevel * (12 + ((idx % 3) * 4)))
                            : voiceState === 'speaking'
                              ? 14
                              : voiceState === 'thinking' || voiceState === 'transcribing'
                                ? 10
                                : 5;
                        return (
                          <div
                            key={idx}
                            className="absolute inset-0 flex items-start justify-center"
                            style={{ transform: `rotate(${angle}deg)` }}
                          >
                            <motion.span
                              animate={
                                voiceState === 'speaking'
                                  ? { height: [5, 16, 7, 14, 5], opacity: [0.45, 0.95, 0.55, 0.9, 0.45] }
                                  : voiceState === 'thinking' || voiceState === 'transcribing'
                                    ? { height: [5, 11, 5], opacity: [0.25, 0.85, 0.25] }
                                    : { height: waveHeight, opacity: voiceState === 'listening' ? 0.9 : 0.4 }
                              }
                              transition={
                                voiceState === 'listening'
                                  ? { duration: 0.08 }
                                  : {
                                      duration: voiceState === 'speaking' ? 0.9 : 1.2,
                                      repeat: Infinity,
                                      delay: (idx % 6) * 0.1,
                                      ease: 'easeInOut',
                                    }
                              }
                              className={`w-[2.5px] rounded-full ${
                                voiceState === 'listening'
                                  ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]'
                                  : 'bg-[#00e5ff] shadow-[0_0_6px_rgba(0,229,255,0.75)]'
                              }`}
                              style={{ marginTop: 10 }}
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* Mic-Reactive Outer Halo */}
                    <motion.div
                      animate={{
                        scale:
                          voiceState === 'listening'
                            ? 0.9 + micLevel * 0.26
                            : voiceState === 'speaking'
                              ? [0.94, 1.06, 0.97, 1.08, 0.94]
                              : voiceState === 'thinking' || voiceState === 'transcribing'
                                ? [0.94, 1.02, 0.94]
                                : [0.96, 1.01, 0.96],
                      }}
                      transition={
                        voiceState === 'listening'
                          ? { duration: 0.06 }
                          : { duration: 2, repeat: Infinity, ease: 'easeInOut' }
                      }
                      className="absolute rounded-full pointer-events-none"
                      style={{
                        inset: 24,
                        background:
                          voiceState === 'listening'
                            ? 'radial-gradient(circle, rgba(16,185,129,0.25) 55%, rgba(0,229,255,0.45) 78%, transparent 100%)'
                            : 'radial-gradient(circle, rgba(0,229,255,0.2) 55%, rgba(0,229,255,0.45) 78%, transparent 100%)',
                      }}
                    />

                    {/* Alexa-Style Sweeping Conic Light Ring */}
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        duration:
                          voiceState === 'thinking' || voiceState === 'transcribing'
                            ? 1.0
                            : voiceState === 'speaking'
                              ? 2.0
                              : voiceState === 'listening'
                                ? 2.4
                                : 8,
                        repeat: Infinity,
                        ease: 'linear',
                      }}
                      className="absolute rounded-full pointer-events-none"
                      style={{
                        inset: 30,
                        background:
                          voiceState === 'listening'
                            ? 'conic-gradient(from 0deg, #10b981, #00e5ff, #34d399, rgba(0,229,255,0.12), #10b981)'
                            : voiceState === 'speaking'
                              ? 'conic-gradient(from 0deg, #00e5ff, #38bdf8, #00ffe7, rgba(0,229,255,0.15), #00e5ff)'
                              : voiceState === 'thinking' || voiceState === 'transcribing'
                                ? 'conic-gradient(from 0deg, #00e5ff 0deg, #06b6d4 120deg, transparent 210deg, transparent 360deg)'
                                : 'conic-gradient(from 0deg, rgba(0,229,255,0.6), rgba(6,182,212,0.12), rgba(0,229,255,0.6))',
                        WebkitMask:
                          'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
                        mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
                      }}
                    />

                    {/* Core Round Circular Agent Face (cropped cleanly to hide JPEG checkerboard) */}
                    <motion.button
                      type="button"
                      onClick={handlePrimaryVoiceAction}
                      disabled={voiceState === 'thinking' || voiceState === 'transcribing'}
                      animate={{
                        scale:
                          voiceState === 'listening'
                            ? 1 + micLevel * 0.06
                            : voiceState === 'speaking'
                              ? [1, 1.035, 1, 1.045, 1]
                              : 1,
                      }}
                      transition={
                        voiceState === 'listening'
                          ? { duration: 0.06 }
                          : { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                      }
                      style={{ width: 148, height: 148 }}
                      className={`relative shrink-0 rounded-full overflow-hidden ring-2 bg-[#040d1a] transition-shadow active:scale-95 disabled:cursor-wait ${
                        voiceState === 'listening'
                          ? 'ring-emerald-400 shadow-[0_0_38px_rgba(16,185,129,0.65),0_0_70px_rgba(0,229,255,0.25)]'
                          : voiceState === 'speaking'
                            ? 'ring-[#00e5ff] shadow-[0_0_42px_rgba(0,229,255,0.7),0_0_80px_rgba(6,182,212,0.3)]'
                            : voiceState === 'thinking' || voiceState === 'transcribing'
                              ? 'ring-cyan-300 shadow-[0_0_30px_rgba(0,229,255,0.5)]'
                              : 'ring-cyan-400/70 shadow-[0_0_28px_rgba(0,229,255,0.35)] hover:ring-[#00e5ff] hover:shadow-[0_0_38px_rgba(0,229,255,0.55)]'
                      }`}
                      aria-label={voiceStatusLabel[voiceState]}
                    >
                      <img
                        src="/krisnova-avatar.jpg"
                        alt="KrisNova Voice Agent"
                        className="w-full h-full object-cover scale-[1.21]"
                      />
                      <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-cyan-300/25 pointer-events-none" />
                    </motion.button>
                  </div>

                  {/* Minimalist Alexa-Style Status Pill & Helper Prompt */}
                  <div className="flex flex-col items-center gap-1.5 z-10">
                    <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#00152a]/90 border border-[#00e5ff]/30 text-xs font-medium text-cyan-100 shadow-[0_0_20px_rgba(0,229,255,0.14)]">
                      {voiceState === 'listening' && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      )}
                      {(voiceState === 'transcribing' || voiceState === 'thinking') && (
                        <Loader2 className="w-3.5 h-3.5 text-[#00e5ff] animate-spin" />
                      )}
                      {voiceState === 'speaking' && (
                        <span className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                          {[0, 1, 2, 3].map((bar) => (
                            <motion.span
                              key={bar}
                              animate={{ height: ['25%', '100%', '40%', '85%', '25%'] }}
                              transition={{
                                duration: 0.7,
                                repeat: Infinity,
                                delay: bar * 0.14,
                                ease: 'easeInOut',
                              }}
                              className="w-0.5 rounded-full bg-[#00e5ff]"
                            />
                          ))}
                        </span>
                      )}
                      {voiceState === 'idle' && <Sparkles className="w-3.5 h-3.5 text-[#00e5ff]" />}
                      <span>{voiceStatusLabel[voiceState]}</span>
                    </div>

                    {voiceState === 'idle' && !voiceError && !ttsNotice && (
                      <p className="text-[11px] text-cyan-300/65 text-center">
                        Ask anything about Krishna Tiwari&apos;s skills, projects, or experience
                      </p>
                    )}

                    {voiceError && (
                      <p className="text-[11px] text-rose-400 text-center max-w-xs">{voiceError}</p>
                    )}
                    {ttsNotice && !voiceError && (
                      <p className="text-[10px] text-amber-300/80 text-center max-w-xs">{ttsNotice}</p>
                    )}
                  </div>
                </div>

                {/* Bottom Voice Controls */}
                <div
                  className="px-4 py-3 border-t shrink-0 space-y-2.5"
                  style={{ background: '#000d1a', borderColor: 'rgba(0,229,255,0.2)' }}
                >
                  {/* Settings row: Voice persona + Hands-free + Auto-send */}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <label className="flex items-center gap-1.5 text-cyan-200/80">
                      <span className="text-cyan-300/60">Voice:</span>
                      <select
                        value={selectedVoice}
                        onChange={(e) => setSelectedVoice(e.target.value as OrpheusVoiceId)}
                        className="bg-[#001f3f] border border-[#00e5ff]/30 text-[#e0f7fa] rounded-lg px-2 py-1 text-[11px] focus:outline-none focus:border-[#00e5ff]"
                        aria-label="Select KrisNova voice"
                      >
                        {ORPHEUS_VOICES.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label} ({v.gender})
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAutoVad((v) => !v)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-medium transition-colors ${
                          autoVad
                            ? 'bg-[#00e5ff]/15 border-[#00e5ff]/40 text-[#00e5ff]'
                            : 'bg-transparent border-cyan-500/20 text-cyan-300/60'
                        }`}
                        title="Automatically send when you pause speaking"
                      >
                        Auto-send {autoVad ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHandsFree((v) => !v)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-medium transition-colors ${
                          handsFree
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                            : 'bg-transparent border-cyan-500/20 text-cyan-300/60'
                        }`}
                        title="Automatically listen again after KrisNova finishes speaking"
                      >
                        Hands-free {handsFree ? 'On' : 'Off'}
                      </button>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        cancelAllVoiceActivity();
                      }}
                      disabled={voiceState === 'idle'}
                      className="p-2.5 rounded-full border border-cyan-500/25 text-cyan-300/80 hover:text-white hover:bg-cyan-500/10 disabled:opacity-35 disabled:cursor-not-allowed transition-all"
                      aria-label="Stop voice session"
                      title="Stop"
                    >
                      <MicOff className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handlePrimaryVoiceAction}
                      disabled={voiceState === 'thinking' || voiceState === 'transcribing'}
                      className={`w-14 h-14 rounded-full flex items-center justify-center transition-all active:scale-95 disabled:opacity-50 disabled:cursor-wait ${
                        voiceState === 'listening'
                          ? 'bg-emerald-500 text-[#001a12] shadow-[0_0_24px_rgba(16,185,129,0.65)]'
                          : voiceState === 'speaking'
                            ? 'bg-amber-400 text-[#000d1a] shadow-[0_0_24px_rgba(251,191,36,0.55)]'
                            : 'text-[#000d1a] shadow-[0_0_24px_rgba(0,229,255,0.55)]'
                      }`}
                      style={
                        voiceState === 'idle' || voiceState === 'thinking' || voiceState === 'transcribing'
                          ? { background: 'linear-gradient(135deg, #00e5ff, #06b6d4)' }
                          : undefined
                      }
                      aria-label={voiceStatusLabel[voiceState]}
                    >
                      {voiceState === 'listening' ? (
                        <Send className="w-5 h-5" />
                      ) : voiceState === 'speaking' ? (
                        <Square className="w-5 h-5" />
                      ) : voiceState === 'thinking' || voiceState === 'transcribing' ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Mic className="w-6 h-6" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (voiceState === 'speaking' || speakingMessageId) {
                          stopAudioPlayback();
                          setVoiceState('idle');
                        } else {
                          const lastAssistant = [...messages]
                            .reverse()
                            .find((m) => m.role === 'assistant' && m.content.trim());
                          if (lastAssistant) {
                            void speakText(lastAssistant.content, lastAssistant.id, {
                              autoListenAfter: false,
                            });
                          }
                        }
                      }}
                      disabled={
                        voiceState === 'listening' ||
                        voiceState === 'thinking' ||
                        voiceState === 'transcribing' ||
                        (!speakingMessageId && !messages.some((m) => m.role === 'assistant' && m.content.trim()))
                      }
                      className="p-2.5 rounded-full border border-cyan-500/25 text-cyan-300/80 hover:text-white hover:bg-cyan-500/10 disabled:opacity-35 disabled:cursor-not-allowed transition-all"
                      aria-label={speakingMessageId ? 'Mute / stop speaking' : 'Replay last response'}
                      title={speakingMessageId ? 'Stop speaking' : 'Replay last response'}
                    >
                      {speakingMessageId ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Greetings - Desktop ONLY (hidden on mobile so it never covers the user's face) */}
      {!isOpen && (
        <div className="hidden md:flex absolute bottom-20 right-0 flex-col items-end gap-2 pointer-events-none z-40">
          <AnimatePresence>
            {visibleGreetings.includes(0) && (
              <motion.div
                key="msg-0"
                initial={{ opacity: 0, x: 20, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-[#001f3f] border border-[#00e5ff]/30 text-[#e0f7fa] px-4 py-2 rounded-2xl rounded-br-sm text-sm shadow-[0_0_15px_rgba(0,229,255,0.2)] font-medium whitespace-nowrap"
              >
                Hello! Chat or talk with me 🤔
              </motion.div>
            )}
            {visibleGreetings.includes(1) && (
              <motion.div
                key="msg-1"
                initial={{ opacity: 0, x: 20, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-[#001f3f] border border-[#00e5ff]/30 text-[#e0f7fa] px-4 py-2 rounded-2xl rounded-br-sm text-sm shadow-[0_0_15px_rgba(0,229,255,0.2)] font-medium whitespace-nowrap"
              >
                Want to know about his projects? 🚀
              </motion.div>
            )}
            {visibleGreetings.includes(2) && (
              <motion.div
                key="msg-2"
                initial={{ opacity: 0, x: 20, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-[#001f3f] border border-[#00e5ff]/30 text-[#e0f7fa] px-4 py-2 rounded-2xl rounded-br-sm text-sm shadow-[0_0_15px_rgba(0,229,255,0.2)] font-medium whitespace-nowrap"
              >
                Come here! 👇
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <button
        onClick={() => {
          if (isOpen) {
            cancelAllVoiceActivity();
            setIsOpen(false);
          } else {
            setIsOpen(true);
          }
        }}
        className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center hover:scale-110 active:scale-95 transition-all duration-300 relative group overflow-hidden"
        style={{ boxShadow: '0 0 25px rgba(0,229,255,0.4), 0 0 50px rgba(6,182,212,0.2)' }}
        aria-label="Toggle KrisNova Chat"
      >
        {isOpen ? (
          <div
            className="w-full h-full flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg,#00e5ff,#06b6d4)' }}
          >
            <X className="w-5 h-5 sm:w-6 sm:h-6 text-[#000d1a]" />
          </div>
        ) : (
          <img src="/krisnova-avatar.jpg" alt="KrisNova" className="w-full h-full object-cover scale-[1.21]" />
        )}
        {!isOpen && (
          <span
            className="absolute inset-0 rounded-full animate-ping opacity-25"
            style={{ background: 'linear-gradient(135deg, #00e5ff, #06b6d4)' }}
          ></span>
        )}
      </button>
    </div>
  );
}
