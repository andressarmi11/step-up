import { payDaysOf } from '@/domain/period/period';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type AssistantMessage, type AssistantRow } from '@/data/db';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
import { useActivePlan } from '@/data/local/savingsPlans';
import { buildChatContext, type ChatContext } from '@/domain/savings/chat/context';
import { classify, type PlanMemory } from '@/domain/savings/chat/intents';
import { countsInAnalytics } from '@/domain/types';
import { useLanguage } from '@/i18n/language';
import { EMPTY } from '@/lib/empty';
import { todayISO } from '@/lib/todayISO';
import { reply } from './answers';
import { monthName } from '@/components/ui/MonthNav';
import { snapshotOf, type LlmTurn } from '@/domain/savings/chat/llm';
import type { Intent } from '@/domain/savings/chat/intents';
import { getSupabase } from '@/data/supabase/client';
import { useSession } from '@/features/auth/useSession';
import { accessToken, askLlm } from './llmClient';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';
import { plainMath } from '@/domain/savings/chat/llm';

/** The row of public.consents for "Acepto" (Ley 1581: the summary goes to Cloudflare Workers AI and, for complex questions, Anthropic). */
export const AI_CONSENT = 'ai.2';

/** "Acepto" given for an older AI_CONSENT counts as not asked yet: the new text is shown again. */
function cloudOf(row: AssistantRow | undefined): boolean | undefined {
  if (row?.cloud === true && row.cloudConsent !== AI_CONSENT) return undefined;
  return row?.cloud;
}

/**
 * Step 1 of the two (rules → free Workers AI model): everything the rules
 * already answer from the user's own numbers stays on the phone and spends
 * no quota, and so does anything that isn't about money (offTopic). Only
 * open questions (summary, the catch-all), where to save, and investments
 * go to a model.
 */
const NEEDS_MODEL: ReadonlySet<Intent['kind']> = new Set(['summary', 'whereSave', 'investments']);
function rulesOnly(intent: Intent): boolean {
  return !NEEDS_MODEL.has(intent.kind);
}

/** The model's answers on, off, or not asked yet (undefined). */
export async function setAssistantCloud(on: boolean, uid?: string): Promise<void> {
  const row = await db.assistant.get('chat');
  await db.assistant.put({ id: 'chat', messages: row?.messages ?? [], disabled: row?.disabled, cloud: on, cloudConsent: on ? AI_CONSENT : undefined });
  if (!on || !uid) return;
  try {
    const supabase = await getSupabase();
    await supabase.from('consents').insert({
      user_id: uid, version: AI_CONSENT, adult: true,
      platform: /android/i.test(navigator.userAgent) ? 'android' : /iphone|ipad/i.test(navigator.userAgent) ? 'ios' : 'web',
      app_version: import.meta.env.VITE_APP_VERSION as string,
    });
  } catch { /* offline: the switch still records the choice on this device */ }
}

/** How long the three dots show before a reply: it reads as a conversation. */
const TYPING_MS = 450;
/** The conversation kept on the device. */
const KEEP = 50;
/** "No tocar" by default, like "Ayúdame a ahorrar" (usePlanDraft). */
const DEFAULT_LOCKED = ['cat-salud'];

/**
 * The user's data as Step up AI reads it, on the device. Shared by the chat
 * and "Dónde recortar" (the key facts). Null while it loads. `lockedNow`:
 * the plan screen's current "No tocar", so the cards follow what's on screen.
 */
export function useChatContext(lockedNow?: readonly string[]): ChatContext | null {
  const today = todayISO();
  const active = useActivePlan();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  const transactions = useLiveQuery(() => db.transactions.toArray(), []);
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const rules = useLiveQuery(() => db.recurringRules.toArray(), []) ?? EMPTY;
  const budgets = useLiveQuery(() => db.budgets.toArray(), []) ?? EMPTY;
  const locked = lockedNow ?? (active ? active.locked : DEFAULT_LOCKED);
  const { entries } = usePocketEntries();
  const pockets = useMemo(() => entries.map((e) => ({ name: e.name, balance: e.balance, ...(e.pocket?.goal ? { goal: e.pocket.goal } : {}) })), [entries]);
  return useMemo(() => {
    if (!transactions || active === undefined) return null;
    return buildChatContext({
      today, transactions, analyticsTransactions: transactions.filter(countsInAnalytics), categories,
      recurringRules: rules, budgets, currency: settings.currency, payDays: schedule, locked,
      savingsOpening: settings.savingsOpening, savingsOpeningSince: settings.savingsOpeningSince, pockets,
    });
  }, [today, transactions, active, categories, rules, budgets, settings.currency, settings.savingsOpening, settings.savingsOpeningSince, schedule, locked, pockets]);
}

/** Whether the user left Step up AI on (Ajustes → Tus datos). Undefined while it loads. */
export function useAssistantEnabled(): boolean | undefined {
  const row = useLiveQuery(async () => (await db.assistant.get('chat')) ?? null, []);
  return row === undefined ? undefined : !row?.disabled;
}

/** The model's answers: true, false, or undefined (not asked yet or loading). */
export function useAssistantCloud(): boolean | undefined {
  return useLiveQuery(async () => cloudOf(await db.assistant.get('chat')), []);
}

export async function setAssistantEnabled(on: boolean): Promise<void> {
  const row = await db.assistant.get('chat');
  await db.assistant.put({ id: 'chat', messages: row?.messages ?? [], disabled: !on, cloud: row?.cloud, cloudConsent: row?.cloudConsent });
}

/**
 * Step up AI's conversation: kept on the device, the same on the phone and
 * desktop layouts. `send` answers with rules over the user's data; nothing
 * goes over the network.
 */
export function useAssistant(lockedNow?: readonly string[]) {
  const { t, language } = useLanguage();
  const ctx = useChatContext(lockedNow);
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const row = useLiveQuery(() => db.assistant.get('chat'), []);
  const messages = row?.messages ?? EMPTY_MESSAGES;
  const { session } = useSession();
  const uid = session?.user.id;
  const cloud = cloudOf(row);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const catName = useCallback((id: string) => categories.find((c) => c.id === id)?.name ?? id, [categories]);

  const send = useCallback(async (raw: string) => {
    const text = raw.trim().slice(0, 500);
    if (!text || busyRef.current || !ctx) return;
    busyRef.current = true;
    setBusy(true);
    const append = async (m: AssistantMessage) => {
      const cur = await db.assistant.get('chat');
      await db.assistant.put({ id: 'chat', disabled: cur?.disabled, cloud: cur?.cloud, cloudConsent: cur?.cloudConsent, messages: [...(cur?.messages ?? []), m].slice(-KEEP) });
    };
    try {
      await append({ id: `u${Date.now()}`, role: 'user', text });
      const intent = classify(text, categories, ctx.today, lastPlan(messages));
      const rules = () => reply(intent, ctx, { t, language, catName, displayName: settings.displayName.trim() });
      // The same answer as last time means the rules didn't get it (Root,
      // 2026-11-04: "el ahorro total, no el de este mes" got the same reply
      // twice): the model reads the conversation, or the rules say so.
      const lastAi = [...messages].reverse().find((m) => m.role === 'ai');
      const repeated = !!lastAi && !lastAi.llm && !lastAi.cards && lastAi.text === rules().text;
      // With "Acepto" and an account, the model answers; the rules stay for
      // plan cards, greetings, no account, no network or no quota left.
      // A follow-up to the model's answer ("usa como ejemplo mi ahorro") stays
      // with the model, so it keeps the thread; plan cards and hellos don't.
      const followsModel = !!lastAi?.llm && !['plan', 'greeting', 'thanks'].includes(intent.kind);
      const token = cloud && uid && (!rulesOnly(intent) || repeated || followsModel) ? await accessToken() : null;
      if (token) {
        const history: LlmTurn[] = [...messages.slice(-6), { id: '', role: 'user' as const, text }]
          .filter((m) => m.text.trim())
          .map((m) => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, text: m.text }));
        const snapshot = snapshotOf(ctx, { currency: settings.currency, catName, monthName });
        const answer = await askLlm({ snapshot, history, language }, token);
        if (answer && 'text' in answer) {
          await append({ id: `a${Date.now()}`, role: 'ai', text: plainMath(answer.text), llm: true });
          return;
        }
        const r = rules();
        const note = answer ? `\n\n${t(answer.limit === 'user' ? 'ai.limitUser' : 'ai.limitGlobal')}` : '';
        await append({ id: `a${Date.now()}`, role: 'ai', text: r.text + note, ...(r.cards ? { cards: r.cards } : {}) });
        return;
      }
      const r = rules();
      if (repeated) r.text += t('ai.repeated');
      await new Promise((ok) => setTimeout(ok, TYPING_MS));
      await append({ id: `a${Date.now()}`, role: 'ai', text: r.text, ...(r.cards ? { cards: r.cards } : {}) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [ctx, categories, t, language, catName, settings.displayName, settings.currency, messages, cloud, uid]);

  const clear = useCallback(async () => {
    const cur = await db.assistant.get('chat');
    await db.assistant.put({ id: 'chat', disabled: cur?.disabled, cloud: cur?.cloud, cloudConsent: cur?.cloudConsent, messages: [] });
  }, []);

  /** A message from the assistant that no question asked for ("Plan creado"). */
  const note = useCallback(async (m: Omit<AssistantMessage, 'id' | 'role'>) => {
    const cur = await db.assistant.get('chat');
    await db.assistant.put({ id: 'chat', disabled: cur?.disabled, cloud: cur?.cloud, cloudConsent: cur?.cloudConsent, messages: [...(cur?.messages ?? []), { id: `a${Date.now()}`, role: 'ai' as const, ...m }].slice(-KEEP) });
  }, []);

  /** Ask for "Acepto" once: signed in, the server configured, and not answered yet. */
  const askCloud = !!uid && cloud === undefined;
  const setCloud = useCallback((on: boolean) => setAssistantCloud(on, uid), [uid]);

  return { messages, busy, send, clear, note, ctx, ready: ctx !== null, displayName: settings.displayName.trim(), catName, askCloud, setCloud };
}

const EMPTY_MESSAGES: AssistantMessage[] = [];

/** How far back a plan still counts as "the one we're talking about". */
const PLAN_MEMORY = 6;

/** The last plan the chat gave, if recent: "¿y en 3 meses?" changes it. */
export function lastPlan(messages: readonly AssistantMessage[]): PlanMemory | null {
  const recent = messages.slice(-PLAN_MEMORY);
  for (let i = recent.length - 1; i >= 0; i--) {
    const c = recent[i]!.cards;
    if (recent[i]!.role === 'ai' && c) return { goal: c.goal, months: c.months, ...(c.exclude?.length ? { exclude: c.exclude } : {}), ...(c.perMonth ? { perMonth: true as const } : {}) };
  }
  return null;
}

export type AssistantState = ReturnType<typeof useAssistant>;
