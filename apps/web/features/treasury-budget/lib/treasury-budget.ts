import { BOND_AMOUNT_DIVISOR } from "@repo/sdk/src/utils/proposal-amount.js";
import { resolveEndpointUrl } from "../../endpoint-settings/lib/endpoint-url";
import type { ProposalApiItem } from "../../treasury-header/lib/treasury-header-api";

export interface BudgetProposalItem extends Omit<
  ProposalApiItem,
  "creationObservationStatus"
> {
  creationObservationStatus?: "pending" | "canonical" | "orphaned" | null;
}

interface RoundBudget {
  requested: bigint;
  pendingPayout: bigint;
  proposalCount: number;
}

export interface ProposalBudgets {
  approvedUnpaid: bigint;
  rounds: Map<number, RoundBudget>;
}

function nanomina(value: unknown): bigint {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw new Error("Proposal budget data contains an invalid amount.");
  }
  return BigInt(value);
}

export function summarizeProposalBudgets(
  items: BudgetProposalItem[],
): ProposalBudgets {
  const result: ProposalBudgets = { approvedUnpaid: 0n, rounds: new Map() };
  for (const item of items) {
    if (item.creationObservationStatus === "orphaned") continue;
    if (
      (item.creationObservationStatus !== "pending" &&
        item.creationObservationStatus !== "canonical") ||
      typeof item.isPaused !== "boolean" ||
      !Number.isSafeInteger(item.lifecycleId) ||
      item.lifecycleId! < 0
    ) {
      throw new Error("Proposal budget data contains an invalid observation.");
    }
    const amount = nanomina(item.amount);
    const round = result.rounds.get(item.lifecycleId!) ?? {
      requested: 0n,
      pendingPayout: 0n,
      proposalCount: 0,
    };
    result.rounds.set(item.lifecycleId!, round);
    round.requested += amount;
    round.proposalCount += 1;
    if (
      item.isPaused ||
      item.contractStatus === "paused" ||
      item.contractStatus === "rejected"
    ) {
      continue;
    }
    if (
      (item.contractStatus !== "unknown" &&
        item.contractStatus !== "approved") ||
      (item.contractStatusFinality !== "pending" &&
        item.contractStatusFinality !== "canonical")
    ) {
      throw new Error(
        "Proposal budget data contains an invalid contract status.",
      );
    }
    const paid = nanomina(item.paidOutAmount);
    const total = amount + amount / BigInt(BOND_AMOUNT_DIVISOR);
    const remaining = total - paid;
    if (
      item.payoutAmountIntegrity !== true ||
      total > (1n << 64n) - 1n ||
      remaining < 0n ||
      nanomina(item.totalPayoutAmount) !== total ||
      nanomina(item.remainingPayoutAmount) !== remaining
    ) {
      throw new Error("Proposal budget payout data is inconsistent.");
    }
    // Reserve pending approvals too: finality must not release a commitment.
    if (item.contractStatus === "approved") result.approvedUnpaid += remaining;
    else round.pendingPayout += remaining;
  }
  return result;
}

export async function fetchCompleteProposalBudgets(
  apiUrl: string,
  signal?: AbortSignal,
): Promise<ProposalBudgets> {
  const items: BudgetProposalItem[] = [];
  const seen = new Set<string>();
  let expectedTotal: number | undefined;
  let offset = 0;
  for (;;) {
    signal?.throwIfAborted();
    const url = new URL(resolveEndpointUrl(apiUrl, "/proposals"));
    url.searchParams.set("limit", "200");
    url.searchParams.set("offset", String(offset));
    url.searchParams.set("sort", "createdAt,ASC");
    const response = await fetch(url.toString(), { signal });
    if (!response.ok)
      throw new Error(`Failed to fetch proposal budget: ${response.status}`);
    const page = await response.json();
    signal?.throwIfAborted();
    if (
      !Array.isArray(page.items) ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      !Number.isSafeInteger(page.limit) ||
      page.limit < 1 ||
      page.limit > 200 ||
      page.offset !== offset ||
      page.items.length > page.limit ||
      (expectedTotal !== undefined && page.total !== expectedTotal)
    ) {
      throw new Error(
        "Proposal budget pages are incomplete or changed during loading.",
      );
    }
    const total: number = page.total;
    expectedTotal = total;
    for (const item of page.items as BudgetProposalItem[]) {
      const key = item?.proposalPublicKey ?? item?.id;
      if (typeof key !== "string" || !key || seen.has(key)) {
        throw new Error(
          "Proposal budget pages contain duplicate or invalid records.",
        );
      }
      seen.add(key);
      items.push(item);
    }
    if (page.nextOffset === null) {
      if (items.length !== expectedTotal) {
        throw new Error("Proposal budget pages are incomplete.");
      }
      return summarizeProposalBudgets(items);
    }
    if (
      page.items.length === 0 ||
      page.nextOffset !== offset + page.items.length ||
      page.nextOffset >= total
    ) {
      throw new Error("Proposal budget pagination is invalid.");
    }
    offset = page.nextOffset;
  }
}
