# Financial logic — how every number is calculated

Everything here lives in `src/domain/`, as pure TypeScript functions
with no dependency on React or the database. Each one has its tests
next to the file (`*.test.ts`). This document explains the **why**
behind each rule; the code explains the how.

## The date kernel (`domain/dates.ts`)

Everything else depends on this, so start here. Two hard rules:

1. **Money is always an integer.** Never a `float`. In Colombian pesos
   there are no cents in practice, so an `amount: number` is always
   whole pesos.
2. **Business dates are `'YYYY-MM-DD'` strings, never a `Date` with a
   time component.** Colombia is UTC-5 with no daylight saving; if we
   stored a `Date` with a time, a purchase made at 11pm on the 15th
   could, depending on which time zone the code that processes it runs
   in, get calculated as if it were the 16th. We avoid the whole
   problem by always working with the "calendar" date, with no time.

All month arithmetic (`shiftMonth`, `daysInMonth`, `clampDay`) uses
`Date.UTC(...)` internally — never `Date` methods tied to the local
time zone — so the result doesn't depend on which server or browser
runs it.

## Credit card cycles (`domain/credit-card/cycle.ts`)

The rule, in the user's own words: if you buy from the 1st to the
15th, you pay on the 2nd of the month after the cutoff. If you buy
from the 16th to the 31st (or the last day of the month), you pay a
month after that.

**Why it's generic instead of a fixed date table:** `cutoffDay` and
`paymentDay` are parameters, not constants. The algorithm:

1. If the purchase's day is `<= cutoffDay` (clamped to the month's
   actual last day — so `cutoffDay=31` doesn't blow up in February),
   the cutoff is this month. Otherwise, it's next month.
2. Payment falls on `paymentDay` of the month **after the cutoff**
   (also clamped).

This resolves, on its own, with no special cases, year changes (a
purchase on December 31st correctly calculates a cutoff in January of
the *next* year) and leap years (February 29th).

**Why it's persisted (`cycleCutoffDate`, `cyclePaymentDate`) instead of
being calculated on the fly every time:** if you later change the
cutoff day in Settings, purchases you already made shouldn't have
their payment date change retroactively — you already paid it (or
you're going to pay it) when the bank told you to, not whenever you
changed a setting months later.

## Pay periods (`domain/quincena/quincena.ts`)

Pay periods (quincenas — the two paydays most Colombian salaries run
on) aren't halves of the month. By default, the pay period starting
on the 10th runs from day 10 to day 24; the pay period starting on the
25th runs from day 25 to **the 9th of the following month** — it
crosses the month boundary. This was confirmed against a real case:
Rent, paid on October 1st, shows up accounting-wise in the pay period
that starts on September 25th, not in a new pay period for October.

`quincenaKey` on each transaction is `null` by default (it's
calculated from the date) but can have an explicit value if the user
decides to move a transaction by hand into the other pay period — so
the app doesn't fight how someone organizes their money in edge cases.

## Remainders and leftover (`domain/quincena/balance.ts`)

`restante = ingresos de la quincena − gastos de la quincena` (the
remainder is the pay period's income minus the pay period's
expenses). It doesn't filter by whether they're already paid — the
"paid/pending" status is separate tracking, it doesn't change the
math (same as in a spreadsheet, where the "Ready" checkbox doesn't
affect the subtraction). Canceled transactions are excluded though: a
canceled one should never have counted.

`sobrante del mes = restante quincena 1 + restante quincena 2` (the
month's leftover is the sum of both pay periods' remainders).

## Available / Committed / Real free (`domain/totals/available.ts`)

The Dashboard's three numbers:

- **Available** (Disponible) = income already paid − expenses already
  paid. What has actually already gone through your account.
- **Committed** (Comprometido) = pending + scheduled expenses. Money
  that's no longer yours even though it's technically still in the
  bank.
- **Real free** (Libre real) = Available − Committed. This is the
  Dashboard's big number — not the bank balance, which can be
  misleading if you have commitments still to pay.

## You can spend today (`domain/period/today.ts`)

- `dailyAllowance`: `perDay = floor((remainder − owedToYou + spentToday) / days)`,
  `days` = days left in the running pay period, today included. What was spent
  today is added back first, so today's spending fills the bar instead of
  shrinking today's own allowance. `short` when that sum is ≤ 0 ("Hoy mejor
  no gastar").
- `spentToday` (via `everyday`): expenses dated today and written today
  (not repeats, planned bills, savings or shared payments) charged to this
  period. `cardToday`: the same kind of purchase with a credit card, charged
  to the period the card is paid (A-7: payment date).
- `todayLeft` (the big figure on Inicio, 1.47; Root 2026-12-14 option B,
  1.49.1): `perDay − spentToday`. Below 0 and not `short`, the label is "Te
  pasaste hoy" and the figure is the excess. `cardToday` no longer lowers it
  (it did in 1.48–1.49.0, D2 b): no money leaves today and the card is paid
  with its own period's money. Inicio shows it apart: "Con tarjeta hoy $ X ·
  Se paga el <cardPayDate>". A card paid in this same period is in
  `spentToday`, like cash.
- ¿Me alcanza? with a card follows the same rule: paid in this period, it
  goes today like cash; paid later, a "Hoy" block says today doesn't change
  and "Cuando pagues la tarjeta" shows that period's per day and remainder.
- Resumen "vs la anterior": while the period runs, the previous period counts
  only up to the same day (`untilSameDay` in `domain/totals/balanceTotals.ts`,
  audit 2026-12-14 D1 a).
- Préstamos (1.50, docs/PRESTAMOS.md): `loan:` movements are real money, so
  they're in the remainder (a loan made today lowers `perDay`, a payment
  received raises it) but never in `spentToday`, Análisis, budgets or "Llegó
  tu pago" (`isLoanTx`). What you owe sets nothing aside before you pay it.

## Recurring items: rule vs. instance (`domain/recurring/expansion.ts`)

A `RecurringRule` ("Rent, $2,500,000, monthly, day 1") is a template.
`expandRecurringRule` turns it into concrete dates within a range — it's
a pure function, it writes nothing.

The one that actually writes is `data/local/materialize.ts`, which
before creating an instance checks whether one already exists for
that `(recurringRuleId, periodKey)` combination. The real protection
against duplicates isn't that check — it's the **unique** index in the
database (`&[recurringRuleId+periodKey]` in Dexie; `unique(user_id,
recurring_rule_id, period_key)` in Postgres). Even if the materializer
ran ten times by mistake, the database would reject the duplicates.

`periodKey` changes depending on the frequency: `'YYYY-MM'` for
monthly, `'YYYY'` for yearly, the exact date for weekly/biweekly
(where there's no natural wider "period" that groups a single
occurrence).

## Budgets (`domain/budget/status.ts`)

They only inform. `state` is `'ok'` below 80%, `'warning'` from 80%
up, `'exceeded'` once you go over — but there's never an `if
(exceeded) block the expense`. That was an explicit requirement: the
app warns, it doesn't decide for the user.

## Savings (`domain/savings/total.ts`)

Ahorro is its own kind of movement, never spending. "Ahorrar" (formerly "Apartar") is an
expense in the fixed Ahorro category (`cat-ahorro`): it leaves the pay
period's money ("Te queda") and adds to Mis ahorros. "Sacar" is an Ahorro
row with `savingsOut`: it only lowers Mis ahorros, never comes back to
"Te queda", and can't take out more than there is. Mis ahorros =
`savingsOpening` (what you already had) + set aside − taken out, counting
only dates up to today and never cancelled rows. Análisis shows Ahorro
apart: Gastos excludes it and the balance is income − spending − saved.

## Saldo a favor (`domain/period/carry.ts`)

When a pay period closes with money left, that amount becomes an income
on the first day of the next period, with the id `carry:<periodKey>` so
every device writes the same row. Only a positive remainder carries (a
period that ended short carries no debt).

Since 1.4.0 a carry is derived, not written once (`planCarries`): every
run recomputes it from its period and rewrites it when it changed, so an
SMS confirmed late with a date in the closed period lowers it instead of
counting that money twice (0 when the period ends short; lists hide those).
The chain starts at the oldest carry still present among the last 6 closed
periods, or at the period that just closed when there's none, so a period
nobody opened the app in still passes its leftover on, but nothing older
is ever invented. A deleted or cancelled carry is left alone.

## Pay day on a business day (`domain/holidays.ts`)

`Settings.payDayShift` ('same' | 'before' | 'after') says when the pay
arrives if the pay day falls on a weekend or a Colombian public holiday:
that day, the business day before or the one after, for biweekly and
monthly pay alike. The periods themselves never move (Root, 2026-10-26):
spending on the 23rd and 24th stays in the period of the 10th even when the
pay of the 25th already arrived. Only a scheduled income (a recurring rule's
copy, like the salary) dated between the business day before and its pay
day counts in the period it pays (`earlyPayPeriod`, used by `resolve.ts`);
a hand-set `quincenaKey` still wins. With 'after' nothing needs moving: the
pay lands inside its own period. A repeat's copy moved to another day in the
form keeps its scheduled period (`keepScheduledPeriod` pins `quincenaKey`).

When the pay came early and the closing period goes past 0 on the days after
it arrived, the period closes at 0 and the excess (at most what was spent
from the arrival on) passes to the next period as an expense carry,
"Gastado antes del día de pago" (`carry:<period>` with type 'expense'),
instead of a Saldo a favor. Money left over carries as usual. Holidays are computed (fixed dates, Ley
Emiliani Mondays, Easter-based ones). The rule travels inside the pay-days
list as a trailing marker (−1 before, −2 after) added by
`payDaysOf(settings)`; `normalizePayDays` drops it.
Period starts are strictly increasing: two pay days landing on the same date
(29 and 30 in February) push the later one a day.

## Series for charts (`domain/analytics/series.ts`)

`monthlySeries` groups by the date's `'YYYY-MM'` prefix — a month with
no transactions at all simply doesn't produce a point (not a point at
zero), so as not to clutter the charts' X axis with empty months
nobody asked to see.

## Reminders (`domain/reminders/schedule.ts`)

`calculateReminderTime` subtracts the configured number of days and
sets the time to 9:00am Colombia time (14:00 UTC, with no daylight
saving to complicate the subtraction).

Reminders v2 extend it without changing it: `reminderInstant(tx, rule)`
takes the general rule (`generalReminderRule(settings)`: `settings.reminder`,
or N days before at 09:00 when absent) and the transaction's override
(`'none'` = no reminder, a rule = wins, null = the general one). Days mode is
N days before at the rule's time; same-day counts hours/minutes back from
the transaction's `time` (09:00 if it has none) or fires at an exact clock
time. All in Colombia time, UTC−5 with no DST. With the default rule it
returns exactly what `calculateReminderTime` returns (tested for 0–7 days).
`planReminder` decides what to write locally: nothing when the instant didn't
change (so a sent reminder is never re-armed), `dismissed` for `'none'`. See `docs/NOTIFICATIONS.md` for
how it gets triggered from there on.
