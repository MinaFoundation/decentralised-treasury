import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TreasuryIntlProvider } from "../../i18n";
import { defaultTreasuryBudgetUiConfig } from "../../treasury-budget-config";
import type { TreasuryBudget } from "../../treasury-budget";
import { TreasuryProposalCreationForm } from "./proposal-creation-form";
import {
  defaultProposalAcknowledgements,
  type ProposalAcknowledgementsConfig,
} from "./proposal-acknowledgements-config";

const validProposalProps = {
  lifecycleId: 12,
  connectedWalletAddress: "wallet",
  initialTitle: "Proposal",
  initialContent: "Work",
  initialRecipient: "recipient",
  initialAmount: "10",
};

const acknowledgementLabels = {
  kyc: defaultProposalAcknowledgements.kyc.label,
  terms: defaultProposalAcknowledgements.terms.text
    .map((part) => (typeof part === "string" ? part : part.label))
    .join("")
    .replace(/\s+/g, " ")
    .trim(),
};

function acceptAcknowledgements(): void {
  for (const key of ["kyc", "terms"] as const) {
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: acknowledgementLabels[key],
      }),
    );
  }
}

afterEach(() => {
  cleanup();
});

describe("TreasuryProposalCreationForm", () => {
  it("resets acceptance when the translated legal copy changes", () => {
    const view = (message: string) => (
      <TreasuryIntlProvider messages={{ "ui.proposalAcknowledgements.kyc.label": message }}>
        <TreasuryProposalCreationForm {...validProposalProps} onSubmit={vi.fn()} />
      </TreasuryIntlProvider>
    );
    const { rerender } = render(view("First KYC notice"));
    for (const checkbox of screen.getAllByRole("checkbox")) fireEvent.click(checkbox);
    expect(screen.getByRole("button", { name: "Create proposal" })).toHaveProperty("disabled", false);
    rerender(view("Updated KYC notice"));
    expect(screen.getByRole("checkbox", { name: "Updated KYC notice" })).toHaveProperty("checked", false);
    expect(screen.getByRole("button", { name: "Create proposal" })).toHaveProperty("disabled", true);
  });

  it("formats the estimated KYC date using the configured locale and timezone", () => {
    const deadline = "2026-11-25T13:45:00.000Z";
    render(
      <TreasuryIntlProvider locale="de-DE" messages={{
        "ui.treasuryBudget.kycDeadline": "Geschätzte Frist: {date}.",
      }}>
        <TreasuryProposalCreationForm {...validProposalProps} kycDeadline={deadline} />
      </TreasuryIntlProvider>,
    );
    const date = new Intl.DateTimeFormat("de-DE", {
      timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit", timeZoneName: "short",
    }).format(new Date(deadline));
    expect(screen.getByText(`Geschätzte Frist: ${date}.`)).toBeTruthy();
  });

  const budget: TreasuryBudget = {
    liveBalance: "100000000000",
    approvedUnpaid: "20000000000",
    roundRequested: "36000000000",
    roundPendingPayout: "40000000000",
    roundProposalCount: 2,
  };

  it("updates the budget estimate while typing and keeps an over-budget request eligible", () => {
    const onSubmit = vi.fn();
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        initialAmount="20"
        budget={budget}
        onSubmit={onSubmit}
      />,
    );
    expect(
      screen.getByText("Request: 20 MINA / estimated available: 40 MINA"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Treasury: 100 MINA · Approved unpaid: 20 MINA · Other round requests, including bonds: 40 MINA",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(defaultTreasuryBudgetUiConfig.text.overBudget),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "45" },
    });
    expect(
      screen.getByText("Request: 45 MINA / estimated available: 40 MINA"),
    ).toBeTruthy();
    expect(
      screen.getByText(defaultTreasuryBudgetUiConfig.text.overBudget),
    ).toBeTruthy();
    expect(screen.getByLabelText("Amount").getAttribute("aria-invalid")).toBe(
      "false",
    );
    acceptAcknowledgements();
    const submit = screen.getByRole("button", { name: "Create proposal" });
    expect(submit.hasAttribute("disabled")).toBe(false);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: "45" }),
    );
  });

  it("keeps minimum validation when budget data is unavailable", () => {
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        initialAmount="9"
      />,
    );
    expect(screen.getByText("Budget estimate unavailable.")).toBeTruthy();
    expect(
      screen.getByText("Minimum request: 10 MINA. Bond: 10% (1 MINA minimum)."),
    ).toBeTruthy();
    acceptAcknowledgements();
    expect(
      screen
        .getByRole("button", { name: "Create proposal" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("hides creation budget advice in draft-only periods", () => {
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        currentPeriod="voting"
        budget={budget}
        initialAmount="45"
      />,
    );
    expect(screen.queryByText(/Request: .*estimated available/)).toBeNull();
    expect(
      screen.queryByText(defaultTreasuryBudgetUiConfig.text.overBudget),
    ).toBeNull();
    expect(
      screen.queryByText(defaultTreasuryBudgetUiConfig.text.bondRisk),
    ).toBeNull();
  });

  it("shows configured support links and the estimated KYC deadline beside acceptance", () => {
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        kycDeadline="2026-12-15T18:00:00.000Z"
        budgetConfig={{
          ...defaultTreasuryBudgetUiConfig,
          forumUrl: "https://example.com/forum",
          discordUrl: "https://example.com/discord",
        }}
      />,
    );
    const note = screen.getByText(
      "Complete KYC by the end of Voting. Estimated deadline: Dec 15, 2026, 06:00 PM UTC.",
    );
    const kyc = screen.getByRole("checkbox", {
      name: acknowledgementLabels.kyc,
    });
    expect(kyc.getAttribute("aria-describedby")).toContain(note.id);
    expect(
      screen.getByRole("link", { name: "Forum" }).getAttribute("href"),
    ).toBe("https://example.com/forum");
    expect(
      screen.getByRole("link", { name: "Discord" }).getAttribute("href"),
    ).toBe("https://example.com/discord");
    expect(
      screen.getByText(defaultTreasuryBudgetUiConfig.text.bondRisk),
    ).toBeTruthy();
  });

  it("uses the configured timezone and can turn off the KYC estimate", () => {
    const { rerender } = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        kycDeadline="2026-12-15T18:00:00.000Z"
        budgetConfig={{
          ...defaultTreasuryBudgetUiConfig,
          displayTimezone: "Asia/Tokyo",
        }}
      />,
    );
    expect(
      screen.getByText(/Estimated deadline: Dec 16, 2026, 03:00 AM GMT\+9/),
    ).toBeTruthy();
    rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        budgetConfig={{
          ...defaultTreasuryBudgetUiConfig,
          kycDeadlineEnabled: false,
        }}
      />,
    );
    expect(screen.queryByText(/Complete KYC by the end of Voting/)).toBeNull();
  });

  it.each(["1", "9.999999999"])(
    "rejects %s MINA below the minimum",
    (amount) => {
      const onSubmit = vi.fn();
      render(
        <TreasuryProposalCreationForm
          lifecycleId={0}
          connectedWalletAddress="wallet"
          initialTitle="Proposal"
          initialContent="Work"
          initialRecipient="recipient"
          initialAmount={amount}
          onSubmit={onSubmit}
        />,
      );
      expect(
        screen.getByText(
          "Requested amount must be at least 10 MINA. The minimum bond is 1 MINA.",
        ),
      ).toBeTruthy();
      expect(screen.getByLabelText("Amount").getAttribute("aria-invalid")).toBe(
        "true",
      );
      acceptAcknowledgements();
      fireEvent.click(screen.getByRole("button", { name: "Create proposal" }));
      expect(onSubmit).not.toHaveBeenCalled();
    },
  );

  it.each([
    "1e2",
    "10.0000000001",
    "16769767339.735956015",
    "18446744073.709551616",
  ])("blocks an unrepresentable amount: %s", (amount) => {
    const onSubmit = vi.fn();
    const { container } = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        initialAmount={amount}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByText("Enter a valid MINA amount.")).toBeTruthy();
    acceptAcknowledgements();
    fireEvent.submit(container.querySelector("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the largest principal whose payout fits UInt64 without rounding", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        initialAmount="16769767339.735956014"
        onSubmit={onSubmit}
      />,
    );
    acceptAcknowledgements();
    fireEvent.submit(container.querySelector("form")!);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: "16,769,767,339.735956014" }),
    );
  });

  it.each([
    ["10", "1 MINA"],
    ["10.000000009", "1 MINA"],
    ["10.00000001", "1.000000001 MINA"],
    ["10.1", "1.01 MINA"],
  ])("submits %s MINA and displays the exact bond", (amount, bond) => {
    const onSubmit = vi.fn();
    render(
      <TreasuryProposalCreationForm
        lifecycleId={0}
        connectedWalletAddress="wallet"
        initialTitle="Proposal"
        initialContent="Work"
        initialRecipient="recipient"
        initialAmount={amount}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByText(bond)).toBeTruthy();
    expect(screen.getByLabelText("Amount").getAttribute("min")).toBe("10");
    acceptAcknowledgements();
    fireEvent.click(screen.getByRole("button", { name: "Create proposal" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount }));
  });

  it("shows lifecycle as read-only context and submits a valid draft", () => {
    const onSubmit = vi.fn();

    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByLabelText("Lifecycle")).toHaveProperty("disabled", true);
    expect(screen.getByDisplayValue("Lifecycle 12")).toBeTruthy();
    expect(screen.queryByLabelText("Proposal contract address")).toBeNull();
    const proposalAddressLabel = screen.getByText("Proposal contract address");
    const proposalAddressRow = proposalAddressLabel.parentElement
      ?.parentElement as HTMLElement;
    const initialProposalAddress =
      within(proposalAddressRow).getByText(/^B62/).textContent;
    expect(initialProposalAddress).toBeTruthy();
    expect(
      within(proposalAddressRow).getByText(
        "Generated automatically during submission. The temporary private key is discarded automatically.",
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(proposalAddressRow).getByRole("button", {
        name: "Regenerate proposal contract address",
      }),
    );
    expect(within(proposalAddressRow).getByText(/^B62/).textContent).not.toBe(
      initialProposalAddress,
    );
    expect((screen.getByLabelText("Amount") as HTMLInputElement).type).toBe(
      "number",
    );
    expect(
      document.querySelectorAll('[data-component="mina-amount-suffix"]'),
    ).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Governance office-hours expansion" },
    });
    expect(screen.getAllByText("Title").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Governance office-hours expansion").length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Markdown heading")).toBeNull();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "96000" },
    });
    fireEvent.change(screen.getByLabelText("Recipient"), {
      target: {
        value: "B62qrecipientAmbassador1111111111111111111111111111111111",
      },
    });
    fireEvent.change(screen.getByLabelText("Content"), {
      target: {
        value: "## Summary\n\nExpand recurring governance office hours.",
      },
    });

    acceptAcknowledgements();
    fireEvent.click(screen.getByRole("button", { name: "Create proposal" }));

    expect(onSubmit).toHaveBeenCalledWith({
      lifecycleId: 12,
      proposerAddress:
        "B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi",
      content:
        "# Governance office-hours expansion\n\n## Summary\n\nExpand recurring governance office hours.",
      amount: "96,000",
      recipient: "B62qrecipientAmbassador1111111111111111111111111111111111",
    });
  });

  it.each([
    { accepted: [] },
    { accepted: ["kyc"] },
    { accepted: ["terms"] },
  ] as const)(
    "blocks creation with $accepted accepted, including direct form submission",
    ({ accepted }) => {
      const onSubmit = vi.fn();
      const { container } = render(
        <TreasuryProposalCreationForm
          {...validProposalProps}
          onSubmit={onSubmit}
        />,
      );
      for (const key of accepted) {
        fireEvent.click(
          screen.getByRole("checkbox", {
            name: acknowledgementLabels[key],
          }),
        );
      }
      const submit = screen.getByRole("button", { name: "Create proposal" });
      expect(submit).toHaveProperty("disabled", true);
      fireEvent.click(submit);
      fireEvent.submit(container.querySelector("form")!);
      expect(onSubmit).not.toHaveBeenCalled();
    },
  );

  it("submits only proposal fields after both acknowledgements and resets acceptance", () => {
    const onSubmit = vi.fn();
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        onSubmit={onSubmit}
      />,
    );
    acceptAcknowledgements();
    const submit = screen.getByRole("button", { name: "Create proposal" });
    expect(submit).toHaveProperty("disabled", false);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      lifecycleId: 12,
      proposerAddress: "wallet",
      content: "# Proposal\n\nWork",
      amount: "10",
      recipient: "recipient",
    });
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    expect(submit).toHaveProperty("disabled", true);
  });

  it("does not submit twice after repeated form submission", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        onSubmit={onSubmit}
      />,
    );
    acceptAcknowledgements();
    const form = container.querySelector("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("disables creation while configuration is unavailable and still saves drafts", () => {
    const onSubmit = vi.fn();
    const onSaveDraft = vi.fn();
    const { container } = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        creationDisabled
        onSubmit={onSubmit}
        onSaveDraft={onSaveDraft}
      />,
    );
    acceptAcknowledgements();
    expect(
      screen.getByRole("button", { name: "Create proposal" }),
    ).toHaveProperty("disabled", true);
    fireEvent.submit(container.querySelector("form")!);
    fireEvent.click(screen.getByRole("button", { name: "Save as draft" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onSaveDraft).toHaveBeenCalledOnce();
  });

  it("opens and closes the KYC dialog without acceptance or submission", async () => {
    const onSubmit = vi.fn();
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        onSubmit={onSubmit}
      />,
    );
    const acknowledgement = defaultProposalAcknowledgements.kyc;
    for (const closeMethod of ["button", "escape"]) {
      fireEvent.click(
        screen.getByRole("button", {
          name: `Read more: ${acknowledgement.title}`,
        }),
      );
      const dialog = screen.getByRole("dialog", {
        name: acknowledgement.title,
      });
      const links = within(dialog).getAllByRole("link");
      expect(links).toHaveLength(8);
      for (const [name, href, count] of [
        [
          "Decentralized Treasury Terms and Conditions",
          "https://info.minadt.com/terms",
          2,
        ],
        [
          "Blockpass",
          "https://verify-with.blockpass.org/?clientId=decentralized_treasury_mina_73e2d",
          1,
        ],
        [
          "Continue to KYC verification",
          "https://verify-with.blockpass.org/?clientId=decentralized_treasury_mina_73e2d",
          1,
        ],
        [
          "Blockpass UK Limited",
          "https://verify-with.blockpass.org/?clientId=decentralized_treasury_mina_73e2d",
          1,
        ],
        ["Privacy Policy", "https://www.minafoundation.com/privacy-policy", 2],
        [
          "https://www.minafoundation.com/privacy-policy",
          "https://www.minafoundation.com/privacy-policy",
          1,
        ],
      ] as const) {
        const matches = within(dialog).getAllByRole("link", { name });
        expect(matches).toHaveLength(count);
        for (const link of matches) {
          expect(link.getAttribute("href")).toBe(href);
          expect(link.getAttribute("target")).toBe("_blank");
          expect(link.getAttribute("rel")).toBe("noopener noreferrer");
          expect(link.parentElement?.tagName).toBe("P");
        }
      }
      if (closeMethod === "button") {
        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      } else {
        fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
      }
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
        0,
      );
      expect(onSubmit).not.toHaveBeenCalled();
    }
  });

  it("links terms and privacy words without opening a dialog, acceptance, or submission", () => {
    const onSubmit = vi.fn();
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        onSubmit={onSubmit}
      />,
    );
    for (const [name, href] of [
      ["Terms and Conditions", "https://info.minadt.com/terms"],
      ["privacy terms", "https://www.minafoundation.com/privacy-policy"],
    ]) {
      const link = screen.getByRole("link", { name });
      expect(link.closest("label")?.textContent).toBe(
        acknowledgementLabels.terms,
      );
      expect(link.getAttribute("href")).toBe(href);
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      fireEvent.click(link);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
        0,
      );
      expect(onSubmit).not.toHaveBeenCalled();
    }
    expect(
      screen.queryByRole("button", { name: /Read more: Terms/ }),
    ).toBeNull();
    expect(screen.getAllByRole("button", { name: /Read more:/ })).toHaveLength(
      1,
    );
  });

  it("uses configured checkbox copy, KYC dialog copy, and links", () => {
    const config: ProposalAcknowledgementsConfig = {
      title: "Custom acknowledgements",
      description: "Custom description",
      readMoreLabel: "Details",
      closeLabel: "Dismiss",
      kyc: {
        label: "Custom KYC acceptance",
        title: "Custom KYC",
        sections: [
          {
            paragraphs: [
              [
                "Custom verification details: ",
                { label: "Verify", href: "https://example.com/verify" },
                ".",
              ],
            ],
          },
        ],
      },
      terms: {
        text: [
          "I accept the ",
          { label: "Custom terms", href: "https://example.com/terms" },
          " and ",
          { label: "custom privacy", href: "https://example.com/privacy" },
          ".",
        ],
      },
    };
    render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        acknowledgementsConfig={config}
      />,
    );
    expect(screen.getByText(config.description)).toBeTruthy();
    expect(screen.getByRole("group", { name: config.title })).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: config.kyc.label }),
    ).toBeTruthy();
    expect(
      screen.getByRole("checkbox", {
        name: "I accept the Custom terms and custom privacy.",
      }),
    ).toBeTruthy();
    const termsLink = screen.getByRole("link", {
      name: "Custom terms",
    });
    expect(termsLink.getAttribute("href")).toBe("https://example.com/terms");
    expect(
      screen.getByRole("link", { name: "custom privacy" }).getAttribute("href"),
    ).toBe("https://example.com/privacy");
    fireEvent.click(
      screen.getByRole("button", { name: `Details: ${config.kyc.title}` }),
    );
    const dialog = screen.getByRole("dialog", { name: config.kyc.title });
    const link = within(dialog).getByRole("link", { name: "Verify" });
    expect(link.closest("p")?.textContent).toBe(
      "Custom verification details: Verify.",
    );
    expect(link.getAttribute("href")).toBe("https://example.com/verify");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    fireEvent.click(within(dialog).getByRole("button", { name: "Dismiss" }));
  });

  it("resets acceptance when the wallet, lifecycle, or form instance changes", () => {
    const { rerender } = render(
      <TreasuryProposalCreationForm {...validProposalProps} />,
    );
    acceptAcknowledgements();
    rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        connectedWalletAddress="another-wallet"
      />,
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    acceptAcknowledgements();
    rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        connectedWalletAddress="another-wallet"
        lifecycleId={13}
      />,
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    acceptAcknowledgements();
    rerender(
      <TreasuryProposalCreationForm key="new-draft" {...validProposalProps} />,
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
  });

  it("resets acceptance after a period transition and legal or endpoint changes", () => {
    const view = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        currentPeriod="proposal"
      />,
    );
    acceptAcknowledgements();
    view.rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        currentPeriod="voting"
      />,
    );
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    view.rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        currentPeriod="proposal"
      />,
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    acceptAcknowledgements();
    const config = {
      ...defaultProposalAcknowledgements,
      description: "Updated legal notice",
    };
    view.rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        currentPeriod="proposal"
        acknowledgementsConfig={config}
      />,
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    acceptAcknowledgements();
    view.rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        currentPeriod="proposal"
        acknowledgementsConfig={config}
        acknowledgementsContext="new-network"
      />,
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
  });

  it("restores changed draft fields and clears earlier acceptance", () => {
    const onSubmit = vi.fn();
    const view = render(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        onSubmit={onSubmit}
      />,
    );
    acceptAcknowledgements();
    view.rerender(
      <TreasuryProposalCreationForm
        {...validProposalProps}
        initialTitle=""
        initialContent={"# Restored proposal\n\nRestored work"}
        initialAmount="1,234.000000001"
        initialRecipient="restored-recipient"
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByLabelText("Title")).toHaveProperty(
      "value",
      "Restored proposal",
    );
    expect(screen.getByLabelText("Content")).toHaveProperty(
      "value",
      "Restored work",
    );
    expect(screen.getByLabelText("Amount")).toHaveProperty(
      "value",
      "1234.000000001",
    );
    expect(screen.getByLabelText("Recipient")).toHaveProperty(
      "value",
      "restored-recipient",
    );
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    fireEvent.submit(view.container.querySelector("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
    acceptAcknowledgements();
    fireEvent.submit(view.container.querySelector("form")!);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "# Restored proposal\n\nRestored work",
        amount: "1,234.000000001",
        recipient: "restored-recipient",
      }),
    );
  });

  it("routes wallet connection through the primary action when no wallet is connected", () => {
    const onConnectWalletClick = vi.fn();

    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress={null}
        onConnectWalletClick={onConnectWalletClick}
      />,
    );

    const connectButton = screen.getByRole("button", {
      name: "Connect proposer wallet",
    });
    expect(connectButton.hasAttribute("disabled")).toBe(false);

    fireEvent.click(connectButton);
    expect(onConnectWalletClick).toHaveBeenCalledOnce();
  });

  it("shows voting requirement estimates when enough context is available", () => {
    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        treasuryBalance="24000000"
        eligibleVotingWeight="360000"
        initialAmount="96000"
      />,
    );

    expect(screen.getByText("Voting requirement estimate")).toBeTruthy();
    expect(
      screen.getByText("22.23% of eligible voting weight (80,029.74 MINA)"),
    ).toBeTruthy();
    expect(screen.getByText("51.73% yay over nay")).toBeTruthy();
  });

  it("shows voting requirement estimates from formatted web context values", () => {
    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        treasuryBalance="12,400,000 MINA"
        eligibleVotingWeight="264,800 MINA"
        initialAmount="96,000"
      />,
    );

    expect(
      screen.getByText("24.05% of eligible voting weight (63,683.06 MINA)"),
    ).toBeTruthy();
    expect(screen.getByText("52.38% yay over nay")).toBeTruthy();
  });

  it("re-hydrates the amount field when draft-backed initial values arrive after mount", () => {
    const { rerender } = render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
      />,
    );

    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe(
      "",
    );

    rerender(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        initialAmount="96,000"
      />,
    );

    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe(
      "96000",
    );
  });

  it("starts the content editor with a generic proposal template", () => {
    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
      />,
    );

    const contentInput = screen.getByLabelText(
      "Content",
    ) as HTMLTextAreaElement;
    expect(contentInput.value).toContain("## Summary");
    expect(contentInput.value).toContain("## Scope of work");
    expect(contentInput.value).not.toContain("# Proposal title");
  });

  it("renders markdown headings in preview mode", () => {
    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        initialContent={"# Preview title\n\n## Summary\n\nPreview body"}
      />,
    );

    const previewTab = screen.getByRole("tab", { name: "Preview" });
    fireEvent.mouseDown(previewTab);
    fireEvent.click(previewTab);

    return waitFor(() => {
      expect(previewTab.getAttribute("data-state")).toBe("active");
      expect(screen.getByRole("heading", { name: "Summary" })).toBeTruthy();
      expect(
        screen.queryByRole("heading", { name: "Preview title" }),
      ).toBeNull();
    });
  });

  it("suppresses images in the Markdown preview and preserves the draft", async () => {
    const content = [
      "![Inline description](https://tracker.example/inline.png)",
      "![Reference description][image]",
      "![](https://tracker.example/pixel.png)",
      '<img src="https://tracker.example/raw.png">',
      "[image]: https://tracker.example/reference.png",
    ].join("\n\n");
    const { container } = render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="wallet"
        initialContent={content}
      />,
    );
    expect(
      (screen.getByLabelText("Content") as HTMLTextAreaElement).value,
    ).toBe(content);
    const previewTab = screen.getByRole("tab", { name: "Preview" });
    fireEvent.mouseDown(previewTab);
    fireEvent.click(previewTab);

    await waitFor(() => {
      expect(screen.getByText("Inline description")).toBeTruthy();
      expect(screen.getByText("Reference description")).toBeTruthy();
    });
    expect(container.querySelector("img")).toBeNull();
  });

  it("renders a cancel action when provided", () => {
    const onCancel = vi.fn();
    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Create proposal" }),
    ).toBeTruthy();
  });

  it("shows a secondary save draft action during the proposal period", () => {
    const onSubmit = vi.fn();
    const onSaveDraft = vi.fn();

    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="proposal"
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        onSubmit={onSubmit}
        onSaveDraft={onSaveDraft}
      />,
    );

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Governance office-hours expansion" },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "96000" },
    });
    fireEvent.change(screen.getByLabelText("Recipient"), {
      target: {
        value: "B62qrecipientAmbassador1111111111111111111111111111111111",
      },
    });
    fireEvent.change(screen.getByLabelText("Content"), {
      target: {
        value: "## Summary\n\nExpand recurring governance office hours.",
      },
    });

    const draftButtons = screen.getAllByRole("button", {
      name: "Save as draft",
    });
    expect(draftButtons).toHaveLength(1);
    expect(screen.getAllByRole("checkbox", { checked: false })).toHaveLength(2);

    fireEvent.click(draftButtons[0] as HTMLButtonElement);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onSaveDraft).toHaveBeenCalledWith({
      lifecycleId: 12,
      proposerAddress:
        "B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi",
      content:
        "# Governance office-hours expansion\n\n## Summary\n\nExpand recurring governance office hours.",
      amount: "96,000",
      recipient: "B62qrecipientAmbassador1111111111111111111111111111111111",
    });
  });

  it("saves a draft instead of creating a proposal outside the proposal period", () => {
    const onSubmit = vi.fn();
    const onSaveDraft = vi.fn();

    render(
      <TreasuryProposalCreationForm
        lifecycleId={12}
        currentPeriod="cooldown"
        connectedWalletAddress="B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi"
        onSubmit={onSubmit}
        onSaveDraft={onSaveDraft}
      />,
    );

    expect(screen.getByText("Proposal submissions are not open")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(
      screen.getByText(
        "The current lifecycle (Lifecycle 12) is currently in the cooldown period. You can save this proposal as a draft and submit it once the proposal period begins.",
      ),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Governance office-hours expansion" },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "96000" },
    });
    fireEvent.change(screen.getByLabelText("Recipient"), {
      target: {
        value: "B62qrecipientAmbassador1111111111111111111111111111111111",
      },
    });
    fireEvent.change(screen.getByLabelText("Content"), {
      target: {
        value: "## Summary\n\nExpand recurring governance office hours.",
      },
    });

    expect(screen.getByRole("button", { name: "Save as draft" })).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "Save as draft" }),
    ).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Save as draft" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onSaveDraft).toHaveBeenCalledWith({
      lifecycleId: 12,
      proposerAddress:
        "B62qkEdNmGbUVaUnVtwMeMo9G1QBgfp9c3K7j4FbmXn21zG8ssvaPvi",
      content:
        "# Governance office-hours expansion\n\n## Summary\n\nExpand recurring governance office hours.",
      amount: "96,000",
      recipient: "B62qrecipientAmbassador1111111111111111111111111111111111",
    });
  });
});
