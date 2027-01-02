import type { ProposalAcknowledgementsConfig } from "../proposals/proposal-acknowledgements-config";

import { defaultTreasuryBudgetUiText } from "./treasury-budget-messages";
export { defaultTreasuryBudgetUiText } from "./treasury-budget-messages";

export interface TreasuryBudgetUiConfig {
  locale?: string;
  messages?: Record<string, string>;
  fundingPhaseName?: string;
  fundingPhaseAllocationMina?: string;
  forumUrl?: string;
  discordUrl?: string;
  displayTimezone: string;
  kycDeadlineEnabled: boolean;
  text: typeof defaultTreasuryBudgetUiText;
  acknowledgements?: ProposalAcknowledgementsConfig;
}

export const defaultTreasuryBudgetUiConfig: TreasuryBudgetUiConfig = {
  displayTimezone: "UTC",
  kycDeadlineEnabled: true,
  text: defaultTreasuryBudgetUiText,
};

export function formatBudgetText(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    values[key] === undefined ? match : String(values[key]),
  );
}
