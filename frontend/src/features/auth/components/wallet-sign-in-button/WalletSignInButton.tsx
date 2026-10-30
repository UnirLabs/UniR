"use client";

import { WalletCards } from "lucide-react";

import { Button } from "@/ui";

type WalletSignInButtonProps = {
  disabled?: boolean;
  onClick: () => void;
};

export function WalletSignInButton({ disabled = false, onClick }: WalletSignInButtonProps) {
  return (
    <Button type="button" className="w-full" disabled={disabled} onClick={onClick}>
      <WalletCards className="size-4" aria-hidden="true" />
      {disabled ? "Connecting wallet..." : "Connect Stellar wallet"}
    </Button>
  );
}
