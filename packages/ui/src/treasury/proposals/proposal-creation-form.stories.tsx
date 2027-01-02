import { type JSX, useState } from "react";
import { TreasuryIntlProvider } from "../../i18n";
import { BOND_AMOUNT_DIVISOR } from "@repo/sdk/src/utils/proposal-amount.js";
import type { TreasuryBudget } from "../../treasury-budget";
import { defaultTreasuryBudgetUiConfig } from "../../treasury-budget-config";
import { Button } from "../../components/ui/button";
import { ProposalAcknowledgements } from "./proposal-acknowledgements";
import { TreasuryTransactionFlowDialog } from "../../treasury/transactions/transaction-flow-dialog";
import {
  TreasuryProposalCreationForm,
  type TreasuryProposalCreationDraft,
} from "./proposal-creation-form";

export default {
  title: "Treasury/Proposal Creation Form",
};

export const Acknowledgements = {
  render: (): JSX.Element => <AcknowledgementsStory />,
};

function AcknowledgementsStory(): JSX.Element {
  const [accepted, setAccepted] = useState({ kyc: false, terms: false });
  return (
    <div className="w-full max-w-md space-y-5 p-6">
      <ProposalAcknowledgements value={accepted} onChange={setAccepted} />
      <Button disabled={!accepted.kyc || !accepted.terms} className="w-full">
        Create proposal
      </Button>
    </div>
  );
}

const proposalBudget: TreasuryBudget = {
  liveBalance: "1000000000000000",
  approvedUnpaid: "200000000000000",
  roundRequested: "300000000000000",
  roundPendingPayout: "330000000000000",
  roundProposalCount: 3,
};

export const Default = {
  render: (): JSX.Element => (
    <div className="mx-auto w-full max-w-6xl p-6">
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="proposal"
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        treasuryBalance="24000000"
        eligibleVotingWeight="360000"
        onSaveDraft={() => {}}
        initialTitle="Governance office-hours expansion"
        budget={proposalBudget}
        kycDeadline="2026-12-15T18:00:00.000Z"
        initialAmount="96000"
        initialRecipient="B62qrecipientAmbassador1111111111111111111111111111111111"
        initialContent={`# Governance office-hours expansion

## Summary

Expand recurring governance office hours and contributor support sessions across additional regions.

## Deliverables

- weekly office hours
- facilitator stipends
- reporting and follow-up`}
      />
    </div>
  ),
};

export const OverBudget = {
  render: (): JSX.Element => (
    <div className="mx-auto w-full max-w-6xl p-6">
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="proposal"
        connectedWalletAddress="wallet"
        initialTitle="Community support"
        initialContent={"## Summary\n\nSupport community contributors."}
        initialRecipient="recipient"
        initialAmount="500000"
        budget={proposalBudget}
      />
    </div>
  ),
};

export const LocalizedMessages = {
  parameters: {
    docs: { description: { story: "Partial German catalog for layout checks. Untranslated legal paragraphs retain the English source." } },
  },
  render: (): JSX.Element => (
    <TreasuryIntlProvider locale="de-DE" messages={{
      "ui.treasuryBudget.requestBudget": "Antrag: {request} MINA / geschätzt verfügbar: {available} MINA",
      "ui.treasuryBudget.kycDeadline": "Geschätzte KYC-Frist: {date}.",
      "ui.proposalAcknowledgements.title": "Erforderliche Bestätigungen",
      "ui.proposalAcknowledgements.description": "Bestätigen Sie beide Hinweise, bevor Sie diesen Antrag erstellen.",
      "ui.proposalAcknowledgements.readMore": "Mehr erfahren",
      "ui.proposalAcknowledgements.close": "Schließen",
      "ui.proposalAcknowledgements.kyc.title": "Identitätsprüfung erforderlich",
    }}>
      <Default.render />
    </TreasuryIntlProvider>
  ),
};

export const BudgetUnavailable = {
  render: (): JSX.Element => (
    <div className="mx-auto w-full max-w-6xl p-6">
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="proposal"
        connectedWalletAddress="wallet"
        initialTitle="Community support"
        initialContent={"## Summary\n\nSupport community contributors."}
        initialRecipient="recipient"
        initialAmount="96000"
      />
    </div>
  ),
};

export const WalletRequired = {
  render: (): JSX.Element => (
    <div className="mx-auto w-full max-w-6xl p-6">
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="proposal"
        connectedWalletAddress={null}
        onConnectWalletClick={() => {}}
        onSaveDraft={() => {}}
      />
    </div>
  ),
};

export const DraftOnly = {
  render: (): JSX.Element => (
    <div className="mx-auto w-full max-w-6xl p-6">
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="cooldown"
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        treasuryBalance="24000000"
        eligibleVotingWeight="360000"
        onSaveDraft={() => {}}
        initialTitle="Governance office-hours expansion"
        initialAmount="96000"
        initialRecipient="B62qrecipientAmbassador1111111111111111111111111111111111"
        initialContent={`# Governance office-hours expansion

## Summary

Expand recurring governance office hours and contributor support sessions across additional regions.`}
      />
    </div>
  ),
};

export const WithTransactionFlow = {
  render: (): JSX.Element => <ProposalCreationTransactionStory />,
};

function ProposalCreationTransactionStory(): JSX.Element {
  const [draft, setDraft] = useState<TreasuryProposalCreationDraft | null>(
    null,
  );
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="mx-auto w-full max-w-6xl p-6">
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="proposal"
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        treasuryBalance="24000000"
        eligibleVotingWeight="360000"
        budget={proposalBudget}
        kycDeadline="2026-12-15T18:00:00.000Z"
        budgetConfig={{
          ...defaultTreasuryBudgetUiConfig,
          forumUrl: "https://example.com/forum",
          discordUrl: "https://example.com/discord",
        }}
        onSaveDraft={(nextDraft) => {
          setDraft(nextDraft);
        }}
        initialTitle="Governance office-hours expansion"
        initialAmount="96000"
        initialRecipient="B62qrecipientAmbassador1111111111111111111111111111111111"
        initialContent={`# Governance office-hours expansion

## Summary

Expand recurring governance office hours and contributor support sessions across additional regions.

## Deliverables

- weekly office hours
- facilitator stipends
- reporting and follow-up`}
        onSubmit={(nextDraft) => {
          setDraft(nextDraft);
          setDialogOpen(true);
        }}
      />

      <TreasuryTransactionFlowDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        kind="createProposal"
        senderAddress={draft?.proposerAddress ?? null}
        transactionDetailsCode={
          draft
            ? `{
  feePayer: {
    body: {
      publicKey: "${draft.proposerAddress}",
      fee: "100000000",
      nonce: "12"
    }
  },
  accountUpdates: [
    {
      publicKey: "B62qproposalzkapp111111111111111111111111111111111111",
      update: { appState: ["${draft.lifecycleId ?? "-"}", "${draft.recipient}", "${draft.amount}"] },
      authorizationKind: "proof"
    }
  ]
}`
            : undefined
        }
        submitLabel="Create proposal transaction"
        summaryItems={
          draft
            ? [
                {
                  label: "Lifecycle",
                  value: `Lifecycle ${draft.lifecycleId ?? "-"}`,
                },
                { label: "Title", value: extractProposalTitle(draft.content) },
                { label: "Recipient", value: draft.recipient, mono: true },
                { label: "Amount", value: `${draft.amount} MINA` },
                {
                  label: "Derived bond",
                  value: `${formatBondAmount(draft.amount)} MINA`,
                },
              ]
            : []
        }
        onCompile={() => delay(1400)}
        onProve={() => delay(1500)}
        onSignAndSend={async () => {
          await delay(1200);
          return {
            hash: "5JuDcreateProposalHash1111111111111111111111111111111111111",
          };
        }}
        onWaitForInclusion={async ({ hash }) => {
          await delay(3200);
          return {
            hash,
            blockHeight: 452041,
          };
        }}
        onPostInclusion={async () => {
          await delay(2200);
        }}
      />
    </div>
  );
}

function extractProposalTitle(contents: string): string {
  const match = contents.match(/^\s*#\s+(.+?)\s*(?:\n+|$)/);
  return match?.[1]?.trim() || "Untitled proposal";
}

function formatBondAmount(amount: string): string {
  const normalized = Number(amount.replace(/,/g, ""));
  if (!Number.isFinite(normalized)) {
    return "-";
  }
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(Math.floor(normalized / BOND_AMOUNT_DIVISOR));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
