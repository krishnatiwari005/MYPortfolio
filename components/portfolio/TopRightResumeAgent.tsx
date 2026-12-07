'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Sparkles, Volume2, X } from 'lucide-react';

interface TopRightResumeAgentProps {
  welcomeComplete?: boolean;
  panelOpen?: boolean;
  variant?: 'desktop-floating' | 'mobile-inline';
}

export default function TopRightResumeAgent({
  welcomeComplete = true,
  panelOpen = false,
  variant = 'desktop-floating',
}: TopRightResumeAgentProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const hasShownInitialRef = useRef(false);
  const [visibleMessages, setVisibleMessages] = useState<number[]>([]);

  const isMobileInline = variant === 'mobile-inline';

  // Floating greeting bubbles on desktop only when closed
  useEffect(() => {
    if (isMobileInline || !welcomeComplete || isOpen) {
      return;
    }

    let isMounted = true;
    const timeouts: NodeJS.Timeout[] = [];

    const startSequence = () => {
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleMessages([]); }, 0));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleMessages([0]); }, 2000));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleMessages([0, 1]); }, 4500));
      timeouts.push(setTimeout(() => { if (isMounted) setVisibleMessages([]); }, 11500));
    };

    startSequence();
    const interval = setInterval(startSequence, 14000);

    return () => {
      isMounted = false;
      timeouts.forEach(clearTimeout);
      clearInterval(interval);
    };
  }, [isMobileInline, welcomeComplete, isOpen]);

  // Appear automatically at startup for 10 seconds only, then hide until user clicks the agent face
  useEffect(() => {
    if (!welcomeComplete || hasShownInitialRef.current) return;

    let hideTimer: NodeJS.Timeout | null = null;
    const showTimer = setTimeout(() => {
      hasShownInitialRef.current = true;
      setIsOpen(true);
      hideTimer = setTimeout(() => {
        setIsOpen(false);
      }, 10000);
    }, 600);

    return () => {
      clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [welcomeComplete]);

  // Close when clicking or touching anywhere on the background (just like KrisNova)
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsidePress = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsidePress);
    document.addEventListener('touchstart', handleOutsidePress, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsidePress);
      document.removeEventListener('touchstart', handleOutsidePress);
    };
  }, [isOpen]);

  const handleLaunch = () => {
    setIsOpen(false);
    router.push('/resume?agent=1');
  };

  const popoverCard = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className={
            isMobileInline
              ? 'fixed top-[68px] right-3 w-[calc(100vw-24px)] max-w-[320px] z-[120] rounded-2xl bg-[rgba(0,13,26,0.96)] backdrop-blur-xl border border-[#00e5ff]/40 shadow-[0_12px_40px_rgba(0,229,255,0.25)] p-4 space-y-3'
              : 'mt-3 w-[320px] rounded-2xl bg-[rgba(0,13,26,0.96)] backdrop-blur-xl border border-[#00e5ff]/40 shadow-[0_12px_40px_rgba(0,229,255,0.25)] p-4 space-y-3'
          }
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full overflow-hidden border border-[#00e5ff]/60 shadow-[0_0_12px_rgba(0,229,255,0.4)] shrink-0 bg-[#001a33]">
                <img
                  src="/resume-agent-avatar.jpg"
                  alt="Resume AI Agent"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-bold font-display text-[#e0f7fa] truncate">
                  Resume AI Agent
                </span>
                <Sparkles className="w-3 h-3 text-[#00e5ff] shrink-0" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-lg text-[#80deea]/70 hover:text-white hover:bg-[#00e5ff]/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close Resume Agent"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#b2ebf2] leading-relaxed">
            Want to read &amp; hear the full resume through the AI Agent? Click below to open the resume with live guided explanation and a quick summary.
          </p>

          <button
            type="button"
            onClick={handleLaunch}
            className="w-full py-2.5 px-4 rounded-xl btn-cyber text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>Click Here to Read Resume</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (isMobileInline) {
    return (
      <div ref={containerRef} className="relative flex items-center shrink-0">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="relative w-8 h-8 rounded-full p-[1.5px] bg-gradient-to-br from-[#00e5ff] via-[#00ff88] to-[#00b4d8] shadow-[0_0_14px_rgba(0,229,255,0.45)] active:scale-95 transition-transform cursor-pointer"
          aria-label="Open Resume AI Agent"
          title="Resume AI Agent"
        >
          <div className="w-full h-full rounded-full overflow-hidden bg-[#000d1a]">
            <img
              src="/resume-agent-avatar.jpg"
              alt="Resume AI Agent"
              className="w-full h-full object-cover scale-[1.08]"
            />
          </div>
          {!isOpen && (
            <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-[#00e5ff] pointer-events-none" />
          )}
        </button>

        {popoverCard}
      </div>
    );
  }

  return (
    <motion.div
      ref={containerRef}
      animate={{ right: panelOpen ? '504px' : undefined }}
      transition={{ type: 'spring', stiffness: 300, damping: 35 }}
      className="hidden md:flex fixed top-4 right-6 z-[110] flex-col items-end"
    >
      <div className="relative flex items-center gap-2.5">
        {/* Floating Greeting Bubbles to the Left of the Top-Right Agent Avatar */}
        {!isOpen && (
          <div className="flex flex-col items-end gap-1.5 mr-1 pointer-events-auto">
            <AnimatePresence>
              {visibleMessages.includes(0) && (
                <motion.button
                  type="button"
                  onClick={() => setIsOpen(true)}
                  key="ra-msg-0"
                  initial={{ opacity: 0, x: 16, scale: 0.92 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  className="bg-[#001f3f]/95 border border-[#00e5ff]/35 text-[#e0f7fa] px-3.5 py-1.5 rounded-2xl rounded-tr-sm text-xs shadow-[0_0_16px_rgba(0,229,255,0.22)] font-medium whitespace-nowrap hover:border-[#00e5ff] transition-colors cursor-pointer"
                >
                  Hi! I&apos;m the Resume AI Agent 📄
                </motion.button>
              )}
              {visibleMessages.includes(1) && (
                <motion.button
                  type="button"
                  onClick={handleLaunch}
                  key="ra-msg-1"
                  initial={{ opacity: 0, x: 16, scale: 0.92 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  className="bg-[#001a33]/95 border border-[#00ff88]/45 text-[#e0f7fa] px-3.5 py-1.5 rounded-2xl rounded-tr-sm text-xs shadow-[0_0_18px_rgba(0,255,136,0.22)] font-semibold whitespace-nowrap hover:border-[#00ff88] transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>Want me to explain the resume? Click here</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#00ff88]" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Top-Right Circular Resume Agent Button (Distinct Face) */}
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="relative group w-14 h-14 rounded-full p-[2px] bg-gradient-to-br from-[#00e5ff] via-[#00ff88] to-[#00b4d8] shadow-[0_0_24px_rgba(0,229,255,0.45),0_0_48px_rgba(0,255,136,0.18)] hover:scale-110 active:scale-95 transition-all duration-300 cursor-pointer"
          aria-label="Open Resume AI Agent"
          title="Resume AI Agent"
        >
          <div className="w-full h-full rounded-full overflow-hidden bg-[#000d1a] flex items-center justify-center relative">
            <img
              src="/resume-agent-avatar.jpg"
              alt="Resume AI Agent"
              className="w-full h-full object-cover scale-[1.08]"
            />
          </div>

          {!isOpen && (
            <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-[#00e5ff] pointer-events-none" />
          )}

          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-[#000d1a] border border-[#00e5ff]/60 text-[8px] font-mono font-bold uppercase tracking-wider text-[#00e5ff] shadow-[0_0_8px_rgba(0,229,255,0.5)] whitespace-nowrap">
            Resume AI
          </span>
        </button>
      </div>

      {popoverCard}
    </motion.div>
  );
}
