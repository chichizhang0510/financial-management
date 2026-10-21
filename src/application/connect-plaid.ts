import { ConfigError, NotFoundError } from "./errors";
import type { FinanceStore, PlaidPort } from "./ports";

export function connectPlaid(deps: {
  plaid: PlaidPort;
  store: FinanceStore;
  encrypt: (plaintext: string) => string;
  decrypt: (payload: string) => string;
}) {
  return {
    status() {
      return {
        configured: deps.plaid.isConfigured(),
        plaid_env: deps.plaid.environment(),
      };
    },

    async createLinkToken() {
      if (!deps.plaid.isConfigured()) {
        throw new ConfigError(
          "plaid_not_configured",
          "Set PLAID_CLIENT_ID and PLAID_SECRET in .env, then restart the server.",
        );
      }
      return { link_token: await deps.plaid.createLinkToken() };
    },

    async exchange(publicToken: string) {
      if (!publicToken) {
        throw new ConfigError("invalid_public_token", "public_token is required.");
      }
      const { accessToken, plaidItemId } = await deps.plaid.exchangePublicToken(publicToken);
      const info = await deps.plaid.getItem(accessToken);
      const item = await deps.store.upsertItem({
        plaidItemId: info.plaidItemId || plaidItemId,
        accessTokenEncrypted: deps.encrypt(accessToken),
        institutionId: info.institutionId,
        institutionName: info.institutionName,
      });
      const now = new Date();
      for (const account of info.accounts) {
        await deps.store.upsertAccount({
          plaidItemId: item.id,
          plaidAccountId: account.plaidAccountId,
          name: account.name,
          officialName: account.officialName,
          mask: account.mask,
          type: account.type,
          subtype: account.subtype,
          balanceCents: account.balanceCents,
          lastSyncedAt: now,
        });
      }
      return {
        item_id: item.id,
        institution_name: item.institutionName,
        accounts: info.accounts.length,
      };
    },

    async disconnect(itemId: string) {
      const item = await deps.store.getItemById(itemId);
      if (!item) throw new NotFoundError("Plaid item not found.");
      try {
        await deps.plaid.removeItem(deps.decrypt(item.accessTokenEncrypted));
      } catch {
        // Local copy is still deleted; bank connection may remain at Plaid until revoked there.
      }
      await deps.store.deleteItem(itemId);
      return { ok: true };
    },
  };
}
