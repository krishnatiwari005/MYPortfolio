'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { Resume } from '@/types';
import {
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  Download,
  Printer,
  Maximize2,
  Loader2,
  FileX,
  Bot,
  Sparkles,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

import { extractResumeLinesFromPdf, type ResumeLine } from '@/lib/resume-parser';
import { useResumeSpeech } from '@/hooks/useResumeSpeech';
import type { ResumeWalkthroughPlan } from '@/app/api/resume-agent/route';
import ResumeHandPointer from './ResumeHandPointer';
import ResumeAgentPanel, { type AgentPhase } from './ResumeAgentPanel';

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

export default function ResumeViewer() {
  const searchParams = useSearchParams();
  const shouldAutoStart = searchParams.get('agent') === '1';

  const [resume, setResume] = useState<Resume | null>(null);
  const [candidateName, setCandidateName] = useState('Krishna Tiwari');
  const [loading, setLoading] = useState(true);
  const [numPages, setNumPages] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1.0);
  const [basePageWidth, setBasePageWidth] = useState(820);
  const [renderDpr, setRenderDpr] = useState(3);
  const [, setIsFullscreen] = useState(false);

  // Parsed PDF lines & AI walkthrough state
  const [resumeLines, setResumeLines] = useState<ResumeLine[]>([]);
  const [agentOpen, setAgentOpen] = useState(shouldAutoStart);
  const [phase, setPhase] = useState<AgentPhase>('idle');
  const [plan, setPlan] = useState<ResumeWalkthroughPlan | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(-1);
  const [activeLineIndex, setActiveLineIndex] = useState<number | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showTopPrompt, setShowTopPrompt] = useState(!shouldAutoStart);

  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const sessionIdRef = useRef(0);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const agentOpenRef = useRef(shouldAutoStart);
  const autoStartTriggeredRef = useRef(false);
  const resumePointRef = useRef<{ kind: 'summary_intro' | 'step' | 'summary_closing'; stepIndex: number }>({
    kind: 'summary_intro',
    stepIndex: 0,
  });

  const {
    voice,
    setVoice,
    isSpeaking,
    ttsNotice,
    speak: speakText,
    stop: stopSpeech,
  } = useResumeSpeech();

  useEffect(() => {
    agentOpenRef.current = agentOpen;
  }, [agentOpen]);

  // Keep page width responsive to available viewport beside sidebar and render at high DPI
  useEffect(() => {
    const updateWidth = () => {
      if (typeof window === 'undefined') return;
      const dpr = window.devicePixelRatio || 1;
      setRenderDpr(Math.min(3.5, Math.max(2.5, dpr * 1.5)));

      if (window.innerWidth < 768) {
        setBasePageWidth(Math.max(300, window.innerWidth - 24));
      } else {
        const sidebarWidth = agentOpen ? (window.innerWidth >= 1024 ? 360 : 340) : 0;
        const maxAvailable = window.innerWidth - sidebarWidth - 48;
        setBasePageWidth(Math.max(560, Math.min(920, maxAvailable)));
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [agentOpen]);

  useEffect(() => {
    const fetchResumeData = async () => {
      try {
        const [{ data: resumeData }, { data: heroData }] = await Promise.all([
          supabase.from('resume').select('*').eq('id', true).maybeSingle(),
          supabase.from('hero').select('name').eq('id', true).maybeSingle(),
        ]);
        if (resumeData) setResume(resumeData as Resume);
        const heroRecord = heroData as { name?: string | null } | null;
        if (heroRecord?.name && heroRecord.name.trim()) {
          setCandidateName(heroRecord.name.trim());
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchResumeData();
  }, []);

  const registerLineRef = useCallback((lineIndex: number, el: HTMLDivElement | null) => {
    if (el) {
      lineRefs.current.set(lineIndex, el);
    } else {
      lineRefs.current.delete(lineIndex);
    }
  }, []);

  const scrollToLine = useCallback((lineIndex: number) => {
    const el = lineRefs.current.get(lineIndex);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const linesByPage = useMemo(() => {
    const map = new Map<number, ResumeLine[]>();
    for (const line of resumeLines) {
      const list = map.get(line.pageNumber) ?? [];
      list.push(line);
      map.set(line.pageNumber, list);
    }
    return map;
  }, [resumeLines]);

  const stopSession = useCallback(() => {
    sessionIdRef.current += 1;
    if (analysisAbortRef.current) {
      analysisAbortRef.current.abort();
      analysisAbortRef.current = null;
    }
    stopSpeech();
  }, [stopSpeech]);

  const stopSessionRef = useRef(stopSession);
  useEffect(() => {
    stopSessionRef.current = stopSession;
  }, [stopSession]);

  useEffect(() => {
    const handleUnload = () => {
      stopSessionRef.current();
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      stopSessionRef.current();
    };
  }, []);

  const closeAgent = useCallback(() => {
    agentOpenRef.current = false;
    stopSession();
    setAgentOpen(false);
    setPhase('idle');
    setActiveLineIndex(null);
    setCurrentStepIndex(-1);
    setAutoplayBlocked(false);
    if (typeof window !== 'undefined' && window.location.search.includes('agent=1')) {
      window.history.replaceState(null, '', '/resume');
    }
  }, [stopSession]);

  const runWalkthroughSequence = useCallback(
    async (
      activePlan: ResumeWalkthroughPlan,
      startFrom: { kind: 'summary_intro' | 'step' | 'summary_closing'; stepIndex: number },
      skipIntro = false
    ) => {
      const mySession = ++sessionIdRef.current;
      setAutoplayBlocked(false);
      setErrorMessage(null);

      // 1. Quick Summary intro at the top
      if (startFrom.kind === 'summary_intro' && !skipIntro) {
        resumePointRef.current = { kind: 'summary_intro', stepIndex: 0 };
        setPhase('summary_intro');
        setCurrentStepIndex(-1);
        setActiveLineIndex(0);
        scrollToLine(0);

        const introSpeech = `Here is a quick summary of ${candidateName}'s resume. ${activePlan.quickSummary} Now let's walk through the resume from top to bottom.`;
        const outcome = await speakText(introSpeech);
        if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;
        if (outcome === 'blocked') {
          setAutoplayBlocked(true);
          setPhase('paused');
          return;
        }
        if (outcome === 'aborted') return;
      }

      // 2. Top-to-bottom line-by-line walkthrough
      const startIndex = startFrom.kind === 'step' ? Math.max(0, startFrom.stepIndex) : 0;
      if (startFrom.kind !== 'summary_closing') {
        for (let idx = startIndex; idx < activePlan.steps.length; idx++) {
          if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;

          const step = activePlan.steps[idx];
          resumePointRef.current = { kind: 'step', stepIndex: idx };
          setPhase('walking');
          setCurrentStepIndex(idx);
          setActiveLineIndex(step.startLine);
          scrollToLine(step.startLine);

          let lastSubLine = step.startLine;
          const totalInStep = Math.max(1, step.endLine - step.startLine + 1);

          const outcome = await speakText(step.spokenText, {
            onProgress: (ratio) => {
              if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;
              const offset = Math.min(totalInStep - 1, Math.floor(ratio * totalInStep));
              const nextLine = Math.min(step.endLine, step.startLine + offset);
              if (nextLine !== lastSubLine) {
                lastSubLine = nextLine;
                setActiveLineIndex(nextLine);
                scrollToLine(nextLine);
              }
            },
          });

          if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;
          if (outcome === 'blocked') {
            setAutoplayBlocked(true);
            setPhase('paused');
            return;
          }
          if (outcome === 'aborted') return;
        }
      }

      // 3. Final wrap-up summary
      if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;
      resumePointRef.current = {
        kind: 'summary_closing',
        stepIndex: Math.max(0, activePlan.steps.length - 1),
      };
      setPhase('summary_closing');
      const lastLineIdx = resumeLines.length > 0 ? resumeLines[resumeLines.length - 1].lineIndex : null;
      if (lastLineIdx !== null) {
        setActiveLineIndex(lastLineIdx);
        scrollToLine(lastLineIdx);
      }

      const closingOutcome = await speakText(activePlan.closingSummary);
      if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;
      if (closingOutcome === 'blocked') {
        setAutoplayBlocked(true);
        setPhase('paused');
        return;
      }
      if (closingOutcome === 'completed') {
        setPhase('completed');
      }
    },
    [candidateName, resumeLines, scrollToLine, speakText]
  );

  const fetchAndStartAgent = useCallback(
    async (linesToAnalyze: ResumeLine[]) => {
      stopSession();
      agentOpenRef.current = true;
      setAgentOpen(true);
      setShowTopPrompt(false);
      setErrorMessage(null);
      setAutoplayBlocked(false);

      if (linesToAnalyze.length === 0) {
        setPhase('error');
        setErrorMessage('No selectable text lines were detected in this PDF.');
        return;
      }

      if (plan) {
        await runWalkthroughSequence(plan, { kind: 'summary_intro', stepIndex: 0 });
        return;
      }

      const mySession = sessionIdRef.current;
      const controller = new AbortController();
      analysisAbortRef.current = controller;
      setPhase('analyzing');

      try {
        const res = await fetch('/api/resume-agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            candidateName,
            lines: linesToAnalyze.map((l) => ({
              lineIndex: l.lineIndex,
              pageNumber: l.pageNumber,
              text: l.text,
            })),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Failed to analyze resume');
        }

        if (controller.signal.aborted || sessionIdRef.current !== mySession || !agentOpenRef.current) {
          return;
        }

        const generatedPlan = data as ResumeWalkthroughPlan;
        setPlan(generatedPlan);
        await runWalkthroughSequence(generatedPlan, { kind: 'summary_intro', stepIndex: 0 });
      } catch (err: unknown) {
        if ((err as Error)?.name === 'AbortError' || sessionIdRef.current !== mySession) {
          return;
        }
        setPhase('error');
        setErrorMessage(err instanceof Error ? err.message : 'Unable to start Resume Agent.');
      } finally {
        if (analysisAbortRef.current === controller) {
          analysisAbortRef.current = null;
        }
      }
    },
    [candidateName, plan, runWalkthroughSequence, stopSession]
  );

  const onDocumentLoadSuccess = async (pdf: PDFDocumentProxy) => {
    setNumPages(pdf.numPages);
    try {
      const parsed = await extractResumeLinesFromPdf(pdf);
      setResumeLines(parsed.lines);

      if (shouldAutoStart && !autoStartTriggeredRef.current && parsed.lines.length > 0) {
        autoStartTriggeredRef.current = true;
        void fetchAndStartAgent(parsed.lines);
      }
    } catch (err) {
      console.error('Failed to extract PDF lines:', err);
    }
  };

  const handlePlayPause = () => {
    if (!plan) {
      void fetchAndStartAgent(resumeLines);
      return;
    }

    if (phase === 'walking' || phase === 'summary_intro' || phase === 'summary_closing') {
      stopSession();
      setPhase('paused');
    } else if (phase === 'paused') {
      void runWalkthroughSequence(plan, resumePointRef.current);
    } else {
      void runWalkthroughSequence(plan, { kind: 'summary_intro', stepIndex: 0 });
    }
  };

  const handleJumpToStep = (stepIdx: number) => {
    if (!plan || stepIdx < 0 || stepIdx >= plan.steps.length) return;
    stopSession();
    void runWalkthroughSequence(plan, { kind: 'step', stepIndex: stepIdx }, true);
  };

  const handleJumpToLine = (lineIndex: number) => {
    if (!plan) return;
    const stepIdx = plan.steps.findIndex(
      (s) => lineIndex >= s.startLine && lineIndex <= s.endLine
    );
    if (stepIdx !== -1) {
      handleJumpToStep(stepIdx);
    }
  };

  const handleSpeakSummary = async () => {
    if (!plan) return;
    stopSession();
    const mySession = sessionIdRef.current;
    setAutoplayBlocked(false);
    setPhase('summary_intro');
    setActiveLineIndex(0);
    scrollToLine(0);
    const outcome = await speakText(plan.quickSummary);
    if (sessionIdRef.current !== mySession || !agentOpenRef.current) return;
    if (outcome === 'blocked') {
      setAutoplayBlocked(true);
      setPhase('paused');
    } else if (outcome === 'completed') {
      setPhase('paused');
    }
  };

  const handlePrint = () => {
    if (!resume?.file_url) return;
    const printWindow = window.open(resume.file_url, '_blank');
    printWindow?.focus();
    printWindow?.print();
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true));
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#000d1a] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#00e5ff] animate-spin" />
      </div>
    );
  }

  if (!resume) {
    return (
      <div className="min-h-screen bg-[#000d1a] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="p-4 bg-[#00e5ff]/10 text-[#00e5ff] rounded-2xl border border-[#00e5ff]/25">
          <FileX className="w-12 h-12" />
        </div>
        <h1 className="text-xl font-bold font-display text-[#e0f7fa]">No resume uploaded yet</h1>
        <p className="text-xs text-[#80deea] max-w-xs leading-relaxed">
          Please access the CMS dashboard on the main page to upload your professional CV.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#00e5ff] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Portfolio
        </Link>
      </div>
    );
  }

  const activeStep =
    plan && currentStepIndex >= 0 ? plan.steps[currentStepIndex] ?? null : null;
  const renderedWidth = Math.round(basePageWidth * zoom);

  return (
    <div className="min-h-screen flex flex-col bg-[#000d1a] text-[#e0f7fa]">
      {/* Sticky Toolbar */}
      <header className="sticky top-0 z-50 h-14 bg-[rgba(0,13,26,0.95)] backdrop-blur-md border-b border-[rgba(0,229,255,0.2)] flex items-center justify-between px-3 md:px-6 shadow-[0_4px_24px_rgba(0,229,255,0.1)] gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            onClick={() => stopSession()}
            className="p-2 text-[#80deea] hover:text-[#00e5ff] hover:bg-[#00e5ff]/10 rounded-full transition-colors cursor-pointer shrink-0"
            title="Back to portfolio"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <span
            className="text-xs font-bold text-[#e0f7fa] truncate"
            title={resume.original_filename}
          >
            {resume.original_filename}
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Resume AI Agent Button */}
          <button
            onClick={() => {
              if (agentOpen) {
                closeAgent();
              } else {
                void fetchAndStartAgent(resumeLines);
              }
            }}
            disabled={resumeLines.length === 0 && !agentOpen}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 ${
              agentOpen
                ? 'bg-[#00ff88]/15 border border-[#00ff88]/60 text-[#00ff88] shadow-[0_0_15px_rgba(0,255,136,0.25)]'
                : 'btn-cyber'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {agentOpen ? 'Agent Active' : 'AI Voice Walkthrough'}
            </span>
            <span className="sm:hidden">{agentOpen ? 'Agent On' : 'AI Agent'}</span>
          </button>

          {/* Zoom controls */}
          <div className="hidden lg:flex items-center gap-1 border-l border-r border-[#00e5ff]/20 px-2">
            <button
              onClick={() => setZoom((prev) => Math.max(prev - 0.1, 0.6))}
              className="p-1.5 text-[#80deea] hover:text-[#00e5ff] hover:bg-[#00e5ff]/10 rounded cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-[10px] font-bold text-[#80deea] min-w-[36px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((prev) => Math.min(prev + 0.1, 1.6))}
              className="p-1.5 text-[#80deea] hover:text-[#00e5ff] hover:bg-[#00e5ff]/10 rounded cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={toggleFullscreen}
            className="hidden sm:inline-flex p-2 text-[#80deea] hover:text-[#00e5ff] hover:bg-[#00e5ff]/10 rounded-full cursor-pointer"
            title="Fullscreen toggle"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            onClick={handlePrint}
            className="hidden sm:inline-flex p-2 text-[#80deea] hover:text-[#00e5ff] hover:bg-[#00e5ff]/10 rounded-full cursor-pointer"
            title="Print Document"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            onClick={() => window.open(resume.file_url, '_blank')}
            className="p-2 text-[#000d1a] bg-[#00e5ff] hover:bg-[#80deea] rounded-full shadow-[0_0_12px_rgba(0,229,255,0.4)] cursor-pointer transition-colors"
            title="Download PDF"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Optional top invitation banner when opened manually without ?agent=1 */}
      {showTopPrompt && !agentOpen && resumeLines.length > 0 && (
        <div className="bg-[#001a33]/95 border-b border-[#00e5ff]/30 px-4 py-2.5 flex flex-wrap items-center justify-center gap-3 text-center">
          <div className="flex items-center gap-2 text-xs text-[#e0f7fa]">
            <Sparkles className="w-4 h-4 text-[#00e5ff] shrink-0" />
            <span>
              Want our AI Agent to scroll live with a hand pointer and explain this resume line-by-line by voice?
            </span>
          </div>
          <button
            onClick={() => void fetchAndStartAgent(resumeLines)}
            className="px-3.5 py-1 rounded-full btn-cyber text-[11px] uppercase tracking-wider cursor-pointer"
          >
            Click Here to Start Agent
          </button>
          <button
            onClick={() => setShowTopPrompt(false)}
            className="text-[11px] text-[#80deea]/70 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sequential page scroll container (fills full left area beside sidebar) */}
      <main
        className={`flex-1 py-6 px-3 flex justify-center transition-all duration-300 ${
          agentOpen ? 'md:pr-[356px] lg:pr-[376px] pb-64 md:pb-12' : 'pb-12'
        }`}
      >
        <div className="flex flex-col items-center gap-6 max-w-full">
          <Document
            file={resume.file_url}
            onLoadSuccess={onDocumentLoadSuccess}
            loading={
              <div className="flex flex-col items-center py-16 gap-2">
                <Loader2 className="w-6 h-6 text-[#00e5ff] animate-spin" />
                <span className="text-[10px] font-bold text-[#80deea] font-mono uppercase tracking-wider">
                  Rendering PDF document pages...
                </span>
              </div>
            }
          >
            {Array.from(new Array(numPages || 0), (_el, index) => {
              const pageNumber = index + 1;
              const pageLines = linesByPage.get(pageNumber) ?? [];

              return (
                <div
                  key={`page_${pageNumber}`}
                  className="bg-[#00152a]/90 p-2 rounded-xl shadow-[0_0_25px_rgba(0,229,255,0.16)] border border-[rgba(0,229,255,0.25)] mb-6"
                >
                  {/* Tight coordinate wrapper matching PDF viewport 1:1 */}
                  <div className="relative inline-block overflow-visible rounded-lg bg-white">
                    <Page
                      pageNumber={pageNumber}
                      renderAnnotationLayer={false}
                      renderTextLayer={true}
                      canvasBackground="#ffffff"
                      devicePixelRatio={renderDpr}
                      width={renderedWidth}
                    />
                    <ResumeHandPointer
                      pageLines={pageLines}
                      activeStartLine={activeStep?.startLine ?? null}
                      activeEndLine={activeStep?.endLine ?? null}
                      activeLineIndex={activeLineIndex}
                      activeSection={activeStep?.section}
                      isAgentActive={agentOpen}
                      isPlaying={
                        phase === 'walking' ||
                        phase === 'summary_intro' ||
                        phase === 'summary_closing'
                      }
                      onLineClick={plan ? handleJumpToLine : undefined}
                      registerLineRef={registerLineRef}
                    />
                  </div>
                </div>
              );
            })}
          </Document>
        </div>
      </main>

      {/* AI Resume Agent Walkthrough Drawer / Bottom Sheet */}
      <ResumeAgentPanel
        isOpen={agentOpen}
        phase={phase}
        plan={plan}
        currentStepIndex={currentStepIndex}
        activeLineIndex={activeLineIndex}
        totalLines={resumeLines.length}
        voice={voice}
        onVoiceChange={setVoice}
        isSpeaking={isSpeaking}
        autoplayBlocked={autoplayBlocked}
        ttsNotice={ttsNotice}
        errorMessage={errorMessage}
        onPlayPause={handlePlayPause}
        onPrevStep={() => handleJumpToStep(currentStepIndex - 1)}
        onNextStep={() => handleJumpToStep(currentStepIndex + 1)}
        onJumpToStep={handleJumpToStep}
        onRestart={() => {
          if (plan) {
            stopSession();
            void runWalkthroughSequence(plan, { kind: 'summary_intro', stepIndex: 0 });
          } else {
            void fetchAndStartAgent(resumeLines);
          }
        }}
        onSpeakSummary={() => void handleSpeakSummary()}
        onUnlockAudio={() => {
          if (plan) {
            void runWalkthroughSequence(plan, resumePointRef.current);
          }
        }}
        onClose={closeAgent}
      />
    </div>
  );
}
