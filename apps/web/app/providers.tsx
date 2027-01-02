"use client";

import type { ReactNode } from "react";
import { TreasuryIntlProvider } from "@repo/ui/i18n";
import { useEndpointSettings } from "../features/endpoint-settings/hooks/use-endpoint-settings";
import { useMinaBlockPoller } from "../features/mina-blocks/hooks/use-mina-block-poller";
import { WalletSessionProvider } from "../features/wallet/containers/wallet-session-provider";
import { getTreasuryBudgetUiConfig } from "../features/treasury-budget/lib/treasury-budget-ui-config";

function TreasuryAppBootstrap(): null {
  useEndpointSettings();
  useMinaBlockPoller();
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const config = getTreasuryBudgetUiConfig();
  return (
    <TreasuryIntlProvider locale={config.locale} messages={config.messages}>
      <TreasuryAppBootstrap />
      <WalletSessionProvider>{children}</WalletSessionProvider>
    </TreasuryIntlProvider>
  );
}
