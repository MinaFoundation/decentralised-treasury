import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TreasuryIntlProvider } from "../../i18n";
import { ProposalAcknowledgements } from "./proposal-acknowledgements";
import { defaultProposalAcknowledgements } from "./proposal-acknowledgements-config";
import { defaultProposalAcknowledgementMessages } from "./proposal-acknowledgements-messages";

afterEach(cleanup);

const translations = {
  "ui.proposalAcknowledgements.title": "Accords requis",
  "ui.proposalAcknowledgements.description": "Acceptez les deux accords.",
  "ui.proposalAcknowledgements.readMore": "En savoir plus",
  "ui.proposalAcknowledgements.close": "Fermer",
  "ui.proposalAcknowledgements.kyc.label":
    "Je reconnais la vérification et la confidentialité.",
  "ui.proposalAcknowledgements.kyc.title": "Vérification requise",
  "ui.proposalAcknowledgements.terms":
    "J'accepte la <link3>confidentialité</link3> et les <link1>conditions</link1> du Trésor.",
  "ui.proposalAcknowledgements.kyc.sections.0.paragraphs.0":
    "Utilisez <link3>Blockpass traduit</link3> pour vérifier votre identité. Avant tout versement du Trésor, cette vérification est obligatoire selon la section 6 des <link1>conditions du Trésor</link1>.",
  "ui.proposalAcknowledgements.kyc.sections.0.paragraphs.1":
    "<link0>Commencer la vérification</link0>",
  "ui.proposalAcknowledgements.kyc.sections.1.title": "Avis de confidentialité",
  "ui.proposalAcknowledgements.kyc.sections.1.paragraphs.0":
    "Consultez <link9>adresse traduite</link9>. La <link7>politique complète</link7> décrit le traitement. Mina Foundation est responsable du contrôle effectué par <link1>Blockpass UK Limited traduit</link1>, selon les <link3>conditions traduites</link3> et la <link5>politique traduite</link5>.",
};

function acknowledgements(config = defaultProposalAcknowledgements) {
  return (
    <ProposalAcknowledgements
      value={{ kyc: false, terms: false }}
      onChange={vi.fn()}
      config={config}
    />
  );
}

describe("proposal acknowledgement localization", () => {
  it("preserves the complete English legal paragraphs and terms by default", () => {
    render(acknowledgements());
    expect(
      screen.getByRole("group", { name: "Required acknowledgements" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("checkbox", {
        name: "I have read and accepted the Terms and Conditions governing the MINA Decentralized Treasury, and I acknowledge and agree to the privacy terms describing how my personal data will be collected and processed.",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Read more: KYC Required" }),
    );
    const dialog = screen.getByRole("dialog", { name: "KYC Required" });
    const paragraphs = [...dialog.querySelectorAll("p")].map(
      (paragraph) => paragraph.textContent,
    );
    expect(paragraphs).toEqual([
      'Please be reminded that before any funds can be disbursed by the Decentralized Treasury under a passing proposal, you are required to complete identity verification ("KYC"), as set out in Section 6 of the Decentralized Treasury Terms and Conditions. Please follow the link below to submit your details and complete verification via Blockpass, our designated identity verification provider.',
      "Continue to KYC verification",
      "Mina Foundation (Rue du Commerce 4, 1204 Geneva, Switzerland) is the data controller for the KYC verification carried out via Blockpass UK Limited in connection with your participation in Mina Protocol's Decentralized Treasury. We collect and process your information to verify your eligibility to receive a disbursement and to meet our legal and compliance obligations, as described in the Decentralized Treasury Terms and Conditions and our Privacy Policy. Non-approved or incomplete verification results will be further shared with our service providers for the purposes described above. By submitting your information, you acknowledge and agree to this collection, processing and sharing of your personal data. To learn more please see our Privacy Policy at https://www.minafoundation.com/privacy-policy.",
    ]);
    expect(within(dialog).getAllByRole("link")).toHaveLength(8);
  });

  it("translates full paragraphs and reorders inline links without changing destinations", () => {
    render(
      <TreasuryIntlProvider
        locale="fr"
        messages={{
          ...defaultProposalAcknowledgementMessages,
          ...translations,
        }}
      >
        {acknowledgements()}
      </TreasuryIntlProvider>,
    );
    expect(screen.getByRole("group", { name: "Accords requis" })).toBeTruthy();
    expect(screen.getByText("Acceptez les deux accords.")).toBeTruthy();
    expect(
      screen.getByRole("checkbox", {
        name: translations["ui.proposalAcknowledgements.kyc.label"],
      }),
    ).toBeTruthy();
    const terms = screen.getByRole("checkbox", {
      name: "J'accepte la confidentialité et les conditions du Trésor.",
    });
    expect(terms).toHaveProperty("checked", false);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["confidentialité", "conditions"],
    );
    expect(screen.getByRole("link", { name: "conditions" })).toHaveAttribute(
      "href",
      "https://info.minadt.com/terms",
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "En savoir plus: Vérification requise",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Vérification requise" });
    expect(
      within(dialog).getByRole("heading", { name: "Avis de confidentialité" }),
    ).toBeTruthy();
    expect(dialog.querySelector("p")?.textContent).toBe(
      "Utilisez Blockpass traduit pour vérifier votre identité. Avant tout versement du Trésor, cette vérification est obligatoire selon la section 6 des conditions du Trésor.",
    );
    expect(within(dialog).queryByText(/Please be reminded/)).toBeNull();
    const links = within(dialog).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Blockpass traduit",
      "conditions du Trésor",
      "Commencer la vérification",
      "https://www.minafoundation.com/privacy-policy",
      "politique complète",
      "Blockpass UK Limited traduit",
      "conditions traduites",
      "politique traduite",
    ]);
    expect(links[0]).toHaveAttribute(
      "href",
      "https://verify-with.blockpass.org/?clientId=decentralized_treasury_mina_73e2d",
    );
    expect(links[3]).toHaveAttribute(
      "href",
      "https://www.minafoundation.com/privacy-policy",
    );
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps an explicit whole-object override ahead of translations", () => {
    const config = {
      ...defaultProposalAcknowledgements,
      title: "Runtime acknowledgements",
      kyc: {
        ...defaultProposalAcknowledgements.kyc,
        label: "Runtime KYC acceptance",
        sections: [
          {
            title: "Runtime Privacy",
            paragraphs: [
              [
                "Runtime paragraph: ",
                {
                  label: "Runtime provider",
                  href: "https://runtime.example/verify",
                },
                ".",
              ],
            ],
          },
        ],
      },
    };
    render(
      <TreasuryIntlProvider locale="fr" messages={translations}>
        {acknowledgements(config)}
      </TreasuryIntlProvider>,
    );
    expect(screen.getByRole("group", { name: config.title })).toBeTruthy();
    expect(
      screen.getByText(defaultProposalAcknowledgements.description),
    ).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: config.kyc.label }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Terms and Conditions" }),
    ).toHaveAttribute("href", "https://info.minadt.com/terms");
    fireEvent.click(
      screen.getByRole("button", { name: "Read more: KYC Required" }),
    );
    const dialog = screen.getByRole("dialog", { name: "KYC Required" });
    expect(
      within(dialog).getByRole("heading", { name: "Runtime Privacy" }),
    ).toBeTruthy();
    expect(dialog.querySelector("p")?.textContent).toBe(
      "Runtime paragraph: Runtime provider.",
    );
    expect(
      within(dialog).getByRole("link", { name: "Runtime provider" }),
    ).toHaveAttribute("href", "https://runtime.example/verify");
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeTruthy();
    expect(screen.queryByText("Accords requis")).toBeNull();
  });
});
