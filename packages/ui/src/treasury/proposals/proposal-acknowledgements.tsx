import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useTreasuryIntl } from "../../i18n";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/ui/dialog";
import {
  defaultProposalAcknowledgements,
  type ProposalAcknowledgementsConfig,
  type ProposalAcknowledgementText,
} from "./proposal-acknowledgements-config";
import { defaultProposalAcknowledgementMessages } from "./proposal-acknowledgements-messages";

export type ProposalAcknowledgementsValue = { kyc: boolean; terms: boolean };

export function ProposalAcknowledgements({
  value,
  onChange,
  config = defaultProposalAcknowledgements,
  kycNote,
}: {
  value: ProposalAcknowledgementsValue;
  onChange: (value: ProposalAcknowledgementsValue) => void;
  config?: ProposalAcknowledgementsConfig;
  kycNote?: string;
}) {
  const id = useId();
  const intl = useTreasuryIntl();
  const usesDefaultConfig = config === defaultProposalAcknowledgements;
  const messageId = (key: string) =>
    usesDefaultConfig ? `ui.proposalAcknowledgements.${key}` : undefined;
  const label = (key: string, fallback: string) => {
    const id = messageId(key);
    return id
      ? intl.formatMessage({
          id,
          defaultMessage: defaultProposalAcknowledgementMessages[id],
        })
      : fallback;
  };
  const title = label("title", config.title);
  const kycTitle = label("kyc.title", config.kyc.title);
  const readMore = label("readMore", config.readMoreLabel);

  return (
    <fieldset className="space-y-4 border-t border-border/70 pt-4">
      <legend className="sr-only">{title}</legend>
      <div className="space-y-1">
        <p className="text-sm font-semibold" aria-hidden="true">
          {title}
        </p>
        <p id={`${id}-description`} className="text-sm text-foreground/70">
          {label("description", config.description)}
        </p>
      </div>
      {(["kyc", "terms"] as const).map((key) => {
        return (
          <div key={key} className="flex items-start gap-3">
            <span className="relative mt-1 h-4 w-4 shrink-0">
              <input
                id={`${id}-${key}`}
                type="checkbox"
                required
                checked={value[key]}
                onChange={(event) =>
                  onChange({ ...value, [key]: event.target.checked })
                }
                aria-describedby={`${id}-description${key === "kyc" && kycNote ? ` ${id}-kyc-note` : ""}`}
                className="peer block h-4 w-4 cursor-pointer appearance-none rounded-[3px] border border-muted-foreground bg-background checked:border-2 checked:border-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground forced-colors:appearance-auto"
              />
              <Check
                aria-hidden="true"
                strokeWidth={3}
                className="pointer-events-none absolute inset-0.5 h-3 w-3 text-primary opacity-0 peer-checked:opacity-100 forced-colors:hidden"
              />
            </span>
            <div className="min-w-0 text-sm leading-6">
              <label htmlFor={`${id}-${key}`} className="cursor-pointer">
                {key === "kyc" ? (
                  label("kyc.label", config.kyc.label)
                ) : (
                  <AcknowledgementText
                    text={config.terms.text}
                    messageId={messageId("terms")}
                  />
                )}
              </label>{" "}
              {key === "kyc" ? (
                <Dialog>
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      aria-label={`${readMore}: ${kycTitle}`}
                      className="rounded-sm font-medium underline underline-offset-4 hover:text-foreground/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
                    >
                      {readMore}
                    </button>
                  </DialogTrigger>
                  <DialogContent
                    aria-describedby={undefined}
                    className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0"
                  >
                    <DialogHeader className="shrink-0 border-b px-5 py-5 sm:px-6">
                      <DialogTitle className="leading-6">
                        {kycTitle}
                      </DialogTitle>
                    </DialogHeader>
                    <div className="min-h-0 space-y-6 overflow-y-auto break-words px-5 py-5 text-sm leading-6 sm:px-6">
                      {config.kyc.sections.map((section, index) => (
                        <section key={index} className="space-y-3">
                          {section.title ? (
                            <h3 className="font-semibold">
                              {label(
                                `kyc.sections.${index}.title`,
                                section.title,
                              )}
                            </h3>
                          ) : null}
                          {section.paragraphs.map((text, paragraphIndex) => (
                            <p key={paragraphIndex}>
                              <AcknowledgementText
                                text={text}
                                messageId={messageId(
                                  `kyc.sections.${index}.paragraphs.${paragraphIndex}`,
                                )}
                              />
                            </p>
                          ))}
                        </section>
                      ))}
                    </div>
                    <DialogFooter className="mt-0 shrink-0 border-t px-5 py-4 sm:px-6">
                      <DialogClose asChild>
                        <Button
                          type="button"
                          variant="outline"
                          className="focus-visible:ring-foreground"
                        >
                          {label("close", config.closeLabel)}
                        </Button>
                      </DialogClose>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              ) : null}
              {key === "kyc" && kycNote ? (
                <p id={`${id}-kyc-note`} className="mt-1 text-foreground/70">
                  {kycNote}
                </p>
              ) : null}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

function AcknowledgementText({
  text,
  messageId,
}: {
  text: ProposalAcknowledgementText;
  messageId?: string;
}) {
  const intl = useTreasuryIntl();
  if (messageId) {
    return intl.formatMessage(
      {
        id: messageId,
        defaultMessage: defaultProposalAcknowledgementMessages[messageId],
      },
      Object.fromEntries(
        text.flatMap((part, index) =>
          typeof part === "string"
            ? []
            : [
                [
                  `link${index}`,
                  (chunks: ReactNode[]) => (
                    <AcknowledgementLink href={part.href}>
                      {part.label === part.href ? part.label : chunks}
                    </AcknowledgementLink>
                  ),
                ],
              ],
        ),
      ),
    );
  }
  return text.map((part, index) =>
    typeof part === "string" ? (
      part
    ) : (
      <AcknowledgementLink key={index} href={part.href}>
        {part.label}
      </AcknowledgementLink>
    ),
  );
}

function AcknowledgementLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-sm font-medium underline underline-offset-4 hover:text-foreground/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
    >
      {children}
    </a>
  );
}
