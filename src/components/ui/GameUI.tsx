import React, { useEffect, useState } from 'react';
import { AlertCircle, Crown, Loader2, RefreshCw } from 'lucide-react';

export const CivicWheelMark: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => {
  const spokes = Array.from({ length: 24 }).map((_, i) => {
    const angle = (i * 15 * Math.PI) / 180;
    const x1 = 24 + 5 * Math.cos(angle);
    const y1 = 24 + 5 * Math.sin(angle);
    const x2 = 24 + 19 * Math.cos(angle);
    const y2 = 24 + 19 * Math.sin(angle);
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="1.35" />;
  });
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="24" cy="24" r="4.5" stroke="currentColor" strokeWidth="1.8" />
      {spokes}
    </svg>
  );
};

export type GameButtonVariant =
  | 'role'
  | 'report'
  | 'water'
  | 'sos'
  | 'track'
  | 'rewards'
  | 'near'
  | 'neutral'
  | 'outline'
  | 'text';

interface GameButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GameButtonVariant;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES: Record<GameButtonVariant, React.CSSProperties> = {
  role: {
    backgroundColor: 'var(--accent)',
    color: 'var(--accent-contrast)',
  },
  report: {
    backgroundColor: 'var(--accent)',
    color: 'var(--accent-contrast)',
  },
  water: {
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  track: {
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  near: {
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  rewards: {
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  sos: {
    backgroundColor: 'var(--danger)',
    color: '#ffffff',
  },
  neutral: {
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  outline: {
    backgroundColor: 'transparent',
    color: 'var(--text)',
    border: '1px solid var(--border)',
  },
  text: {
    backgroundColor: 'transparent',
    color: 'var(--accent)',
  },
};

export const GameButton: React.FC<GameButtonProps> = ({
  variant = 'role',
  loading = false,
  icon,
  fullWidth = false,
  className = '',
  disabled,
  children,
  style,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      disabled={disabled || loading}
      style={{ ...VARIANT_STYLES[variant], ...style }}
      className={`btn-game px-3.5 text-sm ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon ? <span className="shrink-0">{icon}</span> : null}
      <span className="truncate">{children}</span>
    </button>
  );
};

export const CountUpNumber: React.FC<{ value: number; suffix?: string }> = ({ value, suffix = '' }) => {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || value === 0) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = 320;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className="tabular-nums">
      {display.toLocaleString()}
      {suffix}
    </span>
  );
};

export const LifecycleFlow: React.FC<{ activeStep?: number }> = ({ activeStep = 2 }) => {
  const stages = ['Filed', 'Assigned', 'In progress', 'Resolved'];
  return (
    <div className="surface-card px-4 py-3">
      <div className="flex items-center justify-between gap-1 sm:gap-2">
        {stages.map((label, idx) => {
          const done = idx <= activeStep;
          return (
            <React.Fragment key={label}>
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                <span
                  style={{
                    backgroundColor: done ? 'var(--accent)' : 'var(--surface-2)',
                    color: done ? 'var(--accent-contrast)' : 'var(--text-muted)',
                    borderColor: done ? 'var(--accent)' : 'var(--border)',
                  }}
                  className="w-5 h-5 rounded-full border text-[11px] font-semibold flex items-center justify-center shrink-0 tabular-nums"
                >
                  {idx + 1}
                </span>
                <span
                  style={{ color: done ? 'var(--text)' : 'var(--text-muted)' }}
                  className="text-xs font-medium truncate"
                >
                  {label}
                </span>
              </div>
              {idx < stages.length - 1 && (
                <div
                  style={{ backgroundColor: 'var(--border)' }}
                  className="flex-1 h-[2px] flow-dot-track min-w-3"
                >
                  <span className="flow-dot" style={{ animationDelay: `${idx * 350}ms` }} />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export type TierLevel = 'bronze' | 'silver' | 'gold' | 'diamond';

const TIER_META: Record<TierLevel, { label: string }> = {
  bronze: { label: 'Bronze' },
  silver: { label: 'Silver' },
  gold: { label: 'Gold' },
  diamond: { label: 'Diamond' },
};

export const TierBadge: React.FC<{ tier: TierLevel; compact?: boolean }> = ({ tier, compact }) => {
  const m = TIER_META[tier] || TIER_META.bronze;
  return (
    <span
      style={{
        backgroundColor: 'var(--surface-2)',
        borderColor: 'var(--border)',
        color: 'var(--text)',
      }}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold shrink-0"
    >
      {!compact ? m.label : m.label.slice(0, 1)}
    </span>
  );
};

export const RankMedal: React.FC<{ rank: number }> = ({ rank }) => {
  if (rank === 1) {
    return (
      <span
        style={{ backgroundColor: 'var(--warning)', color: 'var(--accent-contrast)' }}
        className="inline-flex items-center justify-center w-7 h-7 rounded-lg font-semibold text-xs shrink-0"
      >
        <Crown className="w-3.5 h-3.5" />
      </span>
    );
  }
  return (
    <span
      style={{
        backgroundColor: 'var(--surface-2)',
        borderColor: 'var(--border)',
        color: 'var(--text)',
      }}
      className="inline-flex items-center justify-center w-7 h-7 rounded-lg border font-semibold text-xs tabular-nums shrink-0"
    >
      {rank}
    </span>
  );
};

export const SkeletonList: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-2" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="surface-card p-3 space-y-2">
        <div className="ns-skeleton h-3.5 w-1/3" />
        <div className="ns-skeleton h-4 w-3/4" />
      </div>
    ))}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}> = ({ title, actionLabel, onAction, icon }) => (
  <div className="surface-card p-6 text-center space-y-3">
    <div
      style={{
        backgroundColor: 'var(--surface-2)',
        borderColor: 'var(--border)',
        color: 'var(--accent)',
      }}
      className="mx-auto w-10 h-10 rounded-lg border flex items-center justify-center"
    >
      {icon ?? <CivicWheelMark size={22} />}
    </div>
    <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
      {title}
    </p>
    {actionLabel && onAction && (
      <GameButton variant="role" onClick={onAction}>
        {actionLabel}
      </GameButton>
    )}
  </div>
);

export const ErrorBanner: React.FC<{ message: string; retryLabel?: string; onRetry?: () => void }> = ({
  message,
  retryLabel = 'Retry',
  onRetry,
}) => (
  <div
    style={{
      borderColor: 'var(--danger)',
      backgroundColor: 'var(--surface)',
      color: 'var(--danger)',
    }}
    className="rounded-xl border p-3 flex items-center justify-between gap-3"
  >
    <div className="flex items-center gap-2 min-w-0 text-xs font-medium">
      <AlertCircle className="w-4 h-4 shrink-0" />
      <span className="truncate">{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        style={{ backgroundColor: 'var(--danger)', color: '#ffffff' }}
        className="shrink-0 min-h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {retryLabel}
      </button>
    )}
  </div>
);

export const ConfettiBurst: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return null;
};

export const SpotlightCard: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className = '',
  onMouseMove,
  children,
  ...rest
}) => (
  <div
    onMouseMove={(e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
      onMouseMove?.(e);
    }}
    className={`surface-card spotlight-card ${className}`}
    {...rest}
  >
    {children}
  </div>
);

export const SlaRingGauge: React.FC<{ pct: number; label: string }> = ({ pct, label }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 24;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className="flex items-center gap-3">
      <div className="relative w-14 h-14 shrink-0">
        <svg className="w-14 h-14 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke="var(--success)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 400ms ease-out' }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold truncate">{label}</div>
        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          On-time resolution
        </div>
      </div>
    </div>
  );
};

export const LiveCivicAvatar: React.FC<{
  name: string;
  role?: string;
  size?: number;
}> = ({ name, role = 'citizen', size = 60 }) => {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const innerBg =
    role === 'worker' ? '#138808' : role === 'admin' || role === 'dept_officer' || role === 'super_admin' ? '#000080' : '#0F2A6B';

  return (
    <div
      style={{ width: size, height: size }}
      className="relative inline-flex items-center justify-center shrink-0 avatar-float"
      aria-hidden="true"
    >
      {/* Rotating Tricolor Orbital Ring */}
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full avatar-orbit"
        fill="none"
      >
        <circle cx="32" cy="32" r="29" stroke="#FF9933" strokeWidth="2.5" strokeDasharray="38 144" strokeLinecap="round" />
        <circle cx="32" cy="32" r="29" stroke="#138808" strokeWidth="2.5" strokeDasharray="38 144" strokeDashoffset="-60" strokeLinecap="round" />
        <circle cx="32" cy="32" r="29" stroke="#000080" strokeWidth="2.5" strokeDasharray="38 144" strokeDashoffset="-120" strokeLinecap="round" />
      </svg>

      {/* Inner Animated Civic Avatar Badge */}
      <div
        style={{ backgroundColor: innerBg }}
        className="w-[78%] h-[78%] rounded-full border-2 border-white flex flex-col items-center justify-center text-white shadow-sm relative overflow-hidden"
      >
        <svg viewBox="0 0 36 36" className="w-full h-full" fill="none">
          <circle cx="18" cy="13" r="5.5" fill="#FF9933" />
          <path d="M8 31c0-5.5 4.5-9.5 10-9.5s10 4 10 9.5" fill="#FFFFFF" fillOpacity="0.92" />
          <text
            x="18"
            y="30"
            textAnchor="middle"
            fontSize="7.5"
            fontWeight="800"
            fill={innerBg}
          >
            {initials || 'NS'}
          </text>
        </svg>
      </div>
    </div>
  );
};

export const SnapchatCivicAvatar: React.FC<{
  name: string;
  role?: string;
  size?: number;
  active?: boolean;
}> = ({ name, role = 'citizen', size = 84, active = false }) => {
  const isWorker = role === 'worker';
  const isAdmin = role === 'admin' || role === 'dept_officer' || role === 'super_admin';
  const shirt = isWorker ? '#138808' : isAdmin ? '#0F2A6B' : '#1D4ED8';
  const shirtShade = isWorker ? '#0B5305' : isAdmin ? '#00005C' : '#1E3A8A';
  const hair = isAdmin ? '#1E293B' : isWorker ? '#27272A' : '#18181B';
  const skin = isWorker ? '#D99B66' : isAdmin ? '#E5B285' : '#ECC19C';
  const skinShade = isWorker ? '#B97A46' : isAdmin ? '#C99265' : '#D3A27B';
  const uid = `${role}-${size}`;

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center shrink-0 avatar-float transition-transform duration-200 ${
        active ? 'scale-110' : 'opacity-90 hover:scale-105'
      }`}
      title={name}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md" fill="none">
        <defs>
          <radialGradient id={`bg-${uid}`} cx="50%" cy="35%" r="60%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#DBEAFE" />
          </radialGradient>
          <linearGradient id={`skin-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skin} />
            <stop offset="100%" stopColor={skinShade} />
          </linearGradient>
          <linearGradient id={`shirt-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={shirt} />
            <stop offset="100%" stopColor={shirtShade} />
          </linearGradient>
        </defs>

        {/* Rotating Tricolor Halo */}
        <g className="avatar-orbit" style={{ transformOrigin: '50px 50px' }}>
          <circle cx="50" cy="50" r="46" stroke="#FF9933" strokeWidth="3" strokeDasharray="62 230" strokeLinecap="round" />
          <circle cx="50" cy="50" r="46" stroke="#138808" strokeWidth="3" strokeDasharray="62 230" strokeDashoffset="-96" strokeLinecap="round" />
          <circle cx="50" cy="50" r="46" stroke="#FFFFFF" strokeWidth="3" strokeDasharray="62 230" strokeDashoffset="-192" strokeLinecap="round" />
        </g>

        {/* 3D Portrait Medallion */}
        <circle cx="50" cy="50" r="41" fill={`url(#bg-${uid})`} stroke={active ? '#FF9933' : '#FFFFFF'} strokeWidth="2.5" />

        {/* Torso & Shoulders */}
        <path d="M21 84c3-14 14-21 29-21s26 7 29 21" fill={`url(#shirt-${uid})`} />
        {isWorker && (
          <>
            <path d="M37 64h26v20H37z" fill="#FF9933" opacity="0.92" />
            <path d="M40 64v20M60 64v20" stroke="#FFF7ED" strokeWidth="1.8" />
          </>
        )}
        {isAdmin && (
          <>
            <path d="M44 63l6 15 6-15" fill="#FFFFFF" />
            <path d="M48.5 64l1.5 13 1.5-13" fill="#FF9933" />
          </>
        )}
        {!isWorker && !isAdmin && <path d="M41 63c4 4 14 4 18 0" stroke="#FF9933" strokeWidth="2.5" strokeLinecap="round" />}

        {/* Left & Right Waving Arm */}
        <g className="snap-arm-wave">
          <path d="M74 71c5-4 8-10 7-16" stroke={shirt} strokeWidth="7" strokeLinecap="round" />
          <circle cx="81" cy="54" r="5" fill={`url(#skin-${uid})`} stroke="#FFFFFF" strokeWidth="1.2" />
        </g>

        {/* Animated Head */}
        <g className="snap-head">
          {/* Neck & Ears */}
          <rect x="44" y="53" width="12" height="12" rx="5" fill={skinShade} />
          <circle cx="32" cy="40" r="4.5" fill={skinShade} />
          <circle cx="68" cy="40" r="4.5" fill={skinShade} />

          {/* Face */}
          <rect x="33" y="21" width="34" height="36" rx="16" fill={`url(#skin-${uid})`} />
          {/* Rosy Cheeks */}
          <ellipse cx="38" cy="44" rx="3.5" ry="2" fill="#F43F5E" opacity="0.22" />
          <ellipse cx="62" cy="44" rx="3.5" ry="2" fill="#F43F5E" opacity="0.22" />

          {/* Hair / Safety Helmet / Officer Style */}
          {isWorker ? (
            <>
              <path d="M31 32c0-11 8-18 19-18s19 7 19 18H31z" fill="#FF9933" stroke="#9A3412" strokeWidth="1.4" />
              <rect x="29" y="30" width="42" height="4" rx="2" fill="#EA580C" />
            </>
          ) : isAdmin ? (
            <path d="M33 32c0-10 7-15 17-15s17 5 17 15c-5-4-11-5-17-5s-12 1-17 5z" fill={hair} />
          ) : (
            <path d="M33 33c0-11 7-17 17-17s17 6 17 17c-4-5-10-7-17-7s-13 2-17 7z" fill={hair} />
          )}

          {/* Eyebrows */}
          <path d="M38 34c2-1.5 5-1.5 7 0M55 34c2-1.5 5-1.5 7 0" stroke={hair} strokeWidth="1.8" strokeLinecap="round" />

          {/* Blinking 3D Eyes with Catchlights */}
          <g className="snap-eye">
            <ellipse cx="42" cy="39" rx="3.2" ry="3.5" fill="#FFFFFF" />
            <circle cx="42.3" cy="39" r="2.1" fill="#0F172A" />
            <circle cx="43" cy="38.2" r="0.8" fill="#FFFFFF" />

            <ellipse cx="58" cy="39" rx="3.2" ry="3.5" fill="#FFFFFF" />
            <circle cx="58.3" cy="39" r="2.1" fill="#0F172A" />
            <circle cx="59" cy="38.2" r="0.8" fill="#FFFFFF" />
          </g>

          {/* Nose & Warm Smile */}
          <path d="M50 40v4.5c0 1 1 1.5 2 1.5" stroke={skinShade} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M43 49c3.5 3.5 10.5 3.5 14 0" stroke="#7C2D12" strokeWidth="2" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
};
