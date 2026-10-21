import type { FinanceStore, PlaidPort } from "./ports";

export function listAccounts(deps: { store: FinanceStore; plaid: PlaidPort }) {
  return async function run() {
    const [items, accounts] = await Promise.all([deps.store.listItems(), deps.store.listAccounts()]);
    return {
      configured: deps.plaid.isConfigured(),
      plaid_env: deps.plaid.environment(),
      items: items.map((item) => ({
        id: item.id,
        institution_name: item.institutionName,
        status: item.status,
        last_synced_at: item.lastSyncedAt ? item.lastSyncedAt.toISOString() : null,
      })),
      accounts: accounts.map((account) => ({
        id: account.id,
        item_id: account.plaidItemId,
        name: account.name,
        official_name: account.officialName,
        institution_name: account.institutionName,
        mask: account.mask,
        type: account.type,
        subtype: account.subtype,
        source: account.source,
        balance_cents: account.balanceCents,
        include_in_cash: account.includeInCash,
        excluded: account.excluded,
        last_synced_at: account.lastSyncedAt ? account.lastSyncedAt.toISOString() : null,
      })),
    };
  };
}
