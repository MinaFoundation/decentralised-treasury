"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { TreasuryBudget } from "@repo/ui/treasury-budget";
import { useEndpointSettingsStore } from "../../endpoint-settings/store/endpoint-settings-store";
import { useMinaBlockStore } from "../../mina-blocks/store/mina-block-store";
import { getRuntimeConfig } from "../../runtime-config/lib/get-runtime-config";
import { useTreasuryStore } from "../../treasury/store/treasury-store";
import {
  fetchCompleteProposalBudgets,
  type ProposalBudgets,
} from "../lib/treasury-budget";

interface Snapshot {
  revision?: string;
  data?: ProposalBudgets;
  loading: boolean;
  error: string | null;
  request?: { controller: AbortController; users: number };
}

const emptySnapshot: Snapshot = { loading: true, error: null };
const cache = new Map<string, Snapshot>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function retain(request: NonNullable<Snapshot["request"]>): () => void {
  request.users += 1;
  return () => {
    request.users -= 1;
    if (request.users === 0) request.controller.abort();
  };
}

function load(apiUrl: string, revision: string): (() => void) | undefined {
  const previous = cache.get(apiUrl);
  if (previous?.revision === revision && !previous.request?.controller.signal.aborted) {
    return previous.request ? retain(previous.request) : undefined;
  }
  previous?.request?.controller.abort();
  const request = { controller: new AbortController(), users: 0 };
  const pending: Snapshot = { revision, loading: true, error: null, request };
  cache.set(apiUrl, pending);
  listeners.forEach((listener) => listener());
  void fetchCompleteProposalBudgets(apiUrl, request.controller.signal).then(
    (data) => finish({ revision, data, loading: false, error: null }),
    (error: unknown) =>
      finish({
        revision,
        loading: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch proposal budget.",
      }),
  );
  function finish(snapshot: Snapshot) {
    if (cache.get(apiUrl) !== pending || request.controller.signal.aborted) return;
    cache.set(apiUrl, snapshot);
    listeners.forEach((listener) => listener());
  }
  return retain(request);
}

export function useTreasuryBudget(lifecycleId?: number): {
  budget: TreasuryBudget | undefined;
  loading: boolean;
  error: string | null;
} {
  const hydrated = useEndpointSettingsStore((state) => state.hydrated);
  const apiUrl = useEndpointSettingsStore((state) => state.value.apiUrl);
  const minaNodeUrl = useEndpointSettingsStore(
    (state) => state.value.minaNodeUrl,
  );
  const networkId = useEndpointSettingsStore((state) => state.value.networkId);
  const refreshToken = useMinaBlockStore((state) => state.refreshToken);
  const balance = useTreasuryStore((state) => state.balance);
  const balanceSource = useTreasuryStore((state) => state.balanceSource);
  const balanceRefreshToken = useTreasuryStore(
    (state) => state.balanceRefreshToken,
  );
  const balanceLoading = useTreasuryStore((state) => state.loading);
  const balanceError = useTreasuryStore((state) => state.error);
  const revision = JSON.stringify([minaNodeUrl, networkId, refreshToken]);
  const expectedBalanceSource = JSON.stringify([
    minaNodeUrl,
    getRuntimeConfig().treasuryOwnerContractAddress,
  ]);
  const snapshot = useSyncExternalStore(
    subscribe,
    () => {
      const current = cache.get(apiUrl);
      return current?.revision === revision ? current : emptySnapshot;
    },
    () => emptySnapshot,
  );

  useEffect(() => {
    if (hydrated && apiUrl) return load(apiUrl, revision);
  }, [hydrated, apiUrl, revision]);

  const error =
    balanceError ??
    snapshot.error ??
    (hydrated && !apiUrl
      ? "The proposal API endpoint is not configured."
      : null);
  const loading = !hydrated || balanceLoading || (!!apiUrl && snapshot.loading);
  const budget = useMemo<TreasuryBudget | undefined>(() => {
    if (
      !hydrated ||
      !apiUrl ||
      loading ||
      error ||
      !snapshot.data ||
      balanceSource !== expectedBalanceSource ||
      balanceRefreshToken !== refreshToken ||
      balance === undefined ||
      !/^\d+$/.test(balance)
    )
      return undefined;
    const round =
      lifecycleId === undefined
        ? undefined
        : snapshot.data.rounds.get(lifecycleId);
    return {
      liveBalance: balance,
      approvedUnpaid: snapshot.data.approvedUnpaid.toString(),
      roundRequested: (round?.requested ?? 0n).toString(),
      roundPendingPayout: (round?.pendingPayout ?? 0n).toString(),
      roundProposalCount: round?.proposalCount ?? 0,
    };
  }, [
    hydrated,
    apiUrl,
    loading,
    error,
    snapshot.data,
    balance,
    balanceSource,
    expectedBalanceSource,
    balanceRefreshToken,
    refreshToken,
    lifecycleId,
  ]);
  return { budget, loading, error };
}
