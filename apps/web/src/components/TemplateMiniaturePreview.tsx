import type { TemplateKey } from '@signalfolio/schema';

export function TemplateMiniaturePreview({
  templateKey,
  className = '',
}: {
  templateKey: TemplateKey;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`relative h-28 rounded-xl border border-[var(--border)] bg-[#080A0F] overflow-hidden ${className}`}
    >
      {/* Subtle radial glow behind SVG geometry */}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background:
            templateKey === 'cinematic'
              ? 'radial-gradient(ellipse 65% 55% at 50% 10%, rgba(255,255,255,0.14), rgba(229,52,45,0.08) 55%, transparent 80%)'
              : templateKey === 'constellation'
                ? 'radial-gradient(circle at 52% 48%, rgba(198,242,78,0.14), rgba(124,156,255,0.08) 48%, transparent 75%)'
                : templateKey === 'path'
                  ? 'radial-gradient(circle at 50% 60%, rgba(124,156,255,0.16), rgba(198,242,78,0.08) 52%, transparent 78%)'
                  : 'radial-gradient(circle at 50% 45%, rgba(198,242,78,0.13), rgba(124,156,255,0.09) 55%, transparent 80%)',
        }}
      />

      {templateKey === 'cinematic' && (
        <svg viewBox="0 0 280 112" className="relative z-10 w-full h-full">
          {/* Hairline frame & structural red scroll progress bar */}
          <line x1="18" y1="16" x2="262" y2="16" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
          <line x1="18" y1="16" x2="132" y2="16" stroke="#E5342D" strokeWidth="2" />
          {/* Halftone silhouette particles on right */}
          {[
            [188, 34, 2.1], [198, 32, 2.4], [208, 35, 2.0], [182, 42, 2.3], [192, 41, 2.8],
            [202, 41, 2.7], [212, 43, 2.1], [186, 51, 2.4], [196, 50, 2.9], [206, 51, 2.5],
            [176, 62, 1.8], [188, 61, 2.5], [198, 60, 2.7], [208, 61, 2.3], [218, 63, 1.7],
            [168, 74, 1.9], [180, 72, 2.5], [192, 71, 2.8], [204, 71, 2.6], [216, 73, 2.0],
            [226, 76, 1.5], [174, 84, 1.8], [186, 83, 2.4], [198, 82, 2.6], [210, 83, 2.2],
          ].map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} fill="#F4F4F5" fillOpacity={0.35 + (i % 4) * 0.16} />
          ))}
          {/* Star-dust sparks */}
          <circle cx="48" cy="34" r="1.4" fill="#FF7A3D" />
          <circle cx="242" cy="48" r="1.5" fill="#FF7A3D" />
          <circle cx="152" cy="28" r="1.2" fill="#8C8C95" />
          {/* Silver hero wordmark silhouette */}
          <rect x="20" y="54" width="118" height="20" rx="2" fill="#F4F4F5" fillOpacity="0.9" />
          <rect x="20" y="79" width="76" height="6" rx="1" fill="#8C8C95" fillOpacity="0.6" />
          <rect x="20" y="90" width="44" height="10" rx="1.5" fill="#FF7A3D" />
          <rect x="69" y="90" width="44" height="10" rx="1.5" fill="#131316" stroke="rgba(255,255,255,0.2)" />
        </svg>
      )}

      {templateKey === 'constellation' && (
        <svg viewBox="0 0 280 112" className="relative z-10 w-full h-full">
          {/* Orbital ellipse ring */}
          <ellipse
            cx="140"
            cy="58"
            rx="94"
            ry="26"
            transform="rotate(-12 140 58)"
            fill="none"
            stroke="#7C9CFF"
            strokeOpacity="0.28"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          {/* Vector filaments */}
          <g stroke="#7C9CFF" strokeOpacity="0.48" strokeWidth="1.15">
            <line x1="78" y1="74" x2="140" y2="48" />
            <line x1="140" y1="48" x2="206" y2="38" />
            <line x1="140" y1="48" x2="188" y2="82" />
            <line x1="78" y1="74" x2="112" y2="28" />
            <line x1="112" y1="28" x2="206" y2="38" />
            <line x1="140" y1="48" x2="108" y2="88" />
          </g>
          {/* Highlighted evidence edge */}
          <line x1="78" y1="74" x2="140" y2="48" stroke="#C6F24E" strokeWidth="1.6" />
          {/* Secondary skill nodes */}
          <circle cx="112" cy="28" r="4.5" fill="#161C2C" stroke="#7C9CFF" strokeWidth="1.5" />
          <circle cx="206" cy="38" r="5" fill="#161C2C" stroke="#7C9CFF" strokeWidth="1.5" />
          <circle cx="108" cy="88" r="3.8" fill="#161C2C" stroke="#7C9CFF" strokeWidth="1.3" />
          <circle cx="188" cy="82" r="4.2" fill="#161C2C" stroke="#7C9CFF" strokeWidth="1.3" />
          {/* Project obsidian octahedra */}
          <polygon
            points="78,61 90,74 78,87 66,74"
            fill="#141925"
            stroke="#C6F24E"
            strokeWidth="1.5"
          />
          <polygon
            points="140,33 155,48 140,63 125,48"
            fill="#161D2C"
            stroke="#C6F24E"
            strokeWidth="1.8"
          />
          <circle cx="140" cy="48" r="3.5" fill="#C6F24E" />
        </svg>
      )}

      {templateKey === 'path' && (
        <svg viewBox="0 0 280 112" className="relative z-10 w-full h-full">
          {/* Perspective architectural floor lines */}
          <g stroke="#222C40" strokeWidth="0.9">
            <line x1="20" y1="92" x2="260" y2="92" />
            <line x1="40" y1="80" x2="240" y2="80" strokeOpacity="0.65" />
            <line x1="65" y1="68" x2="215" y2="68" strokeOpacity="0.4" />
            <line x1="82" y1="98" x2="112" y2="62" strokeOpacity="0.45" />
            <line x1="140" y1="98" x2="140" y2="62" strokeOpacity="0.45" />
            <line x1="198" y1="98" x2="168" y2="62" strokeOpacity="0.45" />
          </g>
          {/* Ascending curved spatial spline */}
          <path
            d="M 38 86 C 85 84, 102 64, 140 58 C 178 52, 196 34, 242 28"
            fill="none"
            stroke="#7C9CFF"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M 38 86 C 85 84, 102 64, 140 58 C 178 52, 196 34, 242 28"
            fill="none"
            stroke="#C6F24E"
            strokeWidth="1"
            strokeOpacity="0.65"
            strokeDasharray="4 4"
          />
          {/* Role milestone pylons */}
          {[
            { x: 64, y: 79, h: 24, active: false },
            { x: 118, y: 63, h: 30, active: false },
            { x: 170, y: 49, h: 36, active: true },
            { x: 224, y: 31, h: 28, active: false },
          ].map((m) => (
            <g key={m.x}>
              <ellipse
                cx={m.x}
                cy={m.y}
                rx="10"
                ry="3.2"
                fill="none"
                stroke={m.active ? '#C6F24E' : '#7C9CFF'}
                strokeOpacity={m.active ? 0.95 : 0.55}
                strokeWidth="1.2"
              />
              <rect
                x={m.x - 4.5}
                y={m.y - m.h}
                width="9"
                height={m.h}
                rx="1.5"
                fill="#141926"
                stroke={m.active ? '#C6F24E' : '#7C9CFF'}
                strokeWidth={m.active ? 1.5 : 1.1}
              />
              <polygon
                points={`${m.x},${m.y - m.h - 10} ${m.x + 5},${m.y - m.h - 5} ${m.x},${m.y - m.h} ${m.x - 5},${m.y - m.h - 5}`}
                fill={m.active ? '#C6F24E' : '#7C9CFF'}
              />
            </g>
          ))}
        </svg>
      )}

      {templateKey === 'gallery' && (
        <svg viewBox="0 0 280 112" className="relative z-10 w-full h-full">
          {/* Gallery dark slate floor horizon */}
          <line x1="20" y1="88" x2="260" y2="88" stroke="#253047" strokeWidth="1" />
          <line x1="56" y1="96" x2="224" y2="96" stroke="#1D2638" strokeWidth="1" />
          {/* Left exhibition monolith */}
          <g transform="translate(52, 28)">
            <rect x="0" y="0" width="44" height="54" rx="2" fill="#121723" stroke="#7C9CFF" strokeOpacity="0.65" strokeWidth="1.2" />
            <rect x="5" y="7" width="34" height="39" rx="1" fill="#1A2438" stroke="#7C9CFF" strokeOpacity="0.3" strokeWidth="0.8" />
            <rect x="10" y="-4" width="24" height="2.5" rx="1" fill="#C6F24E" fillOpacity="0.7" />
            <rect x="6" y="57" width="32" height="3.5" rx="1" fill="#7C9CFF" fillOpacity="0.45" />
          </g>
          {/* Center spotlight hero monolith */}
          <g transform="translate(113, 18)">
            <rect x="0" y="0" width="54" height="66" rx="2.5" fill="#141B29" stroke="#C6F24E" strokeWidth="1.6" />
            <rect x="6" y="8" width="42" height="48" rx="1.5" fill="#1E2C42" stroke="#C6F24E" strokeOpacity="0.4" strokeWidth="0.9" />
            <rect x="13" y="-5" width="28" height="3" rx="1.5" fill="#C6F24E" />
            <rect x="8" y="69" width="38" height="4" rx="1" fill="#C6F24E" fillOpacity="0.85" />
          </g>
          {/* Right exhibition monolith */}
          <g transform="translate(184, 28)">
            <rect x="0" y="0" width="44" height="54" rx="2" fill="#121723" stroke="#7C9CFF" strokeOpacity="0.65" strokeWidth="1.2" />
            <rect x="5" y="7" width="34" height="39" rx="1" fill="#1A2438" stroke="#7C9CFF" strokeOpacity="0.3" strokeWidth="0.8" />
            <rect x="10" y="-4" width="24" height="2.5" rx="1" fill="#C6F24E" fillOpacity="0.7" />
            <rect x="6" y="57" width="32" height="3.5" rx="1" fill="#7C9CFF" fillOpacity="0.45" />
          </g>
        </svg>
      )}
    </div>
  );
}
