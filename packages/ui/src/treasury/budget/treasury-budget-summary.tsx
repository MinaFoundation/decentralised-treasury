import { useTreasuryIntl } from "../../i18n";
import { useTreasuryBudgetUiConfig } from "./use-treasury-budget-ui-config";
import { AlertTriangle, Info } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../components/ui/popover";
import {
  formatBudgetMina,
  getBudgetAvailable,
  getBudgetDemandExceedsBalance,
  type TreasuryBudget,
} from "./treasury-budget";
import {
  formatBudgetText,
  type TreasuryBudgetUiConfig,
} from "./treasury-budget-config";

interface BudgetSummaryProps {
  budget?: TreasuryBudget;
  loading?: boolean;
  config?: TreasuryBudgetUiConfig;
}

export function TreasuryFundingSummary({
  budget,
  loading,
  config: providedConfig,
}: BudgetSummaryProps) {
  const intl = useTreasuryIntl();
  const config = useTreasuryBudgetUiConfig(providedConfig);
  return (
    <div
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs leading-relaxed text-muted-foreground"
      data-component="treasury-funding-summary"
    >
      {config.fundingPhaseName ? (
        <span className="font-medium text-foreground">
          {config.fundingPhaseName}
        </span>
      ) : null}
      {config.fundingPhaseAllocationMina ? (
        <span>
          {formatBudgetText(config.text.fundingAllocation, {
            amount: config.fundingPhaseAllocationMina,
          })}
        </span>
      ) : null}
      <span>
        {budget
          ? formatBudgetText(config.text.estimatedAvailable, {
              amount: formatBudgetMina(getBudgetAvailable(budget), intl.locale),
            })
          : loading
            ? config.text.budgetLoading
            : config.text.budgetUnavailable}
      </span>
    </div>
  );
}

export function TreasuryBudgetSummary({
  budget,
  loading,
  config: providedConfig,
}: BudgetSummaryProps) {
  const intl = useTreasuryIntl();
  const config = useTreasuryBudgetUiConfig(providedConfig);
  return (
    <div
      className="space-y-3 text-sm leading-relaxed"
      data-component="treasury-budget-summary"
    >
      <h2 className="text-base font-semibold tracking-tight">
        {config.text.roundOverviewTitle}
      </h2>
      {budget ? (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            [config.text.roundProposalsLabel, budget.roundProposalCount],
            [config.text.roundRequestedLabel, budget.roundRequested],
            [config.text.treasuryBalanceLabel, budget.liveBalance],
            [config.text.approvedUnpaidLabel, budget.approvedUnpaid],
          ].map(([label, value], index) => (
            <div
              key={index}
              className="min-w-0 rounded-xl border border-border/70 bg-background p-3 sm:p-4"
            >
              <dt className="flex min-h-8 items-center justify-between gap-1 text-xs text-muted-foreground sm:min-h-6">
                {label}
                {index === 3 ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                        aria-label={config.text.approvedUnpaidInfoLabel}
                      >
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      side="top"
                      align="end"
                      collisionPadding={12}
                      className="w-64 max-w-[calc(100vw-1.5rem)] px-3 py-2 text-xs leading-relaxed"
                      aria-label={config.text.approvedUnpaidInfoLabel}
                    >
                      {config.text.approvedUnpaidDescription}
                    </PopoverContent>
                  </Popover>
                ) : null}
              </dt>
              <dd className="mt-1">
                <span className="block break-words text-lg font-semibold leading-snug tracking-tight tabular-nums sm:text-2xl">
                  {index === 0
                    ? intl.formatNumber(Number(value))
                    : formatBudgetText(config.text.budgetAmount, {
                        amount: formatBudgetMina(String(value), intl.locale),
                      })}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted-foreground">
          {loading ? config.text.budgetLoading : config.text.budgetUnavailable}
        </p>
      )}
      {budget && getBudgetDemandExceedsBalance(budget) ? (
        <div
          className="flex w-full items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-900 sm:p-4"
          data-component="treasury-budget-warning"
        >
          <AlertTriangle
            className="h-6 w-6 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{config.text.roundOverBudgetTitle}</p>
            <p>
              {formatBudgetText(config.text.roundOverBudget, {
                available: formatBudgetMina(getBudgetAvailable(budget), intl.locale),
              })}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
