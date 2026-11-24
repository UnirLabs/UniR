"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChartPie, CircleUserRound, HandCoins, Wallet } from "lucide-react";

import { routes } from "@/config/routes";

import { cn } from "@/lib/utils";

const navigationItems = [
  {
    href: routes.dashboard.me,
    icon: CircleUserRound,
    label: "Overview"
  },
  {
    href: routes.vault,
    icon: ChartPie,
    label: "Vault"
  },
  {
    href: routes.portfolio,
    icon: HandCoins,
    label: "Portfolio"
  },
  {
    href: routes.dashboard.wallet,
    icon: Wallet,
    label: "Wallet"
  }
] as const;

export function DashboardSidebar() {
  const pathname = usePathname();

  return (
    <aside className="border-b bg-sidebar md:w-64 md:border-r md:border-b-0">
      <nav className="flex h-full flex-row gap-2 overflow-x-auto p-4 md:flex-col md:overflow-visible">
        {navigationItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex min-w-fit items-center gap-3 rounded-lg border-l-2 border-transparent px-4 py-3 text-sm font-medium capitalize transition-colors",
                isActive
                  ? "border-primary bg-primary/12 text-primary"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
