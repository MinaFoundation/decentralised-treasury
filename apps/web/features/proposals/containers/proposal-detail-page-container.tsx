"use client";

import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import { useRouter } from "next/navigation";
import { useTreasuryIntl } from "@repo/ui/i18n";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { formatBudgetMina } from "@repo/ui/treasury-budget";
import {
  defaultTreasuryBudgetUiConfig,
  formatBudgetText,
  type TreasuryBudgetUiConfig,
  useTreasuryBudgetUiConfig,
} from "@repo/ui/treasury-budget-config";
import { useTreasuryBudget } from "../../treasury-budget/hooks/use-treasury-budget";
import { getTreasuryBudgetUiConfig } from "../../treasury-budget/lib/treasury-budget-ui-config";
import { fetchMinaAccountBalanceNanomina } from "../../treasury-header/lib/mina-accounts";
import { TreasuryProposalDetail } from "@repo/ui/treasury-proposal-detail";
import { TreasuryTransactionFlowDialog } from "@repo/ui/treasury-transaction-flow-dialog";
import type { TreasuryTransactionSummaryItem } from "@repo/ui/treasury-transaction-flow-dialog";
import { withMinimumLoadingDuration } from "../../app-shell/lib/minimum-loading-duration";
import { useAppShellStore } from "../../app-shell/store/app-shell-store";
import { useEndpointSettingsState } from "../../endpoint-settings/store/endpoint-settings-store.selectors";
import { useEndpointSettingsStore } from "../../endpoint-settings/store/endpoint-settings-store";
import { useMinaBlockStore } from "../../mina-blocks/store/mina-block-store";
import { getRuntimeConfig } from "../../runtime-config/lib/get-runtime-config";
import { resolveProofsEnabled as parseProofsEnabled } from "../../runtime-config/lib/resolve-proofs-enabled";
import { useTreasuryState } from "../../treasury/store/treasury-store.selectors";
import { useTreasuryStore } from "../../treasury/store/treasury-store";
import { useWalletSession } from "../../treasury-header/hooks/use-wallet-session";
import {
  fetchProposalExecutionsPage,
  fetchProposalItem,
  fetchProposalVotesPage,
  mapProposalItemToDetailProposal,
} from "../../treasury-header/lib/treasury-header-api";
import { applyDerivedProposalPresentationToDetail } from "../lib/proposal-presentation";
import {
  type PreparedExecuteProposalTransaction,
  type PreparedVoteProposalTransaction,
  type ProposalVoteChoice,
} from "../lib/proposal-prover-runtime";
import { useProposalProverWorker } from "../hooks/use-proposal-prover-worker";
import { submitProposalContents } from "../lib/proposal-content-submission";
import {
  getProposalContentRetryRecord,
  PROPOSAL_CONTENT_RETRIES_CHANGED_EVENT,
  removeProposalContentRetryRecord,
  type ProposalContentRetryRecord,
  updateProposalContentRetryRecord,
} from "../lib/proposal-content-retry-store";
import { waitForTransactionInclusion } from "../lib/transaction-inclusion";

interface ProposalDetailPageContainerProps {
  proposalId: string;
}

type DetailPageSize = 10 | 20 | 30 | 40 | 50;

interface PreparedVoteFlow {
  routeProposalId: string;
  vote: ProposalVoteChoice;
  preparedTransaction: PreparedVoteProposalTransaction;
  provedTransactionJson?: string;
  transactionHash?: string;
}

interface PreparedExecuteFlow {
  session: ExecuteFlowSession;
  routeProposalId: string;
  amount: string;
  preparedTransaction: PreparedExecuteProposalTransaction;
  provedTransactionJson?: string;
  transactionHash?: string;
}

type DetailProposal = NonNullable<
  ReturnType<typeof mapProposalItemToDetailProposal>
>;

interface VoteFlowSession {
  routeProposalId: string;
  proposal: DetailProposal;
  vote: ProposalVoteChoice;
  senderAddress: string | null;
  votingWeight: string | null | undefined;
  minaNodeUrl: string;
  treasuryOwnerContractAddress: string;
}

interface ExecuteFlowSession {
  endpointKey: string;
  networkId?: string;
  routeProposalId: string;
  proposal: DetailProposal;
  amount: string;
  senderAddress: string | null;
  minaNodeUrl: string;
  treasuryOwnerContractAddress: string;
}

function getExecuteEndpointKey(): string {
  const { value } = useEndpointSettingsStore.getState();
  return JSON.stringify([
    value.apiUrl,
    value.minaNodeUrl,
    value.networkId,
    getRuntimeConfig().treasuryOwnerContractAddress,
  ]);
}

function getExecuteProposalKey(proposal: DetailProposal | null): string {
  return JSON.stringify([
    proposal?.proposalAddress,
    proposal?.recipient,
    proposal?.lifecycleId,
    proposal?.contractStatus,
    proposal?.isPaused,
    proposal?.requestedAmount,
    proposal?.totalPayoutAmount,
    proposal?.paidOutAmount,
    proposal?.remainingPayoutAmount,
    proposal?.payoutAmountIntegrity,
  ]);
}

const PROPOSAL_DETAIL_SKELETON_LINE_WIDTHS = [
  "w-full",
  "w-[94%]",
  "w-[88%]",
  "w-[97%]",
  "w-[76%]",
] as const;

function ProposalDetailPanelSkeleton({
  rows = 3,
}: {
  rows?: number;
}): JSX.Element {
  return (
    <section className="space-y-2">
      <div className="space-y-1.5">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-4 w-[min(100%,19rem)]" />
      </div>
      <div className="space-y-4 rounded-xl border border-border/70 bg-background px-5 py-5">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <Skeleton className="h-2.5 w-full rounded-full" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-8 rounded-md" />
          <Skeleton className="h-8 rounded-md" />
          <Skeleton className="h-8 rounded-md" />
        </div>
        <div className="space-y-3 border-t border-border/60 pt-4">
          {Array.from({ length: rows }, (_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-4 border-b border-border/50 pb-3 last:border-0 last:pb-0"
            >
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
        <Skeleton className="h-10 w-full rounded-md" />
      </div>
    </section>
  );
}

function ProposalDetailTableSkeleton(): JSX.Element {
  return (
    <section className="space-y-2">
      <div className="space-y-1.5">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-4 w-[min(100%,22rem)]" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border/70 bg-background">
        <div className="grid grid-cols-4 gap-4 border-b bg-muted/20 px-6 py-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton
              key={index}
              className={index === 0 ? "h-3 w-20" : "h-3 w-14"}
            />
          ))}
        </div>
        {Array.from({ length: 3 }, (_, rowIndex) => (
          <div
            key={rowIndex}
            className="grid grid-cols-4 gap-4 border-b border-border/50 px-6 py-4 last:border-0"
          >
            <Skeleton className="h-4 w-[85%]" />
            <Skeleton className="h-4 w-[65%]" />
            <Skeleton className="h-4 w-[70%]" />
            <Skeleton className="h-4 w-[55%]" />
          </div>
        ))}
      </div>
    </section>
  );
}

function ProposalDetailPageSkeleton(): JSX.Element {
  const intl = useTreasuryIntl();
  return (
    <div
      className="space-y-6"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-component="proposal-detail-loading"
    >
      <span className="sr-only">
        {intl.formatMessage({
          id: "ui.proposalFlow.loadingDetail",
          defaultMessage: "Loading proposal details",
        })}
      </span>
      <div
        className="grid items-start gap-6 lg:grid-cols-[1.75fr,0.78fr]"
        aria-hidden="true"
      >
        <section className="min-w-0 space-y-4 lg:border-r lg:border-border/60 lg:pr-6">
          <div className="flex min-h-[3.25rem] items-center justify-between gap-4 px-1 py-0.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-7 w-32 rounded-full" />
          </div>
          <section className="space-y-4 rounded-2xl border border-primary/15 bg-primary/[0.025] px-5 py-4">
            <Skeleton className="h-9 w-[min(86%,34rem)]" />
            <div className="border-t border-primary/10 pt-4">
              <Skeleton className="mb-4 h-6 w-20" />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 8 }, (_, index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton
                      className={index > 5 ? "h-4 w-full" : "h-4 w-[80%]"}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
          <div className="min-h-[28rem] space-y-7 py-2 sm:min-h-[34rem]">
            <div className="space-y-3">
              <Skeleton className="h-7 w-[min(72%,28rem)]" />
              <Skeleton className="h-4 w-[min(48%,18rem)]" />
            </div>
            {Array.from({ length: 3 }, (_, paragraphIndex) => (
              <div key={paragraphIndex} className="space-y-2.5">
                {paragraphIndex > 0 ? (
                  <Skeleton className="mb-3 h-5 w-40" />
                ) : null}
                {PROPOSAL_DETAIL_SKELETON_LINE_WIDTHS.map(
                  (width, lineIndex) => (
                    <Skeleton key={lineIndex} className={`h-4 ${width}`} />
                  ),
                )}
              </div>
            ))}
          </div>
        </section>
        <aside className="space-y-4">
          <ProposalDetailPanelSkeleton rows={4} />
          <ProposalDetailPanelSkeleton rows={3} />
        </aside>
      </div>
      <div aria-hidden="true" className="space-y-6">
        <ProposalDetailTableSkeleton />
        <ProposalDetailTableSkeleton />
      </div>
    </div>
  );
}

function logWalletSubmissionTransaction(
  label: string,
  transactionJson: string,
): void {
  try {
    const parsed = JSON.parse(transactionJson) as {
      feePayer?: { authorization?: unknown };
      accountUpdates?: Array<{
        body?: {
          publicKey?: string;
          authorizationKind?: {
            isSigned?: boolean;
            isProved?: boolean;
          };
        };
        authorization?: {
          signature?: unknown;
          proof?: unknown;
        };
      }>;
    };
    console.info(`[proposal-prover][wallet-submit] ${label}`, {
      feePayerAuthType: typeof parsed.feePayer?.authorization,
      accountUpdates:
        parsed.accountUpdates?.map((accountUpdate, index) => ({
          index,
          publicKey: accountUpdate.body?.publicKey,
          isSigned: Boolean(accountUpdate.body?.authorizationKind?.isSigned),
          isProved: Boolean(accountUpdate.body?.authorizationKind?.isProved),
          hasSignature: accountUpdate.authorization?.signature != null,
          hasProof: accountUpdate.authorization?.proof != null,
        })) ?? [],
    });
  } catch (error) {
    console.error(
      "[proposal-prover][wallet-submit] failed to inspect transaction json",
      {
        label,
        error,
      },
    );
  }
}

function resolveProofsEnabled(): boolean {
  const rawValue = getRuntimeConfig().proofsEnabled;
  const resolved = parseProofsEnabled(rawValue);
  console.info("[proposal-prover][config] proposal detail proofs flag", {
    rawValue,
    resolved,
  });
  return resolved;
}

function buildVoteSummaryItems(
  proposal: NonNullable<ReturnType<typeof mapProposalItemToDetailProposal>>,
  vote: ProposalVoteChoice,
  votingWeight: string | null | undefined,
  intl: ReturnType<typeof useTreasuryIntl>,
): TreasuryTransactionSummaryItem[] {
  const proposalTitle =
    proposal.title && proposal.title !== proposal.id
      ? proposal.title
      : intl.formatMessage({
          id: "ui.proposalFlow.untitledProposal",
          defaultMessage: "Untitled proposal",
        });

  return [
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.proposalTitle",
        defaultMessage: "Proposal title",
      }),
      value: proposalTitle,
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.vote",
        defaultMessage: "Vote",
      }),
      value:
        vote === "yay"
          ? intl.formatMessage({
              id: "ui.proposalFlow.voteYay",
              defaultMessage: "Yay",
            })
          : vote === "nay"
            ? intl.formatMessage({
                id: "ui.proposalFlow.voteNay",
                defaultMessage: "Nay",
              })
            : intl.formatMessage({
                id: "ui.proposalFlow.voteAbstain",
                defaultMessage: "Abstain",
              }),
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.proposalAddress",
        defaultMessage: "Proposal address",
      }),
      value: proposal.proposalAddress ?? "-",
      mono: true,
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.votingWeight",
        defaultMessage: "Voting weight",
      }),
      value: votingWeight ?? "-",
    },
  ];
}

function buildExecuteSummaryItems(
  proposal: NonNullable<ReturnType<typeof mapProposalItemToDetailProposal>>,
  recipient: string,
  amount: string,
  budgetConfig: TreasuryBudgetUiConfig,
  intl: ReturnType<typeof useTreasuryIntl>,
): TreasuryTransactionSummaryItem[] {
  const requested = parsePayoutMina(amount);
  const remaining =
    proposal.remainingPayoutAmount &&
    /^\d+$/.test(proposal.remainingPayoutAmount)
      ? BigInt(proposal.remainingPayoutAmount)
      : null;
  return [
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.proposal",
        defaultMessage: "Proposal",
      }),
      value: proposal.id,
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.recipientWallet",
        defaultMessage: "Recipient wallet",
      }),
      value: recipient,
      mono: true,
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.payoutAmount",
        defaultMessage: "Amount to pay out",
      }),
      value: `${amount} MINA`,
    },
    ...(remaining !== null && requested !== null
      ? [
          {
            label: budgetConfig.text.payoutReviewUnpaidLabel,
            value: formatBudgetText(budgetConfig.text.payoutReviewUnpaid, {
              amount: formatBudgetMina(
                remaining > requested ? remaining - requested : 0n,
                intl.locale,
              ),
            }),
          },
        ]
      : []),
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.proposalAddress",
        defaultMessage: "Proposal address",
      }),
      value: proposal.proposalAddress ?? proposal.id,
      mono: true,
    },
  ];
}

function getVoteTransactionDetails(
  prepared: PreparedVoteProposalTransaction | null,
): string | undefined {
  if (!prepared) {
    return undefined;
  }

  try {
    const parsedTransaction = JSON.parse(prepared.transactionJson) as
      | Record<string, unknown>
      | unknown[];
    const sanitizedTransaction =
      parsedTransaction &&
      typeof parsedTransaction === "object" &&
      !Array.isArray(parsedTransaction)
        ? (() => {
            const { accountUpdates: _accountUpdates, ...rest } =
              parsedTransaction;
            return rest;
          })()
        : parsedTransaction;

    return JSON.stringify(
      {
        proposalPublicKey: prepared.proposalPublicKey,
        vote: prepared.vote,
        transaction: sanitizedTransaction,
      },
      null,
      2,
    );
  } catch {
    return undefined;
  }
}

function getExecuteTransactionDetails(
  prepared: PreparedExecuteProposalTransaction | null,
): string | undefined {
  if (!prepared) {
    return undefined;
  }

  try {
    const parsedTransaction = JSON.parse(prepared.transactionJson) as
      | Record<string, unknown>
      | unknown[];
    const sanitizedTransaction =
      parsedTransaction &&
      typeof parsedTransaction === "object" &&
      !Array.isArray(parsedTransaction)
        ? (() => {
            const { accountUpdates: _accountUpdates, ...rest } =
              parsedTransaction;
            return rest;
          })()
        : parsedTransaction;

    return JSON.stringify(
      {
        proposalPublicKey: prepared.proposalPublicKey,
        recipient: prepared.recipient,
        amount: prepared.amount,
        transaction: sanitizedTransaction,
      },
      null,
      2,
    );
  } catch {
    return undefined;
  }
}

export function ProposalDetailPageContainer({
  proposalId,
}: ProposalDetailPageContainerProps): JSX.Element {
  const router = useRouter();
  const intl = useTreasuryIntl();
  const settings = useEndpointSettingsState();
  const treasury = useTreasuryState();
  const { wallet, connectWallet, signAndSubmitZkapp } = useWalletSession();
  const refreshToken = useMinaBlockStore((state) => state.refreshToken);
  const forceRefresh = useMinaBlockStore((state) => state.forceRefresh);
  const setAppError = useAppShellStore((state) => state.setError);
  const proofsEnabled = resolveProofsEnabled();
  const { compile, buildAndProveVoteProposal, buildAndProveExecuteProposal } =
    useProposalProverWorker(proofsEnabled);
  const proposalBudgetRevision = JSON.stringify([
    settings.value.apiUrl,
    settings.value.minaNodeUrl,
    settings.value.networkId,
    getRuntimeConfig().treasuryOwnerContractAddress,
    proposalId,
    refreshToken,
  ]);
  const [loadedProposalBudgetRevision, setLoadedProposalBudgetRevision] =
    useState<string | null>(null);
  const [proposal, setProposal] = useState<ReturnType<
    typeof mapProposalItemToDetailProposal
  > | null>(null);
  const [votes, setVotes] = useState<
    Parameters<typeof TreasuryProposalDetail>[0]["votes"]
  >([]);
  const [executions, setExecutions] = useState<
    Parameters<typeof TreasuryProposalDetail>[0]["executions"]
  >([]);
  const [votesPage, setVotesPage] = useState(1);
  const [votesPageSize, setVotesPageSize] = useState<DetailPageSize>(10);
  const [votesTotalCount, setVotesTotalCount] = useState(0);
  const [votesLoading, setVotesLoading] = useState(false);
  const [votesInitialized, setVotesInitialized] = useState(false);
  const [executionsPage, setExecutionsPage] = useState(1);
  const [executionsPageSize, setExecutionsPageSize] =
    useState<DetailPageSize>(10);
  const [executionsTotalCount, setExecutionsTotalCount] = useState(0);
  const [executionsLoading, setExecutionsLoading] = useState(false);
  const [executionsInitialized, setExecutionsInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [voteSession, setVoteSession] = useState<VoteFlowSession | null>(null);
  const [voteDialogOpen, setVoteDialogOpen] = useState(false);
  const [voteDialogSession, setVoteDialogSession] = useState(0);
  const [preparedVoteFlow, setPreparedVoteFlow] =
    useState<PreparedVoteFlow | null>(null);
  const [executeSession, setExecuteSession] =
    useState<ExecuteFlowSession | null>(null);
  const [executeDialogOpen, setExecuteDialogOpen] = useState(false);
  const [executeDialogSession, setExecuteDialogSession] = useState(0);
  const [preparedExecuteFlow, setPreparedExecuteFlow] =
    useState<PreparedExecuteFlow | null>(null);
  const [contentRetryRecord, setContentRetryRecord] =
    useState<ProposalContentRetryRecord | null>(null);
  const [isRetryingContentSubmission, setIsRetryingContentSubmission] =
    useState(false);
  const [contentRetryError, setContentRetryError] = useState<string | null>(
    null,
  );
  const preparedVoteFlowRef = useRef<PreparedVoteFlow | null>(null);
  const preparedExecuteFlowRef = useRef<PreparedExecuteFlow | null>(null);
  const executeSessionRef = useRef(executeSession);
  executeSessionRef.current = executeSession;
  // Set after the wallet sends the payout. Data changes must not close the
  // dialog after that, because the payout itself changes the proposal data.
  const sentExecuteSessionRef = useRef<ExecuteFlowSession | null>(null);
  const isExecuteSessionSent = () =>
    sentExecuteSessionRef.current !== null &&
    sentExecuteSessionRef.current === executeSessionRef.current;
  const proposalRefreshFailedRef = useRef(false);
  const executeEndpointKey = getExecuteEndpointKey();
  const executeProposalKey = getExecuteProposalKey(proposal);
  const executeContext = {
    proposalId,
    walletAddress: wallet.address ?? null,
    walletStatus: wallet.status,
    proposalKey: executeProposalKey,
    open: executeDialogOpen,
  };
  const executeContextRef = useRef(executeContext);
  executeContextRef.current = executeContext;
  const isCurrentExecuteSession = (
    session: ExecuteFlowSession,
    signal: AbortSignal,
  ) =>
    !signal.aborted &&
    executeSessionRef.current === session &&
    !proposalRefreshFailedRef.current &&
    session.endpointKey === getExecuteEndpointKey() &&
    executeContextRef.current.open &&
    executeContextRef.current.proposalId === session.routeProposalId &&
    executeContextRef.current.walletStatus === "connected" &&
    executeContextRef.current.walletAddress === session.senderAddress &&
    executeContextRef.current.proposalKey ===
      getExecuteProposalKey(session.proposal) &&
    !useTreasuryStore.getState().paused;
  const loadedProposalKeyRef = useRef<string | null>(null);
  const loadedVotesQueryRef = useRef<string | null>(null);
  const loadedExecutionsQueryRef = useRef<string | null>(null);

  useEffect(() => {
    setVotesPage(1);
    setExecutionsPage(1);
  }, [proposalId]);

  useEffect(() => {
    loadedProposalKeyRef.current = null;
    loadedVotesQueryRef.current = null;
    loadedExecutionsQueryRef.current = null;
    setProposal(null);
    setLoading(true);
    setVotes([]);
    setVotesTotalCount(0);
    setVotesInitialized(false);
    setExecutions([]);
    setExecutionsTotalCount(0);
    setExecutionsInitialized(false);
  }, [proposalId]);

  useEffect(() => {
    setVoteDialogOpen(false);
    setVoteSession(null);
    setPreparedVoteFlow(null);
    preparedVoteFlowRef.current = null;
    setExecuteDialogOpen(false);
    setExecuteSession(null);
    setPreparedExecuteFlow(null);
    preparedExecuteFlowRef.current = null;
  }, [proposalId, wallet.address]);

  useEffect(() => {
    if (isExecuteSessionSent()) return;
    setExecuteDialogOpen(false);
    setExecuteSession(null);
    setPreparedExecuteFlow(null);
    preparedExecuteFlowRef.current = null;
  }, [executeEndpointKey, executeProposalKey, wallet.status, treasury.paused]);

  useEffect(
    () => () => {
      executeSessionRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!settings.hydrated) {
      loadedProposalKeyRef.current = null;
      setProposal(null);
      setLoading(true);
      return;
    }
    if (!settings.value.apiUrl) {
      loadedProposalKeyRef.current = null;
      setProposal(null);
      setVotesInitialized(true);
      setExecutionsInitialized(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const proposalKey = `${settings.value.apiUrl}:${proposalId}`;
    const isInitialProposalLoad = loadedProposalKeyRef.current !== proposalKey;
    if (isInitialProposalLoad) {
      loadedVotesQueryRef.current = null;
      loadedExecutionsQueryRef.current = null;
      setLoading(true);
      setProposal(null);
      setVotesInitialized(false);
      setExecutionsInitialized(false);
    }

    const request = fetchProposalItem(settings.value.apiUrl, proposalId);

    void (isInitialProposalLoad ? withMinimumLoadingDuration(request) : request)
      .then((nextProposal) => {
        if (cancelled) {
          return;
        }

        const nextPresentedProposal = nextProposal
          ? mapProposalItemToDetailProposal(nextProposal)
          : null;
        proposalRefreshFailedRef.current = false;
        setProposal(nextPresentedProposal);
        setLoadedProposalBudgetRevision(proposalBudgetRevision);
        loadedProposalKeyRef.current = proposalKey;
        if (!nextPresentedProposal?.proposalAddress) {
          setVotes([]);
          setVotesTotalCount(0);
          setVotesInitialized(true);
          setExecutions([]);
          setExecutionsTotalCount(0);
          setExecutionsInitialized(true);
        }
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        proposalRefreshFailedRef.current = true;
        if (!isExecuteSessionSent()) {
          executeSessionRef.current = null;
          setExecuteDialogOpen(false);
          setExecuteSession(null);
          setPreparedExecuteFlow(null);
          preparedExecuteFlowRef.current = null;
        }

        if (isInitialProposalLoad) {
          setProposal(null);
          setVotes([]);
          setVotesTotalCount(0);
          setVotesInitialized(true);
          setExecutions([]);
          setExecutionsTotalCount(0);
          setExecutionsInitialized(true);
        }
        setAppError(
          error instanceof Error
            ? error.message
            : intl.formatMessage({
                id: "ui.proposalFlow.detailFetchFailed",
                defaultMessage: "Failed to fetch proposal detail.",
              }),
        );
      })
      .finally(() => {
        if (!cancelled && isInitialProposalLoad) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    proposalId,
    proposalBudgetRevision,
    refreshToken,
    setAppError,
    intl,
    settings.hydrated,
    settings.value.apiUrl,
  ]);

  useEffect(() => {
    const proposalPublicKey = proposal?.proposalAddress;
    if (!settings.hydrated || !settings.value.apiUrl || !proposalPublicKey) {
      return;
    }

    let cancelled = false;
    const votesQueryKey = JSON.stringify({
      apiUrl: settings.value.apiUrl,
      proposalPublicKey,
      page: votesPage,
      pageSize: votesPageSize,
    });
    const isInitialVotesLoad = loadedVotesQueryRef.current !== votesQueryKey;
    if (isInitialVotesLoad) {
      setVotesLoading(true);
    }

    const request = fetchProposalVotesPage(
      settings.value.apiUrl,
      proposalPublicKey,
      {
        limit: votesPageSize,
        offset: (votesPage - 1) * votesPageSize,
      },
    );

    void (isInitialVotesLoad ? withMinimumLoadingDuration(request) : request)
      .then((result) => {
        if (!cancelled) {
          setVotes(result.items);
          setVotesTotalCount(result.total);
          loadedVotesQueryRef.current = votesQueryKey;
        }
      })
      .catch((error) => {
        if (!cancelled) {
          if (isInitialVotesLoad) {
            setVotes([]);
            setVotesTotalCount(0);
          }
          setAppError(
            error instanceof Error
              ? error.message
              : intl.formatMessage({
                  id: "ui.proposalFlow.votesFetchFailed",
                  defaultMessage: "Failed to fetch proposal votes.",
                }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          if (isInitialVotesLoad) {
            setVotesLoading(false);
          }
          setVotesInitialized(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    proposal?.proposalAddress,
    refreshToken,
    setAppError,
    intl,
    settings.hydrated,
    settings.value.apiUrl,
    votesPage,
    votesPageSize,
  ]);

  useEffect(() => {
    const proposalPublicKey = proposal?.proposalAddress;
    if (!settings.hydrated || !settings.value.apiUrl || !proposalPublicKey) {
      return;
    }

    let cancelled = false;
    const executionsQueryKey = JSON.stringify({
      apiUrl: settings.value.apiUrl,
      proposalPublicKey,
      page: executionsPage,
      pageSize: executionsPageSize,
    });
    const isInitialExecutionsLoad =
      loadedExecutionsQueryRef.current !== executionsQueryKey;
    if (isInitialExecutionsLoad) {
      setExecutionsLoading(true);
    }

    const request = fetchProposalExecutionsPage(
      settings.value.apiUrl,
      proposalPublicKey,
      {
        limit: executionsPageSize,
        offset: (executionsPage - 1) * executionsPageSize,
      },
    );

    void (
      isInitialExecutionsLoad ? withMinimumLoadingDuration(request) : request
    )
      .then((result) => {
        if (!cancelled) {
          setExecutions(result.items);
          setExecutionsTotalCount(result.total);
          loadedExecutionsQueryRef.current = executionsQueryKey;
        }
      })
      .catch((error) => {
        if (!cancelled) {
          if (isInitialExecutionsLoad) {
            setExecutions([]);
            setExecutionsTotalCount(0);
          }
          setAppError(
            error instanceof Error
              ? error.message
              : intl.formatMessage({
                  id: "ui.proposalFlow.executionsFetchFailed",
                  defaultMessage: "Failed to fetch proposal executions.",
                }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          if (isInitialExecutionsLoad) {
            setExecutionsLoading(false);
          }
          setExecutionsInitialized(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    executionsPage,
    executionsPageSize,
    proposal?.proposalAddress,
    refreshToken,
    setAppError,
    intl,
    settings.hydrated,
    settings.value.apiUrl,
  ]);

  const hasConnectedWallet = wallet.status === "connected";
  const { budget } = useTreasuryBudget(treasury.currentLifecycleId);
  const budgetConfig = getTreasuryBudgetUiConfig(useTreasuryBudgetUiConfig());
  const presentedProposal = useMemo(
    () =>
      proposal
        ? applyDerivedProposalPresentationToDetail(
            proposal,
            treasury.currentLifecycleId,
            treasury.currentPeriod,
          )
        : null,
    [proposal, treasury.currentLifecycleId, treasury.currentPeriod],
  );
  useEffect(() => {
    preparedVoteFlowRef.current = preparedVoteFlow;
  }, [preparedVoteFlow]);

  useEffect(() => {
    preparedExecuteFlowRef.current = preparedExecuteFlow;
  }, [preparedExecuteFlow]);

  useEffect(() => {
    const proposalPublicKey = proposal?.proposalAddress;
    if (!proposalPublicKey) {
      setContentRetryRecord(null);
      return;
    }

    const syncRetryRecord = () => {
      setContentRetryRecord(getProposalContentRetryRecord(proposalPublicKey));
    };

    syncRetryRecord();
    window.addEventListener(
      PROPOSAL_CONTENT_RETRIES_CHANGED_EVENT,
      syncRetryRecord,
    );
    window.addEventListener("storage", syncRetryRecord);
    return () => {
      window.removeEventListener(
        PROPOSAL_CONTENT_RETRIES_CHANGED_EVENT,
        syncRetryRecord,
      );
      window.removeEventListener("storage", syncRetryRecord);
    };
  }, [proposal?.proposalAddress]);

  const matchingContentRetryRecord = useMemo(() => {
    if (!presentedProposal?.proposalAddress || presentedProposal.contents) {
      return null;
    }
    if (!contentRetryRecord) {
      return null;
    }
    if (
      presentedProposal.zkAppUriHash &&
      contentRetryRecord.zkAppUriHash !== presentedProposal.zkAppUriHash
    ) {
      return null;
    }
    return contentRetryRecord;
  }, [
    contentRetryRecord,
    presentedProposal?.contents,
    presentedProposal?.proposalAddress,
    presentedProposal?.zkAppUriHash,
  ]);

  const retryProposalContentSubmission = async (): Promise<void> => {
    const proposalPublicKey = presentedProposal?.proposalAddress;
    if (!matchingContentRetryRecord || !proposalPublicKey) {
      return;
    }
    setIsRetryingContentSubmission(true);
    setContentRetryError(null);
    updateProposalContentRetryRecord(proposalPublicKey, {
      lastAttemptAt: new Date().toISOString(),
      lastError: null,
    });
    try {
      await submitProposalContents({
        apiUrl: settings.value.apiUrl,
        proposalPublicKey,
        contents: matchingContentRetryRecord.contents,
      });
      removeProposalContentRetryRecord(proposalPublicKey);
      setContentRetryRecord(null);
      setProposal((current) => {
        if (!current || current.proposalAddress !== proposalPublicKey) {
          return current;
        }
        return {
          ...current,
          contents: matchingContentRetryRecord.contents,
        } as NonNullable<ReturnType<typeof mapProposalItemToDetailProposal>>;
      });
      forceRefresh();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : intl.formatMessage({
              id: "ui.proposalFlow.contentRetryFailed",
              defaultMessage: "Failed to retry proposal content upload.",
            });
      setContentRetryError(message);
      updateProposalContentRetryRecord(proposalPublicKey, {
        lastError: message,
      });
      setAppError(message);
    } finally {
      setIsRetryingContentSubmission(false);
    }
  };

  const openVoteSession = (vote: ProposalVoteChoice): void => {
    if (!presentedProposal?.proposalAddress) {
      setAppError(
        intl.formatMessage({
          id: "ui.proposalFlow.publicKeyMissing",
          defaultMessage: "Proposal public key is missing.",
        }),
      );
      return;
    }
    setVoteSession({
      routeProposalId: proposalId,
      proposal: presentedProposal,
      vote,
      senderAddress: wallet.address ?? null,
      votingWeight: wallet.accountInfo?.votingWeight,
      minaNodeUrl: settings.value.minaNodeUrl,
      treasuryOwnerContractAddress:
        getRuntimeConfig().treasuryOwnerContractAddress ?? "",
    });
    setPreparedVoteFlow(null);
    preparedVoteFlowRef.current = null;
    setVoteDialogSession((session) => session + 1);
    setVoteDialogOpen(true);
  };

  if (
    !settings.hydrated ||
    loading ||
    !votesInitialized ||
    !executionsInitialized
  ) {
    return <ProposalDetailPageSkeleton />;
  }

  if (!presentedProposal) {
    return (
      <section className="rounded-2xl border border-border/70 bg-card p-6 shadow-sm">
        <h2 className="text-xl font-semibold tracking-tight">
          {intl.formatMessage({
            id: "ui.proposalFlow.notFoundTitle",
            defaultMessage: "Proposal not found",
          })}
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          {intl.formatMessage({
            id: "ui.proposalFlow.notFoundDescription",
            defaultMessage:
              "The selected proposal could not be found in the current indexed dataset.",
          })}
        </p>
      </section>
    );
  }

  return (
    <section>
      <TreasuryProposalDetail
        proposal={presentedProposal}
        budget={
          loadedProposalBudgetRevision === proposalBudgetRevision
            ? budget
            : undefined
        }
        budgetConfig={budgetConfig}
        liveTreasuryBalance={
          treasury.loading ||
          treasury.error ||
          treasury.balanceRefreshToken !== refreshToken ||
          treasury.balanceSource !==
            JSON.stringify([
              settings.value.minaNodeUrl,
              getRuntimeConfig().treasuryOwnerContractAddress,
            ])
            ? null
            : treasury.balance
        }
        votes={votes}
        executions={executions}
        votesPagination={{
          page: votesPage,
          pageSize: votesPageSize,
          totalCount: votesTotalCount,
          loading: votesLoading,
          onPageChange: setVotesPage,
          onPageSizeChange: (nextPageSize) => {
            setVotesPage(1);
            setVotesPageSize(nextPageSize);
          },
        }}
        executionsPagination={{
          page: executionsPage,
          pageSize: executionsPageSize,
          totalCount: executionsTotalCount,
          loading: executionsLoading,
          onPageChange: setExecutionsPage,
          onPageSizeChange: (nextPageSize) => {
            setExecutionsPage(1);
            setExecutionsPageSize(nextPageSize);
          },
        }}
        currentLifecycleId={treasury.currentLifecycleId}
        contentVerificationStatus={
          presentedProposal.contents
            ? "verified"
            : matchingContentRetryRecord
              ? "retryable"
              : undefined
        }
        canRetryContentSubmission={Boolean(matchingContentRetryRecord)}
        isRetryingContentSubmission={isRetryingContentSubmission}
        contentRetryError={
          contentRetryError ?? matchingContentRetryRecord?.lastError ?? null
        }
        contentRetryLastAttemptAt={
          matchingContentRetryRecord?.lastAttemptAt ?? null
        }
        treasuryPaused={treasury.paused}
        hasConnectedWallet={hasConnectedWallet}
        connectedWalletMinaBalance={wallet.accountInfo?.minaBalance}
        connectedWalletVotingWeight={wallet.accountInfo?.votingWeight}
        onConnectWalletClick={() => {
          void connectWallet();
        }}
        onVoteYayClick={() => {
          openVoteSession("yay");
        }}
        onVoteNayClick={() => {
          openVoteSession("nay");
        }}
        onVoteAbstainClick={() => {
          openVoteSession("abstain");
        }}
        onLifecycleClick={(lifecycleId) => {
          router.push(`/?lifecycleId=${lifecycleId}`);
        }}
        onExecutePayoutClick={(amount) => {
          if (proposalRefreshFailedRef.current) {
            setAppError(budgetConfig.text.payoutDataUnavailable);
            return;
          }
          if (
            !presentedProposal.proposalAddress ||
            !presentedProposal.recipient
          ) {
            setAppError(
              intl.formatMessage({
                id: "ui.proposalFlow.executionDetailsMissing",
                defaultMessage: "Proposal execution details are missing.",
              }),
            );
            return;
          }
          setExecuteSession({
            endpointKey: executeEndpointKey,
            networkId: settings.value.networkId,
            routeProposalId: proposalId,
            proposal: presentedProposal,
            amount,
            senderAddress: wallet.address ?? null,
            minaNodeUrl: settings.value.minaNodeUrl,
            treasuryOwnerContractAddress:
              getRuntimeConfig().treasuryOwnerContractAddress ?? "",
          });
          setPreparedExecuteFlow(null);
          preparedExecuteFlowRef.current = null;
          setExecuteDialogSession((session) => session + 1);
          setExecuteDialogOpen(true);
        }}
        onRetryContentSubmission={() => {
          void retryProposalContentSubmission();
        }}
      />
      {voteSession ? (
        <TreasuryTransactionFlowDialog
          key={voteDialogSession}
          open={voteDialogOpen}
          onOpenChange={setVoteDialogOpen}
          kind="vote"
          autoCloseDelaySeconds={5}
          senderAddress={voteSession.senderAddress}
          transactionDetailsCode={getVoteTransactionDetails(
            preparedVoteFlow?.preparedTransaction ?? null,
          )}
          submitLabel={intl.formatMessage({
            id: "ui.proposalFlow.submitVote",
            defaultMessage: "Cast vote transaction",
          })}
          summaryItems={buildVoteSummaryItems(
            voteSession.proposal,
            voteSession.vote,
            voteSession.votingWeight,
            intl,
          )}
          onCompile={async (context) => {
            if (
              !voteSession.minaNodeUrl ||
              !voteSession.treasuryOwnerContractAddress
            ) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.transactionConfigMissing",
                  defaultMessage:
                    "Proposal transaction configuration is missing.",
                }),
              );
            }
            await compile(context.signal);
          }}
          onProve={async (context) => {
            if (!voteSession.proposal.proposalAddress) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.voteDetailsMissing",
                  defaultMessage: "Proposal vote details are missing.",
                }),
              );
            }
            const { preparedTransaction, provedTransactionJson } =
              await buildAndProveVoteProposal(
                {
                  minaNodeUrl: voteSession.minaNodeUrl,
                  networkId: settings.value.networkId,
                  treasuryOwnerContractAddress:
                    voteSession.treasuryOwnerContractAddress,
                  senderAddress: context.senderAddress,
                  proposalPublicKey: voteSession.proposal.proposalAddress,
                  vote: voteSession.vote,
                  fee: context.fee,
                  nonce: context.nonce,
                  memo: context.memo,
                },
                context.signal,
              );
            const nextPreparedVoteFlow: PreparedVoteFlow = {
              routeProposalId: voteSession.routeProposalId,
              vote: voteSession.vote,
              preparedTransaction,
              provedTransactionJson,
            };
            preparedVoteFlowRef.current = nextPreparedVoteFlow;
            setPreparedVoteFlow(nextPreparedVoteFlow);
          }}
          onSignAndSend={async (context) => {
            const activePreparedVote = preparedVoteFlowRef.current;
            if (!activePreparedVote?.provedTransactionJson) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.voteNotPrepared",
                  defaultMessage:
                    "Vote transaction was not prepared before signing.",
                }),
              );
            }
            if (
              activePreparedVote.routeProposalId !== voteSession.routeProposalId
            ) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.voteProposalChanged",
                  defaultMessage:
                    "The active proposal changed while preparing this vote. Please retry.",
                }),
              );
            }

            console.info("[proposal-prover][wallet-submit] vote context", {
              feePayer: context.senderAddress,
              proposalPublicKey:
                activePreparedVote.preparedTransaction.proposalPublicKey,
              vote: activePreparedVote.vote,
              nonce: context.nonce,
            });
            logWalletSubmissionTransaction(
              "vote before wallet sign",
              activePreparedVote.provedTransactionJson,
            );
            const hash = await signAndSubmitZkapp({
              onSigningReview: context.onSigningReview,
              minaNodeUrl: voteSession.minaNodeUrl,
              networkId: settings.value.networkId ?? "DEVNET",
              transactionJson: activePreparedVote.provedTransactionJson,
              expectedSenderAddress: context.senderAddress,
              fee: context.fee,
              memo: context.memo,
              nonce: context.nonce,
              signal: context.signal,
            });
            if (preparedVoteFlowRef.current) {
              preparedVoteFlowRef.current = {
                ...preparedVoteFlowRef.current,
                transactionHash: hash,
              };
              setPreparedVoteFlow(preparedVoteFlowRef.current);
            }
            return { hash };
          }}
          onWaitForInclusion={async (context) => {
            const { hash } = context;
            if (!hash) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.hashMissing",
                  defaultMessage: "Transaction hash is missing.",
                }),
              );
            }
            await waitForTransactionInclusion(
              voteSession.minaNodeUrl,
              hash,
              context.signal,
            );
            return { hash };
          }}
          onComplete={() => {
            setVoteDialogOpen(false);
            setVoteSession(null);
            setPreparedVoteFlow(null);
            preparedVoteFlowRef.current = null;
            forceRefresh();
          }}
          onError={(error) => {
            setAppError(error.message);
          }}
        />
      ) : null}
      {executeSession ? (
        <TreasuryTransactionFlowDialog
          key={executeDialogSession}
          open={executeDialogOpen}
          onOpenChange={(open) => {
            setExecuteDialogOpen(open);
            if (!open) {
              executeSessionRef.current = null;
              setExecuteSession(null);
              setPreparedExecuteFlow(null);
              preparedExecuteFlowRef.current = null;
            }
          }}
          kind="executeProposal"
          autoCloseDelaySeconds={5}
          senderAddress={executeSession.senderAddress}
          transactionDetailsCode={getExecuteTransactionDetails(
            preparedExecuteFlow?.preparedTransaction ?? null,
          )}
          submitLabel={intl.formatMessage({
            id: "ui.proposalFlow.submitPayout",
            defaultMessage: "Execute payout transaction",
          })}
          summaryItems={buildExecuteSummaryItems(
            executeSession.proposal,
            executeSession.proposal.recipient ?? "-",
            executeSession.amount,
            budgetConfig,
            intl,
          )}
          onCompile={async (context) => {
            if (!isCurrentExecuteSession(executeSession, context.signal)) {
              throw new Error(budgetConfig.text.payoutSessionChanged);
            }
            if (
              !executeSession.minaNodeUrl ||
              !executeSession.treasuryOwnerContractAddress
            ) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.transactionConfigMissing",
                  defaultMessage:
                    "Proposal transaction configuration is missing.",
                }),
              );
            }
            await compile(context.signal);
          }}
          onProve={async (context) => {
            if (!isCurrentExecuteSession(executeSession, context.signal)) {
              throw new Error(budgetConfig.text.payoutSessionChanged);
            }
            if (
              !executeSession.proposal.proposalAddress ||
              !executeSession.proposal.recipient
            ) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.executionDetailsMissing",
                  defaultMessage: "Proposal execution details are missing.",
                }),
              );
            }
            const balanceRefreshToken =
              useMinaBlockStore.getState().refreshToken;
            const balanceSource = JSON.stringify([
              executeSession.minaNodeUrl,
              executeSession.treasuryOwnerContractAddress,
            ]);
            const isCurrentBalanceContext = () =>
              isCurrentExecuteSession(executeSession, context.signal);
            let freshBalance: string;
            try {
              freshBalance = await fetchMinaAccountBalanceNanomina(
                executeSession.minaNodeUrl,
                executeSession.treasuryOwnerContractAddress,
              );
            } catch (error) {
              const latestBalanceToken =
                useTreasuryStore.getState().balanceRefreshToken;
              if (
                isCurrentBalanceContext() &&
                (latestBalanceToken === undefined ||
                  latestBalanceToken <= balanceRefreshToken)
              ) {
                treasury.setTreasuryState({
                  error:
                    error instanceof Error
                      ? error.message
                      : budgetConfig.text.payoutRefreshUnavailable,
                });
              }
              throw error;
            }
            if (!isCurrentBalanceContext()) {
              throw new Error(budgetConfig.text.payoutSessionChanged);
            }
            const storedBalanceToken =
              useTreasuryStore.getState().balanceRefreshToken;
            if (
              storedBalanceToken === undefined ||
              storedBalanceToken <= balanceRefreshToken
            ) {
              treasury.setTreasuryState({
                balance: freshBalance,
                error: null,
                balanceSource,
                balanceRefreshToken,
              });
            }
            assertPayoutWithinBalance(
              executeSession.amount,
              freshBalance,
              budgetConfig,
            );
            const { preparedTransaction, provedTransactionJson } =
              await buildAndProveExecuteProposal(
                {
                  minaNodeUrl: executeSession.minaNodeUrl,
                  networkId: executeSession.networkId,
                  treasuryOwnerContractAddress:
                    executeSession.treasuryOwnerContractAddress,
                  senderAddress: context.senderAddress,
                  proposalPublicKey: executeSession.proposal.proposalAddress,
                  recipient: executeSession.proposal.recipient,
                  amount: executeSession.amount,
                  fee: context.fee,
                  nonce: context.nonce,
                  memo: context.memo,
                },
                context.signal,
              );
            if (!isCurrentExecuteSession(executeSession, context.signal)) {
              throw new Error(budgetConfig.text.payoutSessionChanged);
            }
            const nextPreparedExecuteFlow: PreparedExecuteFlow = {
              session: executeSession,
              routeProposalId: executeSession.routeProposalId,
              amount: executeSession.amount,
              preparedTransaction,
              provedTransactionJson,
            };
            preparedExecuteFlowRef.current = nextPreparedExecuteFlow;
            setPreparedExecuteFlow(nextPreparedExecuteFlow);
          }}
          onSignAndSend={async (context) => {
            if (!isCurrentExecuteSession(executeSession, context.signal)) {
              throw new Error(budgetConfig.text.payoutSessionChanged);
            }
            const activePreparedExecution = preparedExecuteFlowRef.current;
            if (!activePreparedExecution?.provedTransactionJson) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.executionNotPrepared",
                  defaultMessage:
                    "Execute transaction was not prepared before signing.",
                }),
              );
            }
            if (activePreparedExecution.session !== executeSession) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.executionProposalChanged",
                  defaultMessage:
                    "The active proposal changed while preparing this execution. Please retry.",
                }),
              );
            }
            logWalletSubmissionTransaction(
              "execute before wallet sign",
              activePreparedExecution.provedTransactionJson,
            );
            const hash = await signAndSubmitZkapp({
              onSigningReview: context.onSigningReview,
              minaNodeUrl: executeSession.minaNodeUrl,
              networkId: executeSession.networkId ?? "DEVNET",
              transactionJson: activePreparedExecution.provedTransactionJson,
              expectedSenderAddress: context.senderAddress,
              fee: context.fee,
              memo: context.memo,
              nonce: context.nonce,
              signal: context.signal,
            });
            if (
              !isCurrentExecuteSession(executeSession, context.signal) ||
              preparedExecuteFlowRef.current !== activePreparedExecution
            ) {
              throw new Error(budgetConfig.text.payoutSessionChanged);
            }
            sentExecuteSessionRef.current = executeSession;
            preparedExecuteFlowRef.current = {
              ...activePreparedExecution,
              transactionHash: hash,
            };
            setPreparedExecuteFlow(preparedExecuteFlowRef.current);
            return { hash };
          }}
          onWaitForInclusion={async (context) => {
            const { hash } = context;
            if (!hash) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.hashMissing",
                  defaultMessage: "Transaction hash is missing.",
                }),
              );
            }
            await waitForTransactionInclusion(
              executeSession.minaNodeUrl,
              hash,
              context.signal,
            );
            return { hash };
          }}
          onComplete={() => {
            setExecuteDialogOpen(false);
            setExecuteSession(null);
            setPreparedExecuteFlow(null);
            preparedExecuteFlowRef.current = null;
            forceRefresh();
          }}
          onError={(error) => {
            setAppError(error.message);
          }}
        />
      ) : null}
    </section>
  );
}

function parsePayoutMina(amount: string): bigint | null {
  const match = amount.trim().match(/^(\d+)(?:\.(\d{1,9}))?$/);
  return match?.[1]
    ? BigInt(match[1]) * 1_000_000_000n +
        BigInt((match[2] ?? "").padEnd(9, "0"))
    : null;
}

export function assertPayoutWithinBalance(
  amount: string,
  balance: string,
  budgetConfig: TreasuryBudgetUiConfig = defaultTreasuryBudgetUiConfig,
): void {
  const requested = parsePayoutMina(amount);
  if (requested === null || requested <= 0n || !/^\d+$/.test(balance)) {
    throw new Error(budgetConfig.text.payoutDataUnavailable);
  }
  if (requested > BigInt(balance)) {
    throw new Error(budgetConfig.text.payoutBalanceChanged);
  }
}
