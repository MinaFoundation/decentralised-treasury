import {
  defaultProposalAcknowledgements,
  type ProposalAcknowledgementText,
} from "./proposal-acknowledgements-config";

function paragraphMessage(text: ProposalAcknowledgementText): string {
  return text
    .map((part, index) =>
      typeof part === "string"
        ? part
        : `<link${index}>${part.label}</link${index}>`,
    )
    .join("");
}

const prefix = "ui.proposalAcknowledgements";
const config = defaultProposalAcknowledgements;

// Keep the English legal source in one place. Translate each complete paragraph.
export const defaultProposalAcknowledgementMessages: Record<string, string> = {
  [`${prefix}.title`]: config.title,
  [`${prefix}.description`]: config.description,
  [`${prefix}.readMore`]: config.readMoreLabel,
  [`${prefix}.close`]: config.closeLabel,
  [`${prefix}.kyc.label`]: config.kyc.label,
  [`${prefix}.kyc.title`]: config.kyc.title,
  [`${prefix}.terms`]: paragraphMessage(config.terms.text),
  ...Object.fromEntries(
    config.kyc.sections.flatMap((section, sectionIndex) => [
      ...(section.title
        ? [[`${prefix}.kyc.sections.${sectionIndex}.title`, section.title]]
        : []),
      ...section.paragraphs.map((text, paragraphIndex) => [
        `${prefix}.kyc.sections.${sectionIndex}.paragraphs.${paragraphIndex}`,
        paragraphMessage(text),
      ]),
    ]),
  ),
};
