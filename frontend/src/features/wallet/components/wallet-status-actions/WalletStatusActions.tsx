"use client";

import type { ReactElement } from "react";

import { ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { Button, CardContent } from "@/ui";
import { useAddUsdcTrustline } from "@/features/wallet/hooks/use-add-usdc-trustline";
import { useFundAccount } from "@/features/wallet/hooks/use-fund-account";
import { useSignAndSubmit } from "@/features/wallet/hooks/use-sign-and-submit";
import type {
  StellarAccountStatus,
  StellarNetworkResponse
} from "@/features/wallet/schemas/wallet.schema";

const CIRCLE_FAUCET_URL = "https://faucet.circle.com";

type WalletStatusActionsProps = Readonly<{
  account: StellarAccountStatus;
  network: StellarNetworkResponse;
}>;

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function WalletStatusActions({
  account,
  network
}: WalletStatusActionsProps): ReactElement | null {
  const fundMutation = useFundAccount();
  const addTrustlineMutation = useAddUsdcTrustline();
  const signAndSubmitMutation = useSignAndSubmit();
  const isTestnet = network.network === "TESTNET";
  const canFund = isTestnet && network.friendbotEnabled && !account.exists;
  const canAddTrustline = account.exists && !account.usdc.hasTrustline;
  const canGetTestUsdc = isTestnet && account.exists && account.usdc.hasTrustline;
  const isAddingTrustline = addTrustlineMutation.isPending || signAndSubmitMutation.isPending;
  const mutationError =
    fundMutation.error ?? addTrustlineMutation.error ?? signAndSubmitMutation.error;
  const hasAction = canFund || canAddTrustline || canGetTestUsdc;

  const handleAddTrustline = (): void => {
    addTrustlineMutation.mutate(undefined, {
      onSuccess: ({ transaction, networkPassphrase }) => {
        signAndSubmitMutation.mutate({ transaction, networkPassphrase });
      }
    });
  };

  if (!hasAction && !mutationError) {
    return null;
  }

  return (
    <CardContent className="space-y-3">
      {hasAction && (
        <div className="flex flex-wrap gap-3 border-t pt-6">
          {canFund && (
            <Button
              type="button"
              onClick={() =>
                fundMutation.mutate(undefined, {
                  onSuccess: () => toast.success("Testnet XLM added to your account.")
                })
              }
              disabled={fundMutation.isPending}
            >
              Fund with Friendbot
            </Button>
          )}
          {canAddTrustline && (
            <Button
              type="button"
              variant="outline"
              onClick={handleAddTrustline}
              disabled={isAddingTrustline}
            >
              {isAddingTrustline ? "Adding trustline…" : "Add USDC trustline"}
            </Button>
          )}
          {canGetTestUsdc && (
            <Button asChild type="button" variant="secondary">
              <a
                href={CIRCLE_FAUCET_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Get test USDC from Circle faucet"
              >
                Get test USDC <ExternalLink aria-hidden="true" />
              </a>
            </Button>
          )}
        </div>
      )}

      {mutationError && (
        <p className="text-sm text-destructive" role="alert">
          {getErrorMessage(mutationError)}
        </p>
      )}
    </CardContent>
  );
}
