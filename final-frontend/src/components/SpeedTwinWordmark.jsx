import React, { forwardRef, useId, useImperativeHandle, useRef } from 'react';

/**
 * SpeedTwin Original Bespoke SVG Wordmark
 *
 * Handcrafted upright vector lettering designed exclusively for SpeedTwin:
 * - Upright, softly sculpted medium-to-bold strokes with gentle rounded terminals
 * - Carefully controlled optical spacing for clarity at both cinematic scale and compact 23px header scale
 * - Distinctive capital `S` with a subtle champagne broken road-marking curve nestled along its S-bend
 * - Harmoniously paired twin `e` + `e` counter geometry sharing a unified optical crossbar rhythm
 * - Distinctive capital `T` with softly flared rounded-terminal crossbar in rich raspberry (#B83F59)
 * - Clean road-reflector champagne dot crowning the `i`
 * - Integrated subtle road-marking signature line beneath `eedTwin` (within the descender zone,
 *   adding zero height) with a travelling champagne light reflection and brief four-point end glint
 *   triggered upon cinematic landing and on header hover
 *
 * Colour system:
 * - "Speed": Deep Blackberry (#452637)
 * - "Twin": Rich Raspberry (#B83F59)
 * - Signature road detail & reflection: Restrained Champagne (#F5D9A6)
 *
 * Shared identical vector geometry across intro and floating header so the single-wordmark
 * FLIP transition docks with zero typography shift or ghosting.
 */
export const WORDMARK_VIEWBOX = '0 0 392 84';
export const WORDMARK_ASPECT = 392 / 84;

export const SpeedTwinWordmark = forwardRef(function SpeedTwinWordmark(
  {
    variant = 'header',
    animated = false,
    justLanded = false,
    className = '',
    style,
  },
  ref
) {
  const uid = useId().replace(/:/g, '');
  const maskId = `st-wm-mask-${uid}`;
  const titleId = `st-wm-title-${uid}`;

  const clipMaskRectRef = useRef(null);
  const sRoadDashRef = useRef(null);
  const baseRoadGlowRef = useRef(null);
  const endReflectionRef = useRef(null);
  const iDotRef = useRef(null);

  useImperativeHandle(ref, () => ({
    setIntroProgress({
      reveal = 1,
      roadTrace = 1,
      dotScale = 1,
      dotOpacity = 1,
      shimmerT = 0,
    }) {
      if (clipMaskRectRef.current) {
        clipMaskRectRef.current.setAttribute(
          'width',
          String(Math.max(0, Math.min(400, reveal * 400)))
        );
      }
      if (sRoadDashRef.current) {
        const lenS = 78;
        const pS = Math.max(0, Math.min(1, roadTrace));
        sRoadDashRef.current.style.strokeDashoffset = String((1 - pS) * lenS);
        sRoadDashRef.current.style.opacity = String(pS > 0.02 ? 0.9 : 0);
      }
      if (iDotRef.current) {
        iDotRef.current.setAttribute(
          'transform',
          `translate(329.5, 20.5) scale(${dotScale.toFixed(3)})`
        );
        iDotRef.current.style.opacity = String(Math.max(0, Math.min(1, dotOpacity)));
      }
      if (baseRoadGlowRef.current) {
        const st = Math.max(0, Math.min(1, shimmerT));
        const sweepLen = 258;
        if (st > 0.01 && st < 0.99) {
          baseRoadGlowRef.current.style.opacity = String(Math.sin(st * Math.PI) * 0.95);
          baseRoadGlowRef.current.style.strokeDashoffset = String(sweepLen - st * (sweepLen + 72));
        } else {
          baseRoadGlowRef.current.style.opacity = '0';
        }
      }
      if (endReflectionRef.current) {
        const st = Math.max(0, Math.min(1, shimmerT));
        const glint = st > 0.62 ? Math.sin(Math.min(1, (st - 0.62) / 0.38) * Math.PI) : 0;
        endReflectionRef.current.style.opacity = String(glint.toFixed(3));
        const sc = 0.4 + glint * 0.75;
        endReflectionRef.current.setAttribute(
          'transform',
          `translate(382, 74.5) scale(${sc.toFixed(3)}) rotate(${(glint * 24).toFixed(1)})`
        );
      }
    },
  }));

  const isCinematic = variant === 'cinematic';
  const showAnimatedIntroState = Boolean(isCinematic && animated);

  return (
    <svg
      role="img"
      aria-labelledby={titleId}
      aria-label="SpeedTwin"
      viewBox={WORDMARK_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={style}
      className={`select-none overflow-visible ${
        isCinematic ? 'h-[58px] sm:h-[72px] lg:h-[84px] w-auto' : 'h-[23px] w-auto'
      } ${justLanded ? 'st-wordmark-landed' : ''} ${className}`}
    >
      <title id={titleId}>SpeedTwin</title>

      {showAnimatedIntroState && (
        <defs>
          <mask id={maskId}>
            <rect
              ref={clipMaskRectRef}
              x="-4"
              y="0"
              width="0"
              height="84"
              rx="6"
              fill="#FFFFFF"
            />
          </mask>
        </defs>
      )}

      {/* Bespoke Upright Sculpted Letterforms */}
      <g mask={showAnimatedIntroState ? `url(#${maskId})` : undefined}>
        {/* ================ "Speed" — Deep Blackberry (#452637) ================ */}
        <g fill="#452637">
          {/* Distinctive Capital S: Upright, confident, sculpted road-inspired S-bend */}
          <path d="M47.4 24.4C46.0 18.2 39.8 14.8 30.8 14.8C19.6 14.8 12.2 20.6 12.2 29.2C12.2 36.8 17.6 40.8 27.6 43.2L31.4 44.1C37.4 45.6 39.6 47.4 39.6 50.6C39.6 54.4 35.8 56.8 29.8 56.8C23.8 56.8 19.6 54.4 18.0 50.6C17.2 48.6 14.8 47.6 12.6 48.4C10.4 49.2 9.4 51.6 10.4 53.8C13.0 60.4 20.2 64.4 30.0 64.4C41.8 64.4 49.6 58.6 49.6 49.8C49.6 42.0 44.2 38.0 34.0 35.6L30.2 34.7C24.2 33.2 22.0 31.4 22.0 28.4C22.0 24.8 25.4 22.4 30.8 22.4C35.8 22.4 38.8 24.2 40.0 27.2C40.8 29.0 43.0 29.8 45.0 29.0C47.0 28.2 47.8 26.2 47.4 24.4Z" />

          {/* Lowercase p: Upright sculpted stem, rounded descender terminal, warm open bowl */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M58.0 34.4C58.0 31.9 60.0 30.0 62.5 30.0C64.6 30.0 66.3 31.3 66.8 33.2C69.4 30.8 73.2 29.4 77.6 29.4C87.4 29.4 94.4 36.6 94.4 46.9C94.4 57.2 87.4 64.4 77.6 64.4C73.4 64.4 69.8 63.0 67.2 60.6V73.2C67.2 75.7 65.2 77.6 62.6 77.6C60.0 77.6 58.0 75.7 58.0 73.2V34.4ZM76.0 37.2C70.6 37.2 67.0 41.2 67.0 46.9C67.0 52.6 70.6 56.6 76.0 56.6C81.4 56.6 85.0 52.6 85.0 46.9C85.0 41.2 81.4 37.2 76.0 37.2Z"
          />

          {/* First lowercase e: Sculpted twin bowl whose soft upturned exit leads directly into the second e */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M135.4 47.6C135.6 46.4 135.7 45.4 135.7 44.6C135.7 35.6 129.0 29.4 118.4 29.4C107.4 29.4 99.8 36.8 99.8 47.0C99.8 57.4 107.4 64.4 119.0 64.4C125.8 64.4 131.6 61.8 135.2 57.6C136.6 56.0 136.4 53.6 134.8 52.4C133.2 51.2 131.0 51.4 129.6 53.0C127.0 55.6 123.6 57.0 119.4 57.0C113.4 57.0 109.6 54.0 108.9 49.4H132.4C134.0 49.4 135.2 48.7 135.4 47.6ZM109.1 43.4C110.0 38.8 113.4 36.2 118.4 36.2C123.4 36.2 126.6 38.8 127.1 43.4H109.1Z"
          />

          {/* Second lowercase e: Harmonised twin partner sharing identical horizon & gentle twin spacing */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M175.8 47.6C176.0 46.4 176.1 45.4 176.1 44.6C176.1 35.6 169.4 29.4 158.8 29.4C147.8 29.4 140.2 36.8 140.2 47.0C140.2 57.4 147.8 64.4 159.4 64.4C166.0 64.4 171.4 62.0 174.6 58.0C175.9 56.4 175.7 54.0 174.1 52.8C172.5 51.6 170.3 51.8 168.9 53.3C166.4 55.8 163.4 57.0 159.6 57.0C153.8 57.0 150.0 54.0 149.3 49.4H172.8C174.4 49.4 175.6 48.7 175.8 47.6ZM149.5 43.4C150.4 38.8 153.8 36.2 158.8 36.2C163.8 36.2 167.0 38.8 167.5 43.4H149.5Z"
          />

          {/* Lowercase d: Confident upright ascender & matching open bowl */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M214.0 14.0C216.6 14.0 218.6 15.9 218.6 18.4V59.4C218.6 61.9 216.6 63.8 214.1 63.8C212.0 63.8 210.3 62.5 209.8 60.6C207.2 63.0 203.4 64.4 199.0 64.4C189.2 64.4 182.2 57.2 182.2 46.9C182.2 36.6 189.2 29.4 199.0 29.4C203.2 29.4 206.8 30.8 209.4 33.2V18.4C209.4 15.9 211.4 14.0 214.0 14.0ZM200.6 37.2C195.2 37.2 191.6 41.2 191.6 46.9C191.6 52.6 195.2 56.6 200.6 56.6C206.0 56.6 209.6 52.6 209.6 46.9C209.6 41.2 206.0 37.2 200.6 37.2Z"
          />
        </g>

        {/* Subtle champagne twin-horizon bridge tick connecting the paired `ee` rhythm */}
        <path
          d="M134.8 46.4H141.0"
          stroke="#F5D9A6"
          strokeWidth="2.3"
          strokeLinecap="round"
          opacity="0.88"
        />

        {/* ================ "Twin" — Rich Raspberry (#B83F59) ================ */}
        <g fill="#B83F59">
          {/* Distinctive Capital T: Upright confident stem with softly arched rounded-terminal crossbar */}
          <path d="M225.4 19.6C225.4 17.2 227.4 15.4 230.0 15.6C236.2 16.0 242.6 16.2 248.0 16.2C253.4 16.2 259.8 16.0 266.0 15.6C268.6 15.4 270.6 17.2 270.6 19.6C270.6 22.0 268.6 23.8 266.0 23.8H252.8V59.2C252.8 61.9 250.7 64.0 248.0 64.0C245.3 64.0 243.2 61.9 243.2 59.2V23.8H230.0C227.4 23.8 225.4 22.0 225.4 19.6Z" />

          {/* Lowercase w: Upright, warmly rounded geometric valleys */}
          <path d="M266.8 34.4C266.2 32.0 267.8 29.8 270.4 29.8C272.8 29.8 274.6 31.2 275.2 33.4L280.0 52.8L285.8 33.8C286.6 31.4 288.4 30.0 291.0 30.0C293.6 30.0 295.4 31.4 296.2 33.8L302.0 52.8L306.8 33.4C307.4 31.2 309.2 29.8 311.6 29.8C314.2 29.8 315.8 32.0 315.2 34.4L307.6 60.4C306.8 62.8 304.8 64.2 302.2 64.2C299.6 64.2 297.6 62.8 296.8 60.4L291.0 42.0L285.2 60.4C284.4 62.8 282.4 64.2 279.8 64.2C277.2 64.2 275.2 62.8 274.4 60.4L266.8 34.4Z" />

          {/* Lowercase i: Upright stem with rounded terminals */}
          <rect x="324.9" y="30.0" width="9.2" height="33.8" rx="4.6" />

          {/* Lowercase n: Confident upright arch with soft shoulder & rounded feet */}
          <path d="M342.4 34.4C342.4 31.9 344.4 30.0 347.0 30.0C349.1 30.0 350.8 31.4 351.3 33.3C354.0 30.8 357.8 29.4 362.4 29.4C371.2 29.4 377.4 35.2 377.4 44.6V59.2C377.4 61.8 375.3 63.8 372.7 63.8C370.1 63.8 368.0 61.8 368.0 59.2V45.4C368.0 40.2 365.0 37.2 360.2 37.2C355.2 37.2 351.8 40.4 351.8 46.2V59.2C351.8 61.8 349.7 63.8 347.1 63.8C344.5 63.8 342.4 61.8 342.4 59.2V34.4Z" />
        </g>

        {/* ================ Signature Road-Marking Details (Restrained Champagne #F5D9A6) ================ */}
        {/* Subtle broken champagne road-marking curve flowing inside the S-bend */}
        <path
          ref={sRoadDashRef}
          d="M42.8 24.4C37.4 17.6 19.6 18.2 17.2 27.6C15.4 34.4 24.2 37.2 31.6 39.2C39.8 41.4 45.6 44.8 44.6 51.6C43.4 59.4 27.4 62.2 15.2 55.6"
          stroke="#F5D9A6"
          strokeWidth={isCinematic ? '1.9' : '2.25'}
          strokeLinecap="round"
          strokeDasharray={showAnimatedIntroState ? '78' : '5 4.8'}
          strokeDashoffset={showAnimatedIntroState ? '78' : '0'}
          opacity={showAnimatedIntroState ? 0 : 0.85}
          className={!isCinematic ? 'st-wordmark-s-road' : undefined}
        />

        {/* Restrained short illustrated road marking beneath `eedTwin` (within descender space, 0 height added) */}
        <path
          d="M112 74.5H375"
          stroke="#B83F59"
          strokeWidth={isCinematic ? '1.6' : '2.0'}
          strokeLinecap="round"
          strokeDasharray="12 8"
          opacity="0.34"
        />
        {/* Travelling champagne light along the short road marking (runs on landing & header hover) */}
        <path
          ref={baseRoadGlowRef}
          d="M112 74.5H375"
          stroke="#F5D9A6"
          strokeWidth={isCinematic ? '2.4' : '3.0'}
          strokeLinecap="round"
          strokeDasharray="68 290"
          strokeDashoffset="258"
          opacity="0"
          className={!isCinematic ? 'st-wordmark-road-reflection' : undefined}
        />
      </g>

      {/* Sculpted Champagne Road-Reflector Tittle above lowercase `i` */}
      <g
        ref={iDotRef}
        transform="translate(329.5, 20.5)"
        style={{
          opacity: showAnimatedIntroState ? 0 : 1,
          transformOrigin: '0px 0px',
        }}
        className={!isCinematic ? 'st-wordmark-i-dot' : undefined}
      >
        <rect
          x="-4.4"
          y="-4.4"
          width="8.8"
          height="8.8"
          rx="2.3"
          transform="rotate(45)"
          fill="#F5D9A6"
          stroke="#452637"
          strokeWidth={isCinematic ? '1.25' : '1.65'}
        />
        <circle cx="0" cy="0" r="1.45" fill="#FFFDF6" />
      </g>

      {/* Brief Four-Point Champagne Reflection at the end of the road marking (landing & hover) */}
      <g
        ref={endReflectionRef}
        transform="translate(382, 74.5) scale(0.5)"
        style={{ opacity: 0, transformOrigin: '0px 0px' }}
        className={!isCinematic ? 'st-wordmark-end-glint' : undefined}
      >
        <path
          d="M0 -6.4C0.7 -2.4 2.4 -0.7 6.4 0C2.4 0.7 0.7 2.4 0 6.4C-0.7 2.4 -2.4 0.7 -6.4 0C-2.4 -0.7 -0.7 -2.4 0 -6.4Z"
          fill="#F5D9A6"
          stroke="#452637"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle cx="0" cy="0" r="1.35" fill="#FFFDF6" />
      </g>
    </svg>
  );
});

export default SpeedTwinWordmark;
