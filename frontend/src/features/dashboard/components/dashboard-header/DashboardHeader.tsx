import { NetworkBadge } from "@/components/shared";
import { UserMenu } from "@/features/auth";

export function DashboardHeader() {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:px-8">
      <div className="flex items-center gap-3">
        <div className="text-lg font-semibold tracking-tight">UniR</div>
        <NetworkBadge />
      </div>
      <UserMenu />
    </header>
  );
}
