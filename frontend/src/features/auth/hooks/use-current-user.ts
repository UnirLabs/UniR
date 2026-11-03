"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import { useQuery } from "@tanstack/react-query";

import { routes } from "@/config/routes";

import { useAuthStore } from "@/stores/auth.store";

import { getCurrentUser } from "@/features/auth/api/get-current-user.api";
import { authKeys } from "@/features/auth/api/query-keys";

export const useCurrentUser = () => {
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const hasLoggedOut = useAuthStore((state) => state.hasLoggedOut);
  const session = useAuthStore((state) => state.session);
  const router = useRouter();
  const pathname = usePathname();

  const currentUserQuery = useQuery({
    queryKey: authKeys.currentUser(),
    queryFn: ({ signal }) => getCurrentUser(signal),
    enabled: hasHydrated && Boolean(session?.accessToken),
    retry: false
  });

  useEffect(() => {
    if (
      pathname.startsWith("/dashboard") &&
      currentUserQuery.isError &&
      hasHydrated &&
      !hasLoggedOut &&
      !session
    ) {
      router.replace(routes.signIn);
    }
  }, [currentUserQuery.isError, hasHydrated, hasLoggedOut, pathname, router, session]);

  return currentUserQuery;
};
