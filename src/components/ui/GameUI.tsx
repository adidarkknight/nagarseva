import React from 'react';
import { AlertCircle, Crown, Loader2, RefreshCw } from 'lucide-react';

export const CivicWheelMark: React.FC<{ size?: number; className?: string }> = ({
  size = 28,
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
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="24" cy="24" r="4.5" stroke="currentColor" strokeWidth="2" />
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
  | 'neutral';

interface GameButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GameButtonVariant;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES: Record<GameButtonVariant, React.CSSProperties> = {
  role: {
    backgroundColor: 'var(--ns-role-accent)',
    borderBottomColor: 'var(--ns-role-accent-edge)',
    color: 'var(--ns-role-accent-text)',
  },
  report: {
    background: 'linear-gradient(180deg, #B45F06 0%, #9E5204 100%)',
    borderBottomColor: '#6E3802',
    color: '#FFFFFF',
  },
  water: {
    background: 'linear-gradient(180deg, #0B5C8A 0%, #08496E 100%)',
    borderBottomColor: '#05314B',
    color: '#FFFFFF',
  },
  sos: {
    background: 'linear-gradient(180deg, #B3261E 0%, #921E17 100%)',
    borderBottomColor: '#66130E',
    color: '#FFFFFF',
  },
  track: {
    background: 'linear-gradient(180deg, #1F6B4A 0%, #18543A 100%)',
    borderBottomColor: '#0E3826',
    color: '#FFFFFF',
  },
  rewards: {
    background: 'linear-gradient(180deg, #E8962E 0%, #CE7E1B 100%)',
    borderBottomColor: '#8F550E',
    color: '#0F2A43',
  },
  near: {
    background: 'linear-gradient(180deg, #0E6B73 0%, #0A545B 100%)',
    borderBottomColor: '#06383D',
    color: '#FFFFFF',
  },
  neutral: {
    backgroundColor: 'var(--ns-bg-surface)',
    borderBottomColor: 'var(--ns-shadow-hard)',
    color: 'var(--ns-text-primary)',
    borderTop: '1px solid var(--ns-border-solid)',
    borderLeft: '1px solid var(--ns-border-solid)',
    borderRight: '1px solid var(--ns-border-solid)',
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
      className={`btn-game px-4 text-sm ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon ? <span className="shrink-0">{icon}</span> : null}
      <span className="truncate">{children}</span>
    </button>
  );
};

export type TierLevel = 'bronze' | 'silver' | 'gold' | 'diamond';

const TIER_META: Record<TierLevel, { label: string; bg: string; border: string; text: string }> = {
  bronze: { label: 'Bronze', bg: '#FDF3EA', border: '#CD7F32', text: '#7C4312' },
  silver: { label: 'Silver', bg: '#F2F4F7', border: '#94A3B8', text: '#1E293B' },
  gold: { label: 'Gold', bg: '#FEF9E7', border: '#E8962E', text: '#7A4C07' },
  diamond: { label: 'Diamond', bg: '#ECFEFF', border: '#06B6D4', text: '#0E7490' },
};

export const TierBadge: React.FC<{ tier: TierLevel; compact?: boolean }> = ({ tier, compact }) => {
  const m = TIER_META[tier] || TIER_META.bronze;
  return (
    <span
      style={{ backgroundColor: m.bg, borderColor: m.border, color: m.text }}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wide shrink-0"
    >
      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2L19 7V15L12 22L5 15V7L12 2Z" />
      </svg>
      {!compact && <span>{m.label}</span>}
    </span>
  );
};

export const RankMedal: React.FC<{ rank: number }> = ({ rank }) => {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#E8962E] border border-[#9E5F11] text-[#0F2A43] font-num font-bold text-sm shrink-0">
        <Crown className="w-4 h-4" />
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#C0C7D0] border border-[#64748B] text-[#0F2A43] font-num font-bold text-sm shrink-0">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#CD7F32] border border-[#7C4312] text-white font-num font-bold text-sm shrink-0">
        3
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#38BDF8] bg-[#0B2239] text-[#7DD3FC] font-num font-bold text-sm shrink-0">
      {rank}
    </span>
  );
};

export const SkeletonList: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-2.5" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="surface-card p-3.5 space-y-2">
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
  <div className="surface-card jali-bg p-6 text-center space-y-3">
    <div className="mx-auto w-11 h-11 rounded-xl flex items-center justify-center bg-[var(--ns-bg-elevated)] border border-[var(--ns-border-solid)] text-[var(--ns-role-accent)]">
      {icon ?? <CivicWheelMark size={24} />}
    </div>
    <p className="text-sm font-semibold text-[var(--ns-text-muted)]">{title}</p>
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
  <div className="rounded-xl border border-[#B3261E] bg-[#FEE2E2] dark:bg-[#3B1212] text-[#991B1B] dark:text-[#FCA5A5] p-3 flex items-center justify-between gap-3">
    <div className="flex items-center gap-2 min-w-0 text-xs font-semibold">
      <AlertCircle className="w-4 h-4 shrink-0" />
      <span className="truncate">{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 min-h-9 px-3 rounded-lg bg-[#B3261E] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {retryLabel}
      </button>
    )}
  </div>
);

export const ConfettiBurst: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  const pieces = ['#E8962E', '#0E7C86', '#0B5C8A', '#1F6B4A', '#38BDF8', '#C0C7D0'];
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden="true">
      {Array.from({ length: 24 }).map((_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 4.2) % 98}%`,
            top: '-12px',
            backgroundColor: pieces[i % pieces.length],
            animation: `ns-confetti 1.4s ease-out ${(i % 6) * 60}ms forwards`,
          }}
          className="absolute w-2.5 h-3.5 rounded-xs"
        />
      ))}
      <style>{`@keyframes ns-confetti { to { transform: translateY(85vh) rotate(540deg); opacity: 0; } }`}</style>
    </div>
  );
};
