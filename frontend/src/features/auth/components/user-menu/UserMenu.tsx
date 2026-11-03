"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";

import { CircleUserRound, LogOut } from "lucide-react";

import { routes } from "@/config/routes";

import { formatAddress } from "@/lib/format-address";

import { useAuthStore } from "@/stores/auth.store";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { useLogout } from "@/features/auth/hooks/use-logout";

type UserMenuProps = {
  variant?: "default" | "compact";
};

const getInitials = (username: string): string =>
  username
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((value) => value.charAt(0).toUpperCase())
    .join("");

export function UserMenu({ variant = "default" }: UserMenuProps) {
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);
  const { data: user, isPending } = useCurrentUser();
  const logoutMutation = useLogout();
  const [brokenImageSrc, setBrokenImageSrc] = useState<string | null>(null);
  const isCompact = variant === "compact";
  const isSessionResolving = !hasHydrated || (Boolean(session?.accessToken) && isPending);

  if (isCompact && isSessionResolving) {
    return <div className="size-11 animate-pulse rounded-full bg-muted" aria-hidden="true" />;
  }

  if (!isCompact && isPending) {
    return <div className="h-10 w-32 animate-pulse rounded-lg bg-muted" aria-hidden="true" />;
  }

  if (!user) {
    if (!isCompact) {
      return null;
    }

    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon-lg"
            className="size-11 rounded-full"
            aria-label="Open account menu"
          >
            <CircleUserRound className="size-5 text-muted-foreground" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem asChild>
            <Link href={routes.signIn}>Sign in</Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const displayName = user.username?.trim() || formatAddress(user.walletAddress);
  const initials = getInitials(displayName);
  const showImage = user.image !== "" && brokenImageSrc !== user.image;
  const avatar = showImage ? (
    <Image
      src={user.image}
      alt={displayName}
      className="object-cover"
      fill
      onError={() => setBrokenImageSrc(user.image)}
      unoptimized
    />
  ) : (
    <span>{initials}</span>
  );
  const avatarContent = (
    <span className="relative flex size-9 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-sm font-semibold text-primary">
      {avatar}
    </span>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {isCompact ? (
          <Button
            variant="outline"
            size="icon-lg"
            className="size-11 rounded-full p-0"
            aria-label="Open account menu"
          >
            {avatarContent}
          </Button>
        ) : (
          <Button variant="outline" className="h-11 gap-3 px-3">
            {avatarContent}
            <span className="max-w-32 truncate text-left text-sm font-medium">{displayName}</span>
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="space-y-1">
          <div className="truncate text-sm font-medium">{displayName}</div>
          <div className="truncate text-xs font-normal text-muted-foreground">
            {formatAddress(user.walletAddress)}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.dashboard.me}>Overview</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.dashboard.wallet}>Wallet</Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            logoutMutation.mutate();
          }}
          disabled={logoutMutation.isPending}
          variant="destructive"
        >
          <LogOut className="size-4" aria-hidden="true" />
          <span>{logoutMutation.isPending ? "Logging out..." : "Logout"}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
