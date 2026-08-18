# Financial Management

A **personal-use** local finance dashboard. It is not a bank, lender, or payment app, and it is not offered to other users.

## What it does

On your own computer it shows cash balances, posted transactions, and monthly living spend by category. Later it will add savings goals, rent/tuition obligations, and a grocery list that stays inside a living budget.

It does **not** move money, initiate transfers, or decline card payments.

## How Plaid is used

Read-only **Transactions** (plus account/balance data on the same Item) to:

- show balances
- sync posted transactions
- categorize living spend

Not used: Auth/ACH, Identity, Income, or any payment rail.

Plaid `access_token`s are encrypted and stored only on the operator's machine. The SQLite file and `.env` keys are not published in this repository.

## Privacy

- Single operator, local web app bound to `127.0.0.1`
- No multi-tenant cloud
- Financial data is not sold
- Full transaction history is not sent to third-party models
