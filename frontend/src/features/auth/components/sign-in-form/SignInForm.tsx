"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { routes } from "@/config/routes";

import { AppError } from "@/lib/app-error";

import { useAuthStore } from "@/stores/auth.store";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { WalletSignInButton } from "@/features/auth/components/wallet-sign-in-button";
import { useWalletSignIn } from "@/features/auth/hooks/use-wallet-sign-in";

export function SignInForm() {
  const router = useRouter();
  const { isPending, mutateAsync: signInWithWallet } = useWalletSignIn();
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);
  const signInInFlightRef = useRef(false);

  useEffect(() => {
    if (hasHydrated && session?.accessToken) {
      router.replace(routes.dashboard.me);
    }
  }, [hasHydrated, router, session?.accessToken]);

  const onWalletSignIn = async (): Promise<void> => {
    if (signInInFlightRef.current) {
      return;
    }

    signInInFlightRef.current = true;
    try {
      await signInWithWallet();
      toast.success("Signed in successfully.");
    } catch (error) {
      const appError = error instanceof AppError ? error : new AppError("Wallet sign-in failed.");
      toast.error(appError.message);
    } finally {
      signInInFlightRef.current = false;
    }
  };

  return (
    <Card className="w-full max-w-[400px] border-border/80 shadow-sm">
      <CardHeader className="space-y-2">
        <CardTitle className="text-2xl">Sign In</CardTitle>
        <CardDescription>Connect your Stellar wallet to access the dashboard.</CardDescription>
      </CardHeader>
      <CardContent>
        <WalletSignInButton disabled={isPending} onClick={onWalletSignIn} />
      </CardContent>
    </Card>
  );
}
