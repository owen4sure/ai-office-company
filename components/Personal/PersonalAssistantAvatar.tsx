'use client'

interface Props {
  isOpen: boolean
  onToggle: () => void
}

export default function PersonalAssistantAvatar({ isOpen, onToggle }: Props) {
  return (
    <div
      onClick={onToggle}
      title="個人助手"
      className="absolute top-2 left-2 z-20 select-none cursor-pointer group"
      style={{ width: 56, height: 84 }}
    >
      {/* Floating wrapper */}
      <div style={{ animation: 'pa-float 2.5s ease-in-out infinite' }}>
        <svg width="56" height="84" viewBox="0 0 56 84" overflow="visible">
          <defs>
            <radialGradient id="bodyGrad" cx="40%" cy="35%" r="65%">
              <stop offset="0%"   stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#5B21B6" />
            </radialGradient>
            <radialGradient id="glowRing" cx="50%" cy="50%" r="50%">
              <stop offset="0%"   stopColor="#7C3AED" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#7C3AED" stopOpacity="0"   />
            </radialGradient>
            <filter id="softBlur">
              <feGaussianBlur stdDeviation="1.8" />
            </filter>
          </defs>

          {/* Shadow (animates inverse to float) */}
          <ellipse
            cx="28" cy="78" rx="14" ry="3"
            fill="rgba(0,0,0,0.4)"
            style={{ animation: 'pa-shadow 2.5s ease-in-out infinite' }}
          />

          {/* Outer glow ring */}
          <circle
            cx="28" cy="38" r="26"
            fill="url(#glowRing)"
            style={{ animation: 'pa-glow 2.5s ease-in-out infinite' }}
          />

          {/* Halo when open */}
          {isOpen && (
            <circle cx="28" cy="38" r="29" fill="none"
              stroke="rgba(196,181,253,0.5)" strokeWidth="1.5"
              strokeDasharray="4 3"
            />
          )}

          {/* Antenna line */}
          <line x1="28" y1="17" x2="28" y2="8"
            stroke="#A78BFA" strokeWidth="1.5" strokeLinecap="round" />
          {/* Antenna glow blur */}
          <circle cx="28" cy="5.5" r="6"
            fill="rgba(196,181,253,0.35)" filter="url(#softBlur)"
            style={{ animation: 'pa-glow 1.8s ease-in-out infinite' }} />
          {/* Antenna tip */}
          <circle cx="28" cy="5.5" r="3.5" fill="#C4B5FD">
            <animate attributeName="r"
              values="3;4.5;3" dur="1.8s" repeatCount="indefinite" />
            <animate attributeName="opacity"
              values="0.7;1;0.7" dur="1.8s" repeatCount="indefinite" />
          </circle>
          <circle cx="28" cy="5.5" r="1.8" fill="white" />

          {/* Body */}
          <circle cx="28" cy="38" r="20" fill="url(#bodyGrad)" />
          {/* Top-left highlight */}
          <circle cx="21" cy="31" r="8"
            fill="rgba(255,255,255,0.10)" />

          {/* Left eye */}
          <g>
            <ellipse cx="21" cy="36" rx="5.5" ry="5.5" fill="white">
              <animate attributeName="ry"
                values="5.5;0.4;5.5" dur="3.8s"
                repeatCount="indefinite" begin="1.2s"
                calcMode="spline"
                keySplines="0.5 0 0.5 1; 0.5 0 0.5 1" />
            </ellipse>
            <ellipse cx="22" cy="37" rx="3" ry="3" fill="#1A0A3C">
              <animate attributeName="ry"
                values="3;0.2;3" dur="3.8s"
                repeatCount="indefinite" begin="1.2s"
                calcMode="spline"
                keySplines="0.5 0 0.5 1; 0.5 0 0.5 1" />
            </ellipse>
            <circle cx="23.5" cy="34.5" r="1.3" fill="white" />
          </g>

          {/* Right eye */}
          <g>
            <ellipse cx="35" cy="36" rx="5.5" ry="5.5" fill="white">
              <animate attributeName="ry"
                values="5.5;0.4;5.5" dur="3.8s"
                repeatCount="indefinite" begin="1.2s"
                calcMode="spline"
                keySplines="0.5 0 0.5 1; 0.5 0 0.5 1" />
            </ellipse>
            <ellipse cx="36" cy="37" rx="3" ry="3" fill="#1A0A3C">
              <animate attributeName="ry"
                values="3;0.2;3" dur="3.8s"
                repeatCount="indefinite" begin="1.2s"
                calcMode="spline"
                keySplines="0.5 0 0.5 1; 0.5 0 0.5 1" />
            </ellipse>
            <circle cx="37.5" cy="34.5" r="1.3" fill="white" />
          </g>

          {/* Cheeks */}
          <circle cx="14.5" cy="42" r="4.5" fill="rgba(255,150,150,0.38)" />
          <circle cx="41.5" cy="42" r="4.5" fill="rgba(255,150,150,0.38)" />

          {/* Smile */}
          <path d="M20 46 Q28 54 36 46"
            stroke="white" strokeWidth="1.8" fill="none"
            strokeLinecap="round" />

          {/* Tiny sparkles (only when open) */}
          {isOpen && (
            <>
              <circle cx="8" cy="22" r="1.5" fill="#C4B5FD">
                <animate attributeName="opacity" values="0;1;0" dur="1.2s" repeatCount="indefinite" begin="0s" />
              </circle>
              <circle cx="50" cy="28" r="1" fill="#DDD6FE">
                <animate attributeName="opacity" values="0;1;0" dur="0.9s" repeatCount="indefinite" begin="0.4s" />
              </circle>
              <circle cx="6" cy="50" r="1.2" fill="#A78BFA">
                <animate attributeName="opacity" values="0;1;0" dur="1.4s" repeatCount="indefinite" begin="0.7s" />
              </circle>
            </>
          )}

          {/* Name label */}
          <text
            x="28" y="76"
            textAnchor="middle"
            fill="rgba(196,181,253,0.85)"
            fontSize="8.5"
            fontFamily="system-ui, sans-serif"
            letterSpacing="0.5"
          >
            個人助手
          </text>
        </svg>
      </div>
    </div>
  )
}
