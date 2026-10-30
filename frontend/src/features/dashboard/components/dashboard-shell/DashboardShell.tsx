"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { isDashboardRole } from "@/constants/user-role.constants";
import { routes } from "@/config/routes";

import { useAuthStore } from "@/stores/auth.store";

import { Button } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { DashboardHeader } from "@/features/dashboard/components/dashboard-header/DashboardHeader";
import { DashboardSidebar } from "@/features/dashboard/components/dashboard-sidebar/DashboardSidebar";

export function DashboardShell({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const router = useRouter();
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const hasLoggedOut = useAuthStore((state) => state.hasLoggedOut);
  const session = useAuthStore((state) => state.session);
  const currentUserQuery = useCurrentUser();
  const hasResolvedRole = currentUserQuery.isSuccess && !currentUserQuery.isFetching;
  const isAuthorized =
    hasResolvedRole &&
    currentUserQuery.data !== undefined &&
    isDashboardRole(currentUserQuery.data.role);

  useEffect(() => {
    if (hasHydrated && !hasLoggedOut && !session) {
      router.replace(routes.signIn);
      return;
    }

    if (!hasLoggedOut && hasResolvedRole && !isAuthorized) {
      router.replace(routes.home);
    }
  }, [hasHydrated, hasLoggedOut, hasResolvedRole, isAuthorized, router, session]);

  if (!hasHydrated || (!hasLoggedOut && (!session || !isAuthorized))) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30">
        <div className="h-10 w-40 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
      </div>
    );
  }

  if (hasLoggedOut) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <section className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">You have logged out</h1>
            <p className="text-sm text-muted-foreground">
              Your session has ended. Sign in again to access the dashboard.
            </p>
          </div>
          <Button asChild>
            <Link href={routes.signIn} aria-label="Sign in">
              Sign in
            </Link>
          </Button>
        </section>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="flex min-h-screen flex-col md:flex-row">
        <DashboardSidebar />
        <div className="flex min-h-screen min-w-0 flex-1 flex-col">
          <DashboardHeader />
          <main className="flex-1 p-4 md:p-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
