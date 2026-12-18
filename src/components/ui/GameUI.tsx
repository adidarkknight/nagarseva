import React from 'react';
import { AlertCircle, Crown, Loader2, RefreshCw } from 'lucide-react';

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
    backgroundColor: '#D97706',
    borderBottomColor: '#92400E',
    color: '#FFFFFF',
  },
  water: {
    backgroundColor: '#0B79B8',
    borderBottomColor: '#075380',
    color: '#FFFFFF',
  },
  sos: {
    backgroundColor: '#D93025',
    borderBottomColor: '#991B1B',
    color: '#FFFFFF',
  },
  track: {
    backgroundColor: '#2F8F5B',
    borderBottomColor: '#1D5E3B',
    color: '#FFFFFF',
  },
  rewards: {
    backgroundColor: '#F4B400',
    borderBottomColor: '#B48200',
    color: '#1D2B36',
  },
  near: {
    backgroundColor: '#0E7C66',
    borderBottomColor: '#085445',
    color: '#FFFFFF',
  },
  neutral: {
    backgroundColor: 'var(--ns-bg-surface)',
    borderBottomColor: 'var(--ns-shadow-hard)',
    color: 'var(--ns-text-primary)',
    borderTop: '2px solid var(--ns-border-solid)',
    borderLeft: '2px solid var(--ns-border-solid)',
    borderRight: '2px solid var(--ns-border-solid)',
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
  silver: { label: 'Silver', bg: '#F2F4F7', border: '#C0C7D0', text: '#334155' },
  gold: { label: 'Gold', bg: '#FEF9E7', border: '#F4B400', text: '#7D5A00' },
  diamond: { label: 'Diamond', bg: '#ECFEFF', border: '#06B6D4', text: '#0E7490' },
};

export const TierBadge: React.FC<{ tier: TierLevel; compact?: boolean }> = ({ tier, compact }) => {
  const m = TIER_META[tier] || TIER_META.bronze;
  return (
    <span
      style={{ backgroundColor: m.bg, borderColor: m.border, color: m.text }}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border-2 text-[11px] font-bold uppercase tracking-wide font-display shrink-0"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2L19 7V15L12 22L5 15V7L12 2Z" />
      </svg>
      {!compact && <span>{m.label}</span>}
    </span>
  );
};

export const RankMedal: React.FC<{ rank: number }> = ({ rank }) => {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#F4B400] border-2 border-[#B48200] text-[#1D2B36] font-display font-bold text-sm shrink-0">
        <Crown className="w-4 h-4" />
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#C0C7D0] border-2 border-[#64748B] text-[#1D2B36] font-display font-bold text-sm shrink-0">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#CD7F32] border-2 border-[#7C4312] text-white font-display font-bold text-sm shrink-0">
        3
      </span>
    );
  }
  return (
    <span
      style={{ backgroundColor: 'var(--ns-bg-elevated)', borderColor: 'var(--ns-border-solid)' }}
      className="inline-flex items-center justify-center w-8 h-8 rounded-xl border-2 font-display font-bold text-sm shrink-0"
    >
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
  <div className="surface-card p-6 text-center space-y-3">
    {icon && <div className="mx-auto w-10 h-10 rounded-xl flex items-center justify-center bg-[var(--ns-bg-elevated)]">{icon}</div>}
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
  <div className="rounded-xl border-2 border-[#D93025] bg-[#FEE2E2] dark:bg-[#3B1212] text-[#991B1B] dark:text-[#FCA5A5] p-3 flex items-center justify-between gap-3">
    <div className="flex items-center gap-2 min-w-0 text-xs font-semibold">
      <AlertCircle className="w-4 h-4 shrink-0" />
      <span className="truncate">{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 min-h-9 px-3 rounded-lg bg-[#D93025] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {retryLabel}
      </button>
    )}
  </div>
);

export const ConfettiBurst: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  const pieces = ['#F4B400', '#0E7C66', '#0B79B8', '#D97706', '#06B6D4', '#2F8F5B'];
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
