'use client';

import { motion, AnimatePresence } from 'framer-motion';
import type { ResumeLine } from '@/lib/resume-parser';

interface ResumeHandPointerProps {
  pageLines: ResumeLine[];
  activeStartLine: number | null;
  activeEndLine: number | null;
  activeLineIndex: number | null;
  activeSection?: string;
  isAgentActive: boolean;
  isPlaying: boolean;
  onLineClick?: (lineIndex: number) => void;
  registerLineRef: (lineIndex: number, el: HTMLDivElement | null) => void;
}

export default function ResumeHandPointer({
  pageLines,
  activeLineIndex,
  activeSection,
  isAgentActive,
  isPlaying,
  onLineClick,
  registerLineRef,
}: ResumeHandPointerProps) {
  if (!isAgentActive || pageLines.length === 0) return null;

  const activeLine =
    activeLineIndex !== null
      ? pageLines.find((l) => l.lineIndex === activeLineIndex) ?? null
      : null;

  // Position the hand pointer cleanly just to the left of the active line without covering text
  const pointerLeftPct = activeLine ? Math.max(2, activeLine.leftPct - 0.8) : 0;
  const pointerTopPct = activeLine
    ? Math.min(97, activeLine.topPct + activeLine.heightPct * 0.5)
    : 0;

  return (
    <div className="absolute inset-0 z-20 pointer-events-none select-none overflow-visible">
      {/* Transparent line anchors for smooth scrolling & click-to-jump (no text highlight) */}
      {pageLines.map((line) => (
        <div
          key={line.id}
          ref={(el) => registerLineRef(line.lineIndex, el)}
          data-resume-line={line.lineIndex}
          onClick={() => onLineClick?.(line.lineIndex)}
          title={onLineClick ? `Click to explain from: "${line.text}"` : undefined}
          style={{
            left: `${Math.max(0, line.leftPct - 0.6)}%`,
            top: `${Math.max(0, line.topPct - 0.25)}%`,
            width: `${Math.min(100 - Math.max(0, line.leftPct - 0.6), line.widthPct + 1.2)}%`,
            height: `${Math.max(1.5, line.heightPct + 0.5)}%`,
          }}
          className={`absolute ${
            onLineClick ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
          }`}
        />
      ))}

      {/* Animated Pointing Hand Cursor Only */}
      <AnimatePresence>
        {activeLine && (
          <motion.div
            key="resume-hand-pointer"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{
              opacity: 1,
              scale: 1,
              left: `${pointerLeftPct}%`,
              top: `${pointerTopPct}%`,
            }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{
              left: { type: 'spring', stiffness: 210, damping: 24 },
              top: { type: 'spring', stiffness: 210, damping: 24 },
              opacity: { duration: 0.2 },
            }}
            style={{ transform: 'translate(-108%, -50%)' }}
            className="absolute z-30 pointer-events-none flex items-center"
          >
            {/* Floating section badge placed cleanly above the pointer */}
            {activeSection && (
              <div className="hidden sm:flex items-center gap-1.5 absolute -top-7 right-1 px-2.5 py-0.5 rounded-full bg-[#000d1a]/95 border border-[#00e5ff]/60 shadow-[0_0_14px_rgba(0,229,255,0.45)] backdrop-blur-md whitespace-nowrap">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isPlaying ? 'bg-[#00ff88] animate-ping' : 'bg-[#00e5ff]'
                  }`}
                />
                <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-[#00e5ff]">
                  {activeSection}
                </span>
              </div>
            )}

            {/* Pointing hand icon + glowing fingertip */}
            <motion.div
              animate={isPlaying ? { x: [0, 5, 0] } : { x: 0 }}
              transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
              className="relative flex items-center"
            >
              <svg
                width="38"
                height="28"
                viewBox="0 0 38 28"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="drop-shadow-[0_0_10px_rgba(0,229,255,0.95)]"
                aria-hidden="true"
              >
                <path
                  d="M4 11.5C4 9.567 5.567 8 7.5 8H15.5L13.6 4.4C12.95 3.18 13.42 1.66 14.65 1.03C15.85 0.42 17.32 0.87 17.98 2.04L21.5 8.5H33.5C35.157 8.5 36.5 9.843 36.5 11.5C36.5 13.157 35.157 14.5 33.5 14.5H23.2C24.2 15.1 24.8 16.2 24.5 17.4C24.25 18.4 23.4 19.1 22.4 19.25C23.1 20 23.3 21.1 22.7 22C22.15 22.8 21.2 23.2 20.2 23.15C20.5 24.1 20 25.15 19.05 25.6C18.2 26 17.15 26 16.2 26H9.5C6.462 26 4 23.538 4 20.5V11.5Z"
                  fill="#001a33"
                  stroke="#00e5ff"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M17 14.5H22.5M16.5 18.8H21.2M16 22.5H19.5"
                  stroke="#80deea"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>

              <span className="relative -ml-1.5 flex h-3.5 w-3.5 items-center justify-center">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00e5ff] opacity-80" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#00ff88] shadow-[0_0_10px_#00ff88]" />
              </span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
