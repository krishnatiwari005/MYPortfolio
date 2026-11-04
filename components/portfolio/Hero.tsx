'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { GitBranch, Link2, MessageCircle, Mail, ArrowRight, Download, Code2, Activity, Sparkles, Terminal, Trophy, Cpu, Zap } from 'lucide-react';
import { Hero } from '@/types';

export interface HeroSectionProps {
  data: Hero | null;
  onContactClick: () => void;
  onResumeClick: () => void;
}

// A simple counter component that animates from 0 to target value
const AnimatedCounter = ({ value }: { value: string | undefined }) => {
  const [count, setCount] = useState(0);
  
  useEffect(() => {
    if (!value) return;
    const numericValue = parseInt(value.replace(/[^0-9]/g, ''), 10);
    if (isNaN(numericValue)) {
      setCount(numericValue || 0); // fallback
      return;
    }
    
    const duration = 1500;
    let startTime: number | null = null;
    
    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = timestamp - startTime;
      
      // easeOutCubic
      const ease = 1 - Math.pow(1 - Math.min(progress / duration, 1), 3);
      
      setCount(Math.floor(ease * numericValue));
      
      if (progress < duration) {
        requestAnimationFrame(animate);
      } else {
        setCount(numericValue);
      }
    };
    
    requestAnimationFrame(animate);
  }, [value]);

  // Extract non-numeric suffix (like +, %, etc)
  const suffix = value?.replace(/[0-9]/g, '') || '';
  return <>{count}{suffix}</>;
};

export const HeroSection = ({ data, onContactClick, onResumeClick }: HeroSectionProps) => {
  const name = data?.name ?? 'Jane Doe';
  const role = data?.role ?? 'Full Stack Developer';
  const available = data?.available ?? true;
  const availabilityLabel = data?.availability_label ?? 'Available for new opportunities';

  // Parse pipe-separated taglines
  const rawTagline = data?.tagline ?? '🚀 Building intelligent AI solutions that solve real-world problems.';
  const taglines = rawTagline.split('|').map((t) => t.trim()).filter(Boolean);

  const [taglineIndex, setTaglineIndex] = useState(0);

  // Rotate tagline every 3.5 seconds
  useEffect(() => {
    if (taglines.length <= 1) return;
    const interval = setInterval(() => {
      setTaglineIndex((prev) => (prev + 1) % taglines.length);
    }, 3500);
    return () => clearInterval(interval);
  }, [taglines.length]);

  const socialLinks = [
    { icon: GitBranch, href: data?.github_url, label: 'GitHub' },
    { icon: Link2, href: data?.linkedin_url, label: 'LinkedIn' },
    { icon: MessageCircle, href: data?.twitter_url, label: 'Twitter' },
    { icon: Code2, href: data?.leetcode_url, label: 'LeetCode' },
    { icon: Mail, href: data?.email ? `mailto:${data.email}` : undefined, label: 'Email' },
  ].filter((link) => link.href);

  // Stats Grid Helper
  const stats = [
    { value: data?.stat_1_value, label: data?.stat_1_label },
    { value: data?.stat_2_value, label: data?.stat_2_label },
    { value: data?.stat_3_value, label: data?.stat_3_label },
    { value: data?.stat_4_value, label: data?.stat_4_label },
  ].filter((stat) => stat.value && stat.label);

  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
        delayChildren: 0.2,
      },
    },
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 24 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
  };

  return (
    <section className="flex items-center justify-center pt-20 sm:pt-24 md:pt-32 pb-12 relative z-10">
      <div className="w-full max-w-[1100px] mx-auto px-4 sm:px-6 md:px-12 flex flex-col lg:flex-row items-center gap-8 lg:gap-16">
        {/* ============================================================ */}
        {/* MOBILE VIEW: Ultra-Sleek Native App Experience (lg:hidden)   */}
        {/* ============================================================ */}
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="lg:hidden w-full"
        >
          <div className="relative rounded-3xl bg-gradient-to-b from-[#001428]/95 via-[#000d1a]/98 to-[#00162b]/95 border border-[#00e5ff]/25 p-4 sm:p-5 backdrop-blur-2xl shadow-[0_12px_45px_rgba(0,0,0,0.7),0_0_25px_rgba(0,229,255,0.1)] overflow-hidden space-y-3.5 sm:space-y-4">
            {/* Top Cyan Laser Accent line */}
            <div className="absolute top-0 left-6 right-6 h-[2px] bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent shadow-[0_0_10px_#00e5ff]" />

            {/* Tech Corner HUD Brackets */}
            <div className="absolute top-2.5 left-2.5 w-2.5 h-2.5 border-t border-l border-[#00e5ff]/40 pointer-events-none" />
            <div className="absolute top-2.5 right-2.5 w-2.5 h-2.5 border-t border-r border-[#00e5ff]/40 pointer-events-none" />
            <div className="absolute bottom-2.5 left-2.5 w-2.5 h-2.5 border-b border-l border-[#00e5ff]/40 pointer-events-none" />
            <div className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 border-b border-r border-[#00e5ff]/40 pointer-events-none" />

            {/* 1. App Top Status Bar */}
            <motion.div variants={itemVariants} className="flex items-center justify-between gap-2 pt-0.5">
              {available ? (
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#00ff88]/10 border border-[#00ff88]/30 shadow-[0_0_10px_rgba(0,255,136,0.15)]">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00ff88] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#00ff88]" />
                  </span>
                  <span className="text-[10px] font-mono font-bold text-[#00ff88] uppercase tracking-wider">
                    {availabilityLabel}
                  </span>
                </div>
              ) : (
                <div />
              )}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#00e5ff]/10 border border-[#00e5ff]/20">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00e5ff]" />
                <span className="text-[9px] font-mono font-bold text-[#00e5ff] uppercase tracking-widest">
                  AI-ML SYS • ACTIVE
                </span>
              </div>
            </motion.div>

            {/* 2. Developer Identity (Clean, App-like, NO PHOTO) */}
            <motion.div variants={itemVariants} className="space-y-1.5 text-left">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[rgba(0,229,255,0.08)] border border-[rgba(0,229,255,0.25)] text-[#00e5ff] text-[10px] font-bold tracking-widest uppercase">
                <span>👋</span> Hey, I&apos;m
              </div>

              <h1 className="text-3xl sm:text-4xl font-black font-display tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#00b4d8] via-[#00e5ff] to-[#80deea] leading-tight text-glow">
                {name}
              </h1>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-sm sm:text-base font-semibold text-[#00e5ff] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#00e5ff]" />
                  {role}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#001f3f]/80 border border-[#00e5ff]/25 text-[10px] font-mono text-[#80deea] font-medium">
                  Problem Solver
                </span>
              </div>
            </motion.div>

            {/* 3. App Status / Dynamic Bio Console */}
            <motion.div variants={itemVariants} className="rounded-xl bg-[#000d1a]/90 border border-[#00e5ff]/20 p-3 shadow-inner relative overflow-hidden">
              {/* Console mini indicator lights */}
              <div className="flex items-center gap-1 absolute top-2 right-2.5 opacity-50">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#eab308]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#00ff88]" />
              </div>
              <div className="flex items-start gap-2.5 pr-8">
                <div className="shrink-0 p-1 rounded-md bg-[#00e5ff]/10 border border-[#00e5ff]/25 text-[#00e5ff] mt-0.5">
                  <Terminal className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 min-h-[2.5rem] flex items-center">
                  <AnimatePresence mode="wait">
                    <motion.p
                      key={taglineIndex}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.35, ease: 'easeInOut' }}
                      className="text-xs sm:text-sm text-[#80deea] font-sans leading-relaxed"
                    >
                      {taglines[taglineIndex]}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>

            {/* 4. Touch-Optimized App Action Bar */}
            <motion.div variants={itemVariants} className="grid grid-cols-2 gap-2.5 pt-0.5 w-full">
              <button
                onClick={onContactClick}
                className="btn-cyber flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-bold uppercase tracking-wide text-xs sm:text-sm active:scale-95 transition-all shadow-[0_0_16px_rgba(0,229,255,0.4)]"
              >
                Let&apos;s Talk
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onResumeClick}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#00e5ff] text-[#00e5ff] bg-[#001326]/75 hover:bg-[#00e5ff] hover:text-[#000d1a] active:scale-95 transition-all font-bold uppercase tracking-wide text-xs sm:text-sm shadow-[0_0_12px_rgba(0,229,255,0.15)]"
              >
                <Download className="w-3.5 h-3.5" /> Resume
              </button>
            </motion.div>

            {/* 5. App Telemetry Widget (2x2 Grid) */}
            {stats.length > 0 && (
              <motion.div variants={itemVariants} className="space-y-2 pt-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#80deea]/80 flex items-center gap-1.5 font-bold">
                    <Activity className="w-3 h-3 text-[#00e5ff]" /> METRICS TELEMETRY
                  </span>
                  <span className="text-[9px] font-mono text-[#00ff88] uppercase tracking-wider font-semibold">
                    ● SYNCED
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {stats.map((stat, idx) => {
                    const icons = [Code2, Trophy, Cpu, Zap];
                    const StatIcon = icons[idx % icons.length];
                    return (
                      <div
                        key={idx}
                        className="relative rounded-xl bg-[#000d1a]/90 border border-[#00e5ff]/20 p-2.5 sm:p-3 flex flex-col justify-between overflow-hidden shadow-[inset_0_1px_0_rgba(0,229,255,0.1)] group hover:border-[#00e5ff]/50 transition-colors"
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[9px] sm:text-[10px] text-[#80deea] font-mono font-bold uppercase tracking-wider line-clamp-1">
                            {stat.label}
                          </span>
                          <StatIcon className="w-3.5 h-3.5 text-[#00e5ff]/75 shrink-0" />
                        </div>
                        <h4 className="text-xl sm:text-2xl font-black font-display text-[#00e5ff] text-glow leading-none">
                          <AnimatedCounter value={stat.value ?? undefined} />
                        </h4>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* 6. App Quick Connect Dock */}
            {socialLinks.length > 0 && (
              <motion.div variants={itemVariants} className="pt-1 flex items-center justify-center">
                <div className="inline-flex items-center gap-3 p-1.5 px-4 rounded-full bg-[#000d1a]/90 border border-[#00e5ff]/25 backdrop-blur-md shadow-[0_0_15px_rgba(0,229,255,0.12)]">
                  {socialLinks.map((link, idx) => {
                    const Icon = link.icon;
                    return (
                      <a
                        key={idx}
                        href={link.href ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-8 h-8 rounded-full border border-[rgba(0,229,255,0.3)] bg-[#001326] flex items-center justify-center text-[#80deea] hover:text-[#00e5ff] hover:border-[#00e5ff] hover:shadow-[0_0_12px_rgba(0,229,255,0.5)] active:scale-90 transition-all"
                        aria-label={link.label}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </a>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </div>
        </motion.div>

        {/* ============================================================ */}
        {/* DESKTOP VIEW: Left Column (hidden lg:block)                  */}
        {/* ============================================================ */}
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="hidden lg:block flex-1 text-left space-y-6 lg:max-w-[55%] w-full"
        >
          <div className="space-y-2">
            <motion.div variants={itemVariants} className="inline-flex items-center gap-1.5 px-3 py-1 bg-[rgba(0,229,255,0.05)] border border-[rgba(0,229,255,0.2)] text-[#00e5ff] text-xs font-bold tracking-widest uppercase rounded-full">
              <span>👋</span> Hey, I&apos;m
            </motion.div>

            <motion.h1
              variants={itemVariants}
              className="text-4xl md:text-6xl lg:text-7xl font-extrabold font-display tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#00b4d8] to-[#00e5ff] animate-[shimmer_3s_ease-in-out_infinite] leading-tight"
            >
              {name}
            </motion.h1>

            <motion.p variants={itemVariants} className="text-lg md:text-2xl font-medium text-[#00e5ff]">
              {role}
            </motion.p>
          </div>

          {/* Rotating Tagline */}
          <motion.div variants={itemVariants} className="min-h-[3.5rem] flex items-start">
            <AnimatePresence mode="wait">
              <motion.p
                key={taglineIndex}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.45, ease: 'easeInOut' }}
                className="text-base md:text-lg text-[#80deea] max-w-md leading-relaxed"
              >
                {taglines[taglineIndex]}
              </motion.p>
            </AnimatePresence>
          </motion.div>

          {/* CTA Row */}
          <motion.div variants={itemVariants} className="flex items-center gap-3.5 pt-4 w-full">
            <button onClick={onContactClick} className="btn-cyber px-6 py-2.5 rounded-lg flex items-center gap-1.5 font-bold uppercase tracking-wide group text-sm">
              Let&apos;s Talk
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>
            <button onClick={onResumeClick} className="px-6 py-2.5 rounded-lg border border-[#00e5ff] text-[#00e5ff] bg-transparent hover:bg-[#00e5ff] hover:text-[#000d1a] transition-all duration-300 font-bold uppercase tracking-wide flex items-center gap-1.5 shadow-[0_0_10px_rgba(0,229,255,0.2)] hover:shadow-[0_0_20px_rgba(0,229,255,0.6)] text-sm">
              <Download className="w-4 h-4" /> Download Resume
            </button>
          </motion.div>

          {/* Desktop Social Row */}
          <motion.div variants={itemVariants} className="flex items-center gap-2.5 pt-2">
            {socialLinks.map((link, idx) => {
              const Icon = link.icon;
              return (
                <a
                  key={idx}
                  href={link.href ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full border border-[rgba(0,229,255,0.3)] bg-transparent backdrop-blur-sm flex items-center justify-center text-[#80deea] hover:text-[#00e5ff] hover:border-[#00e5ff] hover:shadow-[0_0_15px_rgba(0,229,255,0.5)] transition-all duration-300"
                  aria-label={link.label}
                >
                  <Icon className="w-4 h-4" />
                </a>
              );
            })}
          </motion.div>
        </motion.div>

        {/* ============================================================ */}
        {/* DESKTOP VIEW: Right Column (hidden lg:block)                 */}
        {/* ============================================================ */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 100, damping: 20, delay: 0.4 }}
          className="hidden lg:block w-full lg:w-[40%] shrink-0 lg:mt-20"
        >
          {/* ============================================================ */}
          {/* DESKTOP VIEW: 3D Diamond Photo Container (hidden lg:flex)    */}
          {/* ============================================================ */}
          <div className="hidden lg:flex flex-col items-center text-center space-y-6">
            {/* Background Accent glow */}
            <div className="absolute top-[30%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-[#00e5ff]/20 rounded-full blur-[60px] pointer-events-none" />

            {/* === 3D OUT-OF-BOUNDS PHOTO CONTAINER (Desktop Only) === */}
            <div className="relative w-64 h-64 md:w-72 md:h-72 lg:w-[320px] lg:h-[320px] mt-8 mb-4">
              
              {/* Rotating outer diamond 1 (Behind Image) */}
              <motion.div
                animate={{ rotate: [45, 405] }}
                transition={{ duration: 25, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-[-10px] border-[2px] border-dashed border-[#00e5ff]/40 pointer-events-none"
              />

              {/* Rotating outer diamond 2 (Behind Image) */}
              <motion.div
                animate={{ rotate: [45, -315] }}
                transition={{ duration: 30, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-[-25px] border-[2px] border-[#00b4d8]/30 pointer-events-none"
              />

              {/* Static Enhanced Glowing Diamond (Behind Image) */}
              <div className="absolute inset-[15px] rotate-45 border-[3px] border-[#00e5ff] shadow-[0_0_40px_rgba(0,229,255,0.6),inset_0_0_20px_rgba(0,229,255,0.3)] pointer-events-none">
                <div className="absolute -top-1 -left-1 w-3 h-3 bg-[#00e5ff] shadow-[0_0_15px_rgba(0,229,255,1)]" />
                <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-[#00e5ff] shadow-[0_0_15px_rgba(0,229,255,1)]" />
              </div>
              
              {/* Inner dark diamond */}
              <div className="absolute inset-[15px] rotate-45 bg-[#000d1a]/85 backdrop-blur-md pointer-events-none" />

              {/* The Photo itself */}
              <div 
                className="absolute inset-x-[-20%] bottom-0 top-[-30%] z-10 pointer-events-none flex justify-center"
                style={{ 
                  WebkitMaskImage: 'linear-gradient(to bottom, black 65%, transparent 100%)',
                  maskImage: 'linear-gradient(to bottom, black 65%, transparent 100%)'
                }}
              >
                {data?.photo_url ? (
                  <img
                    src={data.photo_url}
                    alt={name}
                    className="w-[90%] h-full object-contain object-bottom drop-shadow-[0_0_25px_rgba(0,229,255,0.4)] pointer-events-auto"
                  />
                ) : (
                  <div className="absolute inset-[10%] flex items-center justify-center text-[#00e5ff] font-bold text-6xl font-display pointer-events-auto rotate-[-45]">
                    {name.split(' ').map((n) => n[0]).join('')}
                  </div>
                )}
              </div>

              {/* Subtle animated scan line */}
              <motion.div
                animate={{ top: ['0%', '100%'] }}
                transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
                className="absolute left-[-10%] right-[-10%] h-[2px] pointer-events-none z-0"
                style={{
                  background: 'linear-gradient(90deg, transparent, rgba(0,229,255,0.5), transparent)',
                  boxShadow: '0 0 10px rgba(0,229,255,0.4)',
                }}
              />
            </div>

            {/* Availability Badge */}
            {available && (
              <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-[rgba(0,229,255,0.05)] backdrop-blur-md border border-[rgba(0,229,255,0.2)] rounded-full shadow-[0_0_15px_rgba(0,229,255,0.1)] z-10">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00ff88] animate-[pulse-dot_2s_infinite]" />
                <span className="text-xs font-bold text-[#00e5ff] tracking-wide uppercase">
                  {availabilityLabel}
                </span>
              </div>
            )}

            {/* Stats Grid Desktop */}
            {stats.length > 0 && (
              <div className="w-full max-w-sm flex flex-wrap items-center justify-center gap-6 pt-2 z-10">
                {stats.map((stat, idx) => (
                  <div key={idx} className="flex flex-col items-center">
                    <h4 className="text-lg md:text-xl font-extrabold font-display text-[#00e5ff] leading-tight text-glow">
                      <AnimatedCounter value={stat.value ?? undefined} />
                    </h4>
                    <p className="text-[9px] md:text-[10px] text-[#80deea] font-bold uppercase tracking-widest mt-0.5">{stat.label}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default HeroSection;
