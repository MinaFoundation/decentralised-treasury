import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEndpointSettingsStore } from "../../endpoint-settings/store/endpoint-settings-store";
import { useMinaBlockStore } from "../../mina-blocks/store/mina-block-store";
import { useTreasuryStore } from "../../treasury/store/treasury-store";
import { useTreasuryHeaderBalance } from "../../treasury-header/hooks/use-treasury-header-balance";
import * as minaAccounts from "../../treasury-header/lib/mina-accounts";
import { useTreasuryBudget } from "./use-treasury-budget";

let endpointNumber = 0;
const originalOwner = process.env.NEXT_PUBLIC_TREASURY_OWNER_CONTRACT_ADDRESS;
const emptyPage = () =>
  Promise.resolve({
    ok: true,
    json: async () => ({
      items: [],
      total: 0,
      offset: 0,
      limit: 200,
      nextOffset: null,
    }),
  });

beforeEach(() => {
  process.env.NEXT_PUBLIC_TREASURY_OWNER_CONTRACT_ADDRESS = "owner";
  useEndpointSettingsStore.getState().reset();
  useMinaBlockStore.getState().reset();
  useTreasuryStore.getState().reset();
  useEndpointSettingsStore.getState().hydrateSettings({
    networkId: "MAINNET",
    apiUrl: `https://api-${++endpointNumber}.example.com`,
    minaNodeUrl: "https://mina.example.com/graphql",
    indexerApiUrl: "",
    processorApiUrl: "",
  });
  useTreasuryStore.getState().setTreasuryState({
    balance: "100000000000",
    balanceSource: JSON.stringify([
      "https://mina.example.com/graphql",
      "owner",
    ]),
    balanceRefreshToken: 0,
    loading: false,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env.NEXT_PUBLIC_TREASURY_OWNER_CONTRACT_ADDRESS = originalOwner;
});

describe("useTreasuryBudget", () => {
  it("restarts an abandoned scan and ignores its late successful response", async () => {
    let finishAbandoned!: (response: unknown) => void;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { finishAbandoned = resolve; }))
      .mockImplementationOnce(emptyPage);
    vi.stubGlobal("fetch", fetchMock);
    const first = renderHook(() => useTreasuryBudget(1));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const signal = fetchMock.mock.calls[0]![1].signal as AbortSignal;
    first.unmount();
    expect(signal.aborted).toBe(true);
    const replacement = renderHook(() => useTreasuryBudget(1));
    await waitFor(() => expect(replacement.result.current.budget).toBeDefined());
    await act(async () => {
      finishAbandoned({
        ok: true,
        json: async () => ({
          items: [{
            id: "abandoned", proposalPublicKey: "abandoned", lifecycleId: 1,
            amount: "101", paidOutAmount: "0", totalPayoutAmount: "111",
            remainingPayoutAmount: "111", payoutAmountIntegrity: true,
            creationObservationStatus: "canonical", contractStatus: "approved",
            contractStatusFinality: "canonical", isPaused: false,
          }],
          total: 1, limit: 200, offset: 0, nextOffset: null,
        }),
      });
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(replacement.result.current.budget?.roundProposalCount).toBe(0);
    expect(replacement.result.current.budget?.approvedUnpaid).toBe("0");
    expect(replacement.result.current.error).toBeNull();
  });

  it("recovers after a failed scan on the next refresh and after a cleared balance error", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockImplementationOnce(emptyPage);
    vi.stubGlobal("fetch", fetchMock);
    const hook = renderHook(() => useTreasuryBudget(1));
    await waitFor(() => expect(hook.result.current.error).toContain("503"));
    expect(hook.result.current.budget).toBeUndefined();
    act(() => {
      useMinaBlockStore.getState().forceRefresh();
      useTreasuryStore.getState().setTreasuryState({ balanceRefreshToken: 1 });
    });
    await waitFor(() => expect(hook.result.current.budget?.roundProposalCount).toBe(0));
    expect(hook.result.current.error).toBeNull();
    act(() => useTreasuryStore.getState().setTreasuryState({ error: "Balance fetch failed." }));
    expect(hook.result.current.budget).toBeUndefined();
    act(() => useTreasuryStore.getState().setTreasuryState({ error: null }));
    expect(hook.result.current.budget?.liveBalance).toBe("100000000000");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one complete-list request across consumers and lifecycle changes", async () => {
    const fetchMock = vi.fn(emptyPage);
    vi.stubGlobal("fetch", fetchMock);
    const first = renderHook(({ id }) => useTreasuryBudget(id), {
      initialProps: { id: 1 },
    });
    const second = renderHook(() => useTreasuryBudget(2));
    await waitFor(() =>
      expect(first.result.current.budget?.liveBalance).toBe("100000000000"),
    );
    expect(second.result.current.budget?.roundProposalCount).toBe(0);
    first.rerender({ id: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hides prior totals during refresh and keeps a refresh failure unavailable", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(emptyPage)
      .mockResolvedValueOnce({ ok: false, status: 503 });
    vi.stubGlobal("fetch", fetchMock);
    const hook = renderHook(() => useTreasuryBudget(1));
    await waitFor(() => expect(hook.result.current.budget).toBeDefined());
    act(() => useMinaBlockStore.getState().forceRefresh());
    expect(hook.result.current.budget).toBeUndefined();
    await waitFor(() => expect(hook.result.current.error).toContain("503"));
    expect(hook.result.current.budget).toBeUndefined();
  });

  it("ignores a late response from an earlier refresh", async () => {
    let resolveFirst!: (response: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockImplementationOnce(emptyPage),
    );
    const hook = renderHook(() => useTreasuryBudget(1));
    act(() => {
      useMinaBlockStore.getState().forceRefresh();
      useTreasuryStore.getState().setTreasuryState({ balanceRefreshToken: 1 });
    });
    await waitFor(() => expect(hook.result.current.budget).toBeDefined());
    await act(async () => {
      resolveFirst({ ok: false, status: 503 });
    });
    expect(hook.result.current.budget?.liveBalance).toBe("100000000000");
    expect(hook.result.current.error).toBeNull();
  });

  it.each(["refresh", "endpoint"])("stops a superseded multi-page scan after %s changes", async (change) => {
    let finishOldPage!: (page: unknown) => void;
    const item = {
      id: "old", proposalPublicKey: "old", lifecycleId: 1, amount: "101",
      creationObservationStatus: "canonical", contractStatus: "unknown",
      contractStatusFinality: "canonical", isPaused: false, paidOutAmount: "0",
      totalPayoutAmount: "111", remainingPayoutAmount: "111", payoutAmountIntegrity: true,
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [item], total: 3, offset: 0, limit: 1, nextOffset: 1 }) })
      .mockResolvedValueOnce({ ok: true, json: () => new Promise((resolve) => { finishOldPage = resolve; }) })
      .mockImplementation(emptyPage);
    vi.stubGlobal("fetch", fetchMock);
    const hook = renderHook(() => useTreasuryBudget(1));
    await waitFor(() => expect(finishOldPage).toBeTypeOf("function"));
    const oldSignal = fetchMock.mock.calls[1]![1].signal as AbortSignal;
    expect(oldSignal).toBe(fetchMock.mock.calls[0]![1].signal);
    act(() => {
      if (change === "refresh") {
        useMinaBlockStore.getState().forceRefresh();
        useTreasuryStore.getState().setTreasuryState({ balanceRefreshToken: 1 });
      } else {
        useEndpointSettingsStore.getState().updateSettings({
          ...useEndpointSettingsStore.getState().value,
          apiUrl: "https://replacement-api.example.com",
        });
      }
    });
    expect(oldSignal.aborted).toBe(true);
    await waitFor(() => expect(hook.result.current.budget?.roundProposalCount).toBe(0));
    await act(async () => {
      finishOldPage({ items: [{ ...item, id: "old-2", proposalPublicKey: "old-2" }], total: 3, offset: 1, limit: 1, nextOffset: 2 });
    });
    // A fetch mock can ignore abort. The scan still must not request page three.
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(hook.result.current.budget?.roundProposalCount).toBe(0);
    expect(hook.result.current.error).toBeNull();
  });

  it("keeps a shared request active while another consumer still needs it", async () => {
    let finishPage!: (page: unknown) => void;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, json: () => new Promise((resolve) => { finishPage = resolve; }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const first = renderHook(() => useTreasuryBudget(1));
    const second = renderHook(() => useTreasuryBudget(2));
    await waitFor(() => expect(finishPage).toBeTypeOf("function"));
    const signal = fetchMock.mock.calls[0]![1].signal as AbortSignal;
    first.unmount();
    expect(signal.aborted).toBe(false);
    await act(async () => {
      finishPage({ items: [], total: 0, offset: 0, limit: 200, nextOffset: null });
    });
    await waitFor(() => expect(second.result.current.budget).toBeDefined());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hides the previous endpoint immediately and rejects an old balance source", async () => {
    const fetchMock = vi.fn(emptyPage);
    vi.stubGlobal("fetch", fetchMock);
    const hook = renderHook(() => useTreasuryBudget(1));
    await waitFor(() => expect(hook.result.current.budget).toBeDefined());
    act(() =>
      useEndpointSettingsStore.getState().updateSettings({
        ...useEndpointSettingsStore.getState().value,
        apiUrl: "https://new-api.example.com",
        minaNodeUrl: "https://new-mina.example.com/graphql",
      }),
    );
    expect(hook.result.current.budget).toBeUndefined();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(hook.result.current.budget).toBeUndefined();
    act(() =>
      useTreasuryStore.getState().setTreasuryState({
        balance: "200000000000",
        balanceSource: JSON.stringify([
          "https://new-mina.example.com/graphql",
          "owner",
        ]),
      }),
    );
    await waitFor(() =>
      expect(hook.result.current.budget?.liveBalance).toBe("200000000000"),
    );
    act(() =>
      useTreasuryStore
        .getState()
        .setTreasuryState({ error: "Balance fetch failed." }),
    );
    expect(hook.result.current.budget).toBeUndefined();
    expect(hook.result.current.error).toBe("Balance fetch failed.");
  });

  it("waits for the matching node balance when updated API payouts arrive first", async () => {
    let resolveBalance!: (balance: string) => void;
    vi.spyOn(minaAccounts, "fetchMinaAccountBalanceNanomina")
      .mockResolvedValueOnce("110000000000")
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveBalance = resolve;
          }),
      );
    const approved = {
      id: "approved",
      proposalPublicKey: "approved",
      lifecycleId: 1,
      amount: "100000000000",
      creationObservationStatus: "canonical",
      contractStatus: "approved",
      contractStatusFinality: "canonical",
      isPaused: false,
      paidOutAmount: "0",
      totalPayoutAmount: "110000000000",
      remainingPayoutAmount: "110000000000",
      payoutAmountIntegrity: true,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [approved],
          total: 1,
          offset: 0,
          limit: 200,
          nextOffset: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [
            {
              ...approved,
              paidOutAmount: "110000000000",
              remainingPayoutAmount: "0",
            },
          ],
          total: 1,
          offset: 0,
          limit: 200,
          nextOffset: null,
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const hook = renderHook(() => {
      useTreasuryHeaderBalance();
      return useTreasuryBudget(1);
    });
    await waitFor(() =>
      expect(hook.result.current.budget?.approvedUnpaid).toBe("110000000000"),
    );
    act(() => useMinaBlockStore.getState().forceRefresh());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    // The header can retain its previous value, but the budget cannot use it.
    expect(useTreasuryStore.getState().balance).toBe("110000000000");
    expect(hook.result.current.budget).toBeUndefined();
    await act(async () => {
      resolveBalance("0");
    });
    await waitFor(() =>
      expect(hook.result.current.budget?.liveBalance).toBe("0"),
    );
    expect(hook.result.current.budget?.approvedUnpaid).toBe("0");
  });
});
