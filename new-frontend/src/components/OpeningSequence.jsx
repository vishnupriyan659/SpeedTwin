import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MOTION_EASE } from '../motion/motionTokens.js';
import { useAppStore } from '../store/useAppStore.js';
import { CinematicIntroEngine } from './intro/CinematicIntroEngine.js';
import IntroFallbackCanvas from './intro/IntroFallbackCanvas.jsx';
import { INTRO_TIMING, getHorizontalBrandMetrics } from './intro/introTimeline.js';
import './intro/introFilm.css';

const TAGLINE_TEXT = 'Anticipate Risk. Engineer Safer Roads.';

// Per-page-load single-run guard:
// - Replays once on every genuine browser page reload
// - Never restarts on internal React re-renders, state changes, or WebGL fallback transitions
let introCompletedForPageLoad = false;
let introMasterStartMs = null;

function shouldPlayIntro() {
  if (typeof window === 'undefined') return false;
  if (introCompletedForPageLoad) return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    if (useAppStore.getState?.().reducedMotionOverride) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getOrCreateMasterStartMs() {
  if (introMasterStartMs === null) {
    introMasterStartMs = performance.now();
  }
  return introMasterStartMs;
}

/**
 * SpeedTwin — 8.6-Second Continuous Cinematic Brand Introduction
 *
 * Stability & Performance Architecture:
 *   - Wrapped in React.memo so parent DashboardPage data-load re-renders never churn the intro
 *   - Single immutable master clock (`introMasterStartMs`) shared across WebGL & 2D fallback:
 *     even if WebGL loses context mid-flight, 2D fallback resumes at the exact current millisecond
 *   - Engine callbacks stored in refs so mount useEffect depends strictly on `[visible, useFallback]`
 *   - Overlapping Scene 2 -> Scene 3 crossfade (3.95s soften + 4.22s brand reveal) removes blank gap
 *   - Font preloading (`Manrope 700/500`) runs immediately on mount for crisp FLIP accuracy
 */
const OpeningSequence = React.memo(function OpeningSequence({ onComplete }) {
  const [visible, setVisible] = useState(() => shouldPlayIntro());
  const [useFallback, setUseFallback] = useState(false);

  // Discrete stage progression (max 6 React updates across entire 8.6s playback — zero 60fps churn):
  // 'cinema' -> 'bg-defocus' (3.95s) -> 'brand-reveal' (4.22s) -> 'tagline' (4.72s)
  // -> 'pre-exit' (7.05s) -> 'flip-entry' (7.20s) -> 'handoff-done' (8.42s)
  const [stage, setStage] = useState('cinema');
  const [flipTarget, setFlipTarget] = useState(null);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );

  // Single synchronized master timeline origin (never resets during playback or fallback)
  const masterStartMsRef = useRef(visible ? getOrCreateMasterStartMs() : 0);

  const canvasHostRef = useRef(null);
  const engineRef = useRef(null);
  const brandLockupRef = useRef(null);

  const finishedRef = useRef(false);
  const dashboardWokenRef = useRef(false);
  const stageRef = useRef('cinema');

  // Keep latest onComplete prop in ref so parent re-renders never destabilize callbacks/effects
  const onCompletePropRef = useRef(onComplete);
  onCompletePropRef.current = onComplete;

  const releaseNavbarLogo = useCallback(() => {
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.introHandoff;
    }
  }, []);

  const wakeDashboard = useCallback(() => {
    if (dashboardWokenRef.current) return;
    dashboardWokenRef.current = true;
    introCompletedForPageLoad = true;
    onCompletePropRef.current?.();
  }, []);

  // Immediate clean disposal + dismissal (Skip button, Escape key, Scene 4 completion, or failsafe)
  const dismiss = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    introCompletedForPageLoad = true;

    releaseNavbarLogo();

    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }

    wakeDashboard();
    setVisible(false);
  }, [releaseNavbarLogo, wakeDashboard]);

  // Keep the real navbar logo hidden strictly while the intro owns the shared brand identity
  // and proactively warm Manrope font weights so typography never shifts during brand reveal or FLIP
  useEffect(() => {
    if (!visible) {
      releaseNavbarLogo();
      wakeDashboard();
      return undefined;
    }
    document.documentElement.dataset.introHandoff = 'active';

    if (typeof document !== 'undefined' && document.fonts?.load) {
      document.fonts.load('700 48px Manrope').catch(() => {});
      document.fonts.load('500 16px Manrope').catch(() => {});
    }

    return () => {
      releaseNavbarLogo();
    };
  }, [visible, releaseNavbarLogo, wakeDashboard]);

  // Sync responsive viewport width via RAF (ignores synthetic resize events that don't change width)
  useEffect(() => {
    if (!visible) return undefined;
    let rafId = 0;
    const onResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const nextW = window.innerWidth;
        setViewportWidth((prev) => (prev === nextW ? prev : nextW));
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [visible]);

  // Dynamically measure the real top-left navbar logo via getBoundingClientRect() for the 1.2s FLIP flight
  const computeNavbarFlipDelta = useCallback(() => {
    const fromEl = brandLockupRef.current;
    const targetEl = document.querySelector('[data-speedtwin-brand-logo="true"]');
    const headerEl = document.querySelector('[data-speedtwin-nav-header="true"]');

    if (!fromEl || !targetEl) return null;

    const fromRect = fromEl.getBoundingClientRect();
    const rawTargetRect = targetEl.getBoundingClientRect();
    const headerRect = headerEl ? headerEl.getBoundingClientRect() : { left: 0, top: 0 };

    if (fromRect.width < 10 || rawTargetRect.width < 10) return null;

    // Subtract any initial translate offset on the header wrapper so destination is the exact settled pose
    const destLeft = rawTargetRect.left - headerRect.left;
    const destTop = rawTargetRect.top - headerRect.top;
    const scale = rawTargetRect.width / fromRect.width;

    const dx = destLeft - fromRect.left;
    const scaledHeight = fromRect.height * scale;
    const dy = destTop - fromRect.top + (rawTargetRect.height - scaledHeight) * 0.5;

    return { dx, dy, scale };
  }, []);

  // Timeline stage driver (runs off engine clock without 60fps React churn)
  const handleTimelineProgress = useCallback(
    (t) => {
      if (finishedRef.current) return;

      // Scene 3a (3.95s): Begin gradual in-shader softening & darkening of aerial geography
      if (t >= INTRO_TIMING.BG_DEFOCUS_START && stageRef.current === 'cinema') {
        stageRef.current = 'bg-defocus';
        setStage('bg-defocus');
      }

      // Scene 3b (4.22s): Overlapping crossfade — reveal horizontal // SpeedTwin while aerial road is still softly visible
      if (t >= INTRO_TIMING.BRAND_REVEAL_START && stageRef.current === 'bg-defocus') {
        stageRef.current = 'brand-reveal';
        setStage('brand-reveal');
      }

      // Scene 3b-ii (4.72s): Reveal refined tagline underneath, then hold complete brand calmly until 7.20s
      if (t >= INTRO_TIMING.TAGLINE_REVEAL_START && stageRef.current === 'brand-reveal') {
        stageRef.current = 'tagline';
        setStage('tagline');
      }

      // Pre-exit (7.05s): Cleanly clear tagline, Skip button & geography into solid #171819 veil
      if (
        t >= INTRO_TIMING.PRE_EXIT_START &&
        (stageRef.current === 'tagline' || stageRef.current === 'brand-reveal')
      ) {
        stageRef.current = 'pre-exit';
        setStage('pre-exit');
      }

      // Scene 4 (7.20s -> 8.40s): Coordinated 1.20-second logo travel & gradual dashboard reveal
      if (
        t >= INTRO_TIMING.SCENE_4_START &&
        (stageRef.current === 'pre-exit' || stageRef.current === 'tagline')
      ) {
        const delta = computeNavbarFlipDelta();
        setFlipTarget(delta);
        stageRef.current = 'flip-entry';
        setStage('flip-entry');
        wakeDashboard();
      }

      // Atomic 1:1 Handoff (8.42s): Reveal real navbar logo & hide flying logo in the exact same frame
      if (t >= INTRO_TIMING.HANDOFF_SWAP_SEC && stageRef.current === 'flip-entry') {
        stageRef.current = 'handoff-done';
        releaseNavbarLogo();
        setStage('handoff-done');
      }
    },
    [computeNavbarFlipDelta, wakeDashboard, releaseNavbarLogo]
  );

  // Ref-stabilized engine callbacks so engine mount effect NEVER re-runs due to callback identity changes
  const progressRef = useRef(handleTimelineProgress);
  const dismissRef = useRef(dismiss);
  progressRef.current = handleTimelineProgress;
  dismissRef.current = dismiss;

  // Mount Three.js CinematicIntroEngine ONCE (depends strictly on `[visible, useFallback]`)
  useEffect(() => {
    if (!visible || useFallback) return undefined;
    const host = canvasHostRef.current;
    if (!host) return undefined;

    // Prevent duplicate engine instances on the same host
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }

    let engine = null;
    try {
      engine = new CinematicIntroEngine(host, {
        startTimeMs: masterStartMsRef.current,
        onProgress: (t) => progressRef.current?.(t),
        onComplete: () => dismissRef.current?.(),
        onContextLost: () => {
          if (finishedRef.current) return;
          // Halt WebGL RAF immediately without removing the DOM canvas before 2D fallback paints;
          // effect cleanup disposes the lost WebGL context right as IntroFallbackCanvas commits.
          engineRef.current?.stopLoop?.();
          setUseFallback(true);
        },
      });
      engineRef.current = engine;
    } catch {
      setUseFallback(true);
    }

    return () => {
      if (engine) {
        engine.dispose();
        if (engineRef.current === engine) {
          engineRef.current = null;
        }
      }
    };
  }, [visible, useFallback]);

  // Escape key dismissal + hard failsafe guarantee synced to remaining master clock time
  useEffect(() => {
    if (!visible) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        dismissRef.current?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const elapsed = performance.now() - masterStartMsRef.current;
    const remainingMs = Math.max(250, INTRO_TIMING.FAILSAFE_MS - elapsed);
    const failsafeTimer = window.setTimeout(() => {
      dismissRef.current?.();
    }, remainingMs);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(failsafeTimer);
    };
  }, [visible]);

  const metrics = useMemo(() => getHorizontalBrandMetrics(viewportWidth), [viewportWidth]);

  const isBgDefocused = stage !== 'cinema';
  const showBrand =
    stage === 'brand-reveal' ||
    stage === 'tagline' ||
    stage === 'pre-exit' ||
    stage === 'flip-entry' ||
    stage === 'handoff-done';
  const showTagline = stage === 'tagline';
  const isPreExitOrBeyond =
    stage === 'pre-exit' || stage === 'flip-entry' || stage === 'handoff-done';
  const isFlying = stage === 'flip-entry' || stage === 'handoff-done';
  const isHandoffDone = stage === 'handoff-done';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="presentation"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: 0.16, ease: MOTION_EASE.out },
          }}
          className="fixed inset-0 z-[100] overflow-hidden select-none"
          style={{
            pointerEvents: isFlying ? 'none' : 'auto',
          }}
        >
          {/* Dashboard-Matched Midnight-Teal Curtain — gradually dissolves over 1.2s with smooth S-curve */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 1 }}
            animate={{ opacity: isFlying ? 0 : 1 }}
            transition={{
              duration: INTRO_TIMING.FLIP_DURATION_SEC,
              ease: [0.46, 0.0, 0.34, 1.0],
            }}
            className="pointer-events-none absolute inset-0 bg-[#171819]"
          >
            {/* Live WebGL / 2D Geography Canvas: softens smoothly in-shader while brand crossfades in */}
            <div
              className={`st-intro-canvas-layer pointer-events-none absolute inset-0 h-full w-full ${
                isPreExitOrBeyond
                  ? 'st-intro-canvas-layer--cleared'
                  : isBgDefocused
                    ? 'st-intro-canvas-layer--defocused'
                    : ''
              }`}
            >
              <div
                ref={canvasHostRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
              {useFallback && (
                <IntroFallbackCanvas
                  startTimeMs={masterStartMsRef.current}
                  onProgress={handleTimelineProgress}
                  onComplete={dismiss}
                />
              )}
            </div>

            {/* Scene 3 Center-Darkening Midnight-Teal Veil (overlaps logo reveal while keeping peripheral geography alive) */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: isBgDefocused ? 1 : 0 }}
              transition={{ duration: 0.78, ease: [0.35, 0, 0.25, 1] }}
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 68% 48% at 50% 49%, rgba(23, 24, 25, 0.80) 0%, rgba(20, 21, 23, 0.64) 56%, rgba(18, 19, 21, 0.82) 100%)',
              }}
            />
          </motion.div>

          {/* SCENES 3–4: UNIFIED HORIZONTAL BRAND LOCKUP (// SpeedTwin) + COORDINATED 1.2s FLIP TO NAVBAR */}
          <div
            className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6"
            style={{
              // Atomic same-frame hide when real navbar logo is revealed at 8.42s (prevents duplicate logo stacking)
              opacity: isHandoffDone ? 0 : 1,
            }}
          >
            <div className="relative flex flex-col items-center">
              {/* Outer FLIP Wrapper — natural acceleration & deceleration across 1.20s into exact navbar slot */}
              <motion.div
                ref={brandLockupRef}
                initial={{ x: 0, y: 0, scale: 1 }}
                animate={
                  isFlying && flipTarget
                    ? {
                        x: flipTarget.dx,
                        y: flipTarget.dy,
                        scale: flipTarget.scale,
                      }
                    : { x: 0, y: 0, scale: 1 }
                }
                transition={{
                  duration: INTRO_TIMING.FLIP_DURATION_SEC,
                  ease: [0.42, 0.0, 0.22, 1.0],
                }}
                style={{
                  originX: 0,
                  originY: 0,
                  transformOrigin: '0% 0%',
                }}
                className="will-change-transform"
              >
                {/* Complete Unified Horizontal Logo (// strictly LEFT of SpeedTwin, +20% wordmark scale) */}
                <div
                  style={{ gap: `${metrics.gapPx}px` }}
                  className={`st-intro-brand-reveal flex items-center whitespace-nowrap ${
                    showBrand ? 'st-intro-brand-reveal--visible' : ''
                  }`}
                >
                  {/* Exact Dashboard SpeedTwinLogo SVG (28×22 proportions) */}
                  <svg
                    width={metrics.logoWidthPx}
                    height={metrics.logoHeightPx}
                    viewBox="0 0 28 22"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path d="M3.2 19.5L11.4 2.5H15.4L7.2 19.5H3.2Z" fill="#C2F75B" />
                    <path
                      d="M12.6 19.5L20.8 2.5H24.8L16.6 19.5H12.6Z"
                      fill="#C2F75B"
                      fillOpacity="0.82"
                    />
                  </svg>

                  {/* Exact Dashboard Wordmark (Manrope Bold, identical tracking & line-height proportions) */}
                  <span
                    aria-label="SpeedTwin"
                    style={{ fontSize: `${metrics.wordmarkPx}px` }}
                    className="font-display font-bold leading-normal tracking-[-0.025em] text-[#F5F5F3]"
                  >
                    SpeedTwin
                  </span>
                </div>
              </motion.div>

              {/* Scene 3b–3c: High-Readability Tagline with generous spacing, held cleanly over 1.5s */}
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={
                  showTagline
                    ? {
                        opacity: 0.94,
                        y: 0,
                        transition: { duration: 0.56, ease: MOTION_EASE.gentle },
                      }
                    : {
                        opacity: 0,
                        y: isPreExitOrBeyond ? -5 : 8,
                        transition: { duration: 0.24, ease: MOTION_EASE.exit },
                      }
                }
                style={{
                  fontSize: `${metrics.taglinePx}px`,
                  top: '100%',
                }}
                className="pointer-events-none absolute mt-4 font-display font-medium tracking-[0.055em] text-[#B8BBC0] whitespace-nowrap text-center"
              >
                {TAGLINE_TEXT}
              </motion.p>
            </div>
          </div>

          {/* Discreet Skip Introduction Action (Solid dark surface — zero backdrop-filter over WebGL) */}
          <motion.button
            type="button"
            onClick={dismiss}
            initial={{ opacity: 0 }}
            animate={{ opacity: isPreExitOrBeyond ? 0 : 0.86 }}
            whileHover={{ opacity: 1 }}
            transition={{ duration: 0.22, delay: isPreExitOrBeyond ? 0 : 0.25 }}
            aria-label="Skip introduction"
            className="st-interactive st-focus-ring absolute right-5 top-5 z-20 rounded-lg border border-[#484A4E] bg-[#232426] px-3.5 py-1.5 text-[11px] font-medium tracking-[0.02em] text-[#B8BBC0] hover:border-[#C2F75B]/50 hover:text-[#F5F5F3] cursor-pointer whitespace-nowrap"
          >
            Skip introduction
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

export default OpeningSequence;
