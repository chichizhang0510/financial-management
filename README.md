# Finance

Local money system for one operator. Read-only Plaid. This repo does **not** move money, fetch flyers, or pick meals.

Cross-system rules: [Personal Life OS](../Personal%20Life%20OS/docs/architecture.md). If this repo disagrees, Architecture wins. Stack: [Personal Life OS Stack](../Personal%20Life%20OS/docs/stack.md). The operator UI is [LifeOS_Frontend](../LifeOS_Frontend/README.md). This repo is the Finance API.

**Now:** balances, posted transactions, month spend by category.  
**Later:** spend capture (match to Plaid), envelopes, gate on Diet list rows.  
**Not this repo:** fridge, `ingredient_key`, WHOOP, recipe names.

## Docs

1. [Requirements](docs/requirements.md)
2. [Architecture](docs/architecture.md)
3. [Contracts](docs/contracts.md)
4. [Roadmap](docs/roadmap.md)

Old 14-file Chinese contracts: [docs/archive/](docs/archive/README.md).

## What Plaid is used for

Transactions (and balances on the same Item): show cash, sync posted lines, categorize living spend.

Not used: Auth/ACH, Identity, Income, payment rails.

Tokens are encrypted on this machine. Do not commit `.env` or the SQLite file.

## Privacy

Single operator, bind `127.0.0.1`. No multi-tenant cloud. Do not send full transaction history to third-party models.
