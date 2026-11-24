"use client";

import { useEffect, useState, type RefObject } from "react";

import { formatDisplayUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { Button } from "@/ui";
import type { TradeTab } from "@/features/invest/components/trade-panel/TradePanel";

type Props = {
  panelRef: RefObject<HTMLElement | null>;
  onSelect: (tab: TradeTab) => void;
  navPerShare?: bigint;
};

/** Sticky mobile bar (below lg) that selects a trade tab and scrolls to the panel. */
export function MobileTradeBar({ panelRef, onSelect, navPerShare }: Props) {
  const [panelVisible, setPanelVisible] = useState(false);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setPanelVisible(Boolean(entry?.isIntersecting)),
      { threshold: 0.2 }
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, [panelRef]);

  const open = (tab: TradeTab) => {
    onSelect(tab);
    const panel = panelRef.current;
    if (!panel) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    panel.focus({ preventScroll: true });
  };

  return (
    <div
      inert={panelVisible}
      aria-hidden={panelVisible}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur transition-transform duration-200 supports-[backdrop-filter]:bg-background/80 lg:hidden",
        panelVisible && "translate-y-full"
      )}
    >
      <div className="mx-auto flex max-w-xl items-center gap-3">
        {navPerShare !== undefined && (
          <div className="min-w-0 shrink-0">
            <p className="text-[11px] text-muted-foreground">NAV / share</p>
            <p className="font-mono text-sm font-semibold tabular-nums">
              {formatDisplayUnits(navPerShare)}
            </p>
          </div>
        )}
        <div className="grid flex-1 grid-cols-2 gap-2">
          <Button size="lg" onClick={() => open("deposit")}>
            Deposit
          </Button>
          <Button size="lg" variant="outline" onClick={() => open("redeem")}>
            Redeem
          </Button>
        </div>
      </div>
    </div>
  );
}
