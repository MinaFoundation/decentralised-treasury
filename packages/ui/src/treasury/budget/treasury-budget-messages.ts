export const defaultTreasuryBudgetUiText = {
  budgetLoading: "Loading budget estimate…",
  budgetUnavailable: "Budget estimate unavailable.",
  fundingAllocation: "Allocation: {amount} MINA",
  estimatedAvailable: "Estimated available: {amount} MINA",
  roundOverviewTitle: "Overview",
  roundProposalsLabel: "Proposals this round",
  roundRequestedLabel: "Requested this round",
  treasuryBalanceLabel: "Treasury balance",
  approvedUnpaidLabel: "Total approved unpaid",
  approvedUnpaidInfoLabel: "About approved unpaid funds",
  approvedUnpaidDescription:
    "Across all rounds, including bonds. Paused proposals excluded.",
  budgetAmount: "{amount} MINA",
  roundOverBudgetTitle: "Requests exceed estimated available funds",
  roundOverBudget:
    "Estimated available after approved unpaid payouts: {available} MINA. Pending requests include bond returns. Some proposals may receive a partial payout or no payout.",
  activeRoundOverBudget:
    "Current round requests exceed the estimated available funds. Some proposals may receive a partial payout or no payout.",
  requestBudget:
    "Request: {request} MINA / estimated available: {available} MINA",
  budgetBreakdown:
    "Treasury: {balance} MINA · Approved unpaid: {approved} MINA · Other round requests, including bonds: {pending} MINA",
  overBudget:
    "Your request is more than is likely to be left. If proposals ahead of you are executed first, you may receive only part of your request, or nothing, including your bond. Consider lowering your ask or waiting for the next phase.",
  minimumRequest:
    "Minimum request: {minimum} MINA. Bond: {rate}% ({bond} MINA minimum).",
  supportNote:
    "Discuss your proposal with validators and delegates before you submit.",
  forumLink: "Forum",
  discordLink: "Discord",
  bondRisk:
    "The bond is included in the recipient’s payout after approval and execution, subject to available funds. You can lose the bond.",
  kycDeadline: "Complete KYC by the end of Voting. Estimated deadline: {date}.",
  kycDeadlineUnavailable:
    "Complete KYC by the end of Voting. The estimated deadline is unavailable.",
  payoutShare:
    "Remaining payout: {amount} MINA ({percent}% of estimated available funds).",
  potentialPayoutShare:
    "If approved, the payout would be {amount} MINA ({percent}% of estimated available funds).",
  rejectedPayout: "This proposal was rejected. No payout is available.",
  pausedPayout: "Payout is paused. The unpaid amount remains due.",
  completePayout: "This proposal has no unpaid amount.",
  payoutNoLiveFunds:
    "No funds are available now. The unpaid amount depends on future funds.",
  payoutNoFunds: "No funds are estimated to be available for this payout.",
  payoutAwaitingFundsLabel: "Awaiting funds",
  payoutBalanceUnavailableLabel: "Balance unavailable",
  partialPayout:
    "{amount} MINA will be paid now. {remaining} MINA remains unpaid. Further payouts depend on available funds.",
  payoutBalance: "Live treasury balance: {balance} MINA",
  payoutBalanceUnavailable:
    "Live treasury balance unavailable. Refresh before you execute a payout.",
  maxPayout: "Max",
  payoutExceedsBalance: "The payout exceeds the live treasury balance.",
  payoutReviewUnpaidLabel: "Unpaid after this payout",
  payoutReviewUnpaid:
    "{amount} MINA. Any unpaid amount can be paid later, subject to available funds.",
  payoutRefreshUnavailable: "Live treasury balance is unavailable.",
  payoutSessionChanged:
    "The payout session changed. Review the payout and try again.",
  payoutDataUnavailable:
    "Payout data is unavailable. Refresh the page and enter a valid payout amount.",
  payoutBalanceChanged:
    "The treasury balance changed. Review the live balance and enter a new payout amount.",
};

export const defaultTreasuryBudgetMessages: Record<string, string> =
  Object.fromEntries(
    Object.entries(defaultTreasuryBudgetUiText).map(([key, message]) => [
      `ui.treasuryBudget.${key}`,
      message,
    ]),
  );
