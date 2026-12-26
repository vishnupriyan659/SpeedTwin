import React from 'react';

/**
 * Subtle Road-Safety Narrative Background for the Interactive Home Screen
 *
 * Renders a quiet, spacious sunlit ivory & pastel blush highway network connecting
 * the six destinations:
 * - Delicate geographic contour lines
 * - A continuous winding miniature highway connecting upper & lower module rows
 * - Fine dashed lane markings and reflective road studs
 * - Tiny NH-332 / SH-58 milestone stones & miniature roadside vegetation
 * - Sequential road-reflector illumination near whichever card the pointer approaches
 *
 * Strictly zero continuous loops, zero heavy filters, lightweight pure SVG.
 */

const REFLECTOR_CLUSTERS = {
  overview: [
    { x: 165, y: 260 },
    { x: 225, y: 274 },
    { x: 288, y: 286 },
    { x: 354, y: 292 },
  ],
  explore: [
    { x: 585, y: 274 },
    { x: 660, y: 266 },
    { x: 735, y: 264 },
    { x: 810, y: 272 },
  ],
  'live-drive': [
    { x: 1030, y: 288 },
    { x: 1104, y: 296 },
    { x: 1178, y: 312 },
    { x: 1244, y: 342 },
  ],
  analytics: [
    { x: 184, y: 610 },
    { x: 256, y: 626 },
    { x: 332, y: 634 },
    { x: 406, y: 632 },
  ],
  strategy: [
    { x: 604, y: 616 },
    { x: 682, y: 608 },
    { x: 760, y: 606 },
    { x: 838, y: 614 },
  ],
  reports: [
    { x: 1038, y: 626 },
    { x: 1114, y: 620 },
    { x: 1188, y: 608 },
    { x: 1262, y: 588 },
  ],
};

export default function HomeBackgroundNetwork({ hoveredId = null, reducedMotion = false }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Subtle sunlit radial ambient warmth (ivory + champagne) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(64% 52% at 16% 12%, rgba(255, 250, 238, 0.86) 0%, rgba(255, 245, 242, 0.4) 55%, transparent 100%), radial-gradient(56% 52% at 86% 88%, rgba(245, 217, 166, 0.24) 0%, transparent 72%)',
        }}
      />

      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        className="h-full w-full"
      >
        {/* Delicate Geographic Contour Lines */}
        <g stroke="#E3A7AF" strokeWidth="1" opacity="0.28">
          <path d="M-60 220C140 160 320 210 520 154C740 92 980 148 1220 96C1340 70 1420 82 1500 66" />
          <path d="M-60 448C170 404 380 462 630 416C890 368 1120 436 1500 374" strokeDasharray="5 7" />
          <path d="M-60 764C190 712 430 778 720 726C990 676 1210 732 1500 688" />
          <ellipse cx="210" cy="176" rx="190" ry="74" transform="rotate(-11 210 176)" opacity="0.45" />
          <ellipse cx="1245" cy="730" rx="220" ry="86" transform="rotate(9 1245 730)" opacity="0.45" />
        </g>

        {/* Continuous Winding Miniature Highway Connecting All Six Destinations */}
        <g>
          {/* Soft ground shoulder embankment */}
          <path
            d="M-40 236C136 254 248 296 420 290C592 284 684 256 854 274C1024 292 1266 294 1286 416C1306 538 1170 612 968 622C766 632 694 600 508 624C322 648 148 614 -40 584"
            stroke="#F4D3D6"
            strokeWidth="36"
            strokeLinecap="round"
            opacity="0.72"
          />
          {/* Quiet warm muted berry roadbed */}
          <path
            d="M-40 236C136 254 248 296 420 290C592 284 684 256 854 274C1024 292 1266 294 1286 416C1306 538 1170 612 968 622C766 632 694 600 508 624C322 648 148 614 -40 584"
            stroke="#593549"
            strokeWidth="20"
            strokeLinecap="round"
            opacity="0.16"
          />
          {/* Fine dashed champagne lane markings */}
          <path
            d="M-40 236C136 254 248 296 420 290C592 284 684 256 854 274C1024 292 1266 294 1286 416C1306 538 1170 612 968 622C766 632 694 600 508 624C322 648 148 614 -40 584"
            stroke="#B83F59"
            strokeWidth="1.5"
            strokeDasharray="8 11"
            strokeLinecap="round"
            opacity="0.34"
          />
        </g>

        {/* Reflective Road Studs along Each Destination Reach (illuminate sequentially on approach) */}
        {Object.entries(REFLECTOR_CLUSTERS).map(([destId, pts]) => {
          const isLit = hoveredId === destId;
          return (
            <g key={destId}>
              {pts.map((pt, idx) => (
                <g key={idx}>
                  {/* Soft champagne reflector halo when illuminated */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isLit ? 9 : 4}
                    fill="#F5D9A6"
                    opacity={isLit ? 0.52 : 0}
                    style={{
                      transition: reducedMotion
                        ? 'none'
                        : `opacity 260ms cubic-bezier(0.16, 1, 0.3, 1) ${idx * 55}ms, r 260ms cubic-bezier(0.16, 1, 0.3, 1) ${idx * 55}ms`,
                    }}
                  />
                  {/* Sculpted diamond road stud */}
                  <rect
                    x={pt.x - 2.6}
                    y={pt.y - 2.6}
                    width="5.2"
                    height="5.2"
                    rx="1.2"
                    transform={`rotate(45 ${pt.x} ${pt.y})`}
                    fill={isLit ? '#FFFDF6' : '#F5D9A6'}
                    stroke={isLit ? '#B83F59' : '#6E4458'}
                    strokeWidth={isLit ? '1.15' : '0.8'}
                    opacity={isLit ? 1 : 0.42}
                    style={{
                      transition: reducedMotion
                        ? 'none'
                        : `opacity 220ms ease ${idx * 55}ms, fill 220ms ease ${idx * 55}ms`,
                    }}
                  />
                </g>
              ))}
            </g>
          );
        })}

        {/* Tiny NH / SH Milestone Stones tucked gently along quiet shoulders */}
        {[
          { x: 112, y: 224, label: 'NH' },
          { x: 1326, y: 416, label: '332' },
          { x: 118, y: 632, label: '58' },
        ].map((ms) => (
          <g key={ms.label} opacity="0.58">
            <path
              d={`M${ms.x - 9} ${ms.y + 10}V${ms.y - 2}C${ms.x - 9} ${ms.y - 7} ${ms.x - 5} ${ms.y - 10} ${ms.x} ${ms.y - 10}C${ms.x + 5} ${ms.y - 10} ${ms.x + 9} ${ms.y - 7} ${ms.x + 9} ${ms.y - 2}V${ms.y + 10}Z`}
              fill="#FFFDFB"
              stroke="#6E4458"
              strokeWidth="1.15"
            />
            <path
              d={`M${ms.x - 8.4} ${ms.y - 2}C${ms.x - 8.4} ${ms.y - 6.4} ${ms.x - 4.7} ${ms.y - 9.3} ${ms.x} ${ms.y - 9.3}C${ms.x + 4.7} ${ms.y - 9.3} ${ms.x + 8.4} ${ms.y - 6.4} ${ms.x + 8.4} ${ms.y - 2}H${ms.x - 8.4}Z`}
              fill="#F5D9A6"
            />
            <text
              x={ms.x}
              y={ms.y + 6.5}
              textAnchor="middle"
              fill="#452637"
              fontSize="6.5"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              {ms.label}
            </text>
          </g>
        ))}

        {/* Quiet Miniature Roadside Vegetation Accents */}
        <g opacity="0.42">
          <circle cx="144" cy="196" r="10" fill="#B8DCBA" stroke="#6E4458" strokeWidth="0.9" />
          <circle cx="156" cy="200" r="7" fill="#CBE7C9" stroke="#6E4458" strokeWidth="0.9" />

          <circle cx="1312" cy="242" r="11" fill="#B8DCBA" stroke="#6E4458" strokeWidth="0.9" />
          <circle cx="1325" cy="248" r="7.5" fill="#CBE7C9" stroke="#6E4458" strokeWidth="0.9" />

          <circle cx="1324" cy="642" r="9.5" fill="#B8DCBA" stroke="#6E4458" strokeWidth="0.9" />
          <circle cx="1335" cy="646" r="6.5" fill="#CBE7C9" stroke="#6E4458" strokeWidth="0.9" />

          <circle cx="102" cy="708" r="10" fill="#B8DCBA" stroke="#6E4458" strokeWidth="0.9" />
          <circle cx="114" cy="712" r="6.5" fill="#CBE7C9" stroke="#6E4458" strokeWidth="0.9" />
        </g>

        {/* Restrained Static Champagne Reflector Stars (zero continuous animation loops) */}
        <g fill="#F5D9A6" stroke="#B83F59" strokeWidth="0.6" opacity="0.62">
          <path d="M294 118L296 123L301 125L296 127L294 132L292 127L287 125L292 123Z" />
          <path d="M1142 124L1144 128.5L1148.5 130.5L1144 132.5L1142 137L1140 132.5L1135.5 130.5L1140 128.5Z" />
          <path d="M1344 504L1345.5 508L1349.5 509.5L1345.5 511L1344 515L1342.5 511L1338.5 509.5L1342.5 508Z" />
        </g>
      </svg>
    </div>
  );
}
