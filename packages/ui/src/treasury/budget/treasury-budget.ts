export interface TreasuryBudget {
  liveBalance: string;
  approvedUnpaid: string;
  roundRequested: string;
  roundPendingPayout: string;
  roundProposalCount: number;
}

export function getBudgetAvailable(
  budget: TreasuryBudget,
  includeRoundRequests = false,
): bigint {
  const available =
    BigInt(budget.liveBalance) -
    BigInt(budget.approvedUnpaid) -
    (includeRoundRequests ? BigInt(budget.roundPendingPayout) : 0n);
  return available > 0n ? available : 0n;
}

export function getBudgetDemandExceedsBalance(budget: TreasuryBudget): boolean {
  return (
    BigInt(budget.liveBalance) -
      BigInt(budget.approvedUnpaid) -
      BigInt(budget.roundPendingPayout) <
    0n
  );
}

export function formatBudgetMina(value: string | bigint, locale = "en"): string {
  const amount = BigInt(value);
  const absolute = amount < 0n ? -amount : amount;
  const numberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const whole = numberFormat.format(absolute / 1_000_000_000n);
  const fraction = (absolute % 1_000_000_000n)
    .toString()
    .padStart(9, "0")
    .replace(/0+$/, "");
  if (!fraction) return `${amount < 0n ? "-" : ""}${whole}`;
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1)
    .find((part) => part.type === "decimal")?.value ?? ".";
  const digits = new Intl.NumberFormat(locale, {
    useGrouping: false,
    minimumIntegerDigits: fraction.length,
  }).format(BigInt(fraction));
  return `${amount < 0n ? "-" : ""}${whole}${decimal}${digits}`;
}
