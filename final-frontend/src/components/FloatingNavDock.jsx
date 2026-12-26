import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowUpRight, LogIn, LogOut, Check, GripHorizontal } from 'lucide-react';
import { MOTION_EASE, MOTION_TRANSITION } from '../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from './MotionPrimitives.jsx';
import { SpeedTwinMark } from './SpeedTwinBrandMark.jsx';
import { NavIllustratedIcon } from './HandcraftedControls.jsx';
import { showPortalTooltip, hidePortalTooltip } from './PortalTooltip.jsx';
import DraggablePanel from './DraggablePanel.jsx';
import { useAppStore } from '../store/useAppStore.js';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview' },
  { id: 'explore', label: 'Explore' },
  { id: 'live-drive', label: 'Live Drive' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'strategy', label: 'Strategy' },
  { id: 'reports', label: 'Reports' },
];

const V11_WORKSPACES = [
  { to: '/field-validation', label: 'Field Validation', detail: 'GPS trials & sign audits' },
  { to: '/offline', label: 'Offline Navigation', detail: 'Rural packs & sync' },
  { to: '/intervention-learning', label: 'Intervention Learning', detail: 'Digital twin governance' },
];

const REVIEWER_ROLES = [
  'Senior Road Safety Engineer',
  'District Highway Auditor',
  'Speed Management Reviewer',
];

/**
 * Floating & Independently Draggable Vertical Navigation Dock (Overview Desktop / Tablet)
 *
 * - Detached floating editorial dock in Pastel Strawberry (#FFB3B8) & Blossom Pink (#FFD5D5)
 * - Dedicated top grip handle with pointer capture, edge snapping, localStorage persistence,
 *   double-click reset, and keyboard arrow-key movement
 * - Automatically flips hover labels & account popover side if dragged to the right edge
 * - Custom multi-tone illustrated SVG icons ONLY (no permanently visible text)
 */
const NavDockButton = React.memo(function NavDockButton({
  item,
  isActive,
  reducedMotion,
  isDragging,
  onSelect,
  onShowTip,
  onClearTip,
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      data-sparkle-variant={item.id}
      aria-label={item.label}
      aria-current={isActive ? 'page' : undefined}
      onClick={() => onSelect(item.id)}
      onMouseEnter={(e) => {
        setHovered(true);
        if (!isDragging) onShowTip(e.currentTarget, item.id, item.label);
      }}
      onFocus={(e) => {
        setHovered(true);
        if (!isDragging) onShowTip(e.currentTarget, item.id, item.label);
      }}
      onMouseLeave={() => {
        setHovered(false);
        onClearTip();
      }}
      onBlur={() => {
        setHovered(false);
        onClearTip();
      }}
      className={`group st-interactive st-focus-ring relative flex h-10 w-10 items-center justify-center rounded-[11px] cursor-pointer ${
        isActive ? 'text-[#FFF7F7]' : 'text-[#452637] hover:bg-[#FFD5D5]'
      }`}
    >
      {isActive && (
        <motion.span
          layoutId={reducedMotion ? undefined : 'st-blossom-dock-active'}
          transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
          className="pointer-events-none absolute inset-0 rounded-[11px] bg-[#B83F59] shadow-[0_4px_12px_rgba(184,63,89,0.28)]"
        />
      )}
      <span className="relative z-10 flex items-center justify-center">
        <NavIllustratedIcon
          id={item.id}
          active={isActive}
          hovered={hovered}
          reducedMotion={reducedMotion}
          size={22}
        />
      </span>
    </button>
  );
});

export default function FloatingNavDock() {
  const reducedMotion = useReducedMotionPref();
  const [accountOpen, setAccountOpen] = useState(false);
  const [popoverAlignLeft, setPopoverAlignLeft] = useState(false);

  const dockRef = useRef(null);
  const menuRef = useRef(null);

  const activeNav = useAppStore((s) => s.activeNav);
  const introComplete = useAppStore((s) => s.introComplete);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const setAnalysisWorkspaceOpen = useAppStore((s) => s.setAnalysisWorkspaceOpen);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const triggerCameraCommand = useAppStore((s) => s.triggerCameraCommand);
  const reducedMotionOverride = useAppStore((s) => s.reducedMotionOverride);
  const setReducedMotionOverride = useAppStore((s) => s.setReducedMotionOverride);
  const customCursorEnabled = useAppStore((s) => s.customCursorEnabled);
  const setCustomCursorEnabled = useAppStore((s) => s.setCustomCursorEnabled);
  const showSafetyZones = useAppStore((s) => s.showSafetyZones);
  const toggleSafetyZones = useAppStore((s) => s.toggleSafetyZones);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const toggleSyntheticSpeedDemo = useAppStore((s) => s.toggleSyntheticSpeedDemo);
  const actorName = useAppStore((s) => s.actorName);
  const reviewerRole = useAppStore((s) => s.reviewerRole);
  const setReviewerRole = useAppStore((s) => s.setReviewerRole);
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const logoutSession = useAppStore((s) => s.logoutSession);

  useEffect(() => {
    if (!accountOpen) return undefined;
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [accountOpen]);

  const computeIsRightHalf = () => {
    if (!dockRef.current || typeof window === 'undefined') return false;
    const rect = dockRef.current.getBoundingClientRect();
    return rect.left + rect.width * 0.5 > window.innerWidth * 0.6;
  };

  const showTip = React.useCallback((el, id, label) => {
    if (!el || accountOpen) return;
    const isRightHalf = computeIsRightHalf();
    setPopoverAlignLeft(isRightHalf);
    showPortalTooltip({
      id: `nav-dock-${id}`,
      label,
      anchorEl: el,
      preferredSide: isRightHalf ? 'left' : 'right',
    });
  }, [accountOpen]);

  const clearTip = React.useCallback(() => {
    hidePortalTooltip();
  }, []);

  useEffect(() => {
    return () => hidePortalTooltip();
  }, []);

  const handleNavClick = React.useCallback((id) => {
    hidePortalTooltip();
    setAnalysisWorkspaceOpen(false);
    setActiveNav(id);
    setAccountOpen(false);
  }, [setAnalysisWorkspaceOpen, setActiveNav]);

  const handleBrandReset = () => {
    hidePortalTooltip();
    setAnalysisWorkspaceOpen(false);
    setAccountOpen(false);
    if (activeNav !== 'home') {
      setActiveNav('home');
      return;
    }
    deselectSegment();
    triggerCameraCommand('fitCorridor');
  };

  const displayName = auth.isAuthenticated && auth.user ? auth.user.name : actorName;
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="hidden md:block">
      <DraggablePanel
        panelId="nav"
        storageKey="st_overview_nav_dock_v2"
        ariaLabel="Primary navigation dock"
        getDefaultPosition={(_vw, vh, size) => ({
          x: 14,
          y: Math.max(14, Math.round((vh - (size.height || 412)) / 2)),
        })}
        bounds={{
          minLeft: 12,
          minRight: 12,
          minTop: 12,
          minBottom: 12,
          snapCenterY: true,
        }}
        baseZIndex={42}
      >
        {({ dragHandleProps, isDragging }) => (
          <motion.aside
            ref={menuRef}
            aria-label="Primary application navigation"
            initial={false}
            animate={
              introComplete || reducedMotion
                ? { opacity: 1, x: 0 }
                : { opacity: 0, x: -18 }
            }
            transition={
              reducedMotion
                ? { duration: 0 }
                : {
                    duration: 0.44,
                    delay: introComplete ? 0.06 : 0,
                    ease: MOTION_EASE.expo,
                  }
            }
            className={introComplete || reducedMotion ? 'pointer-events-auto' : 'pointer-events-none'}
          >
            <div
              ref={dockRef}
              onMouseLeave={clearTip}
              className={`relative flex flex-col items-center gap-1.5 rounded-[16px] border bg-[#FFB3B8] p-2 transition-shadow duration-150 ${
                isDragging
                  ? 'border-[#B83F59] shadow-[0_20px_46px_rgba(69,38,55,0.28)]'
                  : 'border-[#E3A7AF] st-surface-elevated'
              }`}
            >
              {/* Dedicated Top Grip Handle for Dragging the Navigation Dock */}
              <div
                {...dragHandleProps}
                title="Drag to move navigation dock (double-click to reset)"
                className="flex h-4 w-full items-center justify-center rounded-[6px] text-[#6E4458]/80 hover:bg-[#FFD5D5]/70 hover:text-[#452637] cursor-grab active:cursor-grabbing select-none"
              >
                <GripHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </div>

              {/* SpeedTwin Brand Mark (returns cleanly to the interactive Home Screen) */}
              <button
                type="button"
                data-sparkle-variant="overview"
                onClick={handleBrandReset}
                onMouseEnter={(e) => {
                  if (!isDragging)
                    showTip(
                      e.currentTarget,
                      'brand',
                      activeNav === 'home' ? 'SpeedTwin · Home' : 'Return to Home'
                    );
                }}
                onFocus={(e) => {
                  if (!isDragging)
                    showTip(
                      e.currentTarget,
                      'brand',
                      activeNav === 'home' ? 'SpeedTwin · Home' : 'Return to Home'
                    );
                }}
                onMouseLeave={clearTip}
                onBlur={clearTip}
                aria-label={activeNav === 'home' ? 'SpeedTwin Home' : 'Return to SpeedTwin Home'}
                aria-current={activeNav === 'home' ? 'page' : undefined}
                className={`group st-focus-ring flex h-10 w-10 items-center justify-center rounded-[11px] border transition-colors cursor-pointer ${
                  activeNav === 'home'
                    ? 'bg-[#FFF5EE] border-[#B83F59] shadow-[0_0_0_2px_rgba(245,217,166,0.75)]'
                    : 'bg-[#FFE5E5] border-[#E3A7AF]/90 hover:bg-[#FFD5D5]'
                }`}
              >
                <span
                  data-speedtwin-brand-logo="true"
                  className="inline-flex items-center [[data-intro-handoff='active']_&]:opacity-0"
                >
                  <SpeedTwinMark size={21} variant="blossom" />
                </span>
              </button>

              <div className="my-0.5 h-px w-6 bg-[#E3A7AF]" />

              {/* Icon-Only Module Navigation */}
              <nav aria-label="SpeedTwin workspaces" className="flex flex-col items-center gap-1">
                {NAV_ITEMS.map((item) => (
                  <NavDockButton
                    key={item.id}
                    item={item}
                    isActive={activeNav === item.id}
                    reducedMotion={reducedMotion}
                    isDragging={isDragging}
                    onSelect={handleNavClick}
                    onShowTip={showTip}
                    onClearTip={clearTip}
                  />
                ))}
              </nav>

              <div className="my-0.5 h-px w-6 bg-[#E3A7AF]" />

              {/* Consolidated Account, Reviewer Role, Preferences & Field Tools */}
              <div className="relative">
                <button
                  type="button"
                  data-sparkle-variant="account"
                  onClick={() => {
                    clearTip();
                    setPopoverAlignLeft(computeIsRightHalf());
                    setAccountOpen((o) => !o);
                  }}
                  onMouseEnter={(e) => {
                    if (!isDragging) showTip(e.currentTarget, 'account', `${displayName} · Account`);
                  }}
                  onFocus={(e) => {
                    if (!isDragging) showTip(e.currentTarget, 'account', `${displayName} · Account`);
                  }}
                  onMouseLeave={clearTip}
                  onBlur={clearTip}
                  aria-label="Account, preferences, and field tools"
                  aria-expanded={accountOpen}
                  className={`st-account-btn st-focus-ring relative flex h-10 w-10 items-center justify-center rounded-[11px] border font-sign text-[13px] tracking-[0.05em] transition-colors cursor-pointer ${
                    accountOpen
                      ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                      : 'border-[#E3A7AF] bg-[#F5D9A6] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFE5E5]'
                  }`}
                >
                  {/* Delicate champagne line tracing smoothly around the account icon on hover/focus */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 40 40"
                    fill="none"
                    className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)] overflow-visible"
                  >
                    <rect
                      x="1.2"
                      y="1.2"
                      width="37.6"
                      height="37.6"
                      rx="10.5"
                      stroke={accountOpen ? '#F5D9A6' : '#B83F59'}
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      className="st-account-trace"
                    />
                  </svg>
                  <span className="relative z-10">{initials}</span>
                </button>

                <PopoverSurface
                  open={accountOpen}
                  className={`absolute bottom-0 z-50 w-[288px] rounded-[12px] border border-[#E3A7AF] bg-[#FFD5D5] p-4 text-[#452637] shadow-[0_18px_42px_rgba(69,38,55,0.2)] ${
                    popoverAlignLeft ? 'right-[58px]' : 'left-[58px]'
                  }`}
                >
                  <div className="max-h-[min(74vh,520px)] overflow-y-auto st-scroll-blossom space-y-4">
                    {/* Identity & Session */}
                    <div className="border-b border-[#E3A7AF] pb-3">
                      <div className="font-editorial text-[16px] font-medium text-[#452637]">
                        {displayName}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#6E4458]">
                        {auth.isAuthenticated && auth.user
                          ? `${auth.user.email} · ${auth.user.role}`
                          : `${reviewerRole} · Preview`}
                      </div>

                      <div className="mt-3">
                        {auth.isAuthenticated ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAccountOpen(false);
                                setAuthModalOpen(true);
                              }}
                              className="st-interactive st-focus-ring rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] px-3 py-1.5 text-[12px] font-medium text-[#452637] hover:bg-[#FFB3B8] cursor-pointer"
                            >
                              Session
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAccountOpen(false);
                                logoutSession();
                              }}
                              className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-[#B83F59]/40 bg-[#FFE5E5] px-3 py-1.5 text-[12px] font-medium text-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              <span>Sign out</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAccountOpen(false);
                              setAuthModalOpen(true);
                            }}
                            className="st-interactive st-focus-ring st-champagne-glint flex w-full items-center justify-center gap-1.5 rounded-[8px] bg-[#B83F59] px-3 py-2 text-[12px] font-semibold text-[#FFF7F7] hover:bg-[#9E324A] cursor-pointer"
                          >
                            <LogIn className="h-3.5 w-3.5" />
                            <span>Sign in or register</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Preview Reviewer Role */}
                    {!auth.isAuthenticated && (
                      <div className="border-b border-[#E3A7AF] pb-3">
                        <div className="mb-1.5 text-[11px] font-semibold text-[#6E4458]">
                          Reviewer role
                        </div>
                        <div className="space-y-0.5">
                          {REVIEWER_ROLES.map((role) => {
                            const selected = reviewerRole === role;
                            return (
                              <button
                                key={role}
                                type="button"
                                onClick={() => setReviewerRole(role)}
                                className={`flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-[#FFB3B8] font-semibold text-[#452637]'
                                    : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                                }`}
                              >
                                <span>{role}</span>
                                {selected && <Check className="h-3.5 w-3.5 text-[#B83F59] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Essential Preferences */}
                    <div className="border-b border-[#E3A7AF] pb-3">
                      <div className="mb-2 text-[11px] font-semibold text-[#6E4458]">Preferences</div>
                      <div className="space-y-2.5">
                        <label className="hidden md:flex items-center justify-between gap-3 text-[12px] text-[#452637] cursor-pointer">
                          <span>Sports coupe cursor</span>
                          <input
                            type="checkbox"
                            checked={customCursorEnabled}
                            onChange={(e) => setCustomCursorEnabled(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#B83F59] cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-3 text-[12px] text-[#452637] cursor-pointer">
                          <span>Safety zone overlays</span>
                          <input
                            type="checkbox"
                            checked={showSafetyZones}
                            onChange={toggleSafetyZones}
                            className="h-3.5 w-3.5 accent-[#B83F59] cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-3 text-[12px] text-[#452637] cursor-pointer">
                          <span>Illustrative speed overlay</span>
                          <input
                            type="checkbox"
                            checked={useSyntheticSpeedDemo}
                            onChange={toggleSyntheticSpeedDemo}
                            className="h-3.5 w-3.5 accent-[#B83F59] cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-3 text-[12px] text-[#452637] cursor-pointer">
                          <span>Reduced motion</span>
                          <input
                            type="checkbox"
                            checked={reducedMotionOverride}
                            onChange={(e) => setReducedMotionOverride(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#B83F59] cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Specialised V11 Field & Offline Workspaces */}
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-[#6E4458]">
                        Field &amp; offline tools
                      </div>
                      <div className="divide-y divide-[#E3A7AF]/75">
                        {V11_WORKSPACES.map((ws) => (
                          <Link
                            key={ws.to}
                            to={ws.to}
                            onClick={() => setAccountOpen(false)}
                            className="group flex items-center justify-between gap-2 py-2 text-left transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-[12px] font-semibold text-[#452637] group-hover:text-[#B83F59] transition-colors">
                                {ws.label}
                              </div>
                              <div className="text-[10.5px] text-[#6E4458]">{ws.detail}</div>
                            </div>
                            <ArrowUpRight className="h-3.5 w-3.5 text-[#6E4458] group-hover:text-[#B83F59] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                </PopoverSurface>
              </div>
            </div>
          </motion.aside>
        )}
      </DraggablePanel>
    </div>
  );
}
