# Architecture

Finance is a ledger plus arithmetic. It is not Diet and not an analyst.

```text
Plaid  →  this repo (accounts, transactions, categories)
Diet   →  this repo later (list rows that already have amount_cents)
this repo  →  overview / month / gate decision
```

## Owns

- Plaid items, encrypted tokens, accounts, transactions
- Category assignment (rules + operator override)
- Later: spend capture matched to Plaid, obligations, living envelopes, purchase gate

## Does not own

Flyer fetch, `ingredient_key`, recipes, WHOOP, the fridge.

A grocery **receipt that restocks inventory** is Diet. A receipt that **matches a bank line** is this repo. Same photo may fan out later; two writes.

## Facts vs judgment

| Here | Not here |
|---|---|
| `remaining_cents`, gate `allow` / `block` | "Don't order takeout tonight" |
| Category `groceries` on a Safeway line | Parsing "coconut milk" from a flyer |

## Talks to

- **Diet:** later, priced shopping-list rows in; gate out. This repo does not `search` ads.
- **Health:** none.
- **Personal Life OS:** later Agent may `GET` envelope remaining. No finance SQLite in that repo.

## Run

Next.js + SQLite + Prisma. Bind `127.0.0.1`.
