"use client";

import { useQuery } from "@tanstack/react-query";

import { getExecutionConfig } from "@/features/invest/api/get-execution-config.api";
import { investKeys } from "@/features/invest/api/query-keys";

export const useExecutionConfig = () =>
  useQuery({
    queryKey: investKeys.execution(),
    queryFn: getExecutionConfig,
    retry: false,
    staleTime: 60_000
  });
