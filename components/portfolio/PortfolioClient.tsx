'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence, useScroll, useSpring } from 'framer-motion';
import { useAdminAuth } from '@/hooks/useAdminAuth';

// Components
import FloatingNav from './FloatingNav';
import TopRightResumeAgent from './TopRightResumeAgent';
import HeroSection from './Hero';
import AboutSection from './About';
import SkillsSection from './Skills';
import Contributions from './Contributions';
import ExperienceSection from './Experience';
import ProjectsSection from './Projects';
import CertificatesSection from './Certificates';
import ResumeSection from './ResumeSection';
import ContactSection from './Contact';
import Footer from './Footer';
import WelcomeScreen from './WelcomeScreen';

// Admin / Auth Portals

import OtpModal from '../auth/OtpModal';
import AdminPanel from '../auth/AdminPanel';
import GeometricBackground from '../ui/GeometricBackground';

import { Hero, About, Skill, Experience, Project, Certificate, Hackathon, Resume, Settings } from '@/types';

export interface PortfolioClientProps {
  hero: Hero | null;
  about: About | null;
  skills: Skill[];
  experience: Experience[];
  projects: Project[];
  certificates: Certificate[];
  hackathons: Hackathon[];
  resume: Resume | null;
  settings: Settings | null;
}

export default function PortfolioClient({
  hero,
  about,
  skills,
  experience,
  projects,
  certificates,
  hackathons,
  resume,
  settings,
}: PortfolioClientProps) {
  const { isAdmin, loading, logout } = useAdminAuth();
  const [panelOpen, setPanelOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(true);

  // Close the admin panel immediately if the user loses auth (e.g. session expires)
  useEffect(() => {
    if (!isAdmin && panelOpen) {
      setPanelOpen(false);
    }
  }, [isAdmin]);

  // Mouse Follow Glow Effect Listener (rAF throttled to prevent scroll stutter)
  useEffect(() => {
    let rafId: number | null = null;
    const handleMouseMove = (e: MouseEvent) => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--mouse-x', `${e.clientX}px`);
        document.documentElement.style.setProperty('--mouse-y', `${e.clientY}px`);
        rafId = null;
      });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleHireMeClick = () => {
    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleResumeClick = () => {
    document.getElementById('resume-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const initials = hero?.name
    ? hero.name.split(' ').map((n) => n[0]).join('')
    : 'JD';

  // Smooth Hardware-Accelerated Scroll Progress Indicator
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <>
      {/* Top Cybernetic Scroll Progress Laser */}
      <motion.div
        className="fixed top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#00b4d8] via-[#00e5ff] to-[#00ff88] origin-left z-[99999] shadow-[0_0_15px_rgba(0,229,255,0.7)] pointer-events-none"
        style={{ scaleX }}
      />

      <AnimatePresence>
        {showWelcome && (
          <WelcomeScreen
            name={hero?.name || 'Krishna Tiwari'}
            role={hero?.role}
            onComplete={() => setShowWelcome(false)}
          />
        )}
      </AnimatePresence>
      
      <div className="relative min-h-screen overflow-hidden">
        {/* Geometric Modern Background */}
      <GeometricBackground />

      {/* Floating Navigation Header */}
      <FloatingNav
        initials={initials}
        logoUrl={hero?.photo_url || undefined}
        onHireMeClick={handleHireMeClick}
        panelOpen={panelOpen}
        welcomeComplete={!showWelcome}
      />

      {/* Top-Right Resume AI Agent Launcher (Desktop) */}
      <TopRightResumeAgent welcomeComplete={!showWelcome} panelOpen={panelOpen} variant="desktop-floating" />

      {/* Main Content Area: dynamically scales down width on desktop when panel is open */}
      <motion.div
        layout
        animate={{
          width: panelOpen ? 'calc(100% - 480px)' : '100%',
        }}
        transition={{ type: 'spring', stiffness: 300, damping: 35 }}
        className="relative min-h-screen flex flex-col items-stretch"
      >
        <HeroSection data={hero} onContactClick={handleHireMeClick} onResumeClick={handleResumeClick} />
        <AboutSection data={about} />
        <SkillsSection skills={skills} />
        <ExperienceSection experiences={experience} />
        <ProjectsSection projects={projects} />
        <CertificatesSection certificates={certificates} hackathons={hackathons} />
        <ResumeSection data={resume} />
        <ContactSection data={hero} />
        <Contributions hero={hero} />
        <Footer hero={hero} settings={settings} isAdmin={isAdmin} onTogglePanel={() => {
          // Toggle panel if admin, otherwise open login modal
          if (isAdmin) {
            setPanelOpen((prev) => !prev);
          } else {
            setLoginOpen(true);
          }
        }} onOpenLogin={() => setLoginOpen(true)} />
      </motion.div>

      {/* Admin Control Widgets — hidden while auth is being checked */}


      <OtpModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => {
          setLoginOpen(false);
          setPanelOpen(true);
        }}
      />

      {/* Admin Panel — only renders when authenticated */}
      {isAdmin && (
        <AdminPanel
          isOpen={panelOpen}
          onClose={() => setPanelOpen(false)}
          onLogout={() => {
            logout();
            setPanelOpen(false);
          }}
        />
      )}
    </div>
    </>
  );
}
