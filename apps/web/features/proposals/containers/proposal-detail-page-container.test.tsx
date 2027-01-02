import { createElement } from "react";
import { TreasuryIntlProvider } from "@repo/ui/i18n";
import { defaultTreasuryBudgetUiConfig } from "@repo/ui/treasury-budget-config";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProposalDetailPageContainer,
  assertPayoutWithinBalance,
} from "./proposal-detail-page-container";

describe("payout live balance check", () => {
  it("accepts an exact balance and one nanomina", () => {
    expect(() =>
      assertPayoutWithinBalance("12.000000001", "12000000001"),
    ).not.toThrow();
    expect(() => assertPayoutWithinBalance("0.000000001", "1")).not.toThrow();
  });

  it("rejects a stale amount instead of changing it", () => {
    expect(() => assertPayoutWithinBalance("12", "11999999999")).toThrow(
      "The treasury balance changed. Review the live balance and enter a new payout amount.",
    );
  });

  it.each([
    ["0", "10"],
    ["-1", "10"],
    ["1.0000000001", "10000000000"],
    ["1", "unknown"],
  ])("rejects invalid payout data (%s, %s)", (amount, balance) => {
    expect(() => assertPayoutWithinBalance(amount, balance)).toThrow(
      "Payout data is unavailable.",
    );
  });
});

const flowState = vi.hoisted(() => ({
  uiConfig: undefined as string | undefined,
  reviewItems: undefined as unknown,
  fetchBalance: vi.fn(),
  fetchProposal: vi.fn(),
  budget: {
    liveBalance: "100000000000",
    approvedUnpaid: "11000000000",
    roundRequested: "0",
    roundPendingPayout: "0",
    roundProposalCount: 1,
  },
  prove: vi.fn(),
  sign: vi.fn(),
  wallet: { address: "wallet" as string | undefined, status: "connected" },
  detailProps: {} as Record<string, unknown>,
  onProve: undefined as
    | undefined
    | ((context: Record<string, unknown>) => Promise<void>),
  onSignAndSend: undefined as
    | undefined
    | ((context: Record<string, unknown>) => Promise<unknown>),
  onOpenChange: undefined as undefined | ((open: boolean) => void),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../../app-shell/lib/minimum-loading-duration", () => ({
  withMinimumLoadingDuration: (promise: Promise<unknown>) => promise,
}));
vi.mock("../../runtime-config/lib/get-runtime-config", () => ({
  getRuntimeConfig: () => ({
    treasuryOwnerContractAddress: "owner",
    proofsEnabled: "false",
    treasuryUiConfig: flowState.uiConfig,
  }),
}));
vi.mock("../../treasury-budget/hooks/use-treasury-budget", () => ({
  useTreasuryBudget: () => ({ budget: flowState.budget }),
}));
vi.mock("../../treasury-header/lib/mina-accounts", () => ({
  fetchMinaAccountBalanceNanomina: flowState.fetchBalance,
}));
vi.mock("../../treasury-header/hooks/use-wallet-session", () => ({
  useWalletSession: () => ({
    wallet: flowState.wallet,
    connectWallet: vi.fn(),
    signAndSubmitZkapp: flowState.sign,
  }),
}));
vi.mock("../../treasury-header/lib/treasury-header-api", () => ({
  fetchProposalItem: flowState.fetchProposal,
  mapProposalItemToDetailProposal: (proposal: unknown) => proposal,
  fetchProposalVotesPage: async () => ({ items: [], total: 0 }),
  fetchProposalExecutionsPage: async () => ({ items: [], total: 0 }),
}));
vi.mock("../lib/proposal-presentation", () => ({
  applyDerivedProposalPresentationToDetail: (proposal: unknown) => proposal,
}));
vi.mock("../hooks/use-proposal-prover-worker", () => ({
  useProposalProverWorker: () => ({
    compile: vi.fn(),
    buildAndProveExecuteProposal: flowState.prove,
  }),
}));
vi.mock("@repo/ui/treasury-proposal-detail", () => ({
  TreasuryProposalDetail: (props: Record<string, unknown>) => {
    flowState.detailProps = props;
    return createElement(
      "button",
      {
        onClick: () =>
          (props.onExecutePayoutClick as (amount: string) => void)("5"),
      },
      "Open payout",
    );
  },
}));
vi.mock("@repo/ui/treasury-transaction-flow-dialog", () => ({
  TreasuryTransactionFlowDialog: (props: {
    open: boolean;
    onProve: typeof flowState.onProve;
    onSignAndSend: typeof flowState.onSignAndSend;
    onOpenChange: typeof flowState.onOpenChange;
    summaryItems: unknown;
  }) => {
    flowState.reviewItems = props.summaryItems;
    flowState.onProve = props.onProve;
    flowState.onSignAndSend = props.onSignAndSend;
    flowState.onOpenChange = props.onOpenChange;
    return props.open ? createElement("div", { role: "dialog" }) : null;
  },
}));

import { useTreasuryStore } from "../../treasury/store/treasury-store";
import { useEndpointSettingsStore } from "../../endpoint-settings/store/endpoint-settings-store";
import { useMinaBlockStore } from "../../mina-blocks/store/mina-block-store";

beforeEach(() => {
  flowState.uiConfig = undefined;
  flowState.reviewItems = undefined;
  flowState.fetchBalance.mockReset();
  flowState.fetchProposal.mockReset().mockResolvedValue({
    id: "proposal",
    proposalAddress: "proposal",
    recipient: "recipient",
    stage: "Passed",
    period: "Executed",
    requestedAmount: "10000000000",
    paidOutAmount: "0",
    remainingPayoutAmount: "11000000000",
  });
  flowState.prove.mockReset();
  flowState.sign.mockReset();
  flowState.onProve = undefined;
  flowState.onSignAndSend = undefined;
  flowState.onOpenChange = undefined;
  flowState.wallet = { address: "wallet", status: "connected" };
  flowState.detailProps = {};
  useMinaBlockStore.getState().reset();
  useEndpointSettingsStore.getState().hydrateSettings({
    apiUrl: "http://api",
    minaNodeUrl: "http://node",
    networkId: "DEVNET",
    indexerApiUrl: "",
    processorApiUrl: "",
  });
  useTreasuryStore.getState().reset();
  useTreasuryStore.getState().setTreasuryState({
    balance: "10000000000",
    balanceSource: JSON.stringify(["http://node", "owner"]),
    balanceRefreshToken: useMinaBlockStore.getState().refreshToken,
    loading: false,
  });
});
afterEach(cleanup);

async function openPayout() {
  const view = render(
    createElement(ProposalDetailPageContainer, { proposalId: "proposal" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Open payout" }));
  await waitFor(() => expect(flowState.onProve).toBeTypeOf("function"));
  return view;
}
function proveContext(signal = new AbortController().signal) {
  return { signal, senderAddress: "wallet", fee: "0.1", nonce: "0", memo: "" };
}

describe("payout balance refresh", () => {
  it("translates detail loading, payout review, and preparation errors", async () => {
    let resolveProposal!: (proposal: unknown) => void;
    const proposal = await flowState.fetchProposal();
    flowState.fetchProposal.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProposal = resolve;
        }),
    );
    render(
      <TreasuryIntlProvider
        locale="fr"
        messages={{
          "ui.proposalFlow.loadingDetail": "Chargement de la proposition…",
          "ui.proposalFlow.recipientWallet": "Portefeuille destinataire",
          "ui.proposalFlow.executionNotPrepared": "Préparez le paiement avant de signer.",
        }}
      >
        <ProposalDetailPageContainer proposalId="proposal" />
      </TreasuryIntlProvider>
    );
    expect(screen.getByText("Chargement de la proposition…")).toBeTruthy();
    await act(async () => {
      resolveProposal(proposal);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Open payout" }));
    expect(flowState.reviewItems).toEqual(
      expect.arrayContaining([
        { label: "Portefeuille destinataire", value: "recipient", mono: true },
      ]),
    );
    await expect(flowState.onSignAndSend!(proveContext())).rejects.toThrow(
      "Préparez le paiement avant de signer.",
    );
    expect(flowState.sign).not.toHaveBeenCalled();
  });

  it.each([
    "cancel",
    "close",
    "replace",
    "wallet",
    "disconnect",
    "proposal",
    "unmount",
    "treasury pause",
  ])("discards a successful balance result after %s", async (change) => {
    let resolveBalance!: (balance: string) => void;
    flowState.fetchBalance.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBalance = resolve;
        }),
    );
    const view = await openPayout();
    const controller = new AbortController();
    const request = flowState.onProve!(proveContext(controller.signal));
    act(() => {
      if (change === "cancel") controller.abort();
      if (change === "close") flowState.onOpenChange!(false);
      if (change === "replace")
        fireEvent.click(screen.getByRole("button", { name: "Open payout" }));
      if (change === "wallet" || change === "disconnect") {
        flowState.wallet = {
          address: change === "wallet" ? "other-wallet" : "wallet",
          status: change === "disconnect" ? "disconnected" : "connected",
        };
        view.rerender(
          createElement(ProposalDetailPageContainer, {
            proposalId: "proposal",
          }),
        );
      }
      if (change === "proposal")
        view.rerender(
          createElement(ProposalDetailPageContainer, {
            proposalId: "other-proposal",
          }),
        );
      if (change === "unmount") view.unmount();
      if (change === "treasury pause")
        useTreasuryStore.getState().setTreasuryState({ paused: true });
    });
    await act(async () => {
      resolveBalance("6000000000");
      await expect(request).rejects.toThrow("The payout session changed.");
    });
    expect(useTreasuryStore.getState().balance).toBe("10000000000");
    expect(useTreasuryStore.getState().error).toBeNull();
    expect(flowState.prove).not.toHaveBeenCalled();
  });

  it("discards successful preparation after cancellation", async () => {
    let resolvePreparation!: (result: unknown) => void;
    flowState.fetchBalance.mockResolvedValue("6000000000");
    flowState.prove.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePreparation = resolve;
        }),
    );
    await openPayout();
    const controller = new AbortController();
    const request = flowState.onProve!(proveContext(controller.signal));
    await waitFor(() => expect(flowState.prove).toHaveBeenCalledOnce());
    controller.abort();
    await act(async () => {
      resolvePreparation({
        preparedTransaction: {},
        provedTransactionJson: "{}",
      });
      await expect(request).rejects.toThrow("The payout session changed.");
    });
    await expect(flowState.onSignAndSend!(proveContext())).rejects.toThrow(
      "Execute transaction was not prepared before signing.",
    );
    expect(flowState.sign).not.toHaveBeenCalled();
  });

  it("discards a late prepared result after a replacement session succeeds", async () => {
    let resolveOldPreparation!: (result: unknown) => void;
    flowState.fetchBalance.mockResolvedValue("6000000000");
    flowState.prove
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldPreparation = resolve;
          }),
      )
      .mockResolvedValue({
        preparedTransaction: {},
        provedTransactionJson: '{"new":true}',
      });
    await openPayout();
    const oldRequest = flowState.onProve!(proveContext());
    await waitFor(() => expect(flowState.prove).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Open payout" }));
    await act(async () => {
      await flowState.onProve!(proveContext());
    });
    await act(async () => {
      resolveOldPreparation({
        preparedTransaction: {},
        provedTransactionJson: '{"old":true}',
      });
      await expect(oldRequest).rejects.toThrow("The payout session changed.");
    });
    flowState.sign.mockResolvedValue("new-hash");
    await act(async () => {
      await flowState.onSignAndSend!(proveContext());
    });
    expect(flowState.sign.mock.calls[0]?.[0].transactionJson).toBe(
      '{"new":true}',
    );
  });

  it("discards a successful submission result after the payout session closes", async () => {
    let resolveSubmission!: (hash: string) => void;
    flowState.fetchBalance.mockResolvedValue("6000000000");
    flowState.prove.mockResolvedValue({
      preparedTransaction: {},
      provedTransactionJson: "{}",
    });
    flowState.sign.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmission = resolve;
        }),
    );
    await openPayout();
    await act(async () => {
      await flowState.onProve!(proveContext());
    });
    const request = flowState.onSignAndSend!(proveContext());
    act(() => flowState.onOpenChange!(false));
    await act(async () => {
      resolveSubmission("old-hash");
      await expect(request).rejects.toThrow("The payout session changed.");
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    { remainingPayoutAmount: "4000000000", paidOutAmount: "7000000000" },
    { contractStatus: "rejected" },
    { isPaused: true },
    { payoutAmountIntegrity: false },
  ])(
    "invalidates the review when refreshed payout data changes (%j)",
    async (change) => {
      flowState.fetchBalance.mockResolvedValue("6000000000");
      flowState.prove.mockResolvedValue({
        preparedTransaction: {},
        provedTransactionJson: "{}",
      });
      await openPayout();
      await act(async () => {
        await flowState.onProve!(proveContext());
      });
      const staleSign = flowState.onSignAndSend!;
      flowState.fetchProposal.mockResolvedValue({
        ...(flowState.detailProps.proposal as object),
        ...change,
      });
      await act(async () => {
        useMinaBlockStore.getState().forceRefresh();
      });
      await expect(staleSign(proveContext())).rejects.toThrow(
        "The payout session changed.",
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(flowState.sign).not.toHaveBeenCalled();
    },
  );

  it.each([{ networkId: "MAINNET" }, { apiUrl: "http://new-api" }])(
    "rejects a pending refresh after settings change (%j)",
    async (change) => {
      let resolveBalance!: (balance: string) => void;
      flowState.fetchBalance.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveBalance = resolve;
          }),
      );
      await openPayout();
      const request = flowState.onProve!(proveContext());
      act(() =>
        useEndpointSettingsStore.getState().updateSettings({
          ...useEndpointSettingsStore.getState().value,
          ...change,
        }),
      );
      await act(async () => {
        resolveBalance("6000000000");
        await expect(request).rejects.toThrow("The payout session changed.");
      });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(useTreasuryStore.getState().balance).toBe("10000000000");
      expect(useTreasuryStore.getState().error).toBeNull();
      expect(flowState.prove).not.toHaveBeenCalled();
      expect(flowState.sign).not.toHaveBeenCalled();
    },
  );

  it.each([{ networkId: "MAINNET" }, { apiUrl: "http://new-api" }])(
    "blocks a prepared payout after settings change (%j)",
    async (change) => {
      flowState.fetchBalance.mockResolvedValue("6000000000");
      flowState.prove.mockResolvedValue({
        preparedTransaction: {},
        provedTransactionJson: "{}",
      });
      await openPayout();
      await act(async () => {
        await flowState.onProve!(proveContext());
      });
      expect(flowState.prove.mock.calls[0]?.[0].networkId).toBe("DEVNET");
      const signPreparedPayout = flowState.onSignAndSend!;
      let staleSigning!: Promise<unknown>;
      act(() => {
        useEndpointSettingsStore.getState().updateSettings({
          ...useEndpointSettingsStore.getState().value,
          ...change,
        });
        staleSigning = signPreparedPayout(proveContext());
      });
      await expect(staleSigning).rejects.toThrow("The payout session changed.");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(flowState.sign).not.toHaveBeenCalled();
    },
  );

  it("marks a failed refresh unavailable and does not prepare a transaction", async () => {
    flowState.fetchBalance.mockRejectedValue(
      new Error("Balance fetch failed."),
    );
    await openPayout();
    await act(async () => {
      await expect(flowState.onProve!(proveContext())).rejects.toThrow(
        "Balance fetch failed.",
      );
    });
    expect(useTreasuryStore.getState().error).toBe("Balance fetch failed.");
    expect(flowState.detailProps.liveTreasuryBalance).toBeNull();
    expect(flowState.prove).not.toHaveBeenCalled();
  });

  it("does not write a failed refresh after cancellation", async () => {
    let rejectBalance!: (error: Error) => void;
    flowState.fetchBalance.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectBalance = reject;
        }),
    );
    await openPayout();
    const controller = new AbortController();
    const request = flowState.onProve!(proveContext(controller.signal));
    controller.abort();
    rejectBalance(new Error("Cancelled request failed."));
    await expect(request).rejects.toThrow();
    expect(useTreasuryStore.getState().error).toBeNull();
    expect(flowState.prove).not.toHaveBeenCalled();
  });

  it("does not write a refresh error to a different endpoint", async () => {
    let rejectBalance!: (error: Error) => void;
    flowState.fetchBalance.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectBalance = reject;
        }),
    );
    await openPayout();
    const request = flowState.onProve!(proveContext());
    act(() =>
      useEndpointSettingsStore.getState().updateSettings({
        ...useEndpointSettingsStore.getState().value,
        minaNodeUrl: "http://new-node",
      }),
    );
    rejectBalance(new Error("Old endpoint failed."));
    await expect(request).rejects.toThrow();
    expect(useTreasuryStore.getState().error).toBeNull();
  });

  it("tags a completed refresh with its captured token", async () => {
    let resolveBalance!: (balance: string) => void;
    flowState.fetchBalance.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBalance = resolve;
        }),
    );
    flowState.prove.mockResolvedValue({
      preparedTransaction: {},
      provedTransactionJson: "{}",
    });
    await openPayout();
    const capturedToken = useMinaBlockStore.getState().refreshToken;
    const request = flowState.onProve!(proveContext());
    act(() => useMinaBlockStore.getState().forceRefresh());
    await act(async () => {
      resolveBalance("6000000000");
      await request;
    });
    expect(useTreasuryStore.getState().balanceRefreshToken).toBe(capturedToken);
    expect(flowState.detailProps.liveTreasuryBalance).toBeNull();
  });

  it("rejects a requested amount when refreshed funds are lower", async () => {
    flowState.fetchBalance.mockResolvedValue("4999999999");
    await openPayout();
    await act(async () => {
      await expect(flowState.onProve!(proveContext())).rejects.toThrow(
        "The treasury balance changed.",
      );
    });
    expect(useTreasuryStore.getState().balance).toBe("4999999999");
    expect(flowState.prove).not.toHaveBeenCalled();
  });
});

describe("proposal budget generation", () => {
  it("keeps an unchanged payout review through a block refresh", async () => {
    flowState.fetchBalance.mockResolvedValue("6000000000");
    flowState.prove.mockResolvedValue({
      preparedTransaction: {},
      provedTransactionJson: "{}",
    });
    flowState.sign.mockResolvedValue("current-hash");
    await openPayout();
    await act(async () => {
      await flowState.onProve!(proveContext());
    });
    flowState.fetchProposal.mockResolvedValue({
      ...(flowState.detailProps.proposal as object),
      updatedAt: "2026-11-25T15:00:00Z",
    });
    await act(async () => {
      useMinaBlockStore.getState().forceRefresh();
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
    await act(async () => {
      await expect(flowState.onSignAndSend!(proveContext())).resolves.toEqual({
        hash: "current-hash",
      });
    });
    expect(flowState.sign.mock.calls[0]?.[0].networkId).toBe("DEVNET");
  });

  it.each(["indexed payout", "failed refresh"])(
    "keeps a sent payout open after a block refresh (%s)",
    async (refresh) => {
      flowState.fetchBalance.mockResolvedValue("6000000000");
      flowState.prove.mockResolvedValue({
        preparedTransaction: {},
        provedTransactionJson: "{}",
      });
      flowState.sign.mockResolvedValue("sent-hash");
      await openPayout();
      await act(async () => {
        await flowState.onProve!(proveContext());
      });
      await act(async () => {
        await flowState.onSignAndSend!(proveContext());
      });
      if (refresh === "failed refresh") {
        flowState.fetchProposal.mockRejectedValueOnce(
          new Error("Detail refresh failed."),
        );
      } else {
        flowState.fetchProposal.mockResolvedValue({
          ...(flowState.detailProps.proposal as object),
          paidOutAmount: "5000000000",
          remainingPayoutAmount: "6000000000",
        });
      }
      await act(async () => {
        useMinaBlockStore.getState().forceRefresh();
      });
      expect(flowState.fetchProposal).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("dialog")).toBeTruthy();
      // A second transaction still needs a current review.
      await expect(flowState.onProve!(proveContext())).rejects.toThrow(
        "The payout session changed.",
      );
      expect(flowState.sign).toHaveBeenCalledOnce();
      act(() => flowState.onOpenChange!(false));
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("closes a stale review after detail refresh fails and allows a later successful refresh", async () => {
    flowState.fetchBalance.mockResolvedValue("6000000000");
    flowState.prove.mockResolvedValue({
      preparedTransaction: {},
      provedTransactionJson: "{}",
    });
    await openPayout();
    await act(async () => {
      await flowState.onProve!(proveContext());
    });
    const staleSign = flowState.onSignAndSend!;
    flowState.fetchProposal.mockRejectedValueOnce(
      new Error("Detail refresh failed."),
    );
    await act(async () => {
      useMinaBlockStore.getState().forceRefresh();
    });
    await expect(staleSign(proveContext())).rejects.toThrow(
      "The payout session changed.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open payout" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(flowState.sign).not.toHaveBeenCalled();
    await act(async () => {
      useMinaBlockStore.getState().forceRefresh();
    });
    fireEvent.click(screen.getByRole("button", { name: "Open payout" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("hides the old share when refreshed totals succeed but proposal detail fails", async () => {
    render(
      createElement(ProposalDetailPageContainer, { proposalId: "proposal" }),
    );
    await waitFor(() =>
      expect(flowState.detailProps.budget).toBe(flowState.budget),
    );
    flowState.fetchProposal.mockRejectedValueOnce(
      new Error("Detail refresh failed."),
    );
    await act(async () => {
      useMinaBlockStore.getState().forceRefresh();
    });
    expect(flowState.fetchProposal).toHaveBeenCalledTimes(2);
    expect(flowState.detailProps.budget).toBeUndefined();
    expect(
      (flowState.detailProps.proposal as { remainingPayoutAmount: string })
        .remainingPayoutAmount,
    ).toBe("11000000000");
    expect(screen.getByRole("button", { name: "Open payout" })).toBeTruthy();
  });

  it("ignores a late prior detail response until the current generation succeeds", async () => {
    render(
      createElement(ProposalDetailPageContainer, { proposalId: "proposal" }),
    );
    await waitFor(() =>
      expect(flowState.detailProps.budget).toBe(flowState.budget),
    );
    let resolvePrevious!: (value: unknown) => void;
    let resolveCurrent!: (value: unknown) => void;
    flowState.fetchProposal
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePrevious = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveCurrent = resolve;
          }),
      );
    act(() => useMinaBlockStore.getState().forceRefresh());
    expect(flowState.detailProps.budget).toBeUndefined();
    act(() => useMinaBlockStore.getState().forceRefresh());
    await act(async () => {
      resolvePrevious({
        ...(flowState.detailProps.proposal as object),
        remainingPayoutAmount: "9000000000",
      });
    });
    expect(flowState.detailProps.budget).toBeUndefined();
    await act(async () => {
      resolveCurrent({
        ...(flowState.detailProps.proposal as object),
        remainingPayoutAmount: "7000000000",
      });
    });
    expect(flowState.detailProps.budget).toBe(flowState.budget);
    expect(
      (flowState.detailProps.proposal as { remainingPayoutAmount: string })
        .remainingPayoutAmount,
    ).toBe("7000000000");
  });
});

it("uses configured payout review and guard text", async () => {
  flowState.uiConfig = JSON.stringify({
    text: {
      payoutReviewUnpaidLabel: "Unpaid balance",
      payoutReviewUnpaid: "{amount} MINA remains for later.",
    },
  });
  await openPayout();
  expect(flowState.reviewItems).toEqual(
    expect.arrayContaining([
      { label: "Unpaid balance", value: "6 MINA remains for later." },
    ]),
  );
  const budgetConfig = {
    ...defaultTreasuryBudgetUiConfig,
    text: {
      ...defaultTreasuryBudgetUiConfig.text,
      payoutBalanceChanged: "Review the new balance.",
    },
  };
  expect(() => assertPayoutWithinBalance("5", "1", budgetConfig)).toThrow(
    "Review the new balance.",
  );
});
