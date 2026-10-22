import { autoClassifyUnconfirmed } from "./classify-incoming";
import { connectPlaid } from "./connect-plaid";
import { getDashboard } from "./get-dashboard";
import { getMonthAnalysis } from "./get-month-analysis";
import { getOverview } from "./get-overview";
import { importCsv } from "./import-csv";
import { listAccounts } from "./list-accounts";
import { listTransactions } from "./list-transactions";
import { requestClassificationSuggestions } from "./request-classification-suggestions";
import type { FinanceStore, PlaidPort } from "./ports";
import { setTransactionCategory } from "./set-transaction-category";
import { syncTransactions } from "./sync-transactions";

export type AppDeps = {
  store: FinanceStore;
  plaid: PlaidPort;
  encrypt: (plaintext: string) => string;
  decrypt: (payload: string) => string;
};

export function createApp(deps: AppDeps) {
  const plaidUse = connectPlaid(deps);

  return {
    getDashboard: getDashboard(deps.store),
    getOverview: getOverview(deps.store),
    getMonthAnalysis: getMonthAnalysis(deps.store),
    listAccounts: listAccounts(deps),
    listTransactions: listTransactions(deps.store),
    requestClassificationSuggestions: requestClassificationSuggestions(deps.store),
    setTransactionCategory: setTransactionCategory(deps.store),
    autoClassifyUnconfirmed: autoClassifyUnconfirmed(deps.store),
    createLinkToken: () => plaidUse.createLinkToken(),
    exchangePublicToken: (publicToken: string) => plaidUse.exchange(publicToken),
    disconnectItem: (itemId: string) => plaidUse.disconnect(itemId),
    plaidStatus: () => plaidUse.status(),
    syncTransactions: syncTransactions(deps),
    importCsv: importCsv(deps.store),
  };
}
