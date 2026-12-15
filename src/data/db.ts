import Dexie, { type EntityTable } from 'dexie';
import type {
  Budget, Category, PaymentMethod, RecurringRule, Reminder, SavingsPlan, Settings, Transaction,
} from '@/domain/types';
import type { ConceptIndexEntry } from '@/domain/inference/conceptInference';
import type { Tombstone } from './sync/tombstones';
import type { RowMeta } from './sync/owner';
import type { SharedSnapshot } from '@/domain/shared/types';
import type { SavingsMove, SavingsPocket } from '@/features/pockets/types';
import type { Trip } from '@/features/trips/types';
import type { Loan } from '@/features/loans/types';

/**
 * The shared accounts as last read from the cloud (COMPARTIDAS.md). One row,
 * 'snapshot': the screens read it offline; only the cloud changes it.
 * `available` false = the server doesn't have migration 0022 yet.
 */
export interface SharedCacheRow {
  id: 'snapshot';
  data: SharedSnapshot;
  available: boolean;
  fetchedAt: string;
}

/** One chat message of Step up AI (AHORRO-AI.md). The welcome isn't stored. */
export interface AssistantMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
  /** Answered by the model (1.3.0), not the rules: the bubble says so. */
  llm?: true;
  /** A plan reply: the three cards, redrawn from the live data each time. */
  cards?: { goal: number | null; months: number | null; exclude?: string[]; perMonth?: true };
  /** "Crear este plan" from the chat (Índigo §6): the "Plan creado" card. */
  created?: { perMonth: number };
}

/**
 * Step up AI, device-only (never synced, cleared with everything else):
 * the conversation, and whether the user turned the assistant off.
 */
export interface AssistantRow {
  id: 'chat';
  messages: AssistantMessage[];
  disabled?: boolean;
  /** Answers with the model (Workers AI): true after "Acepto", false after "Ahora no", unset = not asked yet. */
  cloud?: boolean;
  /** The AI_CONSENT that "Acepto" was given for: an older one asks again (ai.2 adds Anthropic). */
  cloudConsent?: string;
}

/**
 * Name with its own prefix: on GitHub Pages all projects under
 * <user>.github.io share an origin, so the DB can't be called something
 * generic or it would collide with another project.
 */
export const DB_NAME = 'myfinance_v1';

export class MyFinanceDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  paymentMethods!: EntityTable<PaymentMethod, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  recurringRules!: EntityTable<RecurringRule, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  reminders!: EntityTable<Reminder, 'id'>;
  savingsPlans!: EntityTable<SavingsPlan, 'id'>;
  savingsPockets!: EntityTable<SavingsPocket, 'id'>;
  savingsMoves!: EntityTable<SavingsMove, 'id'>;
  trips!: EntityTable<Trip, 'id'>;
  loans!: EntityTable<Loan, 'id'>;
  conceptIndex!: EntityTable<ConceptIndexEntry, 'id'>;
  deletions!: EntityTable<Tombstone, 'id'>;
  /** Device-local data, never synced. See sync/owner.ts. */
  meta!: EntityTable<RowMeta, 'id'>;
  shared!: EntityTable<SharedCacheRow, 'id'>;
  assistant!: EntityTable<AssistantRow, 'id'>;

  constructor() {
    super(DB_NAME);
    this.version(1).stores({
      settings: 'id',
      categories: 'id, sortOrder',
      paymentMethods: 'id, type',
      // The composite index [recurringRuleId+periodKey] is UNIQUE: that's
      // what makes it impossible to duplicate "Rent, September 2026".
      transactions:
        'id, date, type, status, categoryId, paymentMethodId, quincenaKey, cyclePaymentDate, &[recurringRuleId+periodKey]',
      recurringRules: 'id, frequency',
      budgets: 'id, [year+month], categoryId',
      reminders: 'id, remindAt, status, transactionId',
    });
    // v2: conceptIndex — memory for the expense/income form's autofill.
    // Every tx save upserts here, and the form queries it on open.
    this.version(2).stores({
      conceptIndex: 'id, lastUsedAt, count',
    });
    // v3: deletion tombstones. Without them, syncing resurrects what was
    // deleted (see data/sync/tombstones.ts).
    this.version(3).stores({
      deletions: 'id, entity, deletedAt',
    });
    // v4: who this data belongs to. Without this, signing out and signing
    // in with another account on the same browser would upload the first
    // person's transactions to the second person's account (see sync/owner.ts).
    this.version(4).stores({
      meta: 'id',
    });
    // v5: "Ayúdame a ahorrar" (PRESUPUESTOS-Y-AHORRO.md). One active plan
    // at most; deleted ones stay as rows (deletedAt) so the deletion syncs.
    this.version(5).stores({
      savingsPlans: 'id, updatedAt',
    });
    // v6: shared accounts (COMPARTIDAS.md), a cache of the cloud's snapshot.
    // Cleared with everything else when another account signs in (owner.ts).
    this.version(6).stores({
      shared: 'id',
    });
    // v7: Step up AI's conversation (AHORRO-AI.md), on this device only.
    this.version(7).stores({
      assistant: 'id',
    });
    // v8: savings pockets (BOLSILLOS.md) and the moves between them. Deleted
    // ones stay as rows (deletedAt) so the deletion syncs.
    this.version(8).stores({
      savingsPockets: 'id, updatedAt',
      savingsMoves: 'id, updatedAt',
    });
    // v9: trips (VIAJES.md). Deleted ones stay as rows (deletedAt) so the deletion syncs.
    this.version(9).stores({
      trips: 'id, updatedAt',
    });
    // v10: transactions by trip, so a trip's screen doesn't read the whole table (audit C-13).
    this.version(10).stores({
      transactions:
        'id, date, type, status, categoryId, paymentMethodId, quincenaKey, cyclePaymentDate, tripId, &[recurringRuleId+periodKey]',
    });
    // v11: préstamos (PRESTAMOS.md). Deleted ones stay as rows (deletedAt) so the deletion syncs.
    this.version(11).stores({
      loans: 'id, updatedAt',
    });
  }
}

export const db = new MyFinanceDB();
