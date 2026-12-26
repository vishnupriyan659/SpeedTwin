import React, { useState } from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';

const TACTILE_SPRING = { type: 'spring', stiffness: 460, damping: 32, mass: 0.65 };

/**
 * Miniature highway route signboard switcher (NH-332 / SH-58)
 */
export function StrategyCorridorSignboard({ corridors, activeCorridorId, onSelect }) {
  const reducedMotion = useReducedMotionPref();
  return (
    <div
      role="group"
      aria-label="Select highway corridor"
      className="inline-flex items-stretch gap-1.5"
    >
      {corridors.map((c) => {
        const active = c.id === activeCorridorId;
        const isNH = String(c.code || '').toUpperCase().startsWith('NH');
        return (
          <motion.button
            key={c.id}
            type="button"
            onClick={() => onSelect(c.id)}
            whileHover={reducedMotion ? undefined : { y: -1 }}
            whileTap={reducedMotion ? undefined : { scale: 0.97 }}
            transition={TACTILE_SPRING}
            aria-pressed={active}
            className={`st-focus-ring group relative inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
              active
                ? 'border-[#452637] bg-[#452637] text-[#FFFDFB] shadow-[0_6px_16px_rgba(69,38,55,0.18)]'
                : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59]'
            }`}
          >
            {/* Highway shield glyph */}
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
              <path
                d="M3 3.5 C3 2.7 3.7 2 4.5 2 H13.5 C14.3 2 15 2.7 15 3.5 V9.5 C15 13 12 15.2 9 16.2 C6 15.2 3 13 3 9.5 Z"
                fill={active ? (isNH ? '#F5D9A6' : '#FFE5E5') : isNH ? '#F5D9A6' : '#FCE7EA'}
                stroke={active ? '#FFFDFB' : '#452637'}
                strokeWidth="1.25"
              />
              <path
                d="M4.6 6.2 H13.4"
                stroke="#452637"
                strokeWidth="1.1"
                strokeLinecap="round"
              />
              <circle cx="9" cy="10.8" r="1.4" fill="#B83F59" />
            </svg>
            <span className="font-sign text-xs font-bold tracking-[0.06em] whitespace-nowrap">
              {c.code}
            </span>
            {active && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-[#F5D9A6]"
                aria-hidden="true"
              />
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

/**
 * Distinct miniature road-engineering icons for each of the 6 Strategy tabs
 */
export function StrategySectionIcon({ tabId, active = false, className = 'h-4 w-4' }) {
  const stroke = active ? '#B83F59' : '#6E4458';
  const accent = active ? '#F5D9A6' : '#E3A7AF';

  switch (tabId) {
    case 'planner':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path d="M4 17 L7.5 3 M16 17 L12.5 3" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10 16 V13 M10 10.2 V7.5" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M14.5 5.5 V11" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <polygon points="14.5,2.2 17.6,6.8 11.4,6.8" fill={accent} stroke={stroke} strokeWidth="1.15" strokeLinejoin="round" />
        </svg>
      );
    case 'simulator':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <rect x="2.5" y="4" width="15" height="12" rx="2.5" stroke={stroke} strokeWidth="1.4" fill={active ? '#FFFDFB' : 'none'} />
          <path d="M10 2.5 V17.5" stroke="#B83F59" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="10" cy="10" r="2.2" fill={accent} stroke={stroke} strokeWidth="1.15" />
          <path d="M4.8 10 H6.8 M13.2 10 H15.2" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'digital-twin':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path d="M4 14.5 C6.5 14.5 7 5.5 10 5.5 C13 5.5 13.5 14.5 16 14.5" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M4 14.5 C6.5 14.5 7 5.5 10 5.5 C13 5.5 13.5 14.5 16 14.5" stroke={accent} strokeWidth="1" strokeDasharray="2 2.2" strokeLinecap="round" />
          <circle cx="10" cy="5.5" r="2.2" fill={accent} stroke={stroke} strokeWidth="1.2" />
          <circle cx="4.5" cy="14.5" r="1.5" fill={stroke} />
          <circle cx="15.5" cy="14.5" r="1.5" fill={stroke} />
        </svg>
      );
    case 'budget':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <circle cx="10" cy="10" r="7.2" stroke={stroke} strokeWidth="1.45" fill={active ? '#FFFDFB' : 'none'} />
          <path d="M10 10 L14.2 6.8" stroke="#B83F59" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M5.5 10 A4.5 4.5 0 0 1 13.8 7.5" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <circle cx="10" cy="10" r="1.5" fill={stroke} />
        </svg>
      );
    case 'comparison':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path d="M3 14.5 C6.5 14.5 7.5 10.5 10 10.5 C12.5 10.5 13.5 6.5 17 6.5" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M3 6.5 C6.5 6.5 7.5 10.5 10 10.5 C12.5 10.5 13.5 14.5 17 14.5" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="10" cy="10.5" r="2" fill="#FFFDFB" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
    case 'plan':
    default:
      return (
        <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
          <path d="M5.5 16.5 V8.5 C5.5 5.5 7.4 3.5 10 3.5 C12.6 3.5 14.5 5.5 14.5 8.5 V16.5 Z" fill={active ? '#FFFDFB' : 'none'} stroke={stroke} strokeWidth="1.45" strokeLinejoin="round" />
          <path d="M5.5 8.5 H14.5" stroke={stroke} strokeWidth="1.25" />
          <path d="M5.8 8.3 C5.8 5.6 7.5 3.9 10 3.9 C12.5 3.9 14.2 5.6 14.2 8.3 Z" fill={accent} opacity="0.7" />
          <path d="M3.5 16.5 H16.5" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}

/**
 * Handcrafted Action 1: Add Intervention — miniature road sign rising onto mounting post
 */
export function AddInterventionButton({
  onClick,
  disabled = false,
  label = 'Install on Segment',
  addedLabel = 'Installed in Draft',
  alreadyAdded = false,
  className = '',
}) {
  const reducedMotion = useReducedMotionPref();
  const [spark, setSpark] = useState(0);

  return (
    <motion.button
      type="button"
      disabled={disabled || alreadyAdded}
      onClick={(e) => {
        if (disabled || alreadyAdded) return;
        setSpark((n) => n + 1);
        onClick?.(e);
      }}
      whileHover={reducedMotion || disabled || alreadyAdded ? undefined : { y: -1 }}
      whileTap={reducedMotion || disabled || alreadyAdded ? undefined : { scale: 0.97 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group relative inline-flex items-center gap-2.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
        alreadyAdded
          ? 'border-[#E3A7AF] bg-[#FFE5E5]/70 text-[#6E4458] cursor-default'
          : 'border-[#452637] bg-[#B83F59] text-[#FFFDFB] hover:bg-[#9E324A] shadow-[0_8px_18px_rgba(184,63,89,0.22)] cursor-pointer'
      } disabled:opacity-55 ${className}`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
        {/* Post */}
        <line x1="10" y1="11" x2="10" y2="18.2" stroke={alreadyAdded ? '#6E4458' : '#F5D9A6'} strokeWidth="1.8" strokeLinecap="round" />
        <line x1="7" y1="18.2" x2="13" y2="18.2" stroke={alreadyAdded ? '#6E4458' : '#F5D9A6'} strokeWidth="1.5" strokeLinecap="round" />
        {/* Rising sign diamond */}
        <g className={reducedMotion || alreadyAdded ? '' : 'transition-transform duration-200 group-hover:-translate-y-0.5'}>
          <rect
            x="5.8"
            y="2.6"
            width="8.4"
            height="8.4"
            rx="1.6"
            transform="rotate(45 10 6.8)"
            fill={alreadyAdded ? '#FFFDFB' : '#F5D9A6'}
            stroke={alreadyAdded ? '#6E4458' : '#452637'}
            strokeWidth="1.35"
          />
          {alreadyAdded ? (
            <path d="M8 7 L9.5 8.5 L12.3 5.5" stroke="#B83F59" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M10 4.8 V8.8 M8 6.8 H12" stroke="#452637" strokeWidth="1.55" strokeLinecap="round" />
          )}
        </g>
        {/* Single subtle champagne reflector sparkle on click */}
        {spark > 0 && !reducedMotion && (
          <motion.circle
            key={spark}
            cx="10"
            cy="6.8"
            r="5"
            stroke="#F5D9A6"
            strokeWidth="1.6"
            fill="none"
            initial={{ scale: 0.7, opacity: 0.95 }}
            animate={{ scale: 1.85, opacity: 0 }}
            transition={{ duration: 0.42, ease: 'easeOut' }}
          />
        )}
      </svg>
      <span>{alreadyAdded ? addedLabel : label}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 2: Remove Intervention — removable engineering marker pin
 */
export function RemoveInterventionButton({ onClick, ariaLabel = 'Remove intervention', label = null, className = '' }) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      whileHover={reducedMotion ? undefined : { y: -0.5 }}
      whileTap={reducedMotion ? undefined : { scale: 0.94 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group inline-flex items-center gap-1.5 rounded-lg border border-[#E3A7AF]/90 bg-[#FFFDFB] px-2 py-1 text-[11px] font-semibold text-[#6E4458] hover:border-[#B83F59] hover:bg-[#FFE5E5]/80 hover:text-[#B83F59] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M9 2.2 C6.2 2.2 4 4.4 4 7.2 C4 10.8 9 15.8 9 15.8 C9 15.8 14 10.8 14 7.2 C14 4.4 11.8 2.2 9 2.2 Z"
          fill="#FFF5F2"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <path
          d="M7.2 5.4 L10.8 9 M10.8 5.4 L7.2 9"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
      </svg>
      {label && <span>{label}</span>}
    </motion.button>
  );
}

/**
 * Handcrafted Action 3: Run Simulation — miniature car gliding across short road marking
 */
export function RunSimulationButton({
  onClick,
  disabled = false,
  busy = false,
  label = 'Run Simulation',
  variant = 'primary',
  className = '',
}) {
  const reducedMotion = useReducedMotionPref();
  const isPrimary = variant === 'primary';

  return (
    <motion.button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      whileHover={reducedMotion || disabled || busy ? undefined : { y: -1 }}
      whileTap={reducedMotion || disabled || busy ? undefined : { scale: 0.97 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group inline-flex items-center gap-2.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        isPrimary
          ? 'border-[#452637] bg-[#452637] text-[#FFFDFB] hover:bg-[#5B3249] shadow-[0_8px_18px_rgba(69,38,55,0.2)]'
          : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <svg width="24" height="16" viewBox="0 0 28 18" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
        {/* Road surface baseline */}
        <line x1="1" y1="15" x2="27" y2="15" stroke={isPrimary ? '#F5D9A6' : '#B83F59'} strokeWidth="1.4" strokeDasharray="3 2.5" strokeLinecap="round" />
        {/* Miniature car gliding forward on hover */}
        <g
          className={
            reducedMotion
              ? ''
              : busy
                ? 'animate-pulse'
                : 'transition-transform duration-300 ease-out group-hover:translate-x-1.5'
          }
        >
          <path
            d="M4.5 11.5 L6.8 6.8 C7.3 5.9 8.1 5.4 9.1 5.4 H15.2 C16.3 5.4 17.2 6 17.7 7 L19.8 11.5 H4.5 Z"
            fill={isPrimary ? '#F5D9A6' : '#FFE5E5'}
            stroke={isPrimary ? '#FFFDFB' : '#452637'}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <rect x="8.8" y="6.8" width="5.8" height="2.6" rx="0.8" fill={isPrimary ? '#452637' : '#B83F59'} opacity="0.85" />
          <circle cx="8" cy="12" r="1.9" fill={isPrimary ? '#B83F59' : '#452637'} stroke="#FFFDFB" strokeWidth="0.9" />
          <circle cx="16.5" cy="12" r="1.9" fill={isPrimary ? '#B83F59' : '#452637'} stroke="#FFFDFB" strokeWidth="0.9" />
        </g>
      </svg>
      <span>{busy ? 'Evaluating…' : label}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 4: Compare Scenarios / Alignments — two road alignments separating & reconnecting
 */
export function CompareAlignmentsButton({ onClick, label = 'Compare Strategies', active = false, className = '' }) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={reducedMotion ? undefined : { y: -1 }}
      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        active
          ? 'border-[#452637] bg-[#452637] text-[#FFFDFB]'
          : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <svg width="18" height="16" viewBox="0 0 22 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M2 9 H6.5 C8.5 9 9.5 4.5 12 4.5 H19.5"
          stroke={active ? '#F5D9A6' : '#B83F59'}
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M2 9 H6.5 C8.5 9 9.5 13.5 12 13.5 H19.5"
          stroke={active ? '#FFFDFB' : '#452637'}
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <circle cx="16.5" cy="4.5" r="1.7" fill={active ? '#F5D9A6' : '#B83F59'} />
        <circle cx="16.5" cy="13.5" r="1.7" fill={active ? '#FFFDFB' : '#452637'} />
      </svg>
      <span>{label}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 5: Optimise Budget — mechanical allocation dial rotating smoothly
 */
export function OptimiseBudgetButton({
  onClick,
  disabled = false,
  busy = false,
  label = 'Run Optimisation',
  className = '',
}) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      whileHover={reducedMotion || disabled || busy ? undefined : { y: -1 }}
      whileTap={reducedMotion || disabled || busy ? undefined : { scale: 0.97 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group inline-flex items-center gap-2.5 rounded-xl border border-[#452637] bg-[#B83F59] px-4 py-2 text-xs font-semibold text-[#FFFDFB] hover:bg-[#9E324A] shadow-[0_8px_18px_rgba(184,63,89,0.22)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="10" cy="10" r="7.5" stroke="#F5D9A6" strokeWidth="1.5" fill="#452637" />
        <path d="M5.5 12 A5 5 0 0 1 14.5 12" stroke="#F5D9A6" strokeWidth="1.3" strokeDasharray="2 2" strokeLinecap="round" />
        <g
          style={{ transformOrigin: '10px 10px' }}
          className={
            reducedMotion
              ? ''
              : busy
                ? 'animate-spin'
                : 'transition-transform duration-300 ease-out group-hover:rotate-45'
          }
        >
          <line x1="10" y1="10" x2="13.8" y2="6.2" stroke="#FFFDFB" strokeWidth="1.7" strokeLinecap="round" />
        </g>
        <circle cx="10" cy="10" r="1.6" fill="#F5D9A6" />
      </svg>
      <span>{busy ? 'Optimising…' : label}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 6: Locate on Map — miniature folded road map with settling berry pin
 */
export function LocateMapButton({
  onClick,
  active = false,
  label = 'Locate on Map',
  compact = false,
  className = '',
}) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={reducedMotion ? undefined : { y: -1 }}
      whileTap={reducedMotion ? undefined : { scale: 0.96 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group inline-flex items-center gap-2 rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        compact ? 'px-2.5 py-1.5 text-[11px] font-semibold' : 'px-3.5 py-1.5 text-xs font-semibold'
      } ${
        active
          ? 'border-[#452637] bg-[#452637] text-[#FFFDFB] shadow-[0_6px_14px_rgba(69,38,55,0.18)]'
          : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
        <path
          d="M2.5 5.2 L7.2 3.4 L12.8 5.2 L17.5 3.4 V14.8 L12.8 16.6 L7.2 14.8 L2.5 16.6 Z"
          fill={active ? '#5A3248' : '#FFF5F2'}
          stroke={active ? '#F5D9A6' : '#452637'}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path d="M7.2 3.4 V14.8 M12.8 5.2 V16.6" stroke={active ? '#F5D9A6' : '#E3A7AF'} strokeWidth="1.1" />
        <g className={reducedMotion ? '' : 'transition-transform duration-200 group-hover:-translate-y-0.5'}>
          <path
            d="M10 3.2 C8.3 3.2 7 4.5 7 6.2 C7 8.4 10 11.4 10 11.4 C10 11.4 13 8.4 13 6.2 C13 4.5 11.7 3.2 10 3.2 Z"
            fill="#B83F59"
            stroke="#FFFDFB"
            strokeWidth="1"
          />
          <circle cx="10" cy="6.1" r="1.1" fill="#F5D9A6" />
        </g>
      </svg>
      <span>{label}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 7: Fit Corridor — 4 survey corner brackets around highway curve
 */
export function FitSurveyButton({ onClick, label = 'Fit Corridor', className = '' }) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      whileHover={reducedMotion ? undefined : { scale: 1.03 }}
      whileTap={reducedMotion ? undefined : { scale: 0.95 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring st-btn-crafted group inline-flex items-center gap-1.5 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2.5 py-1.5 text-[11px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M2.5 6 V2.5 H6 M12 2.5 H15.5 V6 M15.5 12 V15.5 H12 M6 15.5 H2.5 V12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5 12.8 C7.2 11.8 8 6.4 13 5.2" stroke="#B83F59" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <span>{label}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 8: Open Implementation Plan — unfolding engineering document
 */
export function ImplementationDocButton({ onClick, count = 0, active = false, className = '' }) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={reducedMotion ? undefined : { y: -1 }}
      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        active
          ? 'border-[#452637] bg-[#B83F59] text-[#FFFDFB]'
          : 'border-[#452637]/80 bg-[#B83F59] text-[#FFFDFB] hover:bg-[#9E324A] shadow-[0_6px_16px_rgba(184,63,89,0.2)]'
      } ${className}`}
    >
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M4 3.5 H12.5 L16 7 V16.5 H4 Z" fill="#FFFDFB" stroke="#452637" strokeWidth="1.35" strokeLinejoin="round" />
        <path d="M12.5 3.5 V7 H16" stroke="#452637" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M6.8 10 H13.2 M6.8 12.8 H11.5" stroke="#B83F59" strokeWidth="1.35" strokeLinecap="round" />
        <circle cx="13.5" cy="13.2" r="1.4" fill="#F5D9A6" stroke="#452637" strokeWidth="0.9" />
      </svg>
      <span>{count > 0 ? `Plan (${count})` : 'Implementation Plan'}</span>
    </motion.button>
  );
}

/**
 * Handcrafted Action 9: Freeze Baseline / Approve (RBAC Stamp)
 */
export function ApprovalStampButton({
  onClick,
  disabled = false,
  locked = false,
  approved = false,
  label = 'Approve',
  title,
  className = '',
}) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      disabled={disabled || locked}
      onClick={onClick}
      title={title}
      whileHover={reducedMotion || disabled || locked ? undefined : { y: -0.5 }}
      whileTap={reducedMotion || disabled || locked ? undefined : { scale: 0.96 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
        approved
          ? 'border-[#1B7A58]/50 bg-[#E8F8F1] text-[#0E7A56] cursor-default'
          : locked || disabled
            ? 'border-[#E3A7AF]/80 bg-[#FFF5F2] text-[#9A687A] cursor-not-allowed'
            : 'border-[#452637] bg-[#F5D9A6]/55 text-[#452637] hover:bg-[#F5D9A6] cursor-pointer'
      } ${className}`}
    >
      <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        {locked ? (
          <>
            <rect x="4" y="8.2" width="10" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
            <path d="M6.2 8.2 V6.2 C6.2 4.6 7.4 3.4 9 3.4 C10.6 3.4 11.8 4.6 11.8 6.2 V8.2" stroke="currentColor" strokeWidth="1.4" />
          </>
        ) : (
          <>
            <path d="M7.5 3.2 C7.5 2.4 8.2 2 9 2 C9.8 2 10.5 2.4 10.5 3.2 C10.5 4.8 9.8 6.5 9.8 8.2 H8.2 C8.2 6.5 7.5 4.8 7.5 3.2 Z" fill={approved ? '#0E7A56' : '#B83F59'} />
            <rect x="3.5" y="8.5" width="11" height="3.8" rx="1.4" stroke="currentColor" strokeWidth="1.35" fill="#FFFDFB" />
            <line x1="2.8" y1="14.6" x2="15.2" y2="14.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
      </svg>
      <span>{label}</span>
    </motion.button>
  );
}

/**
 * Suspended Highway Signboard Detail Tab (for bottom hanging rail)
 */
export function HangingDetailTab({ label, value, active = false, onClick }) {
  const reducedMotion = useReducedMotionPref();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={reducedMotion ? undefined : { y: 1.5 }}
      whileTap={reducedMotion ? undefined : { scale: 0.98 }}
      transition={TACTILE_SPRING}
      className={`st-focus-ring group relative inline-flex items-center gap-2.5 rounded-b-xl border-x border-b px-3.5 py-2 text-left transition-colors cursor-pointer ${
        active
          ? 'border-[#452637] bg-[#452637] text-[#FFFDFB] shadow-[0_8px_20px_rgba(69,38,55,0.2)]'
          : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFF5F2]'
      }`}
    >
      {/* Top hanging grommets */}
      <span
        className={`h-1.5 w-1.5 rounded-full border ${
          active ? 'border-[#F5D9A6] bg-[#B83F59]' : 'border-[#B83F59] bg-[#F5D9A6]'
        }`}
        aria-hidden="true"
      />
      <span className="text-xs font-semibold whitespace-nowrap">{label}</span>
      {value !== undefined && value !== null && (
        <span
          className={`font-mono text-[11px] tabular-nums ${
            active ? 'text-[#F5D9A6]' : 'text-[#9A687A]'
          }`}
        >
          {value}
        </span>
      )}
      <svg
        width="12"
        height="12"
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 transition-transform duration-200 ${active ? 'rotate-180' : ''}`}
      >
        <path
          d="M3.5 5.5 L7 9 L10.5 5.5"
          stroke={active ? '#F5D9A6' : '#B83F59'}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </motion.button>
  );
}

/**
 * Previous / Next segment stepping instrument
 */
export function SegmentNavArrows({ onPrev, onNext, disablePrev = false, disableNext = false }) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disablePrev}
        onClick={onPrev}
        aria-label="Previous corridor segment"
        className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M10 3.5 L5.5 8 L10 12.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button
        type="button"
        disabled={disableNext}
        onClick={onNext}
        aria-label="Next corridor segment"
        className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M6 3.5 L10.5 8 L6 12.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

/**
 * Clean precision close button for suspended sheets & split map
 */
export function CloseInstrumentButton({ onClick, ariaLabel = 'Close panel' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="group st-focus-ring st-btn-crafted flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] text-[#6E4458] hover:border-[#B83F59] hover:bg-[#FFE5E5] hover:text-[#452637] transition-colors cursor-pointer shrink-0"
    >
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="st-icon-close-x">
        <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/**
 * Bespoke miniature illustrated road-engineering treatment object glyph
 * Replaces generic SaaS icon boxes with recognizable physical infrastructure objects.
 */
export function TreatmentObjectGlyph({ conceptId, categoryId, size = 32 }) {
  const s = size;
  switch (conceptId) {
    case 'concept-speed-zones':
    case 'concept-speed-transitions':
    case 'concept-speed-limit-review':
    case 'concept-missing-sign-verification':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <line x1="18" y1="21" x2="18" y2="32" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="18" cy="13" r="9" fill="#FFFDFB" stroke="#B83F59" strokeWidth="2.6" />
          <text x="18" y="16.2" textAnchor="middle" fill="#452637" fontSize="8.5" fontWeight="800" fontFamily="monospace">
            {conceptId === 'concept-missing-sign-verification' ? '?' : '50'}
          </text>
        </svg>
      );
    case 'concept-speed-feedback':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <line x1="18" y1="24" x2="18" y2="33" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="8" y="8" width="20" height="16" rx="2.5" fill="#452637" stroke="#452637" strokeWidth="1.4" />
          <rect x="10.5" y="10.5" width="15" height="11" rx="1.2" fill="#2A1622" />
          <text x="18" y="18.2" textAnchor="middle" fill="#F5D9A6" fontSize="8" fontWeight="800" fontFamily="monospace">64</text>
          <path d="M12 6 L24 4" stroke="#B83F59" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'concept-gateway-treatments':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M6 31 L11 10 H25 L30 31" fill="#F2E4E4" stroke="#452637" strokeWidth="1.4" />
          <rect x="6" y="11" width="4.5" height="14" rx="1" fill="#FFFDFB" stroke="#B83F59" strokeWidth="1.5" />
          <rect x="25.5" y="11" width="4.5" height="14" rx="1" fill="#FFFDFB" stroke="#B83F59" strokeWidth="1.5" />
          <path d="M12 22 H24" stroke="#F5D9A6" strokeWidth="2.2" strokeDasharray="3 2" />
        </svg>
      );
    case 'concept-traffic-calming':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M5 29 L11 8 H25 L31 29 Z" fill="#F3E5E6" stroke="#452637" strokeWidth="1.3" />
          <line x1="10.5" y1="14" x2="25.5" y2="14" stroke="#B83F59" strokeWidth="2.2" />
          <line x1="9" y1="19" x2="27" y2="19" stroke="#F5D9A6" strokeWidth="2.4" />
          <line x1="7.5" y1="24" x2="28.5" y2="24" stroke="#B83F59" strokeWidth="2.2" />
        </svg>
      );
    case 'concept-crossing-facilities':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <rect x="5" y="11" width="26" height="14" rx="2" fill="#452637" />
          <rect x="7.5" y="13.5" width="3" height="9" rx="0.8" fill="#FFFDFB" />
          <rect x="13" y="13.5" width="3" height="9" rx="0.8" fill="#F5D9A6" />
          <rect x="18.5" y="13.5" width="3" height="9" rx="0.8" fill="#FFFDFB" />
          <rect x="24" y="13.5" width="3" height="9" rx="0.8" fill="#F5D9A6" />
        </svg>
      );
    case 'concept-ped-separation':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <rect x="5" y="8" width="14" height="20" rx="1.5" fill="#F3E5E6" stroke="#452637" strokeWidth="1.3" />
          <rect x="21" y="8" width="10" height="20" rx="1.5" fill="#FFE5E5" stroke="#B83F59" strokeWidth="1.4" />
          <line x1="19.5" y1="7" x2="19.5" y2="29" stroke="#452637" strokeWidth="2.2" />
          <circle cx="26" cy="14" r="2" fill="#452637" />
          <path d="M26 16.5 V22 M24 19 H28" stroke="#452637" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'concept-shoulder-improvements':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <rect x="5" y="8" width="6" height="20" rx="1" fill="#F5D9A6" stroke="#452637" strokeWidth="1.2" />
          <rect x="11" y="8" width="14" height="20" fill="#452637" opacity="0.88" />
          <rect x="25" y="8" width="6" height="20" rx="1" fill="#F5D9A6" stroke="#452637" strokeWidth="1.2" />
          <line x1="18" y1="11" x2="18" y2="25" stroke="#FFFDFB" strokeWidth="1.6" strokeDasharray="3.5 2.5" />
        </svg>
      );
    case 'concept-median-provision':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <rect x="5" y="7" width="26" height="22" rx="2" fill="#F3E5E6" stroke="#452637" strokeWidth="1.3" />
          <rect x="16" y="8.5" width="4" height="19" rx="1.5" fill="#B83F59" stroke="#452637" strokeWidth="1.1" />
          <line x1="18" y1="11" x2="18" y2="25" stroke="#F5D9A6" strokeWidth="1.2" strokeDasharray="2.5 2" />
        </svg>
      );
    case 'concept-junction-improvements':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M13 5 V31 M23 5 V14 H31 M23 22 H31 M23 22 V31" stroke="#452637" strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="24,15.5 29,18 24,20.5" fill="#F5D9A6" stroke="#B83F59" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );
    case 'concept-virtual-checkpoints':
    case 'concept-targeted-monitoring':
    case 'concept-enforcement-planning':
    case 'concept-compliance-assessment':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M7 29 L11 11 H25 L29 29" fill="#F3E5E6" stroke="#452637" strokeWidth="1.3" />
          <rect x="11" y="6" width="14" height="7" rx="1.6" fill="#452637" />
          <circle cx="15" cy="9.5" r="1.8" fill="#F5D9A6" />
          <circle cx="21" cy="9.5" r="1.4" fill="#B83F59" />
          <path d="M13 15 L10 26 M23 15 L26 26" stroke="#B83F59" strokeWidth="1.3" strokeDasharray="2.2 2" />
        </svg>
      );
    case 'concept-school-warning-signs':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <line x1="18" y1="23" x2="18" y2="32" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
          <polygon points="18,4.5 29,23 7,23" fill="#F5D9A6" stroke="#B83F59" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="18" cy="12.5" r="1.8" fill="#452637" />
          <path d="M15.5 19.5 L18 15 L20.5 19.5" stroke="#452637" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'concept-curve-warnings':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <rect x="6" y="9" width="24" height="16" rx="2" fill="#F5D9A6" stroke="#452637" strokeWidth="1.6" />
          <path d="M11 12.5 L16.5 17 L11 21.5 M19.5 12.5 L25 17 L19.5 21.5" stroke="#452637" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="18" y1="25" x2="18" y2="32" stroke="#452637" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'concept-directional-signage':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <line x1="16" y1="6" x2="16" y2="32" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M8 9 H25 L29 12.5 L25 16 H8 Z" fill="#452637" />
          <path d="M10 18.5 H23 L26 21.5 L23 24.5 H10 Z" fill="#F5D9A6" stroke="#452637" strokeWidth="1.2" />
        </svg>
      );
    case 'concept-lighting-assessments':
    case 'concept-visibility-verification':
    case 'concept-night-inspection-priorities':
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M12 32 V10 C12 7.5 14 6 17 6 H24" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="21.5" y="5" width="6.5" height="3.2" rx="1.4" fill="#B83F59" />
          <polygon points="24.5,8.5 16.5,29 31.5,29" fill="#F5D9A6" opacity="0.55" />
          <line x1="15" y1="29" x2="31" y2="29" stroke="#452637" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'concept-reflective-delineators':
    case 'concept-road-markings':
    default:
      return (
        <svg width={s} height={s} viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M6 30 L12 8 H24 L30 30" fill="#452637" opacity="0.88" />
          <line x1="18" y1="10" x2="18" y2="28" stroke="#FFFDFB" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="11.5" cy="14" r="2.1" fill="#F5D9A6" />
          <circle cx="10" cy="21" r="2.1" fill="#F5D9A6" />
          <circle cx="24.5" cy="14" r="2.1" fill="#B83F59" />
          <circle cx="26" cy="21" r="2.1" fill="#B83F59" />
          {categoryId === 'SIGNAGE' && <circle cx="18" cy="18" r="2" fill="#F5D9A6" />}
        </svg>
      );
  }
}
