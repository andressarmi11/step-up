# User manual

## Home (Dashboard)

The first thing you see. Four things, top to bottom:

- **Real free** — the big number. It's what you actually have left,
  subtracting what's already committed (pending + scheduled), not
  just what you see in your bank balance.
- **The two pay periods** — how much you have left in the one
  starting on the 10th and the one starting on the 25th (pay periods,
  or quincenas — the two paydays most Colombian salaries run on).
- **Month's leftover** — the sum of the two.
- **Upcoming payments** — what's coming up, ordered by date (for
  credit card, by the date it's actually paid, not by when you bought
  it).
- **You can spend today** — what's left of the running pay period
  (what you still have to pay already taken out) divided by the days
  left, today included, with what you've spent today on a bar.
- **Your pay arrived** — when a big income (salary, prima) is received,
  a strip offers to split it: what's already spoken for, how much goes
  to each savings pocket and what's left free. "Split" writes the
  savings at once, with Undo, and remembers the shares for next time.

## New in 1.40 to 1.44

- **Three looks for Home** (Settings › Theme and bar): Card (the figure on an
  indigo card), In the open (the big figure on the background) and Graphite
  (a day strip of the pay period, black as the action colour). Home shows
  "You can spend today", the Summary card (Received and Spent, counted like
  Analytics: only what was paid, without the carry-over or savings), what is
  left to pay, My savings and the recent transactions.
- **Carry-over you can write** (1.40): tap "Saldo a favor" in the Summary to
  type the real figure; "Recalculate" goes back to the app's own.
- **Payment method and currency as lists** (1.43): in a new transaction the
  method is a grouped list (accounts, cards, others) and the currency a
  searchable list with today's rate; the currency capsule sits beside the
  amount. Amounts with cents group thousands in every currency.
- **Freeze a shared account** (1.44, Members › Freeze): pauses it for
  everyone. Nothing new is added while frozen, repeats skip those days, old
  debts can still be settled, and every member gets a notice. See
  `docs/COMPARTIDAS.md`.

## New in 1.45 to 1.48

- **New version bar** (1.45): when a newer Step up is published, a bar
  offers "Reload"; nothing reloads on its own.
- **Calmer look** (1.46): lighter type, headings without capitals, the same
  arrows everywhere and amounts that always keep their "$".
- **The big figure is what's left today** (1.47): the day's allowance minus
  what you already spent today. Past it, the label says "Over budget today"
  ("Te pasaste hoy", in red) and the figure is the excess. "Spent X of Y"
  under it still shows the whole allowance.
- **Card purchases lower it too** (1.48): a purchase with a credit card today
  takes its amount off today's figure, although the money leaves in the
  pay period the card is paid (the pay-period figures don't change).
- **"vs the previous one"** (1.48) compares with the previous pay period up
  to the same day while the current one runs.
- **Large text** (1.48): on narrow phones or with Large text, a
  transaction's name uses the whole width and up to two lines; the amount
  goes to the line below.
- **Shortcut keys** (1.48, Settings › Shortcuts): each key with when it was
  last used ("Used today", "Never used") and "Delete" for the ones you don't
  use. A deleted key stops its Shortcut until you install it again.
- **Sign out on all my devices** (1.48): a box in "Sign out?" for a lost
  phone. Without it, signing out only closes this device.

## Adding a transaction

Tap the **+** button (always visible, at the bottom center) from any
screen. Four fields:

1. **Description** — what it is.
2. **Amount** — how much. You can type it with or without thousands
   separators (`85000` or `85.000`, either works).
3. **Category** — tap an icon.
4. **Payment method** — Debit or Credit card. If you choose card, the
   app immediately shows you "Paid on [date]" before you save.

The date defaults to today (you can change it). There's a toggle
"Already paid" — if you leave it off, the transaction stays pending
(that's how almost all of them started in the original spreadsheet).

### Savings (Ahorro)

In the **+** sheet, pick **Ahorro** next to Gasto and Ingreso:

- **Ahorrar** (save) moves money out of what you have available in
  the pay period and adds it to **Mis ahorros** on Home.
- **Sacar** (withdraw) only lowers Mis ahorros; it doesn't come back to
  "Te queda". You can't take out more than you have saved.
- The first time, you can enter what you already had saved.

Savings never count as spending: Análisis shows them apart. When a pay
period ends with money left, Home adds it to the next one as **Saldo a
favor**.

## Transactions

The full list, grouped by pay period — just like you organized it in
Excel. Each pay period shows its remainder at the end. Tap the
checkmark on the left of any row to mark it paid or pending without
opening anything. Tap the whole row to edit, duplicate, or delete it.

### Moving a transaction: "Money leaves" (1.39)

When you edit something still to pay, a row says **Money leaves · 5 Dec ·
Pay period 25**. Tap it to pick another pay period or day ("When does the
money leave?"): this one, the next two, its own day, or "Other day…" on the
phone's calendar. Before you confirm it shows how "You have left" changes in
each period. Only *when* the money leaves changes: the date, the budgets and
what you owe the card stay. Several at once: Select › Move. Income says
"Money comes in". What's already paid can't be moved (its money already
left): the row just says "Money left" and the day. Shared-account rows are
moved from the shared account. Undo puts it back, reminder included.

### What's new

After an update with new features, a card at the top of Home lists them
once ("What's new in 1.39"). If you skipped a version, its notes show too.

### How Home looks: Summary, List or Calendar

Chosen in the welcome and in Settings › Home (1.37.0):

- **Summary** — the cards above, as always.
- **List** — under "You can spend today", the month's income, expenses
  and savings in one row, then what's left to pay and the movements by
  day, as in Movimientos. ⋯ › Select marks or deletes several at once.
- **Calendar** — the pay-cycle month its title names (paid on the 10th
  and 25th, "November" runs 10 Nov to 9 Dec), today in black, a dot per
  movement (grey spent, green income, an orange ring for what's still to
  pay). "Spent" counts what was bought that day, not card payments,
  withdrawals or bills still to pay. Tapping a day folds the month to its
  week and lists that day.

## Credit card

Accessible from the "On card" chip on the Dashboard. Each purchase
shows up individually, with its own payment date — and grouped, you
see the total paid on each cycle (the calculated equivalent of what
you used to write by hand as "Pago compras TC" / credit card purchase
payment).

In Movimientos a card purchase shows twice: in the pay period you bought
it, grey and without a circle ("Se paga el 2 Dic ›" takes you to where
it's paid), and in the pay period it's paid, under the payment day
("2 Dic · Pago Mastercard Black"). You tick it there; ticking the last
one of a statement asks which account paid it, and so does "Mark paid"
on a selection that leaves a statement paid. The "Card payment" it
records is always the whole statement less what was already recorded for
it, however many purchases you ticked before. That payment row is listed
but not added to the day's or the month's totals: the purchases already
count there. Once paid it leaves Pendientes in both.

**Pay it early** (1.39): on the card, "Pay it early" opens the statement
with the bank's due date and "Will you pay it sooner?": today, each payday
before the due date, another day, or the bank's day. Picking a day moves the
whole statement's money to that pay period (the due date doesn't change) and
reminds you the day before. "I already paid it" asks which account paid, as
always.

## Calendar

Every day with something shows a dot: green for income, gray for an
expense, ochre if something on the credit card is paid that day. Tap
any day to see the detail below.

## Recurring items

From Settings → Recurring. Set it up once ("Rent, $2,500,000, monthly,
day 1") and the app generates the instances for each month on its
own — no need to type it again, and no risk of duplicates.

## Budgets

From Settings → Budgets. Set a monthly cap on a category and you'll
see a progress bar. It turns ochre near the limit and red if you go
over — but it never blocks you from continuing to log expenses.
With notifications on, a limit also warns you when it reaches 80 % and
100 % (once per category and level each month); choose "Only at 100 %"
or "Off" at the bottom of Budgets.

## Analytics

Charts of income vs. expenses (month/quarter/year), spending by
category, fixed vs. variable, and debit vs. credit card.

## Notifications

Settings › Notifications. "Notify me on this device" lets this phone or
browser receive push. Then:

- **Reminders** of payments, one day before by default.
- **Inbox summary**, 10 a.m.: only if you have movements to confirm and
  one arrived in the last 3 days.
- **"Did you add today's?"**, 8 p.m.: only on a day nothing came in. After
  14 days with nothing added it stops, and comes back when you add
  something.
- **Pay-period close** and the 80 % / 100 % budget warnings.

Both daily notices are on by default and saved in your account.

## Settings

- **Theme** — light, dark, or match your system.
- **Currency and pay periods** — change the days your pay periods
  start on if they're not the 10th and the 25th.
- **Credit card** — cutoff day and payment day. Only affects new
  purchases; ones you already made keep their original date.
- **Categories** — create, edit, or archive yours.
- **Your data** — export everything as JSON (for a full backup) or
  your transactions as CSV (to open in Excel). Importing replaces
  *all* your current data — it confirms with you before doing it, and
  it can't be undone.
- **Cloud** (if Supabase is configured) — upload or download your
  data as a backup, or sign out.
- **Reminders** (if Supabase + notifications are configured) — turn on
  alerts for your pending payments. Only works if you installed the
  app on your home screen, not in a regular Safari tab.

## Installing on your iPhone

Safari → Share button → "Add to Home Screen". See
`docs/DEPLOYMENT.md` for the full detail if you're deploying the app
for the first time.
