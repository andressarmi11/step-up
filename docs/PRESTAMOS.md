# Préstamos (1.52.0)

Money lent to or borrowed from a person who has no Step up account. Not a
shared account (no group, no members) and not the card. Mesa review:
/mnt/project-files/prestamos/ (spec, mesa-spec, capturas).

## Root's rules (2026-12-15)

1. **Me deben** (`direction: 'lent'`) and **Debo** (`'borrowed'`).
2. Creating one can write its money as a movement (`loan:<id>:out`):
   "Salió de tu plata" (an expense) / "Entró a tu plata" (an income). On by
   default; off by default when the loan is dated before the running pay
   period (it was already in the balance; on, it would move a closed
   period's Saldo a favor and the cuadre).
3. Each payment back is a movement `loan:<id>:<time+random>`: "Recibí" is an
   income, "Pagué" an expense. It can't be more than what's left.
4. Every `loan:` movement is `paid`, has no category and no method (it can be
   set in Movimientos). It moves Te queda, Puedes gastar hoy, the month's flow,
   Cómo llegas and the cuadre (real money); never Análisis, budgets, "Hoy
   llevas", Ayúdame a ahorrar, the closing or "Llegó tu pago"
   (`countsInAnalytics`, `payToSplit`, `hasIncome`).
5. What you owe does **not** set money aside before you pay it (Root chose
   "No, solo lo que pagas"): only real movements move the figures.
6. One currency (the main one). No card selector: if a card is set on the
   `:out` in Movimientos, it goes to that statement like any purchase.
7. WhatsApp: `wa.me/?text=` with the text ready; no phone number is kept.
8. Deleting a loan keeps its movements and empties name and note at once
   (Ley 1581); the row purges 180 days later (`cleanup_expired`).

## Code

- `src/features/loans/`: types, `LoansScreen` (/prestamos), `LoanSheet`,
  `LoanEditSheet`, `HomeLoans` (Inicio row), `parts`.
- `src/domain/loans/loans.ts`: what's paid and left (`loanState`), ids, rows.
- `src/data/local/loans.ts`: Dexie (`db.loans`, v11). Sync: `sync/pockets.ts`
  (table `loans`, like `trips`). Backup schemaVersion 4.
- `src/domain/types.ts`: `LOAN_PREFIX`, `isLoanTx`, `loanIdOf`.
- Migration `0073_loans.sql`: table with RLS (own rows), size checks, grants
  as 0044, `cleanup_expired` with loans.

## Rate, term and pockets (1.54.1, Root 2026-12-15)

- `rate` (%), `rateKind` ('monthly' | 'yearly' = efectiva anual, turned into
  its monthly equivalent) and `months`, all optional, in `loans.data`.
- Root chose a fixed installment like a bank (French system): `loanPlan`
  rounds the installment to whole units; total = installment × months.
  Term alone: equal parts (the last takes the remainder). Rate alone: only
  the month's interest. `loanState.total` (what's left) includes interest.
- `loanSchedule`: one installment a month from the loan date (day clamped);
  marked paid by what was paid in total.
- Me deben from a pocket (`pocketId`, null = Sin asignar): the `:out` row
  carries `pocketId` + `fundedAmount`. `backTo` ('ask' | 'pocket' |
  'balance', Root: ask each time unless the loan says always). Back to the
  pocket writes a twin `<payment id>:sav` (Ahorro expense in that pocket);
  deleting the payment deletes it (`deleteTransaction`).
