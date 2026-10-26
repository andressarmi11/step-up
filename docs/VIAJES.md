# Viajes (1.9.0)

Trips tag expenses and, optionally, pay them from a savings pocket. Root's
rules (2026-10-26):

1. Trip expenses still count in their category and their pay-cycle month
   (budgets included: they count in full).
2. Each trip is paid from **Mi disponible** (default) or from **one
   pocket**: "Todo el bolsillo" or "Un monto".
3. With a pocket, each expense takes from it when it is recorded
   (`fundedAmount` on the expense, `pocketId` = that pocket, null = Sin
   asignar). The funded part lowers the pocket and Mis ahorros, never the
   month's disponible (`balanceAmount = amount − fundedPart`).
4. When the pocket (or the trip's amount) runs out, the rest comes from
   the disponible, with a toast. What isn't used stays in the pocket.
5. In the +: "Viaje" chip (on by default while a trip with "Añadir
   automáticamente" is on) and "Se paga con: Bolsillo X | Mi disponible".
6. Adding earlier expenses, or tagging from the edit form, only tags: the
   disponible doesn't go up, the expense keeps coming from where it was
   paid. Taking an expense out of a trip clears its funding.
7. SMS/dictation during a trip: in the trip by default, "De mi mes" keeps
   it out.
8. Deleting a trip untags its expenses; what its pocket paid goes back.

## Code

- `src/features/trips/`: `types.ts`, `funding.ts` (tripOn, fundLeft,
  withTrip, tripSummary), screens and sheets.
- `src/data/local/trips.ts`: Dexie access (`db.trips`, v9), `putInTrip`.
- `src/domain/types.ts`: `fundedPart`, `balanceAmount`;
  `src/domain/savings/total.ts`: `isSavingsRow`, `savingsDelta`.
- Sync: `trips` travels like `savings_pockets` (jsonb `data`).
- Migration `supabase/migrations/0044_trips.sql`.

## Pending

- Trips aren't in the backup file yet (expenses keep `tripId` and
  `fundedAmount`).
