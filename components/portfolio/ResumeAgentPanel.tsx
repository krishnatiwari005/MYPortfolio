'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Volume2,
  Sparkles,
  X,
  Loader2,
  CheckCircle2,
  FileText,
  Layers,
  AlertCircle,
} from 'lucide-react';
import { ORPHEUS_VOICES, OrpheusVoiceId } from '@/lib/voice';
import type { ResumeWalkthroughPlan } from '@/app/api/resume-agent/route';

export type AgentPhase =
  | 'idle'
  | 'analyzing'
  | 'summary_intro'
  | 'walking'
  | 'summary_closing'
  | 'paused'
  | 'completed'
  | 'error';

interface ResumeAgentPanelProps {
  isOpen: boolean;
  phase: AgentPhase;
  plan: ResumeWalkthroughPlan | null;
  currentStepIndex: number;
  activeLineIndex: number | null;
  totalLines: number;
  voice: OrpheusVoiceId;
  onVoiceChange: (voice: OrpheusVoiceId) => void;
  isSpeaking: boolean;
  autoplayBlocked: boolean;
  ttsNotice: string | null;
  errorMessage: string | null;
  onPlayPause: () => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onJumpToStep: (index: number) => void;
  onRestart: () => void;
  onSpeakSummary: () => void;
  onUnlockAudio: () => void;
  onClose: () => void;
}

export default function ResumeAgentPanel({
  isOpen,
  phase,
  plan,
  currentStepIndex,
  voice,
  onVoiceChange,
  isSpeaking,
  autoplayBlocked,
  ttsNotice,
  errorMessage,
  onPlayPause,
  onPrevStep,
  onNextStep,
  onJumpToStep,
  onRestart,
  onSpeakSummary,
  onUnlockAudio,
  onClose,
}: ResumeAgentPanelProps) {
  const [activeTab, setActiveTab] = useState<'summary' | 'sections'>('summary');
  const [mobilePopover, setMobilePopover] = useState<'none' | 'summary' | 'sections'>('none');

  if (!isOpen) return null;

  const totalSteps = plan?.steps.length ?? 0;
  const activeStep = plan && currentStepIndex >= 0 ? plan.steps[currentStepIndex] ?? null : null;
  const progressPct =
    phase === 'completed' || phase === 'summary_closing'
      ? 100
      : totalSteps > 0 && currentStepIndex >= 0
        ? Math.round(((currentStepIndex + 1) / totalSteps) * 100)
        : 0;

  const isActiveSpeaking =
    isSpeaking || phase === 'walking' || phase === 'summary_intro' || phase === 'summary_closing';
  const isAnalyzing = phase === 'analyzing';

  const statusText =
    phase === 'analyzing'
      ? 'Analyzing resume sections...'
      : phase === 'summary_intro'
        ? 'Quick Summary'
        : phase === 'walking' && activeStep
          ? activeStep.section
          : phase === 'summary_closing'
            ? 'Final Takeaway'
            : phase === 'paused'
              ? 'Paused'
              : phase === 'completed'
                ? 'Walkthrough Complete'
                : phase === 'error'
                  ? 'Agent Error'
                  : 'Ready';

  const effectiveTab =
    phase === 'summary_intro' || phase === 'summary_closing' || phase === 'completed'
      ? 'summary'
      : activeTab;

  const alexaOrbStage = (compact: boolean) => (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: compact ? 136 : 164, height: compact ? 136 : 164 }}
    >
      {/* Ambient radial glow */}
      <motion.div
        animate={{
          opacity: isActiveSpeaking ? 0.9 : isAnalyzing ? 0.7 : 0.4,
          scale: isActiveSpeaking ? [1, 1.14, 1.03, 1.18, 1] : 1,
        }}
        transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute inset-0 rounded-full blur-xl pointer-events-none"
        style={{
          background:
            phase === 'completed'
              ? 'radial-gradient(circle, rgba(0,255,136,0.34) 0%, rgba(0,229,255,0.16) 52%, transparent 75%)'
              : 'radial-gradient(circle, rgba(0,229,255,0.38) 0%, rgba(6,182,212,0.14) 52%, transparent 75%)',
        }}
      />

      {/* Concentric Sonic Ripples */}
      {(isActiveSpeaking || isAnalyzing) && (
        <>
          <motion.span
            initial={{ scale: 0.7, opacity: 0.65 }}
            animate={{ scale: 1.16, opacity: 0 }}
            transition={{ duration: 1.7, repeat: Infinity, ease: 'easeOut' }}
            className="absolute inset-1 rounded-full border border-[#00e5ff]/60 pointer-events-none"
          />
          <motion.span
            initial={{ scale: 0.7, opacity: 0.55 }}
            animate={{ scale: 1.16, opacity: 0 }}
            transition={{ duration: 1.7, delay: 0.85, repeat: Infinity, ease: 'easeOut' }}
            className="absolute inset-1 rounded-full border border-[#00ff88]/45 pointer-events-none"
          />
        </>
      )}

      {/* 24-Bar Radial Audio Equalizer Dial */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        {Array.from({ length: 24 }).map((_, idx) => (
          <div
            key={idx}
            className="absolute inset-0 flex items-start justify-center"
            style={{ transform: `rotate(${idx * 15}deg)` }}
          >
            <motion.span
              animate={
                isActiveSpeaking
                  ? { height: [4, 14, 6, 12, 4], opacity: [0.45, 0.95, 0.55, 0.9, 0.45] }
                  : isAnalyzing
                    ? { height: [4, 10, 4], opacity: [0.3, 0.85, 0.3] }
                    : { height: 4, opacity: 0.35 }
              }
              transition={{
                duration: isActiveSpeaking ? 0.85 : 1.1,
                repeat: Infinity,
                delay: (idx % 6) * 0.1,
                ease: 'easeInOut',
              }}
              className={`w-[2px] rounded-full ${
                phase === 'completed'
                  ? 'bg-[#00ff88] shadow-[0_0_6px_rgba(0,255,136,0.8)]'
                  : 'bg-[#00e5ff] shadow-[0_0_6px_rgba(0,229,255,0.8)]'
              }`}
              style={{ marginTop: 6 }}
            />
          </div>
        ))}
      </div>

      {/* Sweeping Conic Light Ring */}
      <motion.div
        animate={{ rotate: 360 }}
        transition={{
          duration: isAnalyzing ? 1.1 : isActiveSpeaking ? 2.0 : 7,
          repeat: Infinity,
          ease: 'linear',
        }}
        className="absolute rounded-full pointer-events-none"
        style={{
          inset: compact ? 15 : 19,
          background:
            phase === 'completed'
              ? 'conic-gradient(from 0deg, #00ff88, #00e5ff, #34d399, rgba(0,255,136,0.12), #00ff88)'
              : isActiveSpeaking
                ? 'conic-gradient(from 0deg, #00e5ff, #38bdf8, #00ff88, rgba(0,229,255,0.15), #00e5ff)'
                : isAnalyzing
                  ? 'conic-gradient(from 0deg, #00e5ff 0deg, #06b6d4 130deg, transparent 220deg, transparent 360deg)'
                  : 'conic-gradient(from 0deg, rgba(0,229,255,0.6), rgba(6,182,212,0.12), rgba(0,229,255,0.6))',
          WebkitMask:
            'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
          mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
        }}
      />

      {/* Center Circular Resume Agent Avatar */}
      <motion.button
        type="button"
        onClick={onPlayPause}
        disabled={isAnalyzing || phase === 'error'}
        animate={{
          scale: isActiveSpeaking ? [1, 1.035, 1, 1.045, 1] : 1,
        }}
        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        style={{ width: compact ? 92 : 110, height: compact ? 92 : 110 }}
        className={`relative shrink-0 rounded-full overflow-hidden ring-2 bg-[#040d1a] transition-shadow active:scale-95 cursor-pointer disabled:cursor-wait ${
          phase === 'completed'
            ? 'ring-[#00ff88] shadow-[0_0_32px_rgba(0,255,136,0.55)]'
            : isActiveSpeaking
              ? 'ring-[#00e5ff] shadow-[0_0_36px_rgba(0,229,255,0.7)]'
              : 'ring-cyan-400/70 shadow-[0_0_24px_rgba(0,229,255,0.35)] hover:ring-[#00e5ff]'
        }`}
        aria-label={isActiveSpeaking ? 'Pause walkthrough' : 'Play walkthrough'}
        title={isActiveSpeaking ? 'Tap to Pause' : 'Tap to Play'}
      >
        <img
          src="/resume-agent-avatar.jpg"
          alt="Resume AI Agent"
          className="w-full h-full object-cover scale-[1.08]"
        />
        {isAnalyzing && (
          <div className="absolute inset-0 bg-[#000d1a]/55 flex items-center justify-center">
            <Loader2 className="w-7 h-7 text-[#00e5ff] animate-spin" />
          </div>
        )}
      </motion.button>
    </div>
  );

  const statusPill = (
    <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#00152a]/90 border border-[#00e5ff]/30 text-[11px] font-medium text-cyan-100 shadow-[0_0_16px_rgba(0,229,255,0.14)] max-w-full z-10">
      {isAnalyzing ? (
        <Loader2 className="w-3 h-3 text-[#00e5ff] animate-spin shrink-0" />
      ) : isActiveSpeaking ? (
        <span className="flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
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
      ) : phase === 'completed' ? (
        <CheckCircle2 className="w-3 h-3 text-[#00ff88] shrink-0" />
      ) : (
        <Sparkles className="w-3 h-3 text-[#00e5ff] shrink-0" />
      )}
      <span className="truncate">{statusText}</span>
      {totalSteps > 0 && (
        <span className="text-[10px] font-mono text-[#00e5ff] shrink-0">{progressPct}%</span>
      )}
    </div>
  );

  const renderSummaryBody = () =>
    plan ? (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#00ff88]">
            <FileText className="w-3.5 h-3.5" /> Quick Summary
          </span>
          <button
            type="button"
            onClick={onSpeakSummary}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#00e5ff]/10 hover:bg-[#00e5ff]/20 border border-[#00e5ff]/35 text-[#00e5ff] text-[10px] font-bold uppercase tracking-wider cursor-pointer"
          >
            <Volume2 className="w-3 h-3" /> Hear
          </button>
        </div>
        <p className="text-xs text-[#e0f7fa] leading-relaxed">{plan.quickSummary}</p>
        {plan.highlights.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {plan.highlights.map((item, idx) => (
              <span
                key={idx}
                className="text-[10px] px-2 py-0.5 rounded-full bg-[#00e5ff]/10 border border-[#00e5ff]/25 text-[#80deea]"
              >
                {item}
              </span>
            ))}
          </div>
        )}
        {(phase === 'completed' || phase === 'summary_closing') && plan.closingSummary && (
          <div className="pt-2 border-t border-[#00e5ff]/15">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#00e5ff] mb-1 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-[#00ff88]" /> Final Takeaway
            </p>
            <p className="text-xs text-[#b2ebf2] leading-relaxed">{plan.closingSummary}</p>
          </div>
        )}
      </div>
    ) : null;

  const renderSectionsBody = (onPicked?: () => void) =>
    plan ? (
      <div className="space-y-1.5">
        {plan.steps.map((step, idx) => {
          const isActive = idx === currentStepIndex && phase !== 'summary_intro';
          const isDone =
            phase === 'completed' ||
            phase === 'summary_closing' ||
            (currentStepIndex > idx && phase !== 'summary_intro');
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => {
                onPicked?.();
                onJumpToStep(idx);
              }}
              className={`w-full text-left rounded-xl px-3 py-2 border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                isActive
                  ? 'bg-[#00223d] border-[#00e5ff] shadow-[0_0_14px_rgba(0,229,255,0.22)]'
                  : isDone
                    ? 'bg-[#001428]/50 border-[#00e5ff]/15 opacity-80 hover:opacity-100'
                    : 'bg-[#001224]/70 border-[#00e5ff]/15 hover:border-[#00e5ff]/45'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 ${
                    isActive
                      ? 'bg-[#00e5ff] text-[#000d1a]'
                      : isDone
                        ? 'bg-[#00ff88]/20 text-[#00ff88]'
                        : 'bg-[#001a33] text-[#80deea]'
                  }`}
                >
                  {isDone && !isActive ? '✓' : idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#e0f7fa] truncate">{step.section}</p>
                  <p className="text-[10px] text-[#80deea]/70 truncate">{step.subtitle}</p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    ) : null;

  return (
    <>
      {/* ============================================================ */}
      {/* DESKTOP RIGHT SIDEBAR WITH ALEXA-STYLE VOICE ORB VIEW        */}
      {/* ============================================================ */}
      <motion.aside
        initial={{ x: '100%', opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: '100%', opacity: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        className="hidden md:flex fixed top-14 right-0 bottom-0 w-[340px] lg:w-[360px] z-40 bg-[rgba(0,13,26,0.95)] backdrop-blur-2xl border-l border-[#00e5ff]/30 shadow-[-10px_0_40px_rgba(0,229,255,0.14)] flex-col overflow-hidden"
      >
        {/* Top bar */}
        <div className="px-4 py-3 border-b border-[#00e5ff]/20 flex items-center justify-between gap-2 shrink-0 bg-[#00152a]/70">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span className="text-xs font-bold font-display text-[#e0f7fa] tracking-wide">
              Resume AI Agent
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={voice}
              onChange={(e) => onVoiceChange(e.target.value as OrpheusVoiceId)}
              className="bg-[#001f3f]/90 border border-[#00e5ff]/30 text-[#e0f7fa] rounded-lg px-2 py-0.5 text-[10px] focus:outline-none focus:border-[#00e5ff]"
              aria-label="Select Resume Agent Voice"
            >
              {ORPHEUS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} ({v.gender})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-full text-[#80deea]/75 hover:text-white hover:bg-[#00e5ff]/15 transition-colors cursor-pointer"
              title="Close Resume Agent"
              aria-label="Close Resume Agent"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Alexa-Style Animated Orb Stage & Controls */}
        <div className="px-4 py-4 border-b border-[#00e5ff]/20 flex flex-col items-center gap-2.5 shrink-0 bg-gradient-to-b from-[#001428]/50 to-transparent">
          {autoplayBlocked && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="w-full py-1.5 px-3 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-400/30 transition-colors cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-amber-300" />
              <span>Tap to Enable Agent Voice</span>
            </button>
          )}

          {phase === 'error' && (
            <div className="w-full p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-[11px] flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 truncate">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                <span className="truncate">{errorMessage || 'Unable to analyze resume'}</span>
              </span>
              <button
                type="button"
                onClick={onRestart}
                className="px-2 py-0.5 rounded bg-[#00e5ff]/20 text-[#00e5ff] font-bold text-[10px] shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {alexaOrbStage(false)}
          {statusPill}

          {/* Thin Progress Line */}
          <div className="w-full h-1 rounded-full bg-[#001a33] overflow-hidden border border-[#00e5ff]/15">
            <motion.div
              className="h-full bg-gradient-to-r from-[#00b4d8] via-[#00e5ff] to-[#00ff88]"
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.35 }}
            />
          </div>

          {/* Playback Controls + Summary / Sections Pill Toggles */}
          <div className="w-full flex items-center justify-between gap-1.5 pt-0.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevStep}
                disabled={!plan || isAnalyzing || currentStepIndex <= 0}
                className="p-1.5 rounded-full border border-[#00e5ff]/25 text-[#80deea] hover:text-white hover:border-[#00e5ff]/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Previous section"
                aria-label="Previous section"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onPlayPause}
                disabled={isAnalyzing || phase === 'error'}
                className="p-2 rounded-full btn-cyber disabled:opacity-50 cursor-pointer"
                title={isActiveSpeaking ? 'Pause' : 'Play'}
                aria-label={isActiveSpeaking ? 'Pause' : 'Play'}
              >
                {isActiveSpeaking ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNextStep}
                disabled={!plan || isAnalyzing || currentStepIndex >= totalSteps - 1}
                className="p-1.5 rounded-full border border-[#00e5ff]/25 text-[#80deea] hover:text-white hover:border-[#00e5ff]/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Next section"
                aria-label="Next section"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onRestart}
                disabled={isAnalyzing}
                className="p-1.5 rounded-full border border-[#00e5ff]/25 text-[#80deea] hover:text-white hover:border-[#00e5ff]/60 disabled:opacity-35 transition-colors cursor-pointer"
                title="Restart from top"
                aria-label="Restart from top"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                disabled={!plan}
                className={`px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-35 ${
                  effectiveTab === 'summary'
                    ? 'bg-[#00ff88]/20 border-[#00ff88]/60 text-[#00ff88]'
                    : 'bg-[#001a33] border-[#00e5ff]/25 text-[#80deea] hover:text-white'
                }`}
              >
                Summary
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sections')}
                disabled={!plan}
                className={`px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-35 ${
                  effectiveTab === 'sections'
                    ? 'bg-[#00e5ff]/20 border-[#00e5ff]/60 text-[#00e5ff]'
                    : 'bg-[#001a33] border-[#00e5ff]/25 text-[#80deea] hover:text-white'
                }`}
              >
                Sections
              </button>
            </div>
          </div>

          {ttsNotice && (
            <p className="text-[9.5px] text-amber-300/80 text-center leading-tight">
              {ttsNotice}
            </p>
          )}
        </div>

        {/* Bottom Sidebar Content: Summary or Sections (No Transcript) */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
          {isAnalyzing && (
            <div className="rounded-xl border border-[#00e5ff]/25 bg-[#001a33]/60 p-4 text-center space-y-1.5">
              <p className="text-xs font-semibold text-[#e0f7fa]">Analyzing Resume Sections</p>
              <p className="text-[11px] text-[#80deea]/75">
                Preparing quick summary and section-by-section voice walkthrough...
              </p>
            </div>
          )}

          {plan && (effectiveTab === 'summary' ? renderSummaryBody() : renderSectionsBody())}
        </div>
      </motion.aside>

      {/* ============================================================ */}
      {/* MOBILE COMPACT FLOATING ALEXA-STYLE ORB DOCK (md:hidden)     */}
      {/* ============================================================ */}
      <div className="md:hidden fixed bottom-3 right-3 left-3 z-50 flex flex-col items-end gap-2 pointer-events-none">
        <AnimatePresence>
          {plan && mobilePopover !== 'none' && (
            <motion.div
              key={mobilePopover}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              className="pointer-events-auto w-full max-h-[38vh] rounded-2xl bg-[rgba(0,13,26,0.96)] backdrop-blur-xl border border-[#00e5ff]/35 shadow-[0_12px_40px_rgba(0,229,255,0.22)] flex flex-col overflow-hidden"
            >
              <div className="px-3.5 py-2 border-b border-[#00e5ff]/20 flex items-center justify-between bg-[#001a33]/70">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#00e5ff] flex items-center gap-1.5">
                  {mobilePopover === 'summary' ? (
                    <FileText className="w-3.5 h-3.5 text-[#00ff88]" />
                  ) : (
                    <Layers className="w-3.5 h-3.5" />
                  )}
                  {mobilePopover === 'summary' ? 'Quick Summary' : `Sections (${totalSteps})`}
                </span>
                <button
                  type="button"
                  onClick={() => setMobilePopover('none')}
                  className="p-1 text-[#80deea] hover:text-white"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-3.5 overflow-y-auto custom-scrollbar">
                {mobilePopover === 'summary'
                  ? renderSummaryBody()
                  : renderSectionsBody(() => setMobilePopover('none'))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="pointer-events-auto w-full rounded-3xl bg-[rgba(0,13,26,0.94)] backdrop-blur-2xl border border-[#00e5ff]/35 shadow-[0_0_35px_rgba(0,229,255,0.24)] px-3.5 py-3 flex flex-col items-center gap-2"
        >
          <div className="w-full flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold font-display text-[#e0f7fa] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#00e5ff]" /> Resume AI Agent
            </span>
            <div className="flex items-center gap-1.5">
              <select
                value={voice}
                onChange={(e) => onVoiceChange(e.target.value as OrpheusVoiceId)}
                className="bg-[#001f3f] border border-[#00e5ff]/30 text-[#e0f7fa] rounded-lg px-1.5 py-0.5 text-[10px]"
                aria-label="Select Voice"
              >
                {ORPHEUS_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={onClose} className="p-1 text-[#80deea]" aria-label="Close">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {autoplayBlocked && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="w-full py-1.5 px-3 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5 text-amber-300" />
              <span>Tap to Enable Voice</span>
            </button>
          )}

          <div className="w-full flex items-center gap-3">
            {alexaOrbStage(true)}
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              {statusPill}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onPrevStep}
                  disabled={!plan || isAnalyzing || currentStepIndex <= 0}
                  className="p-1.5 rounded-full border border-[#00e5ff]/25 text-[#80deea] disabled:opacity-35"
                  aria-label="Previous"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onPlayPause}
                  disabled={isAnalyzing || phase === 'error'}
                  className="p-2 rounded-full btn-cyber disabled:opacity-50"
                  aria-label={isActiveSpeaking ? 'Pause' : 'Play'}
                >
                  {isActiveSpeaking ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onNextStep}
                  disabled={!plan || isAnalyzing || currentStepIndex >= totalSteps - 1}
                  className="p-1.5 rounded-full border border-[#00e5ff]/25 text-[#80deea] disabled:opacity-35"
                  aria-label="Next"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  disabled={isAnalyzing}
                  className="p-1.5 rounded-full border border-[#00e5ff]/25 text-[#80deea] disabled:opacity-35"
                  aria-label="Restart"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobilePopover((p) => (p === 'summary' ? 'none' : 'summary'))}
                  disabled={!plan}
                  className="flex-1 py-1 rounded-full border border-[#00ff88]/40 bg-[#00ff88]/10 text-[#00ff88] text-[10px] font-bold uppercase"
                >
                  Summary
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePopover((p) => (p === 'sections' ? 'none' : 'sections'))}
                  disabled={!plan}
                  className="flex-1 py-1 rounded-full border border-[#00e5ff]/40 bg-[#00e5ff]/10 text-[#00e5ff] text-[10px] font-bold uppercase"
                >
                  Sections
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </>
  );
}
