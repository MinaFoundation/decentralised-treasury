import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TreasuryIntlProvider } from "../../i18n";
import { TreasuryBudgetSummary } from "./treasury-budget-summary";
import {
  formatBudgetMina,
  getBudgetAvailable,
  getBudgetDemandExceedsBalance,
  type TreasuryBudget,
} from "./treasury-budget";

const budget: TreasuryBudget = {
  liveBalance: "9007199254740993",
  approvedUnpaid: "9007199254740980",
  roundRequested: "10",
  roundPendingPayout: "11",
  roundProposalCount: 1,
};

describe("treasury budget arithmetic", () => {
  it("keeps nanomina precision and subtracts bonds in round demand", () => {
    expect(getBudgetAvailable(budget)).toBe(13n);
    expect(getBudgetAvailable(budget, true)).toBe(2n);
    expect(getBudgetDemandExceedsBalance(budget)).toBe(false);
    const exhausted = { ...budget, roundPendingPayout: "14" };
    expect(getBudgetAvailable(exhausted, true)).toBe(0n);
    expect(getBudgetDemandExceedsBalance(exhausted)).toBe(true);
    expect(
      getBudgetDemandExceedsBalance({ ...budget, roundPendingPayout: "13" }),
    ).toBe(false);
  });

  it("formats exact MINA values without floating point rounding", () => {
    expect(formatBudgetMina("9007199254740993")).toBe("9,007,199.254740993");
    expect(formatBudgetMina(1n)).toBe("0.000000001");
    expect(formatBudgetMina(1_100_000_000n)).toBe("1.1");
    expect(formatBudgetMina(0n)).toBe("0");
  });

  it("keeps exact fractional digits with locale-specific grouping and decimals", () => {
    expect(formatBudgetMina("9007199254740993", "de-DE")).toBe("9.007.199,254740993");
    expect(formatBudgetMina(1n, "de-DE")).toBe("0,000000001");
    expect(formatBudgetMina("18446744073709551615", "de-DE")).toBe("18.446.744.073,709551615");
  });

  it("renders translated budget defaults and exact locale-formatted amounts", () => {
    const { unmount } = render(
      <TreasuryIntlProvider locale="de-DE" messages={{
        "ui.treasuryBudget.roundOverviewTitle": "Antragsübersicht",
        "ui.treasuryBudget.treasuryBalanceLabel": "Bestand",
        "ui.treasuryBudget.budgetAmount": "{amount} MINA verfügbar",
      }}>
        <TreasuryBudgetSummary budget={budget} />
      </TreasuryIntlProvider>,
    );
    expect(screen.getByRole("heading", { name: "Antragsübersicht" })).toBeTruthy();
    expect(screen.getByText("Bestand")).toBeTruthy();
    expect(screen.getByText("9.007.199,254740993 MINA verfügbar")).toBeTruthy();
    unmount();
  });
});
