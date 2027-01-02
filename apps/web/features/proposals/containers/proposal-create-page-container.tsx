"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import { useRouter } from "next/navigation";
import { useTreasuryIntl } from "@repo/ui/i18n";
import { formatBudgetMina } from "@repo/ui/treasury-budget";
import { useTreasuryBudgetUiConfig } from "@repo/ui/treasury-budget-config";
import {
  BOND_AMOUNT_DIVISOR,
  parseProposalAmountMinaToNanomina,
} from "@repo/sdk/src/utils/proposal-amount.js";
import type { TreasuryProposalCreationDraft } from "@repo/ui/treasury-proposal-creation-form";
import { TreasuryProposalCreationForm } from "@repo/ui/treasury-proposal-creation-form";
import type { TreasuryTransactionSummaryItem } from "@repo/ui/treasury-transaction-flow-dialog";
import { TreasuryTransactionFlowDialog } from "@repo/ui/treasury-transaction-flow-dialog";
import { type PreparedCreateProposalTransaction } from "../lib/proposal-prover-runtime";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@repo/ui/components/ui/alert";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { useAppShellStore } from "../../app-shell/store/app-shell-store";
import { useEndpointSettingsState } from "../../endpoint-settings/store/endpoint-settings-store.selectors";
import { getRuntimeConfig } from "../../runtime-config/lib/get-runtime-config";
import { resolveProofsEnabled as parseProofsEnabled } from "../../runtime-config/lib/resolve-proofs-enabled";
import { useProposalDrafts } from "../hooks/use-proposal-drafts";
import { useProposalProverWorker } from "../hooks/use-proposal-prover-worker";
import { submitProposalContents } from "../lib/proposal-content-submission";
import {
  removeProposalContentRetryRecord,
  saveProposalContentRetryRecord,
  updateProposalContentRetryRecord,
} from "../lib/proposal-content-retry-store";
import { waitForTransactionInclusion } from "../lib/transaction-inclusion";
import { useTreasuryBudget } from "../../treasury-budget/hooks/use-treasury-budget";
import { getTreasuryBudgetUiConfig } from "../../treasury-budget/lib/treasury-budget-ui-config";
import { buildTreasuryLifecyclePeriodMetadata } from "../../treasury/lib/treasury-lifecycle";
import { useTreasuryState } from "../../treasury/store/treasury-store.selectors";
import { fetchLifecycleProposalEstimateContext } from "../../treasury-header/lib/treasury-header-api";
import { useWalletSession } from "../../treasury-header/hooks/use-wallet-session";

type CreateProposalPreviousPage = "dashboard" | "proposals";

interface ProposalCreatePageContainerProps {
  draftId?: string;
  previousPage?: CreateProposalPreviousPage;
}

interface PreparedCreateProposalFlow {
  draft: TreasuryProposalCreationDraft;
  preparedTransaction: PreparedCreateProposalTransaction;
  provedTransactionJson?: string;
  transactionHash?: string;
}

interface ProposalEstimateContext {
  treasuryBalance?: string;
  eligibleVotingWeight?: string;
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
  console.info("[proposal-prover][config] create proposal proofs flag", {
    rawValue,
    resolved,
  });
  return resolved;
}

function resolveCreateProposalPeriod(
  selectedLifecycleId: number | null,
  currentLifecycleId: number | undefined,
  currentPeriod: string | undefined,
): "proposal" | "exploration" | "voting" | "cooldown" | null {
  if (selectedLifecycleId === null || currentLifecycleId === undefined) {
    return currentPeriod === undefined ? null : (currentPeriod as never);
  }
  if (selectedLifecycleId < currentLifecycleId) {
    return "cooldown";
  }
  if (selectedLifecycleId > currentLifecycleId) {
    return "proposal";
  }
  return currentPeriod === undefined ? null : (currentPeriod as never);
}

function formatBondAmount(amount: string, locale: string): string {
  try {
    const bond =
      parseProposalAmountMinaToNanomina(amount) / BigInt(BOND_AMOUNT_DIVISOR);
    return formatBudgetMina(bond, locale);
  } catch {
    return "-";
  }
}

function extractProposalTitle(
  contents: string,
  intl: ReturnType<typeof useTreasuryIntl>,
): string {
  const match = contents.match(/^\s*#\s+(.+?)\s*(?:\n+|$)/);
  return (
    match?.[1]?.trim() ||
    intl.formatMessage({
      id: "ui.proposalFlow.untitledProposal",
      defaultMessage: "Untitled proposal",
    })
  );
}

function buildCreateProposalSummaryItems(
  draft: TreasuryProposalCreationDraft,
  intl: ReturnType<typeof useTreasuryIntl>,
): TreasuryTransactionSummaryItem[] {
  return [
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.lifecycle",
        defaultMessage: "Lifecycle",
      }),
      value: intl.formatMessage(
        {
          id: "ui.proposalFlow.lifecycleValue",
          defaultMessage: "Lifecycle {id}",
        },
        { id: draft.lifecycleId ?? "-" },
      ),
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.title",
        defaultMessage: "Title",
      }),
      value: extractProposalTitle(draft.content, intl),
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.recipient",
        defaultMessage: "Recipient",
      }),
      value: draft.recipient,
      mono: true,
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.amount",
        defaultMessage: "Amount",
      }),
      value: `${draft.amount} MINA`,
    },
    {
      label: intl.formatMessage({
        id: "ui.proposalFlow.derivedBond",
        defaultMessage: "Derived bond",
      }),
      value: `${formatBondAmount(draft.amount, intl.locale)} MINA`,
    },
  ];
}

function getCreateProposalTransactionDetails(
  prepared: PreparedCreateProposalTransaction | null,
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
        proposalZkAppUri: prepared.proposalZkAppUri,
        zkAppUriHash: prepared.zkAppUriHash,
        transaction: sanitizedTransaction,
      },
      null,
      2,
    );
  } catch {
    return undefined;
  }
}

function resolveBackHref(
  previousPage: CreateProposalPreviousPage,
  lifecycleId: number | null,
): string {
  if (previousPage === "dashboard") {
    return lifecycleId != null ? `/?lifecycleId=${lifecycleId}` : "/";
  }
  return "/proposals";
}

export function ProposalCreatePageContainer({
  draftId,
  previousPage = "proposals",
}: ProposalCreatePageContainerProps): JSX.Element {
  const router = useRouter();
  const intl = useTreasuryIntl();
  const creationSessionChanged = intl.formatMessage({
    id: "ui.proposalFlow.creationSessionChanged",
    defaultMessage: "The proposal session changed. Review the proposal again.",
  });
  const { wallet, connectWallet, signAndSubmitZkapp } = useWalletSession();
  const settings = useEndpointSettingsState();
  const treasury = useTreasuryState();
  const setAppError = useAppShellStore((state) => state.setError);
  const { getDraftById, removeDraft, saveDraft } = useProposalDrafts();
  const proofsEnabled = resolveProofsEnabled();
  const { compile, buildAndProveCreateProposal } =
    useProposalProverWorker(proofsEnabled);
  const [submissionDraft, setSubmissionDraft] =
    useState<TreasuryProposalCreationDraft | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [preparedFlow, setPreparedFlow] =
    useState<PreparedCreateProposalFlow | null>(null);
  const [estimateContext, setEstimateContext] =
    useState<ProposalEstimateContext>({});
  const submissionDraftRef = useRef<TreasuryProposalCreationDraft | null>(null);
  const preparedFlowRef = useRef<PreparedCreateProposalFlow | null>(null);

  const selectedDraft = draftId ? getDraftById(draftId) : null;
  const resolvedLifecycleId = treasury.currentLifecycleId ?? null;
  const { budget } = useTreasuryBudget(resolvedLifecycleId ?? undefined);
  const budgetConfig = getTreasuryBudgetUiConfig(useTreasuryBudgetUiConfig());
  const lifecyclePeriodDuration = Number(
    getRuntimeConfig().lifecyclePeriodDuration,
  );
  const slotDurationMs = Number(getRuntimeConfig().slotDurationMs);
  const kycDeadline = useMemo(() => {
    if (
      resolvedLifecycleId === null ||
      treasury.currentGlobalSlot === undefined ||
      treasury.treasuryDeployedAtSlot === undefined ||
      !Number.isFinite(lifecyclePeriodDuration) ||
      lifecyclePeriodDuration <= 0 ||
      !Number.isFinite(slotDurationMs) ||
      slotDurationMs <= 0
    ) {
      return undefined;
    }
    const votingEnd = buildTreasuryLifecyclePeriodMetadata({
      lifecycleId: resolvedLifecycleId,
      currentGlobalSlot: treasury.currentGlobalSlot,
      treasuryDeployedAtSlot: treasury.treasuryDeployedAtSlot,
      lifecyclePeriodDuration,
      slotDurationMs,
    }).find((period) => period.period === "voting")?.estimatedEnd;
    return votingEnd === undefined
      ? undefined
      : new Date(votingEnd).toISOString();
  }, [
    resolvedLifecycleId,
    treasury.currentGlobalSlot,
    treasury.treasuryDeployedAtSlot,
    lifecyclePeriodDuration,
    slotDurationMs,
  ]);
  const createProposalPeriod = resolveCreateProposalPeriod(
    resolvedLifecycleId,
    treasury.currentLifecycleId,
    treasury.currentPeriod,
  );
  const treasuryOwnerAddress =
    getRuntimeConfig().treasuryOwnerContractAddress ?? "";
  const hasRequiredConfig =
    settings.hydrated &&
    Boolean(settings.value.apiUrl) &&
    Boolean(settings.value.minaNodeUrl) &&
    Boolean(treasuryOwnerAddress);
  const creationContext = JSON.stringify([
    draftId,
    wallet.status,
    wallet.address,
    resolvedLifecycleId,
    createProposalPeriod,
    treasury.paused,
    settings.hydrated,
    settings.value.apiUrl,
    settings.value.minaNodeUrl,
    settings.value.networkId,
    treasuryOwnerAddress,
    proofsEnabled,
    budgetConfig.acknowledgements,
    budgetConfig.locale,
    budgetConfig.messages,
    intl.locale,
    intl.messages,
  ]);
  const currentCreationContextRef = useRef(creationContext);
  currentCreationContextRef.current = creationContext;
  const submissionContextRef = useRef<string | null>(null);
  // Set after the wallet sends the transaction. Context changes must not close
  // the dialog after that, because the proposal contents still need an upload.
  const sentDraftRef = useRef<TreasuryProposalCreationDraft | null>(null);
  const clearSubmission = useCallback(() => {
    setDialogOpen(false);
    setSubmissionDraft(null);
    submissionDraftRef.current = null;
    submissionContextRef.current = null;
    sentDraftRef.current = null;
    setPreparedFlow(null);
    preparedFlowRef.current = null;
  }, []);
  useEffect(() => {
    if (!sentDraftRef.current) clearSubmission();
  }, [creationContext, clearSubmission]);

  const isActiveSubmission = (
    draft: TreasuryProposalCreationDraft,
    signal?: AbortSignal,
  ): boolean => !signal?.aborted && submissionDraftRef.current === draft;

  // Use this stricter check for each step before the transaction is sent.
  const isCurrentSubmission = (
    draft: TreasuryProposalCreationDraft,
    signal?: AbortSignal,
  ): boolean =>
    isActiveSubmission(draft, signal) &&
    submissionContextRef.current === currentCreationContextRef.current;

  useEffect(() => {
    submissionDraftRef.current = submissionDraft;
  }, [submissionDraft]);

  useEffect(() => {
    preparedFlowRef.current = preparedFlow;
  }, [preparedFlow]);

  useEffect(() => {
    if (
      !settings.hydrated ||
      !settings.value.apiUrl ||
      resolvedLifecycleId == null ||
      !treasuryOwnerAddress
    ) {
      setEstimateContext({});
      return;
    }

    setEstimateContext({});
    let cancelled = false;
    void fetchLifecycleProposalEstimateContext(
      settings.value.apiUrl,
      settings.value.minaNodeUrl,
      resolvedLifecycleId,
      treasuryOwnerAddress,
    )
      .then((nextEstimateContext) => {
        if (cancelled) {
          return;
        }
        setEstimateContext(nextEstimateContext);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setEstimateContext({});
      });

    return () => {
      cancelled = true;
    };
  }, [
    resolvedLifecycleId,
    settings.hydrated,
    settings.value.apiUrl,
    settings.value.minaNodeUrl,
    treasuryOwnerAddress,
  ]);

  const handleSaveDraft = (draft: TreasuryProposalCreationDraft): void => {
    saveDraft(draft, draftId);
    router.push(
      resolveBackHref(previousPage, draft.lifecycleId ?? resolvedLifecycleId),
      {
        scroll: false,
      },
    );
  };

  const handleSubmit = (draft: TreasuryProposalCreationDraft): void => {
    if (
      !hasRequiredConfig ||
      resolvedLifecycleId == null ||
      createProposalPeriod !== "proposal" ||
      treasury.paused ||
      wallet.status !== "connected" ||
      wallet.address?.trim() !== draft.proposerAddress ||
      submissionDraftRef.current
    )
      return;
    setSubmissionDraft(draft);
    submissionDraftRef.current = draft;
    submissionContextRef.current = creationContext;
    setPreparedFlow(null);
    preparedFlowRef.current = null;
    setDialogOpen(true);
  };

  // The dialog captures its callbacks before compilation. Do not let it start
  // with an unresolved lifecycle, even if the first snapshot arrives later.
  const waitingForLifecycle =
    hasRequiredConfig &&
    (resolvedLifecycleId == null || createProposalPeriod == null);
  if (!settings.hydrated || waitingForLifecycle) {
    return (
      <section className="space-y-4" aria-busy="true">
        {waitingForLifecycle ? (
          <p role="status">
            {intl.formatMessage({
              id: "ui.proposalFlow.loadingLifecycle",
              defaultMessage: "Loading treasury lifecycle...",
            })}
          </p>
        ) : null}
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-[48rem] w-full" />
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {!hasRequiredConfig ? (
        <Alert variant="destructive">
          <AlertTitle>
            {intl.formatMessage({
              id: "ui.proposalFlow.creationNotConfiguredTitle",
              defaultMessage: "Proposal creation is not configured",
            })}
          </AlertTitle>
          <AlertDescription>
            {intl.formatMessage({
              id: "ui.proposalFlow.creationNotConfiguredDescription",
              defaultMessage:
                "Configure the treasury API URL, Mina node URL, and treasury owner contract address before creating proposals from the web app.",
            })}
          </AlertDescription>
        </Alert>
      ) : null}

      <TreasuryProposalCreationForm
        key={draftId ?? "new"}
        lifecycleId={resolvedLifecycleId}
        connectedWalletAddress={
          wallet.status === "connected" ? (wallet.address ?? null) : null
        }
        currentPeriod={createProposalPeriod}
        treasuryBalance={estimateContext.treasuryBalance}
        eligibleVotingWeight={estimateContext.eligibleVotingWeight}
        budget={budget}
        budgetConfig={budgetConfig}
        acknowledgementsConfig={budgetConfig.acknowledgements}
        acknowledgementsContext={creationContext}
        creationDisabled={
          !hasRequiredConfig || createProposalPeriod == null || treasury.paused
        }
        kycDeadline={kycDeadline}
        initialContent={selectedDraft?.draft.content}
        initialAmount={selectedDraft?.draft.amount}
        initialRecipient={selectedDraft?.draft.recipient}
        onSubmit={handleSubmit}
        onSaveDraft={handleSaveDraft}
        onCancel={() => {
          router.push(resolveBackHref(previousPage, resolvedLifecycleId), {
            scroll: false,
          });
        }}
        onConnectWalletClick={() => {
          void connectWallet();
        }}
      />

      {submissionDraft ? (
        <TreasuryTransactionFlowDialog
          open={dialogOpen}
          onOpenChange={(open) => {
            if (open) setDialogOpen(true);
            else clearSubmission();
          }}
          kind="createProposal"
          autoCloseDelaySeconds={5}
          senderAddress={submissionDraft.proposerAddress ?? null}
          summaryItems={buildCreateProposalSummaryItems(submissionDraft, intl)}
          transactionDetailsCode={getCreateProposalTransactionDetails(
            preparedFlow?.preparedTransaction ?? null,
          )}
          submitLabel={intl.formatMessage({
            id: "ui.proposalFlow.submitCreate",
            defaultMessage: "Create proposal transaction",
          })}
          preventCloseWhileRunning
          onCompile={async (context) => {
            if (!isCurrentSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
            if (!hasRequiredConfig) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.creationNotConfigured",
                  defaultMessage: "Proposal creation is not configured.",
                }),
              );
            }
            await compile(context.signal);
          }}
          onProve={async (context) => {
            if (!isCurrentSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
            if (!hasRequiredConfig || resolvedLifecycleId == null) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.creationLifecycleUnavailable",
                  defaultMessage:
                    "Lifecycle context is not available for proposal creation.",
                }),
              );
            }

            const { preparedTransaction, provedTransactionJson } =
              await buildAndProveCreateProposal(
                {
                  apiUrl: settings.value.apiUrl,
                  minaNodeUrl: settings.value.minaNodeUrl,
                  networkId: settings.value.networkId,
                  treasuryOwnerContractAddress: treasuryOwnerAddress,
                  senderAddress:
                    submissionDraft.proposerAddress ?? context.senderAddress,
                  lifecycleId: resolvedLifecycleId,
                  recipient: submissionDraft.recipient,
                  amount: submissionDraft.amount,
                  contents: submissionDraft.content,
                  fee: context.fee,
                  nonce: context.nonce,
                  memo: context.memo,
                },
                context.signal,
              );
            if (!isCurrentSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
            const nextPreparedFlow: PreparedCreateProposalFlow = {
              draft: submissionDraft,
              preparedTransaction,
              provedTransactionJson,
            };
            saveProposalContentRetryRecord({
              proposalPublicKey: preparedTransaction.proposalPublicKey,
              zkAppUriHash: preparedTransaction.zkAppUriHash,
              contents: submissionDraft.content,
              lastError: null,
            });
            preparedFlowRef.current = nextPreparedFlow;
            setPreparedFlow(nextPreparedFlow);
          }}
          onSignAndSend={async (context) => {
            if (!isCurrentSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
            if (
              !preparedFlowRef.current?.provedTransactionJson ||
              !preparedFlowRef.current.preparedTransaction
            ) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.creationNotPrepared",
                  defaultMessage:
                    "Proposal transaction was not prepared before signing.",
                }),
              );
            }

            logWalletSubmissionTransaction(
              "create proposal before wallet sign",
              preparedFlowRef.current.provedTransactionJson,
            );
            const hash = await signAndSubmitZkapp({
              onSigningReview: context.onSigningReview,
              minaNodeUrl: settings.value.minaNodeUrl,
              networkId: settings.value.networkId ?? "DEVNET",
              transactionJson: preparedFlowRef.current.provedTransactionJson,
              expectedSenderAddress: context.senderAddress,
              fee: context.fee,
              memo: context.memo,
              nonce: context.nonce,
              signal: context.signal,
            });
            if (!isCurrentSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
            sentDraftRef.current = submissionDraft;

            if (preparedFlowRef.current) {
              updateProposalContentRetryRecord(
                preparedFlowRef.current.preparedTransaction.proposalPublicKey,
                {
                  transactionHash: hash,
                  lastError: null,
                },
              );
              preparedFlowRef.current = {
                ...preparedFlowRef.current,
                transactionHash: hash,
              };
              setPreparedFlow(preparedFlowRef.current);
            }

            return {
              hash,
            };
          }}
          onWaitForInclusion={async (context) => {
            if (!isActiveSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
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
              settings.value.minaNodeUrl,
              hash,
              context.signal,
            );
            return { hash };
          }}
          onPostInclusion={async (context) => {
            if (!isActiveSubmission(submissionDraft, context.signal)) {
              throw new Error(creationSessionChanged);
            }
            if (!preparedFlowRef.current?.preparedTransaction) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.metadataMissing",
                  defaultMessage: "Prepared proposal metadata is missing.",
                }),
              );
            }
            const activeSubmissionDraft = submissionDraftRef.current;
            if (!activeSubmissionDraft) {
              throw new Error(
                intl.formatMessage({
                  id: "ui.proposalFlow.draftMissing",
                  defaultMessage: "Proposal draft is missing.",
                }),
              );
            }
            const proposalPublicKey =
              preparedFlowRef.current.preparedTransaction.proposalPublicKey;
            updateProposalContentRetryRecord(proposalPublicKey, {
              lastAttemptAt: new Date().toISOString(),
              lastError: null,
            });
            try {
              await submitProposalContents({
                apiUrl: settings.value.apiUrl,
                proposalPublicKey,
                contents: activeSubmissionDraft.content,
                signal: context.signal,
              });
              removeProposalContentRetryRecord(proposalPublicKey);
            } catch (error) {
              const message =
                error instanceof Error
                  ? error.message
                  : intl.formatMessage({
                      id: "ui.proposalFlow.contentSubmitFailed",
                      defaultMessage: "Failed to submit proposal contents.",
                    });
              updateProposalContentRetryRecord(proposalPublicKey, {
                lastError: message,
              });
              throw error;
            }
          }}
          onComplete={() => {
            if (!isActiveSubmission(submissionDraft)) return;
            const proposalPublicKey =
              preparedFlowRef.current?.preparedTransaction.proposalPublicKey;
            if (draftId) {
              removeDraft(draftId);
            }
            clearSubmission();
            if (proposalPublicKey) {
              router.push(
                `/proposals/${encodeURIComponent(proposalPublicKey)}`,
                {
                  scroll: false,
                },
              );
            }
          }}
          onError={(error) => {
            if (isActiveSubmission(submissionDraft))
              setAppError(error.message);
          }}
        />
      ) : null}
    </section>
  );
}
