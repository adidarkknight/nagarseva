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
}> = ({ name, role = 'citizen', size = 72 }) => {
  const isWorker = role === 'worker';
  const isAdmin = role === 'admin' || role === 'dept_officer' || role === 'super_admin';
  const shirt = isWorker ? '#138808' : isAdmin ? '#000080' : '#0F2A6B';
  const hair = isAdmin ? '#1E293B' : isWorker ? '#292524' : '#0F172A';
  const skin = isWorker ? '#D99B66' : isAdmin ? '#E5B285' : '#ECC19C';

  return (
    <div
      style={{ width: size, height: size }}
      className="relative inline-flex items-center justify-center shrink-0 avatar-float"
      title={name}
    >
      <svg viewBox="0 0 80 80" className="w-full h-full drop-shadow-sm" fill="none">
        <g className="avatar-orbit" style={{ transformOrigin: '40px 40px' }}>
          <circle cx="40" cy="40" r="37" stroke="#FF9933" strokeWidth="2.5" strokeDasharray="48 184" strokeLinecap="round" />
          <circle cx="40" cy="40" r="37" stroke="#138808" strokeWidth="2.5" strokeDasharray="48 184" strokeDashoffset="-78" strokeLinecap="round" />
          <circle cx="40" cy="40" r="37" stroke="#FFFFFF" strokeWidth="2.5" strokeDasharray="48 184" strokeDashoffset="-156" strokeLinecap="round" />
        </g>

        <circle cx="40" cy="40" r="32" fill="#F0F4FA" stroke="#FFFFFF" strokeWidth="2" />

        <path d="M18 67c2-11 11-16 22-16s20 5 22 16" fill={shirt} />
        {isWorker && <path d="M29 53h22v14H29z" fill="#FF9933" opacity="0.85" />}
        {isAdmin && <path d="M37 52l3 10 3-10" fill="#FF9933" />}

        <rect x="35" y="42" width="10" height="10" rx="4" fill={skin} />
        <circle cx="40" cy="33" r="14" fill={skin} />

        {isWorker ? (
          <path d="M25 30c0-9 7-15 15-15s15 6 15 15H25z" fill="#FF9933" stroke="#9A3412" strokeWidth="1.2" />
        ) : (
          <path d="M26 31c0-10 6-16 14-16s14 6 14 16c-3-4-8-6-14-6s-11 2-14 6z" fill={hair} />
        )}

        <circle cx="35" cy="33" r="2" fill="#0F172A" className="snap-eye" />
        <circle cx="45" cy="33" r="2" fill="#0F172A" className="snap-eye" />
        <path d="M35.5 39c2.5 2.5 6.5 2.5 9 0" stroke="#7C2D12" strokeWidth="1.8" strokeLinecap="round" />

        <g className="snap-wave">
          <circle cx="63" cy="49" r="5" fill={skin} stroke="#FFFFFF" strokeWidth="1.2" />
        </g>
      </svg>
    </div>
  );
};
