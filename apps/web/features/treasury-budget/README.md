# Treasury budget UI

These changes affect browser presentation and payout input checks only. They do not change contracts, SDK constants, API responses, or CLI behavior.

The minimum request and bond rate come from `MIN_PROPOSAL_AMOUNT` and `BOND_AMOUNT_DIVISOR`. The current values produce a 10 MINA minimum and a 10% bond. The creation form accepts at most nine decimal places. The principal plus its derived bond must fit the existing UInt64 payout limit.

## Configuration

Set `NEXT_PUBLIC_TREASURY_UI_CONFIG` to a JSON object. The existing runtime configuration script reads it when the web container starts. Local development also supports the environment variable.

```json
{
  "locale": "en",
  "messages": {
    "ui.treasuryBudget.roundOverviewTitle": "Overview"
  },
  "fundingPhaseName": "Example funding phase",
  "fundingPhaseAllocationMina": "1000000",
  "forumUrl": "https://example.com/forum",
  "discordUrl": "https://example.com/discord",
  "displayTimezone": "UTC",
  "kycDeadlineEnabled": true,
  "text": {
    "estimatedAvailable": "Estimated available: {amount} MINA"
  }
}
```

These values are examples. There are no default production phase, allocation, or support URLs. Unset fields remain hidden. The allocation is a display value, not a spending limit.

`locale` accepts a language tag supported by the browser's Intl implementation, such as `en` or `sk-SK`. Invalid or unsupported values use the provider default, English. This setting does not download translations.

`messages` accepts a JSON object with nonblank message IDs and nonblank string values. Other shapes retain the default catalog. The app passes the locale and messages to the existing `TreasuryIntlProvider`.

Budget message IDs use `ui.treasuryBudget.<key>`. The English catalog is in `packages/ui/src/treasury/budget/treasury-budget-messages.ts`. Other existing UI IDs are in `packages/ui/src/i18n.tsx`. Supply translations under the same IDs and keep their named placeholders.

The app resolves translated defaults first. Explicit `text` values then replace those defaults, even when the override matches the original English value. Unset fields keep their translated defaults. Invalid JSON retains the defaults for the selected locale.

`text` can override any key in `packages/ui/src/treasury/budget/treasury-budget-messages.ts`. Keep the same named placeholders in each override. Invalid overrides retain their defaults. Links accept HTTP or HTTPS URLs without credentials. Amounts accept decimal MINA strings with up to nine decimal places. Invalid timezones use UTC.

The injected runtime JSON takes precedence over build-time values. Update the container environment and reload the page after a deployment change. Bootstrap preserves an existing web UI JSON assignment when it regenerates an environment family.

The dashboard cards use `roundOverviewTitle`, `roundProposalsLabel`, `roundRequestedLabel`, `treasuryBalanceLabel`, `approvedUnpaidLabel`, `approvedUnpaidInfoLabel`, `approvedUnpaidDescription`, and `budgetAmount`. The info icon opens the approved unpaid description by click, tap, or keyboard. The warning uses `roundOverBudgetTitle` and `roundOverBudget`. Keep `{amount}` in `budgetAmount` and `{available}` in `roundOverBudget`. These keys replace `roundSummary` before release.

`acknowledgements` can contain the complete `ProposalAcknowledgementsConfig` object. Its shape is defined in `packages/ui/src/treasury/proposals/proposal-acknowledgements-config.ts`. Links remain structured `{ "label": "…", "href": "https://…" }` entries. Invalid objects retain the existing legal text. No HTML is evaluated.

Default acknowledgement messages use `ui.proposalAcknowledgements.*`. The catalog is in `packages/ui/src/treasury/proposals/proposal-acknowledgements-messages.ts`. It includes `title`, `description`, `readMore`, `close`, `kyc.label`, `kyc.title`, and `terms`. KYC section IDs use `kyc.sections.<section>.title` and `kyc.sections.<section>.paragraphs.<paragraph>`, with zero-based indexes.

Translate each complete legal paragraph. Preserve its `<linkN>…</linkN>` tokens from the catalog. Each number identifies a link's position in the structured paragraph; it is not a sequence number across paragraphs. Translations can move these tokens and change their labels. The structured default keeps each destination. A label that displays the URL itself keeps that exact URL.

A valid explicit `acknowledgements` object replaces the complete acknowledgement configuration and its translations. It does not merge individual paragraphs with the default catalog. Use `messages` to translate the existing legal text. Use the complete object when deployment-specific text or link destinations must take precedence.

The KYC note follows the end-of-Voting deadline in the user's budget brief. Its date is an estimate from the existing lifecycle schedule and configured slot duration. It shows the timezone.

The KYC and privacy paragraphs match `DT byline_privacy disclaimer and Blockpass personal data flow.md`. That document requires verification before disbursement; it does not specify a Voting deadline. The terms URL retains the user's explicit `https://info.minadt.com/terms` placeholder instead of the document's `https://minadt.com/terms` link.

## Estimates and payout controls

- The dashboard shows four small cards: proposal count, requested amount this round, live treasury balance, and approved unpaid payouts. It also shows them during Proposal period.
- Approved unpaid payouts cover all rounds and include bonds. Paid amounts and paused proposals are excluded. Partial payouts retain only their unpaid remainder.
- Header availability is the live balance minus these approved unpaid payouts, with a minimum of zero.
- A full-width amber warning shows this available amount. It appears when the live balance cannot cover unpaid approvals plus active unapproved payouts in the selected round, including bonds. The card layout does not change this calculation.
- The form also subtracts active unapproved payouts in the current round. Existing obligations include their bonds.
- A new request adds its bond to the treasury. The form compares its principal with the estimate to avoid counting that bond twice.
- Over-budget warnings do not prevent proposal creation. Existing amount and acknowledgement requirements still apply.
- Detail availability adds back this proposal's approved obligation before calculating its payout percentage. Its demand warning refers to the current round.
- Max uses the smaller of the remaining payout and live balance. A partial payout leaves the remainder unpaid. Later payouts depend on available funds.
- Zero funds show `Awaiting funds`. An unavailable balance shows `Balance unavailable`. Both states disable payout controls.

All calculations use integer nanomina. The browser loads every page from the existing proposals endpoint. It shares the result across views and refreshes it with the existing block refresh. Typing and table pagination do not cause a new budget scan. Superseded scans stop when their consumers move to a new endpoint or refresh.

Missing, invalid, failed, or incomplete data shows an unavailable estimate. Balance, summary, and the detail proposal must match the current refresh generation. These are estimates from separate services, not an atomic chain snapshot. Execution checks the balance again before transaction preparation.

Failed account requests remain errors. Only a confirmed missing account produces a zero balance. Changes to the API, node, network, or treasury owner invalidate the payout review and its prepared transaction.

The frontend scan grows with the number of proposals. It needs no new API or database changes. No new dependency was added.

Creation reviews close when wallet, network, lifecycle, period, legal context, or pause state changes. Payout reviews also close when material proposal data changes or a detail refresh fails. These changes do not close a review after its transaction is sent. Late results cannot update a replacement review. Ordinary unchanged refreshes preserve reviews.
