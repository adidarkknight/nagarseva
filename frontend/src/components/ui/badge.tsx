import * as React from "react";

import { cn } from "@/lib/utils";

type BadgeVariant = "default" | "secondary" | "resolved" | "pending" | "danger" | "outline";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-primary/15 text-primary border-primary/25",
  secondary: "bg-secondary/15 text-secondary border-secondary/25",
  resolved: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  pending: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
  danger: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  outline: "bg-transparent text-muted-foreground border-border",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        BADGE_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
