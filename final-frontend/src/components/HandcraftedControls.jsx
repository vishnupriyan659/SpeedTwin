import React, { useState } from 'react';
import { motion } from 'motion/react';
import { MOTION_EASE } from '../motion/motionTokens.js';

/**
 * Handcrafted Multi-Tone Illustrated Navigation Icons (Bespoke Control Personalities)
 *
 * - Overview: curved highway ribbon whose miniature road markings illuminate & travel
 * - Explore: crafted cartographic compass whose needle rotates and releases a tiny champagne star
 * - Live Drive: miniature champagne sports coupe moving forward with acceleration lines
 * - Analytics: multi-tone safety bars & telemetry curve drawing itself with peak glint star
 * - Strategy: connected road branches illuminating sequentially toward champagne beacon
 * - Reports: illustrated dossier whose folded corner unfolds with a small champagne sparkle
 */
export const NavIllustratedIcon = React.memo(function NavIllustratedIcon({
  id,
  active = false,
  hovered = false,
  reducedMotion = false,
  size = 22,
}) {
  const engaged = active || hovered;
  const ink = active ? '#FFF8F8' : '#452637';
  const outline = active ? '#FFF5F6' : '#452637';
  const champagne = '#F5D9A6';
  const blush = active ? '#FFD5D5' : '#FFE8EA';
  const watermelon = active ? '#FFB3B8' : '#F58B91';
  const raspberry = active ? '#FFD5D5' : '#B83F59';

  if (id === 'overview') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        <rect
          x="2.5"
          y="3.5"
          width="19"
          height="17"
          rx="4.5"
          fill={active ? '#962E45' : '#FFE8EA'}
          stroke={outline}
          strokeWidth="1.4"
        />
        <path
          d="M5.5 17.5C7 12.2 13.5 13 15.2 7.8C15.8 6 17.2 5.4 18.6 5.4"
          stroke="#452637"
          strokeWidth="4.3"
          strokeLinecap="round"
        />
        {/* Miniature road marking draws itself cleanly along the highway (single pass, no loop) */}
        <motion.path
          d="M5.5 17.5C7 12.2 13.5 13 15.2 7.8C15.8 6 17.2 5.4 18.6 5.4"
          stroke={engaged ? '#FFF7E4' : champagne}
          strokeWidth={engaged ? '1.75' : '1.4'}
          strokeLinecap="round"
          strokeDasharray="2.2 2.8"
          initial={false}
          animate={
            reducedMotion
              ? { pathLength: 1, opacity: 1 }
              : hovered
                ? { pathLength: [0.05, 1], opacity: [0.6, 1] }
                : { pathLength: 1, opacity: 1 }
          }
          transition={{ duration: 0.42, ease: MOTION_EASE.expo }}
        />
        <motion.circle
          r="2.4"
          fill={active ? champagne : '#B83F59'}
          stroke={active ? '#452637' : '#FFF8F8'}
          strokeWidth="1.2"
          initial={false}
          animate={
            reducedMotion
              ? { cx: active ? 15.2 : 8.5, cy: active ? 7.8 : 13.4 }
              : hovered
                ? { cx: [7.2, 13.2, 17.4], cy: [14.8, 10.6, 5.8] }
                : { cx: active ? 15.2 : 8.5, cy: active ? 7.8 : 13.4 }
          }
          transition={{ duration: 0.52, ease: MOTION_EASE.expo }}
        />
      </svg>
    );
  }

  if (id === 'explore') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        <circle
          cx="12"
          cy="12"
          r="8.8"
          fill={champagne}
          stroke={outline}
          strokeWidth="1.45"
        />
        <circle
          cx="12"
          cy="12"
          r="6.5"
          fill={active ? '#FFF4F4' : '#FFF7F7'}
          stroke={active ? '#B83F59' : '#E3A7AF'}
          strokeWidth="0.9"
        />
        <path
          d="M12 4.6V6M12 18V19.4M4.6 12H6M18 12H19.4"
          stroke="#452637"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        {/* Compass needle rotates smoothly */}
        <motion.g
          style={{ transformOrigin: '12px 12px' }}
          animate={reducedMotion ? undefined : { rotate: hovered ? 52 : active ? 18 : 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 18 }}
        >
          <path d="M12 6.5L14.1 12L12 11.1L9.9 12L12 6.5Z" fill="#B83F59" />
          <path d="M12 17.5L9.9 12L12 12.9L14.1 12L12 17.5Z" fill="#452637" />
          <circle cx="12" cy="12" r="1.25" fill={champagne} stroke="#452637" strokeWidth="0.8" />
        </motion.g>
        {/* Small star released from compass north rim on hover */}
        <motion.path
          d="M19.2 3.2L19.7 4.7L21.2 5.2L19.7 5.7L19.2 7.2L18.7 5.7L17.2 5.2L18.7 4.7L19.2 3.2Z"
          fill={champagne}
          stroke="#452637"
          strokeWidth="0.55"
          initial={false}
          animate={
            reducedMotion
              ? { opacity: active ? 1 : 0 }
              : hovered
                ? { opacity: [0, 1, 1], scale: [0.4, 1.15, 1], x: [0, 1.5], y: [0, -1.5] }
                : { opacity: 0, scale: 0.4, x: 0, y: 0 }
          }
          transition={{ duration: 0.36, ease: MOTION_EASE.expo }}
        />
      </svg>
    );
  }

  if (id === 'live-drive') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        <rect x="2.2" y="15.4" width="19.6" height="4.4" rx="2.2" fill="#452637" />
        <path
          d="M5 17.6H8.6M12 17.6H15.6M18.6 17.6H19.6"
          stroke={champagne}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Acceleration lines appear behind coupe as it moves forward */}
        <motion.g
          initial={false}
          animate={
            reducedMotion
              ? { opacity: 0 }
              : hovered
                ? { opacity: [0, 1, 0.9], x: [-2, 0] }
                : { opacity: 0, x: -2 }
          }
          transition={{ duration: 0.28, ease: MOTION_EASE.out }}
        >
          <path d="M0.4 10.6H3.2" stroke={champagne} strokeWidth="1.15" strokeLinecap="round" />
          <path d="M-0.4 12.6H2.8" stroke={watermelon} strokeWidth="1.15" strokeLinecap="round" />
        </motion.g>
        <motion.g
          animate={reducedMotion ? undefined : { x: hovered ? 2.8 : active ? 1 : 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 20 }}
        >
          <path
            d="M18.6 11.4L22.2 9.9V13.6L18.6 12.6Z"
            fill="#FFF7E4"
            opacity={engaged ? 0.88 : 0.2}
          />
          <path
            d="M4.2 12.2L6.6 8.3C7.2 7.5 8.1 7 9.2 7H13.4C14.5 7 15.5 7.5 16.2 8.4L18.6 11.1C19.2 11.4 19.6 12 19.6 12.7V13.7C19.6 14.3 19.1 14.8 18.5 14.8H4.6C4 14.8 3.5 14.3 3.5 13.7V13.1C3.5 12.7 3.8 12.3 4.2 12.2Z"
            fill={champagne}
            stroke="#452637"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path d="M7.6 10.6L8.8 8.6H13.2L14.8 10.6H7.6Z" fill="#452637" />
          <rect x="3.9" y="11.7" width="1.5" height="1.8" rx="0.5" fill="#B83F59" />
          <circle cx="7.4" cy="14.7" r="2.1" fill="#452637" stroke={blush} strokeWidth="0.9" />
          <circle cx="15.8" cy="14.7" r="2.1" fill="#452637" stroke={blush} strokeWidth="0.9" />
        </motion.g>
      </svg>
    );
  }

  if (id === 'analytics') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        <rect
          x="2.8"
          y="3.2"
          width="18.4"
          height="17.6"
          rx="4"
          fill={active ? '#962E45' : '#FFF4F4'}
          stroke={outline}
          strokeWidth="1.35"
        />
        {/* Three chart columns rise sequentially from baseline on hover */}
        <motion.rect
          x="6"
          y="13.2"
          width="2.6"
          height="4.8"
          rx="1"
          fill={watermelon}
          style={{ transformOrigin: '7.3px 18px' }}
          initial={false}
          animate={
            reducedMotion
              ? { scaleY: 1 }
              : hovered
                ? { scaleY: [0.22, 1.08, 1] }
                : { scaleY: 1 }
          }
          transition={{ duration: 0.3, delay: 0, ease: MOTION_EASE.expo }}
        />
        <motion.rect
          x="10.7"
          y="10.4"
          width="2.6"
          height="7.6"
          rx="1"
          fill={champagne}
          stroke="#452637"
          strokeWidth="0.6"
          style={{ transformOrigin: '12px 18px' }}
          initial={false}
          animate={
            reducedMotion
              ? { scaleY: 1 }
              : hovered
                ? { scaleY: [0.18, 1.08, 1] }
                : { scaleY: 1 }
          }
          transition={{ duration: 0.32, delay: hovered ? 0.06 : 0, ease: MOTION_EASE.expo }}
        />
        <motion.rect
          x="15.4"
          y="7.8"
          width="2.6"
          height="10.2"
          rx="1"
          fill={active ? '#FFD5D5' : '#B83F59'}
          style={{ transformOrigin: '16.7px 18px' }}
          initial={false}
          animate={
            reducedMotion
              ? { scaleY: 1 }
              : hovered
                ? { scaleY: [0.15, 1.08, 1] }
                : { scaleY: 1 }
          }
          transition={{ duration: 0.34, delay: hovered ? 0.12 : 0, ease: MOTION_EASE.expo }}
        />
        {/* Chart draws itself and produces a peak glint */}
        <motion.path
          d="M5.6 11.4L9.6 8.6L13.2 9.8L17.8 5.6"
          stroke={active ? champagne : '#452637'}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={
            reducedMotion
              ? { pathLength: 1 }
              : hovered
                ? { pathLength: [0.05, 1] }
                : { pathLength: 1 }
          }
          transition={{ duration: 0.48, ease: MOTION_EASE.expo }}
        />
        <motion.path
          d="M17.8 3.1L18.3 4.8L20 5.3L18.3 5.8L17.8 7.5L17.3 5.8L15.6 5.3L17.3 4.8L17.8 3.1Z"
          fill={champagne}
          stroke="#452637"
          strokeWidth="0.6"
          style={{ transformOrigin: '17.8px 5.3px' }}
          animate={
            reducedMotion
              ? { scale: 1 }
              : hovered
                ? { scale: [0.5, 1.35, 1.05], rotate: [0, 35, 18] }
                : { scale: 0.85, rotate: 0 }
          }
          transition={{ duration: 0.42, delay: hovered ? 0.14 : 0 }}
        />
      </svg>
    );
  }

  if (id === 'strategy') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        {/* Connected road branches unfold & illuminate sequentially on hover */}
        <motion.path
          d="M4.8 18.8V12.6C4.8 10.6 6.4 9.2 8.6 9.2H12"
          stroke={ink}
          strokeWidth="2.4"
          strokeLinecap="round"
          initial={false}
          animate={
            reducedMotion
              ? { pathLength: 1, opacity: 1 }
              : hovered
                ? { pathLength: [0.15, 1], opacity: [0.45, 1] }
                : { pathLength: 1, opacity: 1 }
          }
          transition={{ duration: 0.24, ease: MOTION_EASE.expo }}
        />
        <motion.path
          d="M12 9.2L17.8 15.2"
          stroke={watermelon}
          strokeWidth="2.1"
          strokeLinecap="round"
          initial={false}
          animate={
            reducedMotion
              ? { pathLength: 1, opacity: 1 }
              : hovered
                ? { pathLength: [0.05, 1], opacity: [0.35, 1] }
                : { pathLength: 1, opacity: 1 }
          }
          transition={{ duration: 0.26, delay: hovered ? 0.1 : 0, ease: MOTION_EASE.expo }}
        />
        <motion.path
          d="M12 9.2L18.2 5.4"
          stroke={active ? champagne : '#B83F59'}
          strokeWidth="2.6"
          strokeLinecap="round"
          initial={false}
          animate={
            reducedMotion
              ? { pathLength: 1, opacity: 1 }
              : hovered
                ? { pathLength: [0.05, 1], opacity: [0.3, 1] }
                : { pathLength: 1, opacity: 1 }
          }
          transition={{ duration: 0.28, delay: hovered ? 0.18 : 0, ease: MOTION_EASE.expo }}
        />
        <circle cx="4.8" cy="18.8" r="2.1" fill={blush} stroke={outline} strokeWidth="1.2" />
        <motion.circle
          cx="17.8"
          cy="15.2"
          r="2"
          fill={watermelon}
          stroke={outline}
          strokeWidth="1.15"
          animate={reducedMotion ? undefined : { scale: hovered ? [1, 1.25, 1] : 1 }}
          transition={{ duration: 0.3, delay: hovered ? 0.12 : 0 }}
        />
        <motion.circle
          cx="18.2"
          cy="5.4"
          r="2.6"
          fill={champagne}
          stroke="#452637"
          strokeWidth="1.25"
          animate={reducedMotion ? undefined : { scale: hovered ? [1, 1.32, 1.1] : 1 }}
          transition={{ duration: 0.34, delay: hovered ? 0.2 : 0 }}
        />
      </svg>
    );
  }

  // Reports: paper corner unfolds with a small sparkle
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <path
        d="M5.5 3.4H13.6L18.5 8.3V19.2C18.5 19.9 17.9 20.5 17.2 20.5H5.5C4.8 20.5 4.2 19.9 4.2 19.2V4.7C4.2 4 4.8 3.4 5.5 3.4Z"
        fill={active ? '#FFF5F6' : '#FFF7F7'}
        stroke={outline}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <motion.path
        d="M13.4 3.5V8.4H18.3Z"
        fill={champagne}
        stroke="#452637"
        strokeWidth="1.2"
        strokeLinejoin="round"
        style={{ transformOrigin: '13.4px 8.4px' }}
        animate={
          reducedMotion
            ? undefined
            : {
                scale: hovered ? 1.22 : 1,
                rotate: hovered ? -10 : 0,
              }
        }
        transition={{ type: 'spring', stiffness: 360, damping: 18 }}
      />
      {/* Small champagne sparkle above unfolding corner */}
      <motion.path
        d="M19.2 2.4L19.6 3.7L20.9 4.1L19.6 4.5L19.2 5.8L18.8 4.5L17.5 4.1L18.8 3.7L19.2 2.4Z"
        fill={champagne}
        stroke="#452637"
        strokeWidth="0.5"
        initial={false}
        animate={
          reducedMotion
            ? { opacity: 0 }
            : hovered
              ? { opacity: [0, 1, 1], scale: [0.4, 1.2, 1] }
              : { opacity: 0, scale: 0.4 }
        }
        transition={{ duration: 0.34, delay: hovered ? 0.08 : 0 }}
      />
      <rect x="7" y="7.6" width="4.4" height="2" rx="1" fill={raspberry === '#FFD5D5' ? '#B83F59' : raspberry} />
      <motion.path
        d="M7 12.6H15.4"
        stroke="#452637"
        strokeWidth="1.45"
        strokeLinecap="round"
        opacity="0.82"
        initial={false}
        animate={
          reducedMotion
            ? { pathLength: 1 }
            : hovered
              ? { pathLength: [0.1, 1] }
              : { pathLength: 1 }
        }
        transition={{ duration: 0.3, delay: hovered ? 0.05 : 0, ease: MOTION_EASE.expo }}
      />
      <motion.path
        d="M7 15.8H12.8"
        stroke="#452637"
        strokeWidth="1.45"
        strokeLinecap="round"
        opacity="0.82"
        initial={false}
        animate={
          reducedMotion
            ? { pathLength: 1 }
            : hovered
              ? { pathLength: [0.1, 1] }
              : { pathLength: 1 }
        }
        transition={{ duration: 0.3, delay: hovered ? 0.14 : 0, ease: MOTION_EASE.expo }}
      />
    </svg>
  );
});

/**
 * Handcrafted "Review Segments" Primary Action
 *
 * Illustrated road marking travels smoothly across the action ending in a champagne sparkle.
 */
export function ReviewSegmentsAction({
  onClick,
  label = 'Review segments',
  count,
  reducedMotion = false,
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      data-sparkle-variant="review"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="group st-interactive st-focus-ring relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-[9px] border border-[#9E324A] bg-[#B83F59] px-3.5 py-2.5 text-left text-[#FFF7F7] shadow-sm hover:bg-[#9E324A] cursor-pointer"
    >
      {/* Travelling illustrated road marking & tiny champagne coupe gliding across the bottom strip */}
      {!reducedMotion && (
        <>
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={hovered ? { x: ['-100%', '120%'], opacity: [0, 0.95, 0] } : { x: '-100%', opacity: 0 }}
            transition={{ duration: 0.56, ease: MOTION_EASE.expo }}
            className="pointer-events-none absolute inset-x-0 bottom-[2px] h-[2px] w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#F5D9A6] to-[#FFF8EC]"
          />
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={
              hovered
                ? { x: ['-26px', '230px'], opacity: [0, 1, 1, 0] }
                : { x: '-26px', opacity: 0 }
            }
            transition={{ duration: 0.72, ease: MOTION_EASE.expo }}
            className="pointer-events-none absolute bottom-[2px] left-0 z-10 flex items-center"
          >
            <svg width="20" height="8" viewBox="0 0 20 8" fill="none">
              <path
                d="M1.2 4.8L3.4 2.5C4.2 1.8 5.2 1.4 6.5 1.4H11.6C13.2 1.4 14.4 2 15.4 3.1L17.6 3.7C18.4 3.9 18.8 4.5 18.8 5.2V6H1.2V4.8Z"
                fill="#F5D9A6"
                stroke="#452637"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              <rect x="2.2" y="4.3" width="14.6" height="1" fill="#F58B91" opacity="0.85" />
              <path d="M5.4 3.7L6.8 2.1H11.4L13.1 3.7H5.4Z" fill="#452637" />
              <circle cx="5.2" cy="6.2" r="1.4" fill="#452637" stroke="#FFE5E5" strokeWidth="0.55" />
              <circle cx="14.5" cy="6.2" r="1.4" fill="#452637" stroke="#FFE5E5" strokeWidth="0.55" />
            </svg>
          </motion.span>
        </>
      )}

      <div className="relative z-10 flex min-w-0 items-center gap-2.5">
        <svg
          width="30"
          height="18"
          viewBox="0 0 30 18"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M1 14.5L7.5 3.5H23.5L29 14.5H1Z" fill="#452637" />
          <path d="M4 13.5L9.2 4.5" stroke="#FFB3B8" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
          <path d="M26 13.5L21.5 4.5" stroke="#FFB3B8" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
          <path
            d="M15.2 14.2V4.2"
            stroke="#F5D9A6"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="2.5 3"
            className="st-road-lane-dash"
          />
        </svg>

        <div className="min-w-0">
          <div className="text-[13px] font-semibold leading-tight tracking-[-0.01em] text-[#FFF7F7]">
            {label}
          </div>
          {typeof count === 'number' && count > 0 && (
            <div className="st-type-num mt-0.5 text-[11px] font-medium text-[#FFE5E5]">
              {count} flagged for attention
            </div>
          )}
        </div>
      </div>

      {/* Arrow ending in a subtle champagne star glint */}
      <span className="relative z-10 flex items-center gap-1 shrink-0">
        <motion.svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          initial={false}
          animate={
            reducedMotion
              ? { opacity: 0.7 }
              : hovered
                ? { opacity: [0.3, 1], scale: [0.6, 1.2, 1], rotate: [0, 30] }
                : { opacity: 0.35, scale: 0.75, rotate: 0 }
          }
          transition={{ duration: 0.38, delay: hovered ? 0.14 : 0 }}
        >
          <path
            d="M6 0.8C6.5 3.8 8.2 5.5 11.2 6C8.2 6.5 6.5 8.2 6 11.2C5.5 8.2 3.8 6.5 0.8 6C3.8 5.5 5.5 3.8 6 0.8Z"
            fill="#F5D9A6"
          />
        </motion.svg>
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          aria-hidden="true"
          className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1"
        >
          <path
            d="M3 9H14.2M14.2 9L9.8 4.8M14.2 9L9.8 13.2"
            stroke="#F5D9A6"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </button>
  );
}

/**
 * Handcrafted "Open Full Evidence" Action (Unfolding dossier + champagne glint)
 */
export function OpenEvidenceAction({ onClick, label = 'Open full evidence' }) {
  return (
    <button
      type="button"
      data-sparkle-variant="reports"
      onClick={onClick}
      className="group st-interactive st-focus-ring st-champagne-glint relative flex w-full items-center justify-between gap-2.5 overflow-hidden rounded-[9px] border border-[#9E324A] bg-[#B83F59] px-3.5 py-2.5 text-[#FFF7F7] shadow-sm hover:bg-[#9E324A] cursor-pointer"
    >
      <span className="relative z-10 flex items-center gap-2.5">
        <svg width="17" height="17" viewBox="0 0 17 17" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M3.5 2.5H9.8L13.5 6.2V14C13.5 14.4 13.1 14.8 12.7 14.8H3.5C3.1 14.8 2.7 14.4 2.7 14V3.3C2.7 2.9 3.1 2.5 3.5 2.5Z"
            stroke="#FFF7F7"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M9.6 2.6V6.3H13.3"
            stroke="#F5D9A6"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="origin-[11.4px_4.4px] transition-transform duration-200 group-hover:scale-115"
          />
          <path d="M5.2 9.4H10.8M5.2 12H8.8" stroke="#FFE5E5" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        <span className="font-display text-[13px] font-semibold tracking-[-0.01em]">{label}</span>
      </span>

      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="relative z-10 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
      >
        <path
          d="M4.5 11.5L11.5 4.5M11.5 4.5H6.2M11.5 4.5V9.8"
          stroke="#F5D9A6"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/**
 * Highway Direction Signage Corridor Selector
 *
 * - Miniature directional light travels cleanly through the road lane symbol on hover/select
 * - Animated miniature champagne sports coupe glides smoothly between active corridors
 * - Tagged `data-sparkle-variant="highway"` for viewport-level road-inspired sparkles
 */
export function HighwaySignageSelector({
  corridors = [],
  activeCorridorId,
  onSelect,
  reducedMotion = false,
  layoutScope = 'desktop',
}) {
  const [hoveredCorridorId, setHoveredCorridorId] = useState(null);

  if (!corridors.length) return null;

  return (
    <div role="tablist" aria-label="Select highway corridor" className="relative">
      <div className="grid grid-cols-2 gap-2">
        {corridors.map((c) => {
          const isSelected = c.id === activeCorridorId;
          const isHovered = c.id === hoveredCorridorId;
          const isNH = c.code?.startsWith('NH');
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              data-sparkle-variant="highway"
              aria-selected={isSelected}
              onMouseEnter={() => setHoveredCorridorId(c.id)}
              onMouseLeave={() => setHoveredCorridorId((prev) => (prev === c.id ? null : prev))}
              onClick={() => onSelect(c.id)}
              className={`group st-focus-ring relative flex flex-col justify-between overflow-hidden rounded-[9px] border px-3 py-2.5 text-left transition-colors duration-200 cursor-pointer ${
                isSelected
                  ? 'border-[#B83F59] bg-[#FFB3B8] text-[#452637] shadow-xs'
                  : 'border-[#E3A7AF] bg-[#FFE5E5] text-[#6E4458] hover:border-[#F58B91] hover:bg-[#FFD5D5] hover:text-[#452637]'
              }`}
            >
              {/* Top gantry route plaque bar */}
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <svg width="13" height="14" viewBox="0 0 13 14" fill="none" aria-hidden="true" className="shrink-0">
                    <path
                      d={
                        isNH
                          ? 'M2 2.2H11V8.4C11 10.6 8.8 12.2 6.5 12.9C4.2 12.2 2 10.6 2 8.4V2.2Z'
                          : 'M2 2.2H11V11.8H2V2.2Z'
                      }
                      stroke={isSelected ? '#B83F59' : '#6E4458'}
                      strokeWidth="1.3"
                      fill={isSelected ? '#F5D9A6' : 'none'}
                    />
                    <path
                      d="M4.2 5.4H8.8"
                      stroke={isSelected ? '#452637' : '#6E4458'}
                      strokeWidth="1.1"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-sign text-[15px] font-bold tracking-[0.04em] text-[#452637] whitespace-nowrap">
                    {c.code}
                  </span>
                </span>

                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                  className={`shrink-0 transition-transform duration-200 ${
                    isSelected
                      ? 'text-[#B83F59] translate-x-0.5'
                      : 'text-[#6E4458] group-hover:translate-x-0.5'
                  }`}
                >
                  <path
                    d="M2.2 6H9.6M9.6 6L6.6 3.2M9.6 6L6.6 8.8"
                    stroke="currentColor"
                    strokeWidth="1.45"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              {/* Destination & Distance */}
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-[#452637]/85">
                  {c.endLabel}
                </span>
                <span className="st-type-num shrink-0 text-[10.5px] font-semibold text-[#6E4458]">
                  {c.lengthKm} km
                </span>
              </div>

              {/* Miniature Highway Lane Strip with Directional Light Pulse + Gliding Sports Coupe */}
              <div className="relative mt-2 h-[10px] w-full overflow-hidden">
                <svg width="100%" height="10" viewBox="0 0 116 10" preserveAspectRatio="none" aria-hidden="true" className="block">
                  <line
                    x1="0"
                    y1="5"
                    x2="116"
                    y2="5"
                    stroke={isSelected ? '#B83F59' : '#D99BA5'}
                    strokeWidth="1.15"
                    strokeDasharray="4 4"
                    opacity={isSelected ? 0.7 : 0.75}
                  />
                </svg>
                {/* Miniature directional light travelling through the road symbol */}
                {!reducedMotion && (isHovered || isSelected) && (
                  <motion.span
                    key={`road-light-${c.id}-${isSelected ? 'sel' : 'hov'}`}
                    aria-hidden="true"
                    initial={{ x: -24, opacity: 0 }}
                    animate={{ x: 118, opacity: [0, 1, 0.9, 0] }}
                    transition={{ duration: 0.62, ease: MOTION_EASE.expo }}
                    className="pointer-events-none absolute left-0 top-1/2 h-[2.5px] w-7 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-[#F5D9A6] to-[#FFF9EE]"
                  />
                )}
                {isSelected && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : `st-route-vehicle-${layoutScope}`}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 380, damping: 30, mass: 0.7 }
                    }
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 flex items-center"
                  >
                    <svg width="20" height="10" viewBox="0 0 20 10" fill="none">
                      <path
                        d="M1.5 3.2C1.5 2 2.8 1.5 4.5 1.5H13.5C15.8 1.5 17.8 2.6 18.4 5C17.8 7.4 15.8 8.5 13.5 8.5H4.5C2.8 8.5 1.5 8 1.5 6.8V3.2Z"
                        fill="#F5D9A6"
                        stroke="#452637"
                        strokeWidth="1"
                      />
                      <rect x="2.2" y="4.2" width="14.2" height="1.6" fill="#F58B91" opacity="0.85" />
                      <path d="M9.8 2.6C11.4 2.8 12.6 3.7 13 5C12.6 6.3 11.4 7.2 9.8 7.4V2.6Z" fill="#452637" />
                      <rect x="4.5" y="3" width="3.5" height="4" rx="0.8" fill="#452637" opacity="0.85" />
                      <circle cx="17.2" cy="5" r="0.9" fill="#FFF8EE" />
                    </svg>
                  </motion.span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Handcrafted Play Tour Control
 *
 * Miniature car headlights visibly illuminate right before gliding forward along the lane!
 */
export function PlayTourControl({
  playing = false,
  onToggle,
  reducedMotion = false,
  progressKey = 'tour',
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      data-sparkle-variant="play-tour"
      onClick={onToggle}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={playing ? 'Pause corridor tour' : 'Play corridor tour'}
      aria-label={playing ? 'Pause corridor tour' : 'Play corridor tour'}
      className={`group st-interactive st-focus-ring relative flex h-8 items-center gap-2 overflow-hidden rounded-[8px] border px-2.5 text-[11.5px] font-medium cursor-pointer whitespace-nowrap ${
        playing
          ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
          : 'border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFB3B8]'
      }`}
    >
      {playing && !reducedMotion && (
        <motion.span
          key={progressKey}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 2.6, ease: 'linear' }}
          style={{ transformOrigin: '0% 50%' }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[#F5D9A6]"
        />
      )}

      <span className="relative z-10 flex h-4 w-[26px] items-center justify-center shrink-0">
        {playing ? (
          <svg width="20" height="14" viewBox="0 0 20 14" fill="none" aria-hidden="true">
            <path d="M1 12.2H19" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="3 2.5" opacity="0.8" />
            <rect x="5.5" y="2.2" width="2.8" height="7.4" rx="0.9" fill="#FFF7F7" />
            <rect x="11.5" y="2.2" width="2.8" height="7.4" rx="0.9" fill="#FFF7F7" />
          </svg>
        ) : (
          <svg width="26" height="14" viewBox="0 0 26 14" fill="none" aria-hidden="true" className="overflow-visible">
            <path d="M1 12H25" stroke="#452637" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
            <path
              d="M2.5 12H23.5"
              stroke="#B83F59"
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeDasharray="2.5 3.5"
              className="st-road-lane-dash opacity-80"
            />
            <motion.g
              initial={false}
              animate={reducedMotion ? undefined : { x: hovered ? 3.2 : 0 }}
              transition={{
                duration: 0.28,
                delay: hovered ? 0.1 : 0,
                ease: MOTION_EASE.expo,
              }}
            >
              {/* Headlight illumination cone flashes ON before movement */}
              <motion.path
                d="M17.2 4.3L23.5 2.0V9.8L17.2 7.5Z"
                fill="#FFF8DF"
                initial={false}
                animate={reducedMotion ? { opacity: 0 } : { opacity: hovered ? [0, 0.92, 0.72] : 0 }}
                transition={{ duration: 0.2 }}
              />
              <path
                d="M2.8 4.4C2.8 3.3 4 2.8 5.6 2.8H13.4C15.5 2.8 17.3 3.9 17.8 5.9C17.3 7.9 15.5 9 13.4 9H5.6C4 9 2.8 8.5 2.8 7.4V4.4Z"
                fill="#F5D9A6"
                stroke="#452637"
                strokeWidth="1"
              />
              <rect x="3.4" y="5.1" width="13.4" height="1.6" fill="#F58B91" opacity="0.85" />
              <path d="M10.2 3.8C11.6 4 12.6 4.8 13 5.9C12.6 7 11.6 7.8 10.2 8V3.8Z" fill="#452637" />
              <rect x="5.4" y="4.2" width="3" height="3.4" rx="0.7" fill="#452637" opacity="0.85" />
              <circle cx="17.8" cy="5.9" r="0.95" fill={hovered ? '#FFFDF8' : '#B83F59'} />
            </motion.g>
          </svg>
        )}
      </span>

      <span className="relative z-10 hidden sm:inline font-display font-semibold tracking-[-0.01em]">
        {playing ? 'Pause' : 'Play tour'}
      </span>
    </button>
  );
}

/**
 * Handcrafted Illustrated Magnifying Glass for Search (Deep Berry & Champagne)
 */
export function IllustratedSearchLens({ active = false, className = '' }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-rotate-12 ${className}`}
    >
      <circle
        cx="7"
        cy="7"
        r="4.6"
        fill={active ? '#F5D9A6' : '#FFE5E5'}
        stroke={active ? '#B83F59' : '#452637'}
        strokeWidth="1.5"
      />
      <path
        d="M5.1 5.4C5.6 4.7 6.4 4.3 7.3 4.3"
        stroke="#FFF8F8"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M10.7 10.7L14.2 14.2"
        stroke={active ? '#B83F59' : '#452637'}
        strokeWidth="1.85"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Handcrafted Cartographic Surface Glyphs (Street | Satellite | 3D Extruded Geography)
 *
 * In 3D mode, the illustrated isometric building smoothly rises into perspective on hover/select.
 */
export function SurfaceModeGlyph({ mode, active = false }) {
  const stroke = active ? '#FFF7F7' : '#452637';
  const accent = active ? '#F5D9A6' : '#B83F59';

  if (mode === '3d') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
        {/* Back taller isometric building rises gently into 3D perspective */}
        <g
          style={{ transformOrigin: '8.4px 13.4px' }}
          className={`transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            active
              ? '-translate-y-[0.8px] scale-y-[1.07]'
              : 'group-hover:-translate-y-[1.2px] group-hover:scale-y-[1.09]'
          }`}
        >
          <path
            d="M8.4 2.2L13 4.4V11.2L8.4 13.4L3.8 11.2V4.4L8.4 2.2Z"
            fill={active ? '#F5D9A6' : '#FFE5E5'}
            stroke={stroke}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M8.4 2.2L13 4.4L8.4 6.6L3.8 4.4L8.4 2.2Z"
            fill={active ? '#FFF7E8' : '#F5D9A6'}
            stroke={stroke}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path
            d="M8.4 6.6L13 4.4V11.2L8.4 13.4V6.6Z"
            fill={active ? '#9E324A' : '#FFB3B8'}
            stroke={stroke}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
        </g>
        {/* Front smaller neighbouring building rises slightly after */}
        <g
          style={{ transformOrigin: '4.6px 14.4px' }}
          className="transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-[0.7px]"
        >
          <path
            d="M4.6 8.3L7.2 9.5V13.3L4.6 14.4L2.1 13.2V9.5L4.6 8.3Z"
            fill={accent}
            stroke={stroke}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  }

  if (mode === 'satellite') {
    return (
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
        <circle
          cx="7.5"
          cy="7.5"
          r="4.5"
          fill={active ? '#962E45' : '#FFE5E5'}
          stroke={stroke}
          strokeWidth="1.3"
        />
        {/* Orbiting satellite ring tilts gently on hover/select */}
        <g
          style={{ transformOrigin: '7.5px 7.5px' }}
          className={`transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            active ? 'rotate-10' : 'group-hover:rotate-14'
          }`}
        >
          <ellipse
            cx="7.5"
            cy="7.5"
            rx="6.6"
            ry="2.3"
            transform="rotate(-24 7.5 7.5)"
            stroke={accent}
            strokeWidth="1.2"
          />
          <circle cx="11.6" cy="5.2" r="1.3" fill={active ? '#F5D9A6' : '#B83F59'} />
        </g>
      </svg>
    );
  }

  // Street folded map: panels gently unfold outward on hover/select
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true" className="shrink-0 overflow-visible">
      <g
        style={{ transformOrigin: '7.5px 7.7px' }}
        className={`transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          active ? 'scale-x-[1.06]' : 'group-hover:scale-x-[1.11]'
        }`}
      >
        <path
          d="M2.2 4.6L5.6 3.2L9.4 4.6L12.8 3.2V10.8L9.4 12.2L5.6 10.8L2.2 12.2V4.6Z"
          fill={active ? '#962E45' : '#FFE5E5'}
          stroke={stroke}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <path d="M5.6 3.2V10.8M9.4 4.6V12.2" stroke={accent} strokeWidth="1.15" opacity="0.85" />
        <path
          d="M3.6 9.3C5.3 8.2 7.2 7.2 11.2 6.3"
          stroke={active ? '#F5D9A6' : '#B83F59'}
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeDasharray="1.6 1.5"
        />
      </g>
    </svg>
  );
}
