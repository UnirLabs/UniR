import type { Metadata } from "next";

import { Hero } from "@/features/home/components/hero/Hero";
import { HowItWorks } from "@/features/home/components/how-it-works/HowItWorks";

export const metadata: Metadata = { alternates: { canonical: "/" } };
export default function Home() {
  return (
    <>
      <Hero />
      <HowItWorks />
    </>
  );
}
