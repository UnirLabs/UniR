"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { RefreshCw } from "lucide-react";

import { cn } from "@/lib/utils";

import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui";
import { MobileTradeBar } from "@/features/invest/components/mobile-trade-bar/MobileTradeBar";
import { TradePanel, type TradeTab } from "@/features/invest/components/trade-panel/TradePanel";
import { useExecutionConfig } from "@/features/invest/hooks/use-execution-config";
import { ContractsCard } from "@/features/vault/components/contracts-card/ContractsCard";
import { NavChart } from "@/features/vault/components/nav-chart/NavChart";
import { VaultActivity } from "@/features/vault/components/vault-activity/VaultActivity";
import { VaultHeader } from "@/features/vault/components/vault-header/VaultHeader";
import { VaultStats } from "@/features/vault/components/vault-stats/VaultStats";
import {
  VaultHoldingsTab,
  VaultOverviewTab
} from "@/features/vault/components/vault-tabs/VaultTabs";
import { useNavHistory } from "@/features/vault/hooks/use-nav-history";
import { useVaultConfig } from "@/features/vault/hooks/use-vault-config";
import { useVaultNav } from "@/features/vault/hooks/use-vault-nav";
import { formatPointDate, rangeLabels } from "@/features/vault/lib/chart-format";
import { navChange, trendOf, withLivePoint } from "@/features/vault/lib/nav-series";
import type { NavRange } from "@/features/vault/schemas/nav-history.schema";

const LIVE_NAV_MS = 15_000;
const LG_QUERY = "(min-width: 1024px)";

/** Reads `?action=deposit|redeem` (Suspense-wrapped so the page shell still prerenders). */
function ActionParamSync({ onAction }: { onAction: (tab: TradeTab) => void }) {
  const action = useSearchParams().get("action");
  useEffect(() => {
    if (action === "deposit" || action === "redeem") onAction(action);
  }, [action, onAction]);
  return null;
}

export function VaultOverview() {
  const [range, setRange] = useState<NavRange>("1M");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [tradeTab, setTradeTab] = useState<TradeTab>("deposit");
  const panelRef = useRef<HTMLElement>(null);
  // Last `?action=` value this page wrote/handled itself, so in-panel tab changes (which update
  // the URL) don't re-run the deep-link scroll.
  const syncedActionRef = useRef<TradeTab | null>(null);

  const nav = useVaultNav({ refetchInterval: LIVE_NAV_MS });
  const config = useVaultConfig();
  const execution = useExecutionConfig();
  const history = useNavHistory(range);

  const live = nav.data;
  const series = useMemo(
    () =>
      withLivePoint(
        history.data?.points.map((point) => ({ t: point.t, nav: point.navPerShare })) ?? [],
        live ? { t: live.readAt, nav: live.nav.nav_per_share } : null
      ),
    [history.data, live]
  );
  const first = series[0];
  const last = series[series.length - 1];
  const hovered = hoverIndex !== null ? series[hoverIndex] : undefined;
  const displayed = hovered ?? last;
  const rangeChange = first && last && series.length > 1 ? navChange(first.nav, last.nav) : null;
  const displayedChange =
    first && displayed && series.length > 1 ? navChange(first.nav, displayed.nav) : null;
  const paused = config.data?.config.paused;

  const selectAction = useCallback((tab: TradeTab) => {
    if (syncedActionRef.current === tab) return;
    syncedActionRef.current = tab;
    setTradeTab(tab);
    // Deep links (e.g. from Portfolio) bring the panel into view on small screens.
    if (!window.matchMedia(LG_QUERY).matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "start" }));
    }
  }, []);

  // In-panel tab taps and the MobileTradeBar (which scrolls on its own): sync the URL, no scroll.
  const changeTradeTab = (tab: TradeTab) => {
    syncedActionRef.current = tab;
    setTradeTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("action", tab);
    window.history.replaceState(null, "", url);
  };

  const changeRange = (next: NavRange) => {
    setHoverIndex(null);
    setRange(next);
  };

  return (
    <div className="container max-w-6xl pt-6 pb-28 md:pt-10 lg:pb-14">
      <Suspense fallback={null}>
        <ActionParamSync onAction={selectAction} />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,380px)] lg:gap-x-8 lg:gap-y-8">
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          <VaultHeader
            value={displayed?.nav ?? null}
            change={displayedChange}
            caption={
              hovered
                ? formatPointDate(hovered.t, range)
                : rangeChange
                  ? rangeLabels[range]
                  : "Live on-chain NAV"
            }
            hovering={hovered !== undefined}
            paused={paused}
            isLoading={nav.isPending}
          />
          {nav.isError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
            >
              <span>Couldn&apos;t load live NAV. {nav.error.message}</span>
              <Button
                size="sm"
                variant="outline"
                disabled={nav.isFetching}
                onClick={() => void nav.refetch()}
              >
                <RefreshCw className={cn(nav.isFetching && "animate-spin")} aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}
          <NavChart
            series={series}
            range={range}
            onRangeChange={changeRange}
            trend={rangeChange ? trendOf(rangeChange.abs) : "flat"}
            onHover={setHoverIndex}
            loading={history.isPending}
            unavailable={history.isError}
          />
          <VaultStats
            apyBps={history.data?.stats.apyBps}
            apyWindowDays={history.data?.stats.apyWindowDays}
            tvl={live?.nav.total_value}
            depositors={history.data?.stats.depositors}
            reserveBps={execution.data?.reserve_bps}
          />
        </div>

        <aside
          aria-label="Deposit or redeem"
          className="min-w-0 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
        >
          <TradePanel
            ref={panelRef}
            tab={tradeTab}
            onTabChange={changeTradeTab}
            nav={live?.nav}
            paused={paused}
          />
        </aside>

        <Tabs defaultValue="overview" className="min-w-0 gap-4 lg:col-start-1 lg:row-start-2">
          <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b pb-1">
            <TabsTrigger value="overview" className="flex-none px-3">
              Overview
            </TabsTrigger>
            <TabsTrigger value="holdings" className="flex-none px-3">
              Holdings
            </TabsTrigger>
            <TabsTrigger value="activity" className="flex-none px-3">
              Activity
            </TabsTrigger>
            <TabsTrigger value="contracts" className="flex-none px-3">
              Contracts
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <VaultOverviewTab
              nav={nav}
              config={config}
              reserveBps={execution.data?.reserve_bps ?? null}
            />
          </TabsContent>
          <TabsContent value="holdings">
            <VaultHoldingsTab nav={nav} reserveBps={execution.data?.reserve_bps ?? null} />
          </TabsContent>
          <TabsContent value="activity">
            <VaultActivity />
          </TabsContent>
          <TabsContent value="contracts">
            {config.isError && (
              <p role="alert" className="mb-4 text-sm text-destructive">
                Couldn&apos;t load vault configuration. {config.error.message}
              </p>
            )}
            <ContractsCard config={config.isError ? undefined : config.data?.config} />
          </TabsContent>
        </Tabs>
      </div>

      <MobileTradeBar
        panelRef={panelRef}
        onSelect={changeTradeTab}
        navPerShare={live?.nav.nav_per_share}
      />
    </div>
  );
}
