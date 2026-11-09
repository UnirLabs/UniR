"use client";

import { useId } from "react";

import { cn } from "@/lib/utils";

type BrandProps = {
  className?: string;
  size?: "sm" | "md" | "lg";
};

const markSizes = { sm: "size-6", md: "size-8", lg: "size-12" };
const wordmarkSizes = { sm: "gap-2 text-xl", md: "gap-2.5 text-2xl", lg: "gap-3 text-4xl" };

/** Decorative mark; pair with a visible wordmark or an accessible link label. */
export function BrandMark({ className, size = "md" }: BrandProps) {
  const id = useId();
  const backgroundId = `${id}-background`;
  const barsId = `${id}-bars`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={cn("shrink-0", markSizes[size], className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={backgroundId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#10B981" />
          <stop offset="1" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id={barsId} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#F59E0B" />
          <stop offset="1" stopColor="#FDE68A" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill={`url(#${backgroundId})`} />
      <path
        d="M18 14V35a14 14 0 0 0 28 0V14"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <g fill={`url(#${barsId})`}>
        <rect x="24.5" y="33" width="4" height="8" rx="1.5" />
        <rect x="30" y="27" width="4" height="14" rx="1.5" />
        <rect x="35.5" y="20" width="4" height="21" rx="1.5" />
      </g>
    </svg>
  );
}

export function BrandLogo({ className, size = "md" }: BrandProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center font-sans leading-none font-extrabold tracking-tight text-foreground",
        wordmarkSizes[size],
        className
      )}
    >
      <BrandMark size={size} />
      <span>
        Uni<span className="text-brand">R</span>
      </span>
    </span>
  );
}
