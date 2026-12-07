'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';

interface WelcomeScreenProps {
  onComplete: () => void;
  name?: string;
  role?: string | null;
}

const WELCOME_NOTES = [
  'Thank you for visiting — glad to have you here.',
  'Explore intelligent AI systems, projects & engineering craft.',
  'Opening your interactive portfolio experience...',
];

export default function WelcomeScreen({ onComplete, name, role }: WelcomeScreenProps) {
  const [progress, setProgress] = useState(0);
  const [noteIndex, setNoteIndex] = useState(0);
  const completedRef = useRef(false);

  const trimmedName = name?.trim();
  const displayName =
    trimmedName && trimmedName.toLowerCase() !== 'portfolio' ? trimmedName : 'Krishna Tiwari';
  const displayRole = role?.trim() || 'AI Engineer & Full-Stack Builder';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const finishSplash = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    document.body.style.overflow = 'auto';
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';

    const progressInterval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(progressInterval);
          return 100;
        }
        return Math.min(100, prev + Math.floor(Math.random() * 12) + 5);
      });
    }, 130);

    const noteInterval = setInterval(() => {
      setNoteIndex((prev) => (prev + 1 < WELCOME_NOTES.length ? prev + 1 : prev));
    }, 850);

    let innerTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      clearInterval(progressInterval);
      clearInterval(noteInterval);
      setProgress(100);
      innerTimer = setTimeout(() => {
        finishSplash();
      }, 450);
    }, 2700);

    return () => {
      clearInterval(progressInterval);
      clearInterval(noteInterval);
      clearTimeout(timer);
      if (innerTimer) clearTimeout(innerTimer);
      document.body.style.overflow = 'auto';
    };
  }, [finishSplash]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04, filter: 'blur(10px)' }}
      transition={{ duration: 0.65, ease: 'easeInOut' }}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#000d1a] text-[#e0f7fa] overflow-hidden px-5 select-none"
    >
      {/* Subtle architectural grid backdrop */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(0, 229, 255, 0.08) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(0, 229, 255, 0.08) 1px, transparent 1px)
          `,
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(circle at center, black 35%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(circle at center, black 35%, transparent 78%)',
        }}
      />

      {/* Soft Ambient Aurora Glows */}
      <motion.div
        animate={{ scale: [1, 1.08, 1], opacity: [0.45, 0.65, 0.45] }}
        transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full blur-[150px] pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(0,229,255,0.22) 0%, rgba(56,189,248,0.12) 45%, rgba(0,255,136,0.06) 75%, transparent 100%)',
        }}
      />

      {/* Quiet orbital framing ring behind center name (no agent face) */}
      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center text-center">
        {/* Top warm welcome pill */}
        <motion.div
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: 'easeOut' }}
          className="mb-6 inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#00e5ff]/30 bg-[#001830]/75 backdrop-blur-md shadow-[0_0_24px_rgba(0,229,255,0.16)]"
        >
          <span className="w-2 h-2 rounded-full bg-[#00ff88] shadow-[0_0_8px_#00ff88] animate-pulse" />
          <span className="text-[11px] sm:text-xs font-mono tracking-[0.2em] text-cyan-200 uppercase">
            Warm Welcome
          </span>
          <Sparkles className="w-3.5 h-3.5 text-[#00e5ff]" />
        </motion.div>

        {/* Centerpiece Glass Stage with User Name Front & Center */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.08, ease: 'easeOut' }}
          className="relative w-full max-w-xl rounded-3xl border border-[#00e5ff]/25 bg-gradient-to-b from-[#001a33]/75 via-[#001226]/70 to-[#000d1a]/80 backdrop-blur-xl px-6 py-8 sm:px-10 sm:py-10 shadow-[0_20px_70px_rgba(0,229,255,0.16)] overflow-hidden"
        >
          {/* Subtle top specular highlight */}
          <div className="absolute inset-x-10 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#00e5ff]/70 to-transparent" />

          {/* Minimalist monogram crest (typography only, no face) */}
          <div className="mx-auto mb-5 relative w-14 h-14 flex items-center justify-center">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 rounded-full border border-dashed border-[#00e5ff]/45"
            />
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#002a4d] to-[#001326] border border-[#00e5ff]/50 shadow-[0_0_20px_rgba(0,229,255,0.3)] flex items-center justify-center">
              <span className="text-sm font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 to-[#00ff88]">
                {initials || 'KT'}
              </span>
            </div>
          </div>

          <p className="text-xs sm:text-sm font-medium tracking-wide text-cyan-200/85 mb-2">
            Hello &amp; welcome to the portfolio of
          </p>

          {/* Centered User Name */}
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-cyan-100 to-[#00e5ff] drop-shadow-[0_0_28px_rgba(0,229,255,0.38)]">
            {displayName}
          </h1>

          {/* Role Subtitle */}
          <p className="mt-2.5 text-xs sm:text-sm font-mono uppercase tracking-[0.22em] text-[#80deea]">
            {displayRole}
          </p>

          {/* Expanding luminous divider */}
          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 1 }}
            transition={{ duration: 0.7, delay: 0.25, ease: 'easeOut' }}
            className="mx-auto my-5 h-[1.5px] w-36 bg-gradient-to-r from-transparent via-[#00e5ff] to-[#00ff88]/80 rounded-full"
          />

          {/* Pleasing welcoming copy for every visitor */}
          <div className="min-h-[2.75rem] flex items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={noteIndex}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.3 }}
                className="text-sm sm:text-base text-[#b2ebf2]/90 leading-relaxed max-w-md"
              >
                {WELCOME_NOTES[noteIndex]}
              </motion.p>
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Minimalist Glass Progress Bar + Enter Button */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.2 }}
          className="mt-7 w-full max-w-sm flex flex-col items-center gap-3"
        >
          <div className="w-full flex items-center justify-between text-[11px] font-mono text-[#80deea]/80 tracking-wider">
            <span>Preparing Experience</span>
            <span className="text-[#00e5ff] font-semibold">{Math.min(progress, 100)}%</span>
          </div>

          <div className="relative w-full h-1.5 rounded-full bg-[#001a33]/90 border border-[#00e5ff]/20 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#00b4d8] via-[#00e5ff] to-[#00ff88] shadow-[0_0_12px_rgba(0,229,255,0.85)]"
              initial={{ width: '0%' }}
              animate={{ width: `${Math.min(progress, 100)}%` }}
              transition={{ duration: 0.14 }}
            />
          </div>

          <button
            type="button"
            onClick={finishSplash}
            className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-medium text-[#80deea]/85 hover:text-white hover:bg-[#00e5ff]/10 border border-transparent hover:border-[#00e5ff]/30 transition-all cursor-pointer"
          >
            <span>Enter Portfolio</span>
            <ArrowRight className="w-3 h-3 text-[#00e5ff]" />
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
}
