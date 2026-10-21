import {
  Configuration,
  CountryCode,
  PlaidApi,
  PlaidEnvironments,
  Products,
  type Transaction as PlaidSdkTransaction,
} from "plaid";
import { ConfigError } from "@/application/errors";
import { dollarsToCents } from "@/domain/money";
import type {
  PlaidAccountSnapshot,
  PlaidItemSnapshot,
  PlaidPort,
  PlaidSyncPage,
  PlaidTransactionSnapshot,
} from "@/application/ports";

function plaidEnvName(): "sandbox" | "development" | "production" {
  const raw = (process.env.PLAID_ENV ?? "sandbox").toLowerCase();
  if (raw === "production" || raw === "development" || raw === "sandbox") return raw;
  return "sandbox";
}

function throwPlaid(err: unknown): never {
  const data = (err as { response?: { data?: { error_code?: string; error_message?: string } } }).response
    ?.data;
  throw new ConfigError(
    data?.error_code ?? "plaid_error",
    data?.error_message ?? (err instanceof Error ? err.message : "Plaid request failed."),
  );
}

function requirePlaidConfig(): { clientId: string; secret: string } {
  const clientId = process.env.PLAID_CLIENT_ID ?? "";
  const secret = process.env.PLAID_SECRET ?? "";
  if (!clientId || !secret) {
    throw new ConfigError(
      "plaid_not_configured",
      "Set PLAID_CLIENT_ID and PLAID_SECRET in .env, then restart the server.",
    );
  }
  return { clientId, secret };
}

function mapTransaction(tx: PlaidSdkTransaction): PlaidTransactionSnapshot {
  return {
    transactionId: tx.transaction_id,
    plaidAccountId: tx.account_id,
    date: tx.pending && tx.authorized_date ? tx.authorized_date : tx.date,
    pending: Boolean(tx.pending),
    name: tx.original_description?.trim() || tx.name,
    merchantName: tx.merchant_name ?? null,
    amount: tx.amount,
    pfcPrimary: tx.personal_finance_category?.primary ?? null,
    pfcDetailed: tx.personal_finance_category?.detailed ?? null,
  };
}

function mapAccount(account: {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  type: string;
  subtype?: string | null;
  balances: { current?: number | null; available?: number | null };
}): PlaidAccountSnapshot {
  const dollars = account.balances.current ?? account.balances.available ?? 0;
  return {
    plaidAccountId: account.account_id,
    name: account.name,
    officialName: account.official_name ?? null,
    mask: account.mask ?? null,
    type: String(account.type),
    subtype: account.subtype ? String(account.subtype) : null,
    balanceCents: dollarsToCents(dollars),
  };
}

export function createPlaidAdapter(): PlaidPort {
  let cached: { key: string; client: PlaidApi } | null = null;

  function client(): PlaidApi {
    const env = plaidEnvName();
    const { clientId, secret } = requirePlaidConfig();
    const key = `${env}:${clientId}:${secret}`;
    if (cached?.key === key) return cached.client;
    cached = {
      key,
      client: new PlaidApi(
        new Configuration({
          basePath: PlaidEnvironments[env],
          baseOptions: {
            headers: {
              "PLAID-CLIENT-ID": clientId,
              "PLAID-SECRET": secret,
            },
          },
        }),
      ),
    };
    return cached.client;
  }

  return {
    isConfigured() {
      return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET);
    },

    environment() {
      return plaidEnvName();
    },

    async createLinkToken() {
      try {
        const env = plaidEnvName();
        const redirectUri = process.env.PLAID_REDIRECT_URI?.trim();
        const response = await client().linkTokenCreate({
          user: {
            client_user_id: "local-operator",
            ...(env === "sandbox" ? { phone_number: "+14155550010" } : {}),
          },
          client_name: "Financial Management",
          products: [Products.Transactions],
          country_codes: [CountryCode.Us],
          language: "en",
          ...(redirectUri ? { redirect_uri: redirectUri } : {}),
        });
        return response.data.link_token;
      } catch (err) {
        throwPlaid(err);
      }
    },

    async exchangePublicToken(publicToken) {
      try {
        const response = await client().itemPublicTokenExchange({ public_token: publicToken });
        return {
          accessToken: response.data.access_token,
          plaidItemId: response.data.item_id,
        };
      } catch (err) {
        throwPlaid(err);
      }
    },

    async getItem(accessToken) {
      let accountsRes;
      try {
        accountsRes = await client().accountsGet({ access_token: accessToken });
      } catch (err) {
        throwPlaid(err);
      }
      const institutionId = accountsRes.data.item.institution_id ?? null;
      let institutionName: string | null = null;
      if (institutionId) {
        try {
          const inst = await client().institutionsGetById({
            institution_id: institutionId,
            country_codes: [CountryCode.Us],
          });
          institutionName = inst.data.institution.name;
        } catch {
          institutionName = null;
        }
      }
      const snapshot: PlaidItemSnapshot = {
        plaidItemId: accountsRes.data.item.item_id,
        institutionId,
        institutionName,
        accounts: accountsRes.data.accounts.map(mapAccount),
      };
      return snapshot;
    },

    async syncTransactions(accessToken, cursor) {
      let response;
      try {
        response = await client().transactionsSync({
          access_token: accessToken,
          cursor: cursor ?? undefined,
          count: 500,
          options: { include_original_description: true },
        });
      } catch (err) {
        throwPlaid(err);
      }
      const page: PlaidSyncPage = {
        added: response.data.added.map(mapTransaction),
        modified: response.data.modified.map(mapTransaction),
        removed: response.data.removed.map((row) => row.transaction_id),
        nextCursor: response.data.next_cursor,
        hasMore: response.data.has_more,
      };
      return page;
    },

    async refreshTransactions(accessToken) {
      try {
        await client().transactionsRefresh({ access_token: accessToken });
        return true;
      } catch {
        return false;
      }
    },

    async transactionsLastUpdate(accessToken) {
      try {
        const response = await client().itemGet({ access_token: accessToken });
        return response.data.status?.transactions?.last_successful_update ?? null;
      } catch {
        return null;
      }
    },

    async listTransactionsRange(accessToken, startDate, endDate) {
      const rows: PlaidTransactionSnapshot[] = [];
      let offset = 0;
      while (true) {
        let response;
        try {
          response = await client().transactionsGet({
            access_token: accessToken,
            start_date: startDate,
            end_date: endDate,
            options: {
              count: 500,
              offset,
              include_original_description: true,
            },
          });
        } catch (err) {
          throwPlaid(err);
        }
        rows.push(...response.data.transactions.map(mapTransaction));
        offset += response.data.transactions.length;
        if (offset >= response.data.total_transactions || response.data.transactions.length === 0) break;
      }
      return rows;
    },

    async removeItem(accessToken) {
      await client().itemRemove({ access_token: accessToken });
    },
  };
}
