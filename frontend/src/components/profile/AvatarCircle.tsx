"use client";

import * as React from "react";
import { Droplets, Leaf, Shield } from "lucide-react";

import { cn } from "@/lib/utils";

export function AvatarCircle({
  fullName,
  avatarUrl,
  size = "md",
  className,
}: {
  fullName: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeClass =
    size === "lg"
      ? "h-16 w-16 text-xl"
      : size === "sm"
        ? "h-9 w-9 text-xs"
        : "h-12 w-12 text-base";

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  if (avatarUrl === "preset:water-steward") {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm",
          sizeClass,
          className
        )}
      >
        <Droplets className="h-6 w-6" />
      </div>
    );
  }
  if (avatarUrl === "preset:green-city") {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm",
          sizeClass,
          className
        )}
      >
        <Leaf className="h-6 w-6" />
      </div>
    );
  }
  if (avatarUrl === "preset:town-guard") {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-amber-600 text-white shadow-sm",
          sizeClass,
          className
        )}
      >
        <Shield className="h-6 w-6" />
      </div>
    );
  }
  if (avatarUrl && (avatarUrl.startsWith("https://") || avatarUrl.startsWith("http://") || avatarUrl.startsWith("/"))) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={avatarUrl}
        alt={fullName}
        className={cn("shrink-0 rounded-full border border-border object-cover", sizeClass, className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-primary/15 font-bold text-primary ring-2 ring-primary/20",
        sizeClass,
        className
      )}
    >
      {initials || "NS"}
    </div>
  );
}
