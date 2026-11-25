import {
  defaultTreasuryBudgetUiConfig,
  defaultTreasuryBudgetUiText,
  type TreasuryBudgetUiConfig,
} from "@repo/ui/treasury-budget-config";
import type { ProposalAcknowledgementsConfig } from "@repo/ui/treasury-proposal-creation-form";
import { getRuntimeConfig } from "../../runtime-config/lib/get-runtime-config";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWebUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function isLinkedText(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (part) =>
        typeof part === "string" ||
        (isRecord(part) &&
          typeof part.label === "string" &&
          isWebUrl(part.href)),
    )
  );
}

function isAcknowledgements(
  value: unknown,
): value is ProposalAcknowledgementsConfig {
  if (!isRecord(value) || !isRecord(value.kyc) || !isRecord(value.terms))
    return false;
  return (
    [
      value.title,
      value.description,
      value.readMoreLabel,
      value.closeLabel,
      value.kyc.label,
      value.kyc.title,
    ].every((part) => typeof part === "string" && part.trim().length > 0) &&
    isLinkedText(value.terms.text) &&
    Array.isArray(value.kyc.sections) &&
    value.kyc.sections.length > 0 &&
    value.kyc.sections.every(
      (section) =>
        isRecord(section) &&
        (section.title === undefined || typeof section.title === "string") &&
        Array.isArray(section.paragraphs) &&
        section.paragraphs.length > 0 &&
        section.paragraphs.every(isLinkedText),
    )
  );
}

export function parseTreasuryBudgetUiConfig(
  json?: string,
  defaults: TreasuryBudgetUiConfig = defaultTreasuryBudgetUiConfig,
): TreasuryBudgetUiConfig {
  const config: TreasuryBudgetUiConfig = {
    ...defaults,
    text: { ...defaults.text },
  };
  if (!json) return config;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return config;
  }
  if (!isRecord(value)) return config;
  if (typeof value.locale === "string") {
    try {
      const [locale] = Intl.DateTimeFormat.supportedLocalesOf(value.locale);
      if (locale) config.locale = locale;
    } catch {
      /* Keep the provider's default locale. */
    }
  }
  if (
    isRecord(value.messages) &&
    Object.keys(value.messages).length > 0 &&
    Object.entries(value.messages).every(
      ([key, message]) =>
        key.trim().length > 0 &&
        typeof message === "string" &&
        message.trim().length > 0,
    )
  ) {
    config.messages = value.messages as Record<string, string>;
  }
  if (
    typeof value.fundingPhaseName === "string" &&
    value.fundingPhaseName.trim()
  ) {
    config.fundingPhaseName = value.fundingPhaseName.trim();
  }
  if (
    typeof value.fundingPhaseAllocationMina === "string" &&
    /^\d+(\.\d{1,9})?$/.test(value.fundingPhaseAllocationMina)
  ) {
    config.fundingPhaseAllocationMina = value.fundingPhaseAllocationMina;
  }
  if (isWebUrl(value.forumUrl)) config.forumUrl = value.forumUrl;
  if (isWebUrl(value.discordUrl)) config.discordUrl = value.discordUrl;
  if (typeof value.displayTimezone === "string") {
    try {
      new Intl.DateTimeFormat("en", {
        timeZone: value.displayTimezone,
      }).format();
      config.displayTimezone = value.displayTimezone;
    } catch {
      /* Keep the explicit UTC default. */
    }
  }
  if (typeof value.kycDeadlineEnabled === "boolean")
    config.kycDeadlineEnabled = value.kycDeadlineEnabled;
  if (isAcknowledgements(value.acknowledgements))
    config.acknowledgements = value.acknowledgements;
  if (isRecord(value.text)) {
    for (const key of Object.keys(
      defaultTreasuryBudgetUiText,
    ) as (keyof typeof defaultTreasuryBudgetUiText)[]) {
      const override = value.text[key];
      if (typeof override !== "string" || !override.trim()) continue;
      const placeholders = (text: string) =>
        [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(",");
      if (
        placeholders(override) ===
        placeholders(defaultTreasuryBudgetUiText[key])
      )
        config.text[key] = override;
    }
  }
  return config;
}

const configCache = new WeakMap<
  TreasuryBudgetUiConfig,
  { json: string | undefined; config: TreasuryBudgetUiConfig }
>();

export function getTreasuryBudgetUiConfig(
  defaults: TreasuryBudgetUiConfig = defaultTreasuryBudgetUiConfig,
): TreasuryBudgetUiConfig {
  const json = getRuntimeConfig().treasuryUiConfig;
  const cached = configCache.get(defaults);
  if (cached && cached.json === json) return cached.config;
  const config = parseTreasuryBudgetUiConfig(json, defaults);
  configCache.set(defaults, { json, config });
  return config;
}
