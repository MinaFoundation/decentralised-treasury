import { describe, expect, it, afterEach, vi } from "vitest";
import { defaultProposalAcknowledgements } from "@repo/ui/treasury-proposal-creation-form";
import { defaultTreasuryBudgetUiConfig } from "@repo/ui/treasury-budget-config";
import {
  getTreasuryBudgetUiConfig,
  parseTreasuryBudgetUiConfig,
} from "./treasury-budget-ui-config";

afterEach(() => vi.unstubAllEnvs());

describe("treasury UI configuration", () => {
  it("keeps safe defaults for missing or invalid JSON", () => {
    for (const value of [undefined, "{", "null", "[]"]) {
      expect(parseTreasuryBudgetUiConfig(value)).toEqual(
        defaultTreasuryBudgetUiConfig,
      );
    }
  });

  it("accepts display configuration without changing contract rules", () => {
    const config = parseTreasuryBudgetUiConfig(
      JSON.stringify({
        fundingPhaseName: "Phase 1",
        fundingPhaseAllocationMina: "1000000",
        forumUrl: "https://example.com/forum",
        discordUrl: "https://example.com/chat",
        displayTimezone: "Europe/Bratislava",
        kycDeadlineEnabled: false,
        bondRate: 1,
        minimumRequest: 100,
        text: { estimatedAvailable: "Available estimate: {amount} MINA" },
      }),
    );
    expect(config.fundingPhaseName).toBe("Phase 1");
    expect(config.displayTimezone).toBe("Europe/Bratislava");
    expect(config.kycDeadlineEnabled).toBe(false);
    expect(config.text.estimatedAvailable).toBe(
      "Available estimate: {amount} MINA",
    );
    expect(config).not.toHaveProperty("bondRate");
    expect(config).not.toHaveProperty("minimumRequest");
  });

  it("accepts a supported locale and a nonempty string message map", () => {
    const messages = { "ui.treasuryBudget.roundOverviewTitle": "Prehľad návrhov" };
    const config = parseTreasuryBudgetUiConfig(JSON.stringify({ locale: "sk-SK", messages }));
    expect(config.locale).toBe("sk-SK");
    expect(config.messages).toEqual(messages);
  });

  it.each([
    { locale: "invalid_locale", messages: [] },
    { locale: "zz-ZZ", messages: {} },
    { messages: { title: " " } },
    { messages: { title: 1 } },
    { messages: { " ": "Title" } },
    { messages: "Title" },
  ])("rejects invalid locale or message shapes: %j", value => {
    const config = parseTreasuryBudgetUiConfig(JSON.stringify(value));
    expect(config.locale).toBeUndefined();
    expect(config.messages).toBeUndefined();
  });

  it("applies explicit text after localized defaults, including the original English text", () => {
    const defaults = {
      ...defaultTreasuryBudgetUiConfig,
      text: { ...defaultTreasuryBudgetUiConfig.text, roundOverviewTitle: "Prehľad", budgetUnavailable: "Odhad nie je dostupný." },
    };
    const config = parseTreasuryBudgetUiConfig(JSON.stringify({
      text: { roundOverviewTitle: defaultTreasuryBudgetUiConfig.text.roundOverviewTitle },
    }), defaults);
    expect(config.text.roundOverviewTitle).toBe("Overview");
    expect(config.text.budgetUnavailable).toBe("Odhad nie je dostupný.");
    expect(config.text).not.toBe(defaults.text);
    expect(defaults.text.roundOverviewTitle).toBe("Prehľad");
    for (const json of [undefined, "{", "[]"]) {
      const fallback = parseTreasuryBudgetUiConfig(json, defaults);
      expect(fallback.text).toEqual(defaults.text);
      expect(fallback.text).not.toBe(defaults.text);
    }
  });

  it("invalidates the cache when localized defaults change with the same JSON", () => {
    vi.stubEnv("NEXT_PUBLIC_TREASURY_UI_CONFIG", '{"text":{"roundOverviewTitle":"Operator title"}}');
    const firstDefaults = { ...defaultTreasuryBudgetUiConfig, text: { ...defaultTreasuryBudgetUiConfig.text, budgetUnavailable: "First locale" } };
    const secondDefaults = { ...defaultTreasuryBudgetUiConfig, text: { ...defaultTreasuryBudgetUiConfig.text, budgetUnavailable: "Second locale" } };
    const first = getTreasuryBudgetUiConfig(firstDefaults);
    expect(getTreasuryBudgetUiConfig(firstDefaults)).toBe(first);
    const second = getTreasuryBudgetUiConfig(secondDefaults);
    expect(second).not.toBe(first);
    expect(second.text.budgetUnavailable).toBe("Second locale");
    expect(second.text.roundOverviewTitle).toBe("Operator title");
  });

  it("preserves each consumer's config and acknowledgements when defaults alternate", () => {
    vi.stubEnv("NEXT_PUBLIC_TREASURY_UI_CONFIG", JSON.stringify({
      acknowledgements: defaultProposalAcknowledgements,
    }));
    const firstDefaults = { ...defaultTreasuryBudgetUiConfig, text: { ...defaultTreasuryBudgetUiConfig.text } };
    const secondDefaults = { ...defaultTreasuryBudgetUiConfig, text: { ...defaultTreasuryBudgetUiConfig.text } };
    const first = getTreasuryBudgetUiConfig(firstDefaults);
    const second = getTreasuryBudgetUiConfig(secondDefaults);
    expect(second).not.toBe(first);
    expect(getTreasuryBudgetUiConfig(firstDefaults)).toBe(first);
    expect(getTreasuryBudgetUiConfig(firstDefaults).acknowledgements).toBe(first.acknowledgements);
    expect(getTreasuryBudgetUiConfig(secondDefaults)).toBe(second);
    expect(getTreasuryBudgetUiConfig(secondDefaults).acknowledgements).toBe(second.acknowledgements);
  });

  it("rejects unsafe links, invalid timezones and broken placeholders", () => {
    const config = parseTreasuryBudgetUiConfig(
      JSON.stringify({
        fundingPhaseAllocationMina: "-1",
        forumUrl: "javascript:alert(1)",
        discordUrl: "https://user:password@example.com",
        displayTimezone: "invalid",
        text: { estimatedAvailable: "Available", partialPayout: "{unknown}" },
      }),
    );
    expect(config).toEqual(defaultTreasuryBudgetUiConfig);
  });

  it("accepts structured acknowledgement copy and rejects unsafe destinations", () => {
    expect(
      parseTreasuryBudgetUiConfig(
        JSON.stringify({ acknowledgements: defaultProposalAcknowledgements }),
      ).acknowledgements,
    ).toEqual(defaultProposalAcknowledgements);
    const unsafe = {
      ...defaultProposalAcknowledgements,
      terms: { text: [{ label: "Terms", href: "javascript:alert(1)" }] },
    };
    expect(
      parseTreasuryBudgetUiConfig(JSON.stringify({ acknowledgements: unsafe }))
        .acknowledgements,
    ).toBeUndefined();
  });

  it("keeps config identity stable until the environment changes", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_TREASURY_UI_CONFIG",
      '{"fundingPhaseName":"Phase 1"}',
    );
    const config = getTreasuryBudgetUiConfig();
    expect(getTreasuryBudgetUiConfig()).toBe(config);
    vi.stubEnv(
      "NEXT_PUBLIC_TREASURY_UI_CONFIG",
      '{"fundingPhaseName":"Phase 2"}',
    );
    expect(getTreasuryBudgetUiConfig().fundingPhaseName).toBe("Phase 2");
    expect(getTreasuryBudgetUiConfig()).not.toBe(config);
  });
});
