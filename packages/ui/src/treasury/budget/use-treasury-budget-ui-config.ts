import { useMemo } from "react";
import { useTreasuryIntl } from "../../i18n";
import {
  defaultTreasuryBudgetUiConfig,
  defaultTreasuryBudgetUiText,
  type TreasuryBudgetUiConfig,
} from "./treasury-budget-config";

/** Runtime text overrides are applied after these translated defaults. */
export function useTreasuryBudgetUiConfig(
  config?: TreasuryBudgetUiConfig,
): TreasuryBudgetUiConfig {
  const intl = useTreasuryIntl();
  return useMemo(() => {
    if (config) return config;
    const text = Object.fromEntries(
      Object.entries(defaultTreasuryBudgetUiText).map(([key, defaultMessage]) => {
        // Keep named values for the exact-amount formatter at the call site.
        const values = Object.fromEntries(
          [...defaultMessage.matchAll(/\{(\w+)\}/g)].map((match) => [
            match[1]!,
            match[0],
          ]),
        );
        return [
          key,
          intl.formatMessage({ id: `ui.treasuryBudget.${key}`, defaultMessage }, values),
        ];
      }),
    ) as typeof defaultTreasuryBudgetUiText;
    return { ...defaultTreasuryBudgetUiConfig, text };
  }, [config, intl]);
}
