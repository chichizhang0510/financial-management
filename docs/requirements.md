# Requirements

## Job

Show the operator what they have and what they spent. Later: whether a grocery list fits a living envelope. Never decline a card.

## Done when

- Connected accounts show balances and posted transactions (Plaid, not hand-typed fake books).
- Living spend can be listed by category and month.
- After envelopes exist: remaining cents are real envelope math, not last month's spend.
- After Diet has priced list rows: gate allow / substitute / block, without this repo parsing flyers.

## Not this system

- Diet inventory, recipes, deal crawl, WHOOP.
- Transfers, investing, tax, credit score.
- Chat as the main UI.
- Person-like "should I buy clothes this month" essays — Personal Agent later, using envelope numbers from here.

## Constraints

- One operator, loopback, USD, `America/Los_Angeles`.
- Amounts in integer cents. No binary float for money.
- Chat may be Chinese. Everything in the system is English.
