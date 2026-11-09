"use client";

import { env } from "@/env";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui";

export function NetworkBadge() {
  if (env.NEXT_PUBLIC_STELLAR_NETWORK !== "TESTNET") return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-medium text-gold-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Testnet
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8}>
        Stellar Testnet. Test assets and prices, no real funds.
      </TooltipContent>
    </Tooltip>
  );
}
