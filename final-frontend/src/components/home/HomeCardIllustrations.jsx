import React from 'react';

/**
 * Six Signature Collectible Road-Safety Miniature SVG Illustrations
 * Designed exclusively for SpeedTwin's Dimensional Home Screen Cards.
 *
 * Each artwork separates:
 * - Background environment layer (`data-parallax="bg"`, gentle parallax)
 * - Foreground hero object layer (`data-parallax="fg"`, extending cleanly past card frame)
 * - Interactive CSS-driven micro-animations triggered via parent `.st-home-card:hover` / `[data-clicked="true"]`
 *
 * Strictly zero external URLs, zero emojis, zero heavy canvas loops.
 */

export function OverviewCardArt({ hovered = false, active = false }) {
  const engaged = hovered || active;
  return (
    <svg
      viewBox="0 0 320 190"
      fill="none"
      aria-hidden="true"
      className="st-card-art-svg h-full w-full overflow-visible select-none"
    >
      {/* Background Sunlit Terrain & Contours (slower parallax) */}
      <g data-parallax="bg" className="st-parallax-bg">
        {/* Soft sunlit morning aura */}
        <circle cx="252" cy="46" r="54" fill="#FCE9C5" opacity="0.65" />
        <circle cx="252" cy="46" r="32" fill="#FFFDF8" opacity="0.55" />

        {/* Delicate topographic contour rings */}
        <path
          d="M12 132C64 102 126 116 184 82C236 52 282 64 316 44"
          stroke="#E3A7AF"
          strokeWidth="1.1"
          strokeDasharray="4 4"
          opacity="0.55"
        />
        <path
          d="M-6 164C54 136 122 152 192 122C248 98 292 108 326 88"
          stroke="#E3A7AF"
          strokeWidth="1"
          opacity="0.4"
        />

        {/* Soft pastel Tamil Nadu paddy field patches */}
        <path
          d="M18 118L88 98L104 128L34 148Z"
          fill="#DDEFD9"
          stroke="#A8CFA5"
          strokeWidth="1"
          opacity="0.82"
        />
        <path d="M36 122L86 108M44 132L92 118" stroke="#A8CFA5" strokeWidth="0.9" opacity="0.7" />
        <path
          d="M214 128L288 106L306 138L230 160Z"
          fill="#E4F2DC"
          stroke="#A8CFA5"
          strokeWidth="1"
          opacity="0.78"
        />
      </g>

      {/* Midground Winding Highway with Risk-Coloured Segments */}
      <g data-parallax="mid" className="st-parallax-mid">
        {/* Soft highway embankment shadow */}
        <path
          d="M-12 162C46 154 78 124 122 118C172 110 184 142 232 132C274 123 294 82 332 68"
          stroke="rgba(69, 38, 55, 0.14)"
          strokeWidth="36"
          strokeLinecap="round"
        />
        {/* Asphalt carriageway */}
        <path
          d="M-12 158C46 150 78 120 122 114C172 106 184 138 232 128C274 119 294 78 332 64"
          stroke="#452637"
          strokeWidth="28"
          strokeLinecap="round"
        />
        <path
          d="M-12 158C46 150 78 120 122 114C172 106 184 138 232 128C274 119 294 78 332 64"
          stroke="#593549"
          strokeWidth="23"
          strokeLinecap="round"
        />

        {/* Risk-coloured intelligence segments along the highway */}
        <path
          d="M-8 157.5C38 151 66 131 96 121"
          stroke="#35E5AA"
          strokeWidth="6.5"
          strokeLinecap="round"
          className="st-overview-seg st-overview-seg-1"
          opacity={engaged ? 1 : 0.86}
        />
        <path
          d="M96 121C112 115.5 130 113 148 115.5"
          stroke="#FFB547"
          strokeWidth="6.5"
          strokeLinecap="round"
          className="st-overview-seg st-overview-seg-2"
          opacity={engaged ? 1 : 0.86}
        />
        <path
          d="M148 115.5C176 119.5 194 135 224 129.5"
          stroke="#FF4D61"
          strokeWidth="6.5"
          strokeLinecap="round"
          className="st-overview-seg st-overview-seg-3"
          opacity={engaged ? 1 : 0.9}
        />
        <path
          d="M224 129.5C254 124 274 106 292 89"
          stroke="#FFB547"
          strokeWidth="6.5"
          strokeLinecap="round"
          className="st-overview-seg st-overview-seg-4"
          opacity={engaged ? 1 : 0.86}
        />
        <path
          d="M292 89C305 77 318 69 332 64"
          stroke="#35E5AA"
          strokeWidth="6.5"
          strokeLinecap="round"
          className="st-overview-seg st-overview-seg-5"
          opacity={engaged ? 1 : 0.86}
        />

        {/* Dashed champagne centreline */}
        <path
          d="M-12 158C46 150 78 120 122 114C172 106 184 138 232 128C274 119 294 78 332 64"
          stroke="#FFF8EB"
          strokeWidth="1.5"
          strokeDasharray="6 7"
          strokeLinecap="round"
          opacity="0.88"
        />

        {/* Progressive champagne light sweep on hover */}
        <path
          d="M-12 158C46 150 78 120 122 114C172 106 184 138 232 128C274 119 294 78 332 64"
          stroke="#F5D9A6"
          strokeWidth="3.2"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={engaged ? 0 : 100}
          opacity={engaged ? 0.92 : 0}
          style={{
            transition: 'stroke-dashoffset 520ms cubic-bezier(0.16, 1, 0.3, 1), opacity 260ms ease',
          }}
        />

        {/* Tiny reflective road studs */}
        {[
          [56, 134],
          [116, 108],
          [176, 125],
          [242, 118],
          [284, 86],
        ].map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={engaged ? 2.5 : 1.7}
            fill="#FFF9EC"
            stroke="#B83F59"
            strokeWidth="0.7"
            style={{
              transition: `r 220ms cubic-bezier(0.16, 1, 0.3, 1) ${idx * 45}ms, opacity 220ms ease ${idx * 45}ms`,
              opacity: engaged ? 1 : 0.65,
            }}
          />
        ))}
      </g>

      {/* Foreground Raised Landmarks: Village Buildings, Coconut Palms, Milestone (extends past top) */}
      <g data-parallax="fg" className="st-parallax-fg">
        {/* Tiled-roof village houses (raise gently on hover) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -5px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1) 40ms',
          }}
        >
          <ellipse cx="148" cy="86" rx="22" ry="7" fill="rgba(69, 38, 55, 0.14)" />
          {/* Main village house */}
          <rect x="130" y="60" width="26" height="22" rx="2.5" fill="#FFFDFB" stroke="#452637" strokeWidth="1.5" />
          <path d="M126 62L143 47L160 62Z" fill="#E37A7E" stroke="#452637" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="139" y="69" width="7" height="13" rx="1.2" fill="#452637" />
          <rect x="149" y="66" width="4.5" height="5" rx="0.8" fill="#F5D9A6" stroke="#452637" strokeWidth="0.9" />
          {/* Adjacent smaller cottage */}
          <rect x="155" y="67" width="16" height="15" rx="2" fill="#FFF5F2" stroke="#452637" strokeWidth="1.4" />
          <path d="M153 68L163 58L173 68Z" fill="#F5D9A6" stroke="#452637" strokeWidth="1.4" strokeLinejoin="round" />
        </g>

        {/* Left coconut palm rising subtly above card frame */}
        <g
          style={{
            transform: engaged ? 'translate3d(-1px, -6px, 0) rotate(-2deg)' : 'translate3d(0, 0, 0)',
            transformOrigin: '66px 96px',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <ellipse cx="66" cy="98" rx="12" ry="4.5" fill="rgba(69, 38, 55, 0.15)" />
          <path d="M66 96C64 76 62 56 70 32" stroke="#7A4C55" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M66 96C64 76 62 56 70 32" stroke="#9C6B73" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="3 4" />
          {/* Fronds */}
          <path d="M70 32C55 24 44 29 38 38C49 34 59 35 70 32Z" fill="#5EA678" stroke="#452637" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M70 32C62 16 54 12 46 14C56 19 62 25 70 32Z" fill="#73BC8D" stroke="#452637" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M70 32C82 18 94 18 102 26C91 25 80 28 70 32Z" fill="#5EA678" stroke="#452637" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M70 32C86 30 98 38 102 48C92 42 82 37 70 32Z" fill="#4C9166" stroke="#452637" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M70 32C58 38 51 47 49 56C56 47 63 40 70 32Z" fill="#4C9166" stroke="#452637" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="68" cy="35" r="2.4" fill="#B57548" stroke="#452637" strokeWidth="0.9" />
          <circle cx="72" cy="36" r="2.3" fill="#9E623A" stroke="#452637" strokeWidth="0.9" />
        </g>

        {/* Right roadside coconut palm + greenery */}
        <g
          style={{
            transform: engaged ? 'translate3d(1px, -5px, 0) rotate(2deg)' : 'translate3d(0, 0, 0)',
            transformOrigin: '246px 94px',
            transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1) 70ms',
          }}
        >
          <ellipse cx="246" cy="95" rx="10" ry="3.8" fill="rgba(69, 38, 55, 0.14)" />
          <path d="M246 93C248 76 247 62 241 44" stroke="#7A4C55" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M241 44C228 38 218 42 214 50C223 47 232 46 241 44Z" fill="#5EA678" stroke="#452637" strokeWidth="1.15" strokeLinejoin="round" />
          <path d="M241 44C239 30 246 23 255 24C249 30 245 36 241 44Z" fill="#73BC8D" stroke="#452637" strokeWidth="1.15" strokeLinejoin="round" />
          <path d="M241 44C254 38 266 43 271 52C261 48 251 46 241 44Z" fill="#4C9166" stroke="#452637" strokeWidth="1.15" strokeLinejoin="round" />
        </g>

        {/* Classic NH-332 Indian Milestone Stone (extends slightly near bottom-left) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -4px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1) 90ms',
          }}
        >
          <ellipse cx="102" cy="158" rx="11" ry="4" fill="rgba(69, 38, 55, 0.18)" />
          <path
            d="M93 156V141C93 135 97 131 102 131C107 131 111 135 111 141V156Z"
            fill="#FFFDFB"
            stroke="#452637"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M93.7 141C93.7 135.8 97.4 132 102 132C106.6 132 110.3 135.8 110.3 141H93.7Z" fill="#F5D9A6" />
          <line x1="93" y1="141" x2="111" y2="141" stroke="#452637" strokeWidth="1.2" />
          <text x="102" y="151" textAnchor="middle" fill="#452637" fontSize="8" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
            14
          </text>
        </g>

        {/* Roadside greenery tufts */}
        <circle cx="204" cy="96" r="8" fill="#73BC8D" stroke="#452637" strokeWidth="1.3" />
        <circle cx="213" cy="99" r="6" fill="#5EA678" stroke="#452637" strokeWidth="1.2" />
      </g>
    </svg>
  );
}

export function ExploreCardArt({ hovered = false, active = false }) {
  const engaged = hovered || active;
  return (
    <svg
      viewBox="0 0 320 190"
      fill="none"
      aria-hidden="true"
      className="st-card-art-svg h-full w-full overflow-visible select-none"
    >
      {/* Background Contour Compass Grid */}
      <g data-parallax="bg" className="st-parallax-bg">
        <circle cx="160" cy="98" r="72" stroke="#E3A7AF" strokeWidth="1" strokeDasharray="3 4" opacity="0.5" />
        <path d="M160 18V30M160 166V178M78 98H90M230 98H242" stroke="#B83F59" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
      </g>

      {/* Sculpted Folded 3-Panel Paper Map (unfolds subtly on hover) */}
      <g
        data-parallax="mid"
        className="st-parallax-mid"
        style={{
          transform: engaged ? 'scaleX(1.045) translate3d(0, -3px, 0)' : 'scaleX(1)',
          transformOrigin: '160px 104px',
          transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Ground shadow under folded map */}
        <path
          d="M38 158L114 142L198 158L284 140L280 154L198 171L114 156L42 170Z"
          fill="rgba(69, 38, 55, 0.16)"
        />

        {/* Left Fold Panel */}
        <path
          d="M36 58L114 38V144L36 164Z"
          fill="#FFFDFB"
          stroke="#452637"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Centre Fold Panel (slightly recessed shade for physical fold crease) */}
        <path
          d="M114 38L200 54V160L114 144Z"
          fill="#FFF1EE"
          stroke="#452637"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Right Fold Panel */}
        <path
          d="M200 54L284 36V142L200 160Z"
          fill="#FFFDFB"
          stroke="#452637"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* Raised Terrain-Inspired Paper Layers on Map */}
        <path d="M52 130C68 106 88 104 106 114V136L52 148Z" fill="#E3F2DE" opacity="0.85" />
        <path d="M126 78C146 66 172 72 192 92V122C170 110 144 108 126 116Z" fill="#FCE9C5" opacity="0.72" />
        <path d="M214 82C236 66 258 68 272 76V116C254 114 232 118 214 128Z" fill="#FFE2E4" opacity="0.75" />

        {/* Geographical Contour Lines */}
        <path d="M46 96C72 86 92 88 114 96C144 106 168 104 200 94C230 85 256 86 276 92" stroke="#D99BA5" strokeWidth="1" strokeDasharray="3 3" />
        <path d="M46 122C74 112 96 115 114 122C144 132 170 128 200 118C228 110 256 112 276 118" stroke="#D99BA5" strokeWidth="1" opacity="0.6" />

        {/* Mapped Highway Network Across Folded Panels */}
        <path
          d="M50 140C78 124 96 102 114 94C138 82 172 118 200 108C226 98 248 76 270 64"
          stroke="#452637"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
        <path
          d="M50 140C78 124 96 102 114 94"
          stroke="#35E5AA"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M114 94C138 82 172 118 200 108"
          stroke="#FFB547"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M200 108C226 98 248 76 270 64"
          stroke="#FF4D61"
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        {/* Secondary Crossroad */}
        <path
          d="M150 56C156 80 158 114 152 146"
          stroke="#B83F59"
          strokeWidth="2"
          strokeDasharray="4 4"
          strokeLinecap="round"
          opacity="0.7"
        />
      </g>

      {/* Independent Rising Location Pins & Extending Magnifying Glass */}
      <g data-parallax="fg" className="st-parallax-fg">
        {/* Pin 1 (Emerald Safe Pin — Left) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -10px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1) 20ms',
          }}
        >
          <ellipse cx="82" cy="112" rx="6" ry="2.2" fill="rgba(69, 38, 55, 0.22)" />
          <path
            d="M82 108C82 108 93 95 93 86.5A11 11 0 1 0 71 86.5C71 95 82 108 82 108Z"
            fill="#35E5AA"
            stroke="#452637"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="82" cy="86" r="4" fill="#FFFDFB" stroke="#452637" strokeWidth="1.1" />
        </g>

        {/* Pin 2 (Raspberry Priority Pin — Centre, rises highest) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -14px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1) 70ms',
          }}
        >
          <ellipse cx="162" cy="95" rx="7" ry="2.5" fill="rgba(69, 38, 55, 0.24)" />
          <path
            d="M162 91C162 91 175 75.5 175 65.5A13 13 0 1 0 149 65.5C149 75.5 162 91 162 91Z"
            fill="#B83F59"
            stroke="#452637"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="162" cy="65" r="4.8" fill="#F5D9A6" stroke="#452637" strokeWidth="1.15" />
          <circle cx="159.5" cy="62.5" r="1.4" fill="#FFFDFB" />
        </g>

        {/* Pin 3 (Champagne Amber Pin — Right) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -8px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1) 115ms',
          }}
        >
          <ellipse cx="242" cy="78" rx="5.5" ry="2" fill="rgba(69, 38, 55, 0.2)" />
          <path
            d="M242 74C242 74 252 62 252 54.5A10 10 0 1 0 232 54.5C232 62 242 74 242 74Z"
            fill="#F5D9A6"
            stroke="#452637"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="242" cy="54.5" r="3.6" fill="#452637" />
        </g>

        {/* Extending Handcrafted Magnifying Glass (overhangs bottom-right edge) */}
        <g
          style={{
            transform: engaged ? 'translate3d(5px, -5px, 0) rotate(-6deg)' : 'translate3d(0, 0, 0)',
            transformOrigin: '246px 134px',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Drop shadow */}
          <circle cx="244" cy="134" r="24" fill="rgba(69, 38, 55, 0.14)" />
          {/* Handle extending past edge */}
          <path
            d="M259 148L285 174"
            stroke="#452637"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d="M261 150L283 172"
            stroke="#B83F59"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* Rim */}
          <circle cx="240" cy="129" r="23" fill="#FFFDFB" fillOpacity="0.58" stroke="#452637" strokeWidth="2.4" />
          <circle cx="240" cy="129" r="19.5" stroke="#F5D9A6" strokeWidth="2.2" />
          {/* Magnified miniature route segment inside lens */}
          <path d="M227 136C235 129 243 128 253 121" stroke="#B83F59" strokeWidth="2.4" strokeLinecap="round" />
          {/* Specular glass reflection */}
          <path d="M229 118C234 113 242 112 248 115" stroke="#FFFDFB" strokeWidth="2.4" strokeLinecap="round" opacity="0.92" />
        </g>
      </g>
    </svg>
  );
}

export function LiveDriveCardArt({ hovered = false, active = false }) {
  const engaged = hovered || active;
  return (
    <svg
      viewBox="0 0 320 190"
      fill="none"
      aria-hidden="true"
      className="st-card-art-svg h-full w-full overflow-visible select-none"
    >
      {/* Background Roadside Trees & School Gate */}
      <g data-parallax="bg" className="st-parallax-bg">
        {/* Roadside foliage */}
        <circle cx="48" cy="60" r="18" fill="#CFE7CA" stroke="#452637" strokeWidth="1.2" opacity="0.9" />
        <circle cx="66" cy="65" r="13" fill="#B2D9B0" stroke="#452637" strokeWidth="1.2" />
        <circle cx="268" cy="54" r="16" fill="#CFE7CA" stroke="#452637" strokeWidth="1.2" />

        {/* Miniature Government School Warning Sign */}
        <line x1="106" y1="68" x2="106" y2="96" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" />
        <path
          d="M106 43L121 68H91L106 43Z"
          fill="#F5D9A6"
          stroke="#B83F59"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx="106" cy="56" r="2.2" fill="#452637" />
        <path d="M103 63L106 59L109 63" stroke="#452637" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Midground Roadway, Zebra Crossing & School Bus */}
      <g data-parallax="mid" className="st-parallax-mid">
        {/* Perspective illustrated highway */}
        <path
          d="M-8 142C62 126 146 116 328 96V154C160 168 68 176 -8 184Z"
          fill="#452637"
        />
        <path
          d="M-8 147C62 132 146 122 328 102V148C160 162 68 170 -8 178Z"
          fill="#553246"
        />

        {/* Road edge shoulder stripes */}
        <path d="M-8 145C62 130 146 120 328 100" stroke="#F5D9A6" strokeWidth="1.5" opacity="0.7" />
        <path d="M-8 179C68 171 160 163 328 149" stroke="#F5D9A6" strokeWidth="1.5" opacity="0.7" />

        {/* Centre dashed lane markings (illuminate & glide forward on hover) */}
        <path
          d="M-4 162C68 151 154 141 324 125"
          stroke={engaged ? '#FFF9EC' : '#F5D9A6'}
          strokeWidth={engaged ? '3' : '2.2'}
          strokeDasharray="12 12"
          strokeDashoffset={engaged ? -24 : 0}
          strokeLinecap="round"
          style={{
            transition: 'stroke-dashoffset 480ms cubic-bezier(0.16, 1, 0.3, 1), stroke 220ms ease, stroke-width 220ms ease',
          }}
        />

        {/* Crisp Zebra Pedestrian Crossing */}
        <g opacity={engaged ? 1 : 0.9}>
          {[0, 1, 2, 3, 4].map((i) => (
            <rect
              key={i}
              x={118 + i * 2}
              y={117 + i * 9}
              width="24"
              height="5.2"
              rx="1.2"
              transform={`rotate(-5 ${118 + i * 2} ${117 + i * 9})`}
              fill={engaged ? '#FFFFFF' : '#FFF4EE'}
              style={{
                transition: `fill 220ms ease ${i * 30}ms`,
              }}
            />
          ))}
        </g>

        {/* Recognisable Yellow School Bus in Far Lane */}
        <g
          style={{
            transform: engaged ? 'translate3d(-6px, 0.5px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <ellipse cx="216" cy="111" rx="34" ry="7" fill="rgba(34, 16, 26, 0.28)" />
          <rect
            x="182"
            y="78"
            width="68"
            height="28"
            rx="5.5"
            fill="#F6C84C"
            stroke="#452637"
            strokeWidth="1.65"
          />
          {/* Black school bus stripe */}
          <rect x="183" y="95" width="66" height="3.2" fill="#452637" />
          {/* Windows */}
          {[189, 201, 213, 225, 237].map((wx, idx) => (
            <rect
              key={wx}
              x={wx}
              y="83"
              width={idx === 0 ? 8 : 9}
              height="8.5"
              rx="1.6"
              fill="#452637"
            />
          ))}
          {/* Roof flasher & wheels */}
          <rect x="206" y="74.5" width="16" height="3.5" rx="1.5" fill="#FFFDFB" stroke="#452637" strokeWidth="1" />
          <circle cx="196" cy="106" r="5.2" fill="#2A1622" stroke="#FFF5F2" strokeWidth="1.4" />
          <circle cx="234" cy="106" r="5.2" fill="#2A1622" stroke="#FFF5F2" strokeWidth="1.4" />
        </g>
      </g>

      {/* Foreground Signature SpeedTwin Coupe (extends boldly beyond right/bottom boundary) */}
      <g
        data-parallax="fg"
        className="st-parallax-fg"
        style={{
          transform: engaged ? 'translate3d(14px, -2px, 0)' : 'translate3d(0, 0, 0)',
          transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Warm Champagne Headlight Acknowledgement Cones */}
        <path
          d="M242 135L326 112V148L242 146Z"
          fill="#FFF8DF"
          opacity={engaged ? 0.72 : 0.22}
          style={{ transition: 'opacity 240ms ease' }}
        />

        {/* Ground Shadow */}
        <ellipse cx="196" cy="158" rx="54" ry="11" fill="rgba(34, 16, 26, 0.32)" />

        {/* Coupe Body (Side-3/4 sculpted silhouette) */}
        <path
          d="M142 143L156 122C162 115 172 111 184 111H214C225 111 234 116 242 125L258 130C264 132 268 137 268 143V150C268 153 265 155 262 155H146C142 155 139 152 139 148V146C139 144.5 140.2 143.5 142 143Z"
          fill="#F5D9A6"
          stroke="#452637"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Strawberry Signature Beltline Stripe */}
        <path d="M142 142H265" stroke="#F58B91" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M144 142H263" stroke="#FFF6F4" strokeWidth="1" opacity="0.7" />

        {/* Panoramic Cabin Glass */}
        <path
          d="M164 128L174 116.5H212L228 128H164Z"
          fill="#452637"
          stroke="#452637"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Glass Pillar & Specular Highlight */}
        <line x1="194" y1="116.5" x2="192" y2="128" stroke="#F5D9A6" strokeWidth="1.6" />
        <path d="M210 119L221 126" stroke="#FFE5E5" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />

        {/* Headlight & Tail Light */}
        <ellipse cx="264" cy="138" rx="3.4" ry="2.4" fill={engaged ? '#FFFFFF' : '#FFF8E2'} stroke="#452637" strokeWidth="1" />
        <rect x="140.5" y="137" width="4.5" height="5" rx="1.2" fill="#D92D48" />

        {/* Sculpted Wheels */}
        <circle cx="171" cy="154" r="10.5" fill="#2A1622" stroke="#452637" strokeWidth="1.5" />
        <circle cx="171" cy="154" r="5" fill="#F5D9A6" stroke="#452637" strokeWidth="1" />
        <circle cx="238" cy="154" r="10.5" fill="#2A1622" stroke="#452637" strokeWidth="1.5" />
        <circle cx="238" cy="154" r="5" fill="#F5D9A6" stroke="#452637" strokeWidth="1" />
      </g>
    </svg>
  );
}

export function AnalyticsCardArt({ hovered = false, active = false }) {
  const engaged = hovered || active;
  return (
    <svg
      viewBox="0 0 320 190"
      fill="none"
      aria-hidden="true"
      className="st-card-art-svg h-full w-full overflow-visible select-none"
    >
      {/* Background Telemetry Calibration Grid */}
      <g data-parallax="bg" className="st-parallax-bg">
        {[46, 78, 110, 142].map((y) => (
          <line
            key={y}
            x1="20"
            y1={y}
            x2="302"
            y2={y}
            stroke="#E3A7AF"
            strokeWidth="1"
            strokeDasharray="3 5"
            opacity="0.55"
          />
        ))}
        {/* Subtle vertical corridor distance ticks */}
        {[64, 128, 192, 256].map((x) => (
          <line key={x} x1={x} y1="36" x2={x} y2="154" stroke="#E3A7AF" strokeWidth="0.9" opacity="0.32" />
        ))}
      </g>

      {/* Midground Miniature Speed Profile Extending Across the Card */}
      <g data-parallax="mid" className="st-parallax-mid">
        {/* Safe threshold reference band */}
        <line x1="120" y1="88" x2="306" y2="88" stroke="#B83F59" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.55" />

        {/* Soft area fill under profile */}
        <path
          d="M116 144L148 112L178 118L212 68L244 96L278 76L308 104V144Z"
          fill="#FFB3B8"
          opacity={engaged ? 0.34 : 0.18}
          style={{ transition: 'opacity 320ms ease' }}
        />

        {/* Miniature Speed Profile Graph (draws itself cleanly on hover) */}
        <path
          d="M116 138L148 112L178 118L212 68L244 96L278 76L308 104"
          stroke="#452637"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={engaged ? 0 : 12}
          style={{
            transition: 'stroke-dashoffset 520ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />
        {/* Raspberry overspeed peak accent */}
        <path
          d="M192 98L212 68L230 84"
          stroke="#FF4D61"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={engaged ? 1 : 0.72}
          style={{ transition: 'opacity 260ms ease' }}
        />

        {/* Calibrated active telemetry points */}
        {[
          [148, 112, '#35E5AA'],
          [212, 68, '#FF4D61'],
          [244, 96, '#FFB547'],
          [278, 76, '#B83F59'],
        ].map(([cx, cy, col], i) => (
          <g
            key={i}
            style={{
              transform: engaged ? 'scale(1.18)' : 'scale(1)',
              transformOrigin: `${cx}px ${cy}px`,
              transition: `transform 260ms cubic-bezier(0.16, 1, 0.3, 1) ${i * 55}ms`,
            }}
          >
            <circle cx={cx} cy={cy} r="5.5" fill="#FFFDFB" stroke="#452637" strokeWidth="1.5" />
            <circle cx={cx} cy={cy} r="2.6" fill={col} />
          </g>
        ))}
      </g>

      {/* Foreground Dimensional Speedometer Instrument (extends boldly past left edge) */}
      <g data-parallax="fg" className="st-parallax-fg">
        {/* Multi-layer instrument shadow */}
        <circle cx="88" cy="108" r="57" fill="rgba(69, 38, 55, 0.16)" />
        {/* Sculpted Deep Berry Outer Bezel */}
        <circle cx="84" cy="102" r="55" fill="#452637" stroke="#F5D9A6" strokeWidth="2.4" />
        {/* Warm Ivory Dial Face */}
        <circle cx="84" cy="102" r="46" fill="#FFFDFB" stroke="#E3A7AF" strokeWidth="1.2" />

        {/* Colour-coded speed risk arc */}
        <path
          d="M48 118A40 40 0 0 1 68 67"
          stroke="#35E5AA"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M72 65A40 40 0 0 1 106 70"
          stroke="#FFB547"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M110 74A40 40 0 0 1 120 118"
          stroke="#FF4D61"
          strokeWidth="6.5"
          strokeLinecap="round"
        />

        {/* Radial ticks */}
        {[-125, -90, -55, -20, 15, 50].map((deg) => (
          <line
            key={deg}
            x1="84"
            y1="67"
            x2="84"
            y2="72"
            stroke="#452637"
            strokeWidth="1.5"
            strokeLinecap="round"
            transform={`rotate(${deg} 84 102)`}
          />
        ))}

        {/* Smooth Sweeping Speedometer Needle */}
        <g
          style={{
            transform: engaged ? 'rotate(36deg)' : 'rotate(-34deg)',
            transformOrigin: '84px 102px',
            transition: 'transform 440ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <path d="M81.5 104L84 65L86.5 104Z" fill="#B83F59" stroke="#452637" strokeWidth="0.9" strokeLinejoin="round" />
        </g>
        {/* Central Brass/Champagne Cap */}
        <circle cx="84" cy="102" r="7.5" fill="#F5D9A6" stroke="#452637" strokeWidth="1.6" />
        <circle cx="84" cy="102" r="2.6" fill="#452637" />

        {/* Digital km/h readout inset */}
        <rect x="65" y="121" width="38" height="15" rx="4" fill="#FFF3EE" stroke="#E3A7AF" strokeWidth="1" />
        <text x="84" y="131.5" textAnchor="middle" fill="#452637" fontSize="9.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
          {engaged ? '78' : '54'}
        </text>
      </g>
    </svg>
  );
}

export function StrategyCardArt({ hovered = false, active = false }) {
  const engaged = hovered || active;
  return (
    <svg
      viewBox="0 0 320 190"
      fill="none"
      aria-hidden="true"
      className="st-card-art-svg h-full w-full overflow-visible select-none"
    >
      {/* Background Folded Highway Engineering Blueprint Sheet */}
      <g data-parallax="bg" className="st-parallax-bg">
        <g
          style={{
            transform: engaged ? 'rotate(-3deg) translate3d(-4px, -4px, 0)' : 'rotate(-1.5deg)',
            transformOrigin: '160px 95px',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <rect x="46" y="26" width="218" height="122" rx="8" fill="#452637" stroke="#F5D9A6" strokeWidth="1.5" />
          {/* Fine blueprint gridlines */}
          {[50, 74, 98, 122].map((y) => (
            <line key={y} x1="56" y1={y} x2="254" y2={y} stroke="#F5D9A6" strokeWidth="0.7" opacity="0.22" />
          ))}
          {[86, 126, 166, 206].map((x) => (
            <line key={x} x1={x} y1="36" x2={x} y2="138" stroke="#F5D9A6" strokeWidth="0.7" opacity="0.22" />
          ))}
          {/* Blueprint alignment curves */}
          <path
            d="M62 124C98 118 118 78 164 74C202 70 222 52 246 46"
            stroke="#F5D9A6"
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            opacity="0.85"
          />
          <circle cx="164" cy="74" r="14" stroke="#FFB3B8" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.75" />
        </g>
      </g>

      {/* Midground Pedestrian Infrastructure & Road Deck */}
      <g data-parallax="mid" className="st-parallax-mid">
        {/* Elevated road deck slab */}
        <path
          d="M24 146L96 114H296L236 164H24Z"
          fill="#6E4458"
          stroke="#452637"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Pedestrian Refuge Island + Zebra Stripes */}
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            d={`M${112 + i * 24} 152L${128 + i * 24} 122H${139 + i * 24}L${123 + i * 24} 152Z`}
            fill="#FFFDFB"
            opacity="0.92"
          />
        ))}
        {/* Raised Pedestrian Median Island */}
        <rect x="148" y="130" width="38" height="10" rx="5" fill="#F5D9A6" stroke="#452637" strokeWidth="1.4" />
      </g>

      {/* Foreground Assembling Safety Interventions: W-Beam Barrier, Cones, Sign Post */}
      <g data-parallax="fg" className="st-parallax-fg">
        {/* W-Beam Safety Guardrail (assembles smoothly into position on hover) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, 0, 0)' : 'translate3d(0, -10px, 0)',
            opacity: engaged ? 1 : 0.88,
            transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1), opacity 260ms ease',
          }}
        >
          {/* Steel posts */}
          <rect x="64" y="114" width="5" height="26" rx="1" fill="#452637" />
          <rect x="108" y="102" width="5" height="24" rx="1" fill="#452637" />
          <rect x="152" y="90" width="5" height="24" rx="1" fill="#452637" />
          {/* Guardrail beam */}
          <path
            d="M52 124L168 92V103L52 135Z"
            fill="#FFFDFB"
            stroke="#452637"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M54 129.5L166 98" stroke="#B83F59" strokeWidth="2.4" strokeDasharray="10 8" />
        </g>

        {/* Speed Limit Safety Sign Post (rises into place on hover) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -6px, 0)' : 'translate3d(0, 2px, 0)',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1) 75ms',
          }}
        >
          <line x1="258" y1="76" x2="258" y2="146" stroke="#452637" strokeWidth="3.2" strokeLinecap="round" />
          <ellipse cx="258" cy="147" rx="10" ry="3.5" fill="rgba(69, 38, 55, 0.24)" />
          <circle cx="258" cy="58" r="20" fill="#FFFDFB" stroke="#B83F59" strokeWidth="4.2" />
          <text x="258" y="63.5" textAnchor="middle" fill="#452637" fontSize="14" fontWeight="800" fontFamily="Barlow Condensed, sans-serif">
            50
          </text>
        </g>

        {/* Pair of Tactile Striped Traffic Cones (settle into alignment on hover) */}
        {[
          { x: 212, y: 152, delay: '40ms' },
          { x: 244, y: 162, delay: '100ms' },
        ].map(({ x, y, delay }, idx) => (
          <g
            key={idx}
            style={{
              transform: engaged ? 'translate3d(0, -4px, 0)' : 'translate3d(0, 0, 0)',
              transition: `transform 320ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}`,
            }}
          >
            <ellipse cx={x} cy={y + 8} rx="12" ry="4" fill="rgba(69, 38, 55, 0.22)" />
            <rect x={x - 11} y={y + 4} width="22" height="5" rx="1.8" fill="#452637" />
            <path
              d={`M${x - 8} ${y + 4}L${x - 2.2} ${y - 18}H${x + 2.2}L${x + 8} ${y + 4}Z`}
              fill="#F58B91"
              stroke="#452637"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Reflective champagne/ivory band */}
            <path
              d={`M${x - 5.2} ${y - 6}H${x + 5.2}L${x + 4} ${y - 11}H${x - 4}Z`}
              fill="#FFFDFB"
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function ReportsCardArt({ hovered = false, active = false }) {
  const engaged = hovered || active;
  return (
    <svg
      viewBox="0 0 320 190"
      fill="none"
      aria-hidden="true"
      className="st-card-art-svg h-full w-full overflow-visible select-none"
    >
      {/* Background Drafting Scale & Back Dossier Sheet */}
      <g data-parallax="bg" className="st-parallax-bg">
        {/* Back angled engineering sheet */}
        <g
          style={{
            transform: engaged ? 'rotate(-9deg) translate3d(-8px, -6px, 0)' : 'rotate(-6deg)',
            transformOrigin: '148px 104px',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <rect
            x="64"
            y="34"
            width="130"
            height="140"
            rx="7"
            fill="#FFE8E6"
            stroke="#452637"
            strokeWidth="1.5"
          />
          <rect x="78" y="50" width="54" height="6" rx="2" fill="#E3A7AF" />
          <line x1="78" y1="68" x2="174" y2="68" stroke="#D99BA5" strokeWidth="2" strokeLinecap="round" />
          <line x1="78" y1="78" x2="162" y2="78" stroke="#D99BA5" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>

      {/* Midground Main Clipboard & White A4 Engineering Dossier */}
      <g data-parallax="mid" className="st-parallax-mid">
        {/* Soft physical paper drop shadow */}
        <rect x="94" y="34" width="142" height="148" rx="8" fill="rgba(69, 38, 55, 0.16)" />

        {/* Clipboard Backing Plate */}
        <rect
          x="86"
          y="24"
          width="144"
          height="152"
          rx="10"
          fill="#6E4458"
          stroke="#452637"
          strokeWidth="1.7"
        />

        {/* White A4 Report Page with Curled Corner (lifts subtly on hover) */}
        <g
          style={{
            transform: engaged ? 'translate3d(0, -4px, 0)' : 'translate3d(0, 0, 0)',
            transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <path
            d="M98 34H194L218 58V164C218 166.2 216.2 168 214 168H102C99.8 168 98 166.2 98 164V34Z"
            fill="#FFFDFB"
            stroke="#452637"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* Curled Champagne Corner */}
          <path
            d="M194 34V58H218Z"
            fill="#F5D9A6"
            stroke="#452637"
            strokeWidth="1.4"
            strokeLinejoin="round"
            style={{
              transform: engaged ? 'scale(1.12) translate(-2px, 2px)' : 'scale(1)',
              transformOrigin: '194px 58px',
              transition: 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Raspberry publication masthead bar */}
          <rect x="110" y="48" width="56" height="6" rx="2" fill="#B83F59" />
          <rect x="110" y="59" width="76" height="3.2" rx="1.5" fill="#E3A7AF" />

          {/* Embedded Miniature Route Diagram Box (draws itself on hover) */}
          <rect x="110" y="72" width="96" height="48" rx="5" fill="#FFF5F2" stroke="#E3A7AF" strokeWidth="1.2" />
          <path
            d="M120 108C136 104 144 86 160 86C174 86 180 100 196 82"
            stroke="#452637"
            strokeWidth="4.5"
            strokeLinecap="round"
            opacity="0.16"
          />
          <path
            d="M120 108C136 104 144 86 160 86C174 86 180 100 196 82"
            stroke="#B83F59"
            strokeWidth="2.4"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={engaged ? 0 : 18}
            style={{
              transition: 'stroke-dashoffset 520ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
          <circle cx="120" cy="108" r="3" fill="#35E5AA" stroke="#452637" strokeWidth="1" />
          <circle cx="160" cy="86" r="3" fill="#FFB547" stroke="#452637" strokeWidth="1" />
          <circle cx="196" cy="82" r="3" fill="#FF4D61" stroke="#452637" strokeWidth="1" />

          {/* Clean engineering table lines */}
          <rect x="110" y="130" width="96" height="7" rx="2" fill="#452637" opacity="0.88" />
          <line x1="112" y1="145" x2="204" y2="145" stroke="#E3A7AF" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="112" y1="154" x2="184" y2="154" stroke="#E3A7AF" strokeWidth="2.2" strokeLinecap="round" />
        </g>

        {/* Brass Clipboard Clasp extending above top edge */}
        <rect x="134" y="16" width="48" height="16" rx="5" fill="#F5D9A6" stroke="#452637" strokeWidth="1.6" />
        <circle cx="158" cy="24" r="3.2" fill="#FFFDFB" stroke="#452637" strokeWidth="1.2" />
      </g>

      {/* Foreground Engineering Scale Ruler & Fountain Drafting Pen (extends beyond edges) */}
      <g data-parallax="fg" className="st-parallax-fg">
        {/* Calibrated Engineering Scale Ruler */}
        <g
          style={{
            transform: engaged ? 'translate3d(6px, -4px, 0) rotate(6deg)' : 'rotate(4deg)',
            transformOrigin: '250px 136px',
            transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <rect
            x="222"
            y="84"
            width="28"
            height="92"
            rx="4"
            fill="#F5D9A6"
            stroke="#452637"
            strokeWidth="1.6"
          />
          {[96, 106, 116, 126, 136, 146, 156, 166].map((ry, i) => (
            <line
              key={ry}
              x1="222"
              y1={ry}
              x2={i % 2 === 0 ? 235 : 230}
              y2={ry}
              stroke="#452637"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
          ))}
        </g>

        {/* Small Champagne Drafting Seal */}
        <g
          style={{
            transform: engaged ? 'translate3d(-4px, -4px, 0) scale(1.06)' : 'scale(1)',
            transformOrigin: '72px 148px',
            transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <circle cx="72" cy="148" r="16" fill="#B83F59" stroke="#452637" strokeWidth="1.6" />
          <circle cx="72" cy="148" r="11.5" fill="none" stroke="#F5D9A6" strokeWidth="1.4" strokeDasharray="3 2" />
          <path d="M67 148L70.5 151.5L77.5 144.5" stroke="#FFFDFB" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}

export function HomeCardIllustration({ id, hovered = false, active = false }) {
  switch (id) {
    case 'overview':
      return <OverviewCardArt hovered={hovered} active={active} />;
    case 'explore':
      return <ExploreCardArt hovered={hovered} active={active} />;
    case 'live-drive':
      return <LiveDriveCardArt hovered={hovered} active={active} />;
    case 'analytics':
      return <AnalyticsCardArt hovered={hovered} active={active} />;
    case 'strategy':
      return <StrategyCardArt hovered={hovered} active={active} />;
    case 'reports':
      return <ReportsCardArt hovered={hovered} active={active} />;
    default:
      return null;
  }
}
