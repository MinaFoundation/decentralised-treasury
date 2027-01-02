import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { TreasuryIntlProvider } from "@repo/ui/i18n";
import type { TreasuryProposalCreationForm } from "@repo/ui/treasury-proposal-creation-form";
import type { TreasuryTransactionFlowDialog } from "@repo/ui/treasury-transaction-flow-dialog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalCreatePageContainer } from "./proposal-create-page-container";

const state = vi.hoisted(() => ({
  treasury: {} as {
    currentLifecycleId?: number;
    currentPeriod?: string;
    paused?: boolean;
    currentGlobalSlot?: number;
    treasuryDeployedAtSlot?: number;
  },
  owner: "treasury-owner",
  settings: {
    apiUrl: "http://api",
    minaNodeUrl: "http://node",
    networkId: "DEVNET",
  },
  dialog: null as ComponentProps<typeof TreasuryTransactionFlowDialog> | null,
  form: null as ComponentProps<typeof TreasuryProposalCreationForm> | null,
  build: vi.fn(),
  sign: vi.fn(),
  saveRetry: vi.fn(),
  updateRetry: vi.fn(),
  submitContents: vi.fn(),
  wallet: { address: "wallet", status: "connected" } as {
    address: string;
    status: "connected" | "disconnected";
  },
  estimate: vi.fn<
    () => Promise<{ treasuryBalance?: string; eligibleVotingWeight?: string }>
  >(async () => ({})),
  budget: {
    liveBalance: "100000000000",
    approvedUnpaid: "20000000000",
    roundRequested: "30000000000",
    roundPendingPayout: "33000000000",
    roundProposalCount: 1,
  },
}));

vi.mock("../../treasury-budget/hooks/use-treasury-budget", () => ({
  useTreasuryBudget: () => ({
    budget: state.budget,
    loading: false,
    error: null,
  }),
}));
vi.mock("../../treasury-budget/lib/treasury-budget-ui-config", async () => {
  const { defaultTreasuryBudgetUiConfig } =
    await import("@repo/ui/treasury-budget-config");
  return { getTreasuryBudgetUiConfig: () => defaultTreasuryBudgetUiConfig };
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock(
  "../../endpoint-settings/store/endpoint-settings-store.selectors",
  () => ({
    useEndpointSettingsState: () => ({
      hydrated: true,
      value: state.settings,
    }),
  }),
);
vi.mock("../../treasury/store/treasury-store.selectors", () => ({
  useTreasuryState: () => state.treasury,
}));
vi.mock("../../runtime-config/lib/get-runtime-config", () => ({
  getRuntimeConfig: () => ({
    proofsEnabled: "false",
    treasuryOwnerContractAddress: state.owner,
    lifecyclePeriodDuration: "100",
    slotDurationMs: "1000",
  }),
}));
vi.mock("../../treasury-header/hooks/use-wallet-session", () => ({
  useWalletSession: () => ({
    wallet: state.wallet,
    connectWallet: vi.fn(),
    signAndSubmitZkapp: state.sign,
  }),
}));
vi.mock("../../treasury-header/lib/treasury-header-api", () => ({
  fetchLifecycleProposalEstimateContext: state.estimate,
}));
vi.mock("../hooks/use-proposal-drafts", () => ({
  useProposalDrafts: () => ({
    getDraftById: vi.fn(),
    removeDraft: vi.fn(),
    saveDraft: vi.fn(),
  }),
}));
vi.mock("../hooks/use-proposal-prover-worker", () => ({
  useProposalProverWorker: () => ({
    compile: vi.fn(),
    buildAndProveCreateProposal: state.build,
  }),
}));
vi.mock("@repo/ui/treasury-proposal-creation-form", () => ({
  TreasuryProposalCreationForm: (
    props: ComponentProps<typeof TreasuryProposalCreationForm>,
  ) => {
    state.form = props;
    const { lifecycleId, connectedWalletAddress, budget, kycDeadline } = props;
    return (
      <button
        data-wallet-address={connectedWalletAddress ?? ""}
        data-budget={JSON.stringify(budget)}
        data-kyc-deadline={kycDeadline}
        onClick={() =>
          props.onSubmit?.({
            lifecycleId: lifecycleId ?? null,
            proposerAddress: connectedWalletAddress ?? null,
            content: "# Proposal\n\nWork",
            amount: "10",
            recipient: "recipient",
          })
        }
      >
        Create proposal for {String(lifecycleId)}
      </button>
    );
  },
}));
vi.mock("@repo/ui/treasury-transaction-flow-dialog", () => ({
  TreasuryTransactionFlowDialog: (
    props: ComponentProps<typeof TreasuryTransactionFlowDialog>,
  ) => {
    state.dialog = props;
    return props.open ? <div role="dialog">Creation review</div> : null;
  },
}));
vi.mock("../lib/proposal-content-retry-store", () => ({
  saveProposalContentRetryRecord: state.saveRetry,
  updateProposalContentRetryRecord: state.updateRetry,
  removeProposalContentRetryRecord: vi.fn(),
}));
vi.mock("../lib/transaction-inclusion", () => ({
  waitForTransactionInclusion: vi.fn(),
}));
vi.mock("../lib/proposal-content-submission", () => ({
  submitProposalContents: state.submitContents,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("proposal creation lifecycle readiness", () => {
  beforeEach(() => {
    state.treasury = {};
    state.owner = "treasury-owner";
    state.wallet = { address: "wallet", status: "connected" };
    state.settings = {
      apiUrl: "http://api",
      minaNodeUrl: "http://node",
      networkId: "DEVNET",
    };
    state.dialog = null;
    state.form = null;
    state.estimate.mockReset().mockResolvedValue({});
    state.build.mockReset();
    state.sign.mockReset();
    state.saveRetry.mockReset();
    state.updateRetry.mockReset();
    state.submitContents.mockReset();
  });

  it("translates lifecycle loading, review labels, and stale-session errors", async () => {
    const messages = {
      "ui.proposalFlow.loadingLifecycle": "Chargement du cycle…",
      "ui.proposalFlow.lifecycle": "Cycle",
      "ui.proposalFlow.lifecycleValue": "Cycle {id}",
      "ui.proposalFlow.submitCreate": "Créer la proposition",
      "ui.proposalFlow.creationSessionChanged":
        "Vérifiez de nouveau la proposition.",
    };
    const page = () => (
      <TreasuryIntlProvider locale="fr" messages={messages}>
        <ProposalCreatePageContainer />
      </TreasuryIntlProvider>
    );
    const view = render(page());
    expect(screen.getByText("Chargement du cycle…")).toBeTruthy();
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    view.rerender(page());
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    expect(state.dialog?.summaryItems).toEqual(
      expect.arrayContaining([{ label: "Cycle", value: "Cycle 0" }]),
    );
    expect(state.dialog?.submitLabel).toBe("Créer la proposition");
    const staleProve = state.dialog!.onProve!;
    state.wallet = { address: "next-wallet", status: "connected" };
    view.rerender(page());
    await expect(
      staleProve({
        kind: "createProposal",
        senderAddress: "wallet",
        fee: "0.1",
        memo: "",
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("Vérifiez de nouveau la proposition.");
  });

  it("invalidates an open review when the legal message catalog changes", async () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    const page = (title: string) => (
      <TreasuryIntlProvider
        locale="en"
        messages={{ "ui.proposalAcknowledgements.title": title }}
      >
        <ProposalCreatePageContainer />
      </TreasuryIntlProvider>
    );
    const view = render(page("Required acknowledgements"));
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    const staleProve = state.dialog!.onProve!;
    view.rerender(page("Updated acknowledgements"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await expect(
      staleProve({
        kind: "createProposal",
        senderAddress: "wallet",
        fee: "0.1",
        memo: "",
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("The proposal session changed.");
    expect(state.build).not.toHaveBeenCalled();
  });

  it("does not expose submission before the real lifecycle resolves, including lifecycle zero", async () => {
    const view = render(<ProposalCreatePageContainer />);
    expect(
      screen.queryByRole("button", { name: /Create proposal/ }),
    ).toBeNull();
    expect(state.estimate).not.toHaveBeenCalled();

    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    view.rerender(<ProposalCreatePageContainer />);
    expect(
      screen.getByRole("button", { name: "Create proposal for 0" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(state.estimate).toHaveBeenCalledWith(
        "http://api",
        "http://node",
        0,
        "treasury-owner",
      ),
    );
  });

  it("passes the live budget to the form without submission gates", () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    render(<ProposalCreatePageContainer />);
    expect(
      screen
        .getByRole("button", { name: "Create proposal for 0" })
        .getAttribute("data-budget"),
    ).toBe(JSON.stringify(state.budget));
  });

  it("waits for the period when the lifecycle ID arrives first", () => {
    state.treasury = { currentLifecycleId: 0 };
    const view = render(<ProposalCreatePageContainer />);
    expect(screen.getByRole("status").textContent).toContain(
      "Loading treasury lifecycle",
    );
    expect(
      screen.queryByRole("button", { name: /Create proposal/ }),
    ).toBeNull();
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    view.rerender(<ProposalCreatePageContainer />);
    expect(
      screen.getByRole("button", { name: "Create proposal for 0" }),
    ).toBeTruthy();
  });

  it("uses the lifecycle Voting boundary for the estimated KYC deadline", () => {
    const now = new Date("2026-12-01T12:00:00.000Z").getTime();
    vi.spyOn(Date, "now").mockReturnValue(now);
    state.treasury = {
      currentLifecycleId: 0,
      currentPeriod: "proposal",
      currentGlobalSlot: 110,
      treasuryDeployedAtSlot: 100,
    };
    render(<ProposalCreatePageContainer />);
    expect(
      screen
        .getByRole("button", { name: "Create proposal for 0" })
        .getAttribute("data-kyc-deadline"),
    ).toBe("2026-12-01T12:04:50.000Z");
  });

  it("clears the form wallet on disconnect even if the store retains its address", () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    const view = render(<ProposalCreatePageContainer />);
    const form = screen.getByRole("button", { name: "Create proposal for 0" });
    expect(form.getAttribute("data-wallet-address")).toBe("wallet");

    state.wallet = { address: "wallet", status: "disconnected" };
    view.rerender(<ProposalCreatePageContainer />);
    expect(form.getAttribute("data-wallet-address")).toBe("");

    state.wallet = { address: "wallet", status: "connected" };
    view.rerender(<ProposalCreatePageContainer />);
    expect(form.getAttribute("data-wallet-address")).toBe("wallet");
  });

  it("keeps the missing-configuration error visible without a lifecycle", () => {
    state.owner = "";
    render(<ProposalCreatePageContainer />);
    expect(
      screen.getByText("Proposal creation is not configured"),
    ).toBeTruthy();
    expect(state.form?.creationDisabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refreshes and clears estimates when the Mina node changes", async () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    state.estimate.mockResolvedValueOnce({
      treasuryBalance: "100",
      eligibleVotingWeight: "200",
    });
    const view = render(<ProposalCreatePageContainer />);
    await waitFor(() => expect(state.form?.treasuryBalance).toBe("100"));
    let resolveNext!: (value: { treasuryBalance: string }) => void;
    state.estimate.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNext = resolve;
      }),
    );
    state.settings = { ...state.settings, minaNodeUrl: "http://new-node" };
    view.rerender(<ProposalCreatePageContainer />);
    expect(state.form?.treasuryBalance).toBeUndefined();
    expect(state.estimate).toHaveBeenLastCalledWith(
      "http://api",
      "http://new-node",
      0,
      "treasury-owner",
    );
    await act(async () => resolveNext({ treasuryBalance: "300" }));
    expect(state.form?.treasuryBalance).toBe("300");
  });

  it("ignores an estimate that finishes after its node has changed", async () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    let resolvePrevious!: (value: { treasuryBalance: string }) => void;
    state.estimate.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePrevious = resolve;
      }),
    );
    const view = render(<ProposalCreatePageContainer />);
    state.estimate.mockResolvedValueOnce({ treasuryBalance: "300" });
    state.settings = { ...state.settings, minaNodeUrl: "http://new-node" };
    view.rerender(<ProposalCreatePageContainer />);
    await waitFor(() => expect(state.form?.treasuryBalance).toBe("300"));
    await act(async () => resolvePrevious({ treasuryBalance: "100" }));
    expect(state.form?.treasuryBalance).toBe("300");
  });

  it.each(["wallet", "node", "lifecycle", "period", "pause"])(
    "closes a review when its %s context changes",
    (changed) => {
      state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
      const view = render(<ProposalCreatePageContainer />);
      fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
      expect(screen.getByRole("dialog")).toBeTruthy();
      if (changed === "wallet")
        state.wallet = { address: "wallet", status: "disconnected" };
      if (changed === "node")
        state.settings = {
          ...state.settings,
          minaNodeUrl: "http://other-node",
        };
      if (changed === "lifecycle")
        state.treasury = { currentLifecycleId: 1, currentPeriod: "proposal" };
      if (changed === "period")
        state.treasury = {
          currentLifecycleId: 0,
          currentPeriod: "exploration",
        };
      if (changed === "pause")
        state.treasury = { ...state.treasury, paused: true };
      view.rerender(<ProposalCreatePageContainer />);
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("blocks creation while the treasury is paused", () => {
    state.treasury = {
      currentLifecycleId: 0,
      currentPeriod: "proposal",
      paused: true,
    };
    render(<ProposalCreatePageContainer />);
    expect(state.form?.creationDisabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps an unchanged review during an ordinary slot refresh and ignores repeat submit", () => {
    state.treasury = {
      currentLifecycleId: 0,
      currentPeriod: "proposal",
      currentGlobalSlot: 100,
    };
    const view = render(<ProposalCreatePageContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    const firstDraft = state.dialog?.summaryItems;
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    state.treasury = { ...state.treasury, currentGlobalSlot: 101 };
    view.rerender(<ProposalCreatePageContainer />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(state.dialog?.summaryItems).toEqual(firstDraft);
  });

  it("does not save late preparation into a replacement review", async () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    const view = render(<ProposalCreatePageContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    const first = state.dialog!;
    let resolvePreparation!: (value: unknown) => void;
    state.build.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePreparation = resolve;
      }),
    );
    const context = {
      kind: "createProposal" as const,
      senderAddress: "wallet",
      fee: "0.1",
      memo: "",
      signal: new AbortController().signal,
    };
    const preparation = first.onProve!(context);
    const rejected = expect(preparation).rejects.toThrow("session changed");
    state.wallet = { address: "next-wallet", status: "connected" };
    view.rerender(<ProposalCreatePageContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    await act(async () => {
      resolvePreparation({
        preparedTransaction: {
          proposalPublicKey: "old-proposal",
          zkAppUriHash: "hash",
          transactionJson: "{}",
        },
        provedTransactionJson: "{}",
      });
      await rejected;
    });
    expect(state.saveRetry).not.toHaveBeenCalled();
    expect(state.dialog?.senderAddress).toBe("next-wallet");
    expect(state.dialog?.transactionDetailsCode).toBeUndefined();
  });

  it("does not save a late signing result into a replacement review", async () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    const view = render(<ProposalCreatePageContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    const first = state.dialog!;
    const context = {
      kind: "createProposal" as const,
      senderAddress: "wallet",
      fee: "0.1",
      memo: "",
      signal: new AbortController().signal,
    };
    state.build.mockResolvedValueOnce({
      preparedTransaction: {
        proposalPublicKey: "old-proposal",
        zkAppUriHash: "hash",
        transactionJson: "{}",
      },
      provedTransactionJson: "{}",
    });
    await act(async () => first.onProve!(context));
    let resolveSigning!: (value: string) => void;
    state.sign.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSigning = resolve;
      }),
    );
    const signing = first.onSignAndSend!({
      ...context,
      onSigningReview: vi.fn(),
    });
    const rejected = expect(signing).rejects.toThrow("session changed");
    state.settings = { ...state.settings, networkId: "MAINNET" };
    view.rerender(<ProposalCreatePageContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    await act(async () => {
      resolveSigning("old-hash");
      await rejected;
    });
    expect(state.updateRetry).not.toHaveBeenCalled();
    expect(state.dialog?.transactionDetailsCode).toBeUndefined();
  });

  it("keeps a sent proposal open when the period changes and uploads its contents", async () => {
    state.treasury = { currentLifecycleId: 0, currentPeriod: "proposal" };
    const view = render(<ProposalCreatePageContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Create proposal/ }));
    const dialog = state.dialog!;
    const context = {
      kind: "createProposal" as const,
      senderAddress: "wallet",
      fee: "0.1",
      memo: "",
      signal: new AbortController().signal,
    };
    state.build.mockResolvedValueOnce({
      preparedTransaction: {
        proposalPublicKey: "proposal",
        zkAppUriHash: "hash",
        transactionJson: "{}",
      },
      provedTransactionJson: "{}",
    });
    state.sign.mockResolvedValueOnce("sent-hash");
    await act(async () => dialog.onProve!(context));
    await act(async () => {
      await dialog.onSignAndSend!({ ...context, onSigningReview: vi.fn() });
    });

    state.treasury = { currentLifecycleId: 0, currentPeriod: "voting" };
    view.rerender(<ProposalCreatePageContainer />);
    expect(screen.getByRole("dialog")).toBeTruthy();

    await act(async () => {
      await dialog.onWaitForInclusion!({ ...context, hash: "sent-hash" });
      await dialog.onPostInclusion!({ ...context, hash: "sent-hash" });
    });
    expect(state.submitContents).toHaveBeenCalledWith(
      expect.objectContaining({
        proposalPublicKey: "proposal",
        contents: "# Proposal\n\nWork",
      }),
    );
    // A second transaction still needs a current review.
    await expect(dialog.onProve!(context)).rejects.toThrow("session changed");
    act(() => dialog.onComplete!({ hash: "sent-hash" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
