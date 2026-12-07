interface ShynLogoProps {
  variant?: 'hero' | 'mark';
  className?: string;
}

export function ShynLogo({ variant = 'mark', className = '' }: ShynLogoProps) {
  if (variant === 'hero') {
    return (
      <div className={`shyn-hero-logo ${className}`.trim()} aria-hidden="true">
        <div className="shyn-hero-aura" />
        <svg
          className="shyn-hero-svg"
          viewBox="0 0 220 220"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <radialGradient id="shynCoreGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0E1B44" stopOpacity="0.95" />
              <stop offset="56%" stopColor="#0B1126" stopOpacity="0.88" />
              <stop offset="82%" stopColor="#090D1A" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0E0E0E" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="shynRingOuter" x1="25" y1="25" x2="195" y2="195" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="38%" stopColor="#93C5FD" />
              <stop offset="75%" stopColor="#2F6BFF" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#5A4CF5" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="shynRingInner" x1="190" y1="35" x2="35" y2="185" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="48%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#2F6BFF" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="shynArrowGrad" x1="112" y1="128" x2="138" y2="90" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#FFFFFF" />
            </linearGradient>
            <filter id="shynGlowFilter" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Soft transparent cutout radial core */}
          <circle cx="110" cy="110" r="88" fill="url(#shynCoreGlow)" />

          {/* Rotating vortex rings */}
          <g className="shyn-ring-spin-a" style={{ transformOrigin: '110px 110px' }}>
            <circle
              cx="110"
              cy="110"
              r="82"
              stroke="url(#shynRingOuter)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeDasharray="340 175"
              filter="url(#shynGlowFilter)"
            />
            <circle
              cx="110"
              cy="110"
              r="76"
              stroke="#BFDBFE"
              strokeOpacity="0.55"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeDasharray="180 95 60 140"
            />
          </g>

          <g className="shyn-ring-spin-b" style={{ transformOrigin: '110px 110px' }}>
            <circle
              cx="110"
              cy="110"
              r="71"
              stroke="url(#shynRingInner)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="240 205"
              filter="url(#shynGlowFilter)"
            />
            <circle
              cx="110"
              cy="110"
              r="87"
              stroke="#7DD3FC"
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="90 65 40 90"
            />
          </g>

          {/* Crisp SHYN wordmark cutout with upward arrow swoop */}
          <g className="shyn-wordmark">
            <text
              x="108"
              y="119"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily="Inter Tight, system-ui, -apple-system, sans-serif"
              fontSize="31"
              fontWeight="700"
              letterSpacing="1.6"
            >
              SHYN
            </text>
            <path
              d="M113 123 C121 115 128 106 134.5 92"
              stroke="url(#shynArrowGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M126.5 94.5 L135.2 90.5 L136.5 99.8"
              stroke="#FFFFFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </div>
    );
  }

  return (
    <svg
      className={`shyn-mark-svg ${className}`.trim()}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="14.5" fill="#0B1020" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1" />
      <circle
        cx="16"
        cy="16"
        r="11.5"
        stroke="#93C5FD"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeDasharray="52 20"
      />
      <circle
        cx="16"
        cy="16"
        r="9.5"
        stroke="#FFFFFF"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeDasharray="36 24"
        transform="rotate(90 16 16)"
      />
      <text
        x="15.5"
        y="18.2"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Inter Tight, system-ui, sans-serif"
        fontSize="6.6"
        fontWeight="700"
        letterSpacing="0.3"
      >
        SHYN
      </text>
    </svg>
  );
}
