import React from 'react';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({ title, subtitle, action }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="min-w-0">
      <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">{title}</h2>
      {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
    </div>
    {action}
  </div>
);

interface MetricCardProps {
  label: string;
  value: string | number;
  toneClass?: string;
  hint?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  toneClass = 'text-slate-900 dark:text-slate-100',
  hint,
}) => (
  <div className="surface-card surface-interactive rounded-xl p-4">
    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
    <div className={`mt-1 text-2xl font-bold tracking-tight tabular-nums ${toneClass}`}>{value}</div>
    {hint && <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{hint}</div>}
  </div>
);

interface FadeSectionProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

export const FadeSection: React.FC<FadeSectionProps> = ({ children, className = '', delayMs = 0 }) => (
  <div
    className={`animate-fade-up ${className}`}
    style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
  >
    {children}
  </div>
);
