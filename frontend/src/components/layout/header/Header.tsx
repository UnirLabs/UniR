import Link from "next/link";

import { Menu } from "lucide-react";

import { routes } from "@/config/routes";

import { BrandLogo, NetworkBadge, ThemeSwitcher } from "@/components/shared";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/ui";
import { UserMenu } from "@/features/auth";

export const Header = () => {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-16 max-w-6xl items-center gap-3">
        <Link
          href={routes.home}
          className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <BrandLogo />
        </Link>
        <NetworkBadge />
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 md:ml-auto md:flex"
        >
          <Button asChild variant="ghost">
            <Link href={routes.home}>Home</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href={routes.howItWorks}>How it works</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href={routes.vault}>Vault</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href={routes.portfolio}>Portfolio</Link>
          </Button>
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Button asChild className="hidden sm:inline-flex">
            <Link href={routes.vault}>Invest</Link>
          </Button>
          <div className="hidden md:block">
            <ThemeSwitcher />
          </div>
          <UserMenu variant="compact" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon-lg"
                className="size-11 md:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="size-5" aria-hidden="true" />
                <span className="sr-only">Open navigation menu</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 md:hidden">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Navigation</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link href={routes.home}>Home</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.howItWorks}>How it works</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.vault}>Vault</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.portfolio}>Portfolio</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.vault} className="font-semibold text-primary">
                    Invest
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Appearance</DropdownMenuLabel>
                <div className="px-2 py-1.5">
                  <ThemeSwitcher />
                </div>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
