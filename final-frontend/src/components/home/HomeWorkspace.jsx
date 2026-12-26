import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { SpeedTwinLockup } from '../SpeedTwinBrandMark.jsx';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { triggerControlSparkle } from '../SparklePrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { HomeCardIllustration } from './HomeCardIllustrations.jsx';
import HomeBackgroundNetwork from './HomeBackgroundNetwork.jsx';

/**
 * Six Signature Collectible Destination Cards
 * Each card has its own resting angle, subtle elevation offset, and unique physical silhouette
 * within SpeedTwin's pastel strawberry, warm champagne, soft ivory, and deep berry identity.
 * Strictly zero descriptions, zero "Open" buttons, zero marketing copy — entire card is clickable.
 */
const HOME_CARDS = [
  {
    id: 'overview',
    title: 'Overview',
    restRotate: -1.6,
    restOffsetY: -4,
    enterX: -22,
    enterY: 28,
    enterRotate: -4.2,
    delay: 0.04,
    surfaceTint: 'linear-gradient(155deg, #FFFDFB 0%, #FFF5F2 56%, #FFEAE6 100%)',
    accentRim: '#E3A7AF',
  },
  {
    id: 'explore',
    title: 'Explore',
    restRotate: 1.15,
    restOffsetY: 8,
    enterX: 0,
    enterY: 34,
    enterRotate: 2.8,
    delay: 0.11,
    surfaceTint: 'linear-gradient(155deg, #FFFDFB 0%, #FFF7F0 58%, #FCE9D6 100%)',
    accentRim: '#E5B8A0',
  },
  {
    id: 'live-drive',
    title: 'Live Drive',
    restRotate: -1.05,
    restOffsetY: -6,
    enterX: 22,
    enterY: 26,
    enterRotate: -3.4,
    delay: 0.18,
    surfaceTint: 'linear-gradient(155deg, #FFFDFB 0%, #FFF3F1 55%, #FFE3E5 100%)',
    accentRim: '#E3A7AF',
  },
  {
    id: 'analytics',
    title: 'Analytics',
    restRotate: 1.45,
    restOffsetY: 6,
    enterX: -20,
    enterY: 32,
    enterRotate: 3.6,
    delay: 0.25,
    surfaceTint: 'linear-gradient(155deg, #FFFDFB 0%, #FFF4F2 58%, #FCE6E8 100%)',
    accentRim: '#DFA0AA',
  },
  {
    id: 'strategy',
    title: 'Strategy',
    restRotate: -1.35,
    restOffsetY: -5,
    enterX: 0,
    enterY: 36,
    enterRotate: -3.2,
    delay: 0.32,
    surfaceTint: 'linear-gradient(155deg, #FFFDFB 0%, #FFF7F2 58%, #FAE8DA 100%)',
    accentRim: '#E4B1A4',
  },
  {
    id: 'reports',
    title: 'Reports',
    restRotate: 1.5,
    restOffsetY: 4,
    enterX: 20,
    enterY: 30,
    enterRotate: 4.0,
    delay: 0.39,
    surfaceTint: 'linear-gradient(155deg, #FFFDFB 0%, #FFF6F3 58%, #FFEAE5 100%)',
    accentRim: '#E3A7AF',
  },
];

const DimensionalHomeCard = React.memo(function DimensionalHomeCard({
  card,
  introComplete,
  reducedMotion,
  isHovered,
  isLaunching,
  onHoverChange,
  onLaunch,
}) {
  const outerRef = useRef(null);
  const sheenRef = useRef(null);
  const rafRef = useRef(0);
  const pointerStateRef = useRef({ nx: 0, ny: 0, active: false });

  const applyTilt = useCallback(() => {
    rafRef.current = 0;
    const el = outerRef.current;
    if (!el || reducedMotion) return;

    const { nx, ny, active } = pointerStateRef.current;
    // Calibrated subtle perspective: max tilt ~4.2deg, elevation 7px, illustration parallax 3–7px
    const rotY = active ? nx * 4.2 : 0;
    const rotX = active ? -ny * 4.2 : 0;
    const restZ = active ? 0 : card.restRotate;
    const liftY = active ? -7 : 0;

    el.style.transform = `perspective(960px) translate3d(0, ${liftY}px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) rotateZ(${restZ.toFixed(2)}deg)`;

    const bgLayer = el.querySelector('[data-parallax="bg"]');
    const midLayer = el.querySelector('[data-parallax="mid"]');
    const fgLayer = el.querySelector('[data-parallax="fg"]');

    if (bgLayer) {
      bgLayer.style.transform = active
        ? `translate3d(${(-nx * 2.6).toFixed(2)}px, ${(-ny * 2.2).toFixed(2)}px, 0)`
        : 'translate3d(0px, 0px, 0)';
    }
    if (midLayer) {
      midLayer.style.transform = active
        ? `translate3d(${(nx * 2.2).toFixed(2)}px, ${(ny * 1.8).toFixed(2)}px, 0)`
        : 'translate3d(0px, 0px, 0)';
    }
    if (fgLayer) {
      fgLayer.style.transform = active
        ? `translate3d(${(nx * 6.4).toFixed(2)}px, ${(ny * 5.4).toFixed(2)}px, 0)`
        : 'translate3d(0px, 0px, 0)';
    }

    if (sheenRef.current) {
      if (active) {
        const px = 50 + nx * 42;
        const py = 50 + ny * 42;
        sheenRef.current.style.opacity = '1';
        sheenRef.current.style.background = `radial-gradient(240px circle at ${px.toFixed(1)}% ${py.toFixed(1)}%, rgba(255, 250, 236, 0.72) 0%, rgba(245, 217, 166, 0.28) 36%, rgba(245, 217, 166, 0) 72%)`;
      } else {
        sheenRef.current.style.opacity = '0';
      }
    }
  }, [card.restRotate, reducedMotion]);

  useEffect(() => {
    // Initialize gentle resting tilt on desktop fine-pointer
    if (outerRef.current && !reducedMotion) {
      outerRef.current.style.transform = `perspective(960px) translate3d(0, 0px, 0) rotateZ(${card.restRotate}deg)`;
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [card.restRotate, reducedMotion]);

  const scheduleApply = () => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(applyTilt);
    }
  };

  const handlePointerMove = (e) => {
    if (reducedMotion || (e.pointerType && e.pointerType !== 'mouse')) return;
    const rect = outerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    pointerStateRef.current = { nx, ny, active: true };
    scheduleApply();
  };

  const handlePointerEnter = (e) => {
    onHoverChange(card.id);
    if (!reducedMotion && (!e.pointerType || e.pointerType === 'mouse')) {
      pointerStateRef.current.active = true;
      scheduleApply();
    }
  };

  const handlePointerLeave = () => {
    onHoverChange(null);
    pointerStateRef.current = { nx: 0, ny: 0, active: false };
    scheduleApply();
  };

  const handleClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || rect.left + rect.width * 0.5;
    const y = e.clientY || rect.top + rect.height * 0.5;
    triggerControlSparkle({ x, y, variant: card.id });
    window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
    onLaunch(card.id);
  };

  return (
    <motion.div
      initial={
        reducedMotion
          ? false
          : {
              opacity: 0,
              x: card.enterX,
              y: card.enterY,
              rotate: card.enterRotate,
              scale: 0.94,
            }
      }
      animate={
        introComplete || reducedMotion
          ? {
              opacity: 1,
              x: 0,
              y: reducedMotion ? 0 : card.restOffsetY,
              rotate: 0,
              scale: isLaunching ? 0.97 : 1,
            }
          : {
              opacity: 0,
              x: card.enterX,
              y: card.enterY,
              rotate: card.enterRotate,
              scale: 0.94,
            }
      }
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              duration: 0.44,
              delay: introComplete && !isLaunching ? card.delay : 0,
              ease: [0.16, 1, 0.3, 1],
            }
      }
      className="relative flex justify-center"
    >
      <button
        ref={outerRef}
        type="button"
        data-home-card={card.id}
        data-sparkle-variant={card.id}
        data-interactive="true"
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onFocus={() => onHoverChange(card.id)}
        onBlur={() => onHoverChange(null)}
        onClick={handleClick}
        aria-label={`Open ${card.title}`}
        className="st-home-card st-focus-ring group relative flex w-full max-w-[360px] flex-col justify-between rounded-[22px] border px-5 pb-4 pt-3 text-left cursor-pointer select-none"
        style={{
          background: card.surfaceTint,
          borderColor: isHovered ? '#B83F59' : card.accentRim,
          boxShadow: isHovered
            ? '0 24px 44px -12px rgba(69, 38, 55, 0.22), 0 10px 20px -8px rgba(184, 63, 89, 0.16), inset 0 1.5px 0 rgba(255, 253, 250, 0.95), inset 0 -1px 0 rgba(245, 217, 166, 0.55)'
            : '0 14px 28px -10px rgba(69, 38, 55, 0.14), 0 4px 10px -4px rgba(69, 38, 55, 0.08), inset 0 1.5px 0 rgba(255, 253, 250, 0.9), inset 0 -1px 0 rgba(227, 167, 175, 0.35)',
          transition:
            'transform 320ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 320ms cubic-bezier(0.16, 1, 0.3, 1), border-color 220ms ease',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Inner sculpted champagne bevel rim */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] rounded-[18.5px] border border-[#F5D9A6]/55 transition-opacity duration-200"
          style={{ opacity: isHovered ? 1 : 0.65 }}
        />

        {/* Cursor-tracking delicate champagne specular reflection */}
        <span
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[22px] opacity-0 transition-opacity duration-300"
        />

        {/* Miniature Road-Reflector Corner Studs */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-3.5 h-2 w-2 rotate-45 rounded-[2px] border border-[#452637]/30 transition-all duration-200"
          style={{
            backgroundColor: isHovered ? '#FFFDF6' : '#F5D9A6',
            borderColor: isHovered ? '#B83F59' : 'rgba(69, 38, 55, 0.25)',
            transform: isHovered ? 'rotate(45deg) scale(1.22)' : 'rotate(45deg) scale(1)',
          }}
        />

        {/* Layered Miniature Road-Safety Illustration (intentionally overflows cleanly past card frame) */}
        <div className="relative z-10 -mx-2 -mt-4 h-[156px] sm:h-[168px] w-[calc(100%+16px)] overflow-visible">
          <HomeCardIllustration id={card.id} hovered={isHovered} active={isLaunching} />
        </div>

        {/* Clean Handcrafted Destination Title Only — Zero Descriptions, Zero Open Buttons */}
        <div className="relative z-10 mt-1 flex items-center justify-between gap-2 pt-1">
          <span className="font-editorial text-[21px] sm:text-[22px] font-medium tracking-[-0.02em] text-[#452637] transition-colors duration-200 group-hover:text-[#B83F59]">
            {card.title}
          </span>
          {/* Tiny road-marking dash accent that elongates subtly on hover */}
          <span
            aria-hidden="true"
            className="h-[2.5px] rounded-full transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              width: isHovered ? '28px' : '14px',
              backgroundColor: isHovered ? '#B83F59' : '#F5D9A6',
              boxShadow: isHovered ? '0 0 0 1px rgba(245, 217, 166, 0.7)' : 'none',
            }}
          />
        </div>
      </button>
    </motion.div>
  );
});

export default function HomeWorkspace() {
  const reducedMotion = useReducedMotionPref();
  const introComplete = useAppStore((s) => s.introComplete);
  const introWordmarkDocked = useAppStore((s) => s.introWordmarkDocked);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const setAnalysisWorkspaceOpen = useAppStore((s) => s.setAnalysisWorkspaceOpen);

  const [hoveredCardId, setHoveredCardId] = useState(null);
  const [launchingCardId, setLaunchingCardId] = useState(null);
  const [wordmarkLanded, setWordmarkLanded] = useState(false);

  const showWordmark = Boolean(reducedMotion || introWordmarkDocked || introComplete);

  useEffect(() => {
    if (reducedMotion || !introWordmarkDocked) return undefined;
    setWordmarkLanded(true);
    const t = window.setTimeout(() => setWordmarkLanded(false), 1200);
    return () => window.clearTimeout(t);
  }, [introWordmarkDocked, reducedMotion]);

  const handleLaunchWorkspace = useCallback(
    (destId) => {
      setAnalysisWorkspaceOpen(false);
      if (reducedMotion) {
        setActiveNav(destId);
        return;
      }
      setLaunchingCardId(destId);
      window.setTimeout(() => {
        setActiveNav(destId);
        setLaunchingCardId(null);
      }, 150);
    },
    [reducedMotion, setActiveNav, setAnalysisWorkspaceOpen]
  );

  return (
    <section
      aria-label="SpeedTwin Interactive Home Screen"
      className="relative flex h-full w-full flex-col overflow-y-auto overflow-x-hidden bg-[#FFF6F3] text-[#452637] st-scroll-blossom"
    >
      {/* Subtle Background Road-Safety Network with Sequential Reflectors */}
      <HomeBackgroundNetwork hoveredId={hoveredCardId} reducedMotion={reducedMotion} />

      {/* Centered Editorial Studio Layout (Respects Left Floating Dock Safely on Desktop) */}
      <div className="relative z-10 mx-auto flex min-h-full w-full max-w-[1220px] flex-col items-center justify-center px-5 pb-16 pt-8 md:pl-[86px] md:pr-10 md:py-9">
        {/* Single Shared SpeedTwin Wordmark Destination Anchor (ZERO Duplicate Wordmarks) */}
        <header className="mb-7 sm:mb-9 flex flex-col items-center">
          <div
            data-st-home-wordmark="true"
            className="group inline-flex items-center justify-center rounded-[14px] px-3 py-1.5"
          >
            {showWordmark ? (
              <SpeedTwinLockup
                size={34}
                variant="blossom"
                justLanded={wordmarkLanded}
                wordmarkClassName="h-[34px] sm:h-[40px]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="block shrink-0"
                style={{ width: '234px', height: '40px' }}
              />
            )}
          </div>
        </header>

        {/* Six Signature Collectible Dimensional Road-Safety Cards */}
        <div className="grid w-full max-w-[1120px] grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-9 lg:gap-y-10">
          {HOME_CARDS.map((card) => (
            <DimensionalHomeCard
              key={card.id}
              card={card}
              introComplete={introComplete}
              reducedMotion={reducedMotion}
              isHovered={hoveredCardId === card.id}
              isLaunching={launchingCardId === card.id}
              onHoverChange={setHoveredCardId}
              onLaunch={handleLaunchWorkspace}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
