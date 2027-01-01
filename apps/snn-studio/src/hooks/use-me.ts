"use client";

import useSWR from "swr";
import type { MeDTO } from "@/lib/types";

export function useMe() {
  const { data, error, isLoading } = useSWR<MeDTO>("/api/me");
  return { me: data ?? null, error, isLoading };
}
