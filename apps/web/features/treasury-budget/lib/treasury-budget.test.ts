import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchCompleteProposalBudgets,
  summarizeProposalBudgets,
  type BudgetProposalItem,
} from "./treasury-budget";

function proposal(
  id: string,
  overrides: Partial<BudgetProposalItem> = {},
): BudgetProposalItem {
  return {
    id,
    proposalPublicKey: `address-${id}`,
    lifecycleId: 2,
    amount: "101",
    creationObservationStatus: "canonical",
    contractStatus: "unknown",
    contractStatusFinality: "canonical",
    isPaused: false,
    paidOutAmount: "0",
    totalPayoutAmount: "111",
    remainingPayoutAmount: "111",
    payoutAmountIntegrity: true,
    ...overrides,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("proposal budget aggregation", () => {
  it("keeps the UInt64 payout boundary exact and rejects the next principal", () => {
    const principal = 16_769_767_339_735_956_014n;
    const total = (1n << 64n) - 1n;
    const item = proposal("uint64", {
      contractStatus: "approved",
      amount: principal.toString(),
      totalPayoutAmount: total.toString(),
      remainingPayoutAmount: total.toString(),
    });
    expect(summarizeProposalBudgets([item]).approvedUnpaid).toBe(total);
    expect(() => summarizeProposalBudgets([
      { ...item, amount: (principal + 1n).toString(), totalPayoutAmount: (total + 1n).toString(), remainingPayoutAmount: (total + 1n).toString() },
    ])).toThrow("inconsistent");
  });

  it("uses both pause fields when tally and pause observations differ", () => {
    const result = summarizeProposalBudgets([
      proposal("paused-after-tally", { contractStatus: "approved", isPaused: true }),
      proposal("pause-status", { contractStatus: "paused", isPaused: false }),
      proposal("unpaused-without-approval", { contractStatus: "unknown", isPaused: false }),
      proposal("approved-unpaused", { contractStatus: "approved", isPaused: false }),
    ]);
    expect(result.approvedUnpaid).toBe(111n);
    expect(result.rounds.get(2)).toEqual({ requested: 404n, pendingPayout: 111n, proposalCount: 4 });
  });

  it("separates all-round obligations from active round requests and bonds", () => {
    const result = summarizeProposalBudgets([
      proposal("old-approved", {
        lifecycleId: 1,
        contractStatus: "approved",
        paidOutAmount: "30",
        remainingPayoutAmount: "81",
      }),
      proposal("pending-approved", {
        contractStatus: "approved",
        contractStatusFinality: "pending",
      }),
      proposal("paid", {
        contractStatus: "approved",
        paidOutAmount: "111",
        remainingPayoutAmount: "0",
      }),
      proposal("pending", { creationObservationStatus: "pending" }),
      proposal("rejected", { contractStatus: "rejected" }),
      proposal("paused", { contractStatus: "approved", isPaused: true }),
      proposal("orphaned", {
        creationObservationStatus: "orphaned",
        amount: "invalid",
      }),
    ]);
    expect(result.approvedUnpaid).toBe(192n);
    expect(result.rounds.get(2)).toEqual({
      requested: 505n,
      pendingPayout: 111n,
      proposalCount: 5,
    });
  });

  it("rejects missing or inconsistent payout data instead of returning zero", () => {
    expect(() =>
      summarizeProposalBudgets([
        proposal("bad", { payoutAmountIntegrity: false }),
      ]),
    ).toThrow("inconsistent");
    expect(() =>
      summarizeProposalBudgets([proposal("bad", { paidOutAmount: undefined })]),
    ).toThrow("invalid amount");
    expect(() =>
      summarizeProposalBudgets([
        proposal("bad", { remainingPayoutAmount: "0" }),
      ]),
    ).toThrow("inconsistent");
    expect(() =>
      summarizeProposalBudgets([proposal("bad", { isPaused: undefined })]),
    ).toThrow("invalid observation");
  });
});

describe("complete proposal pagination", () => {
  it("returns an empty budget for a complete empty list", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], total: 0, limit: 200, offset: 0, nextOffset: null }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchCompleteProposalBudgets("https://example.com/api");
    expect(result).toEqual({ approvedUnpaid: 0n, rounds: new Map() });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    { total: 3, offset: 1, nextOffset: 2 },
    { total: 2, offset: 0, nextOffset: null },
    { total: 2, offset: 1, nextOffset: 1 },
  ])("rejects changed totals and invalid later-page positions: %j", async (laterPage) => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ items: [proposal("first")], total: 2, limit: 1, offset: 0, nextOffset: 1 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ items: [proposal("second")], limit: 1, ...laterPage }),
      });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchCompleteProposalBudgets("https://example.com/api")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("loads all pages and counts obligations beyond the first 200 records", async () => {
    const items = Array.from({ length: 201 }, (_, index) =>
      proposal(String(index), { contractStatus: "approved" }),
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: items.slice(0, 200),
          total: 201,
          limit: 200,
          offset: 0,
          nextOffset: 200,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: items.slice(200),
          total: 201,
          limit: 200,
          offset: 200,
          nextOffset: null,
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchCompleteProposalBudgets(
      "https://example.com/api",
    );
    expect(result.approvedUnpaid).toBe(201n * 111n);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![0]).toContain("offset=200");
  });

  it.each([
    { items: [], total: 1, offset: 0, limit: 200, nextOffset: null },
    { items: [], total: 0, offset: 0, limit: 200 },
    {
      items: [proposal("same"), proposal("same")],
      total: 2,
      offset: 0,
      limit: 200,
      nextOffset: null,
    },
    {},
  ])("rejects incomplete or malformed pages", async (page) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => page }),
    );
    await expect(
      fetchCompleteProposalBudgets("https://example.com/api"),
    ).rejects.toThrow();
  });

  it("does not return the first page when a later page fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            items: [proposal("first")],
            total: 2,
            limit: 1,
            offset: 0,
            nextOffset: 1,
          }),
        })
        .mockResolvedValueOnce({ ok: false, status: 503 }),
    );
    await expect(
      fetchCompleteProposalBudgets("https://example.com/api"),
    ).rejects.toThrow("503");
  });
});
