/**
 * Step up AI: what a message is about, by keywords (ES/EN). Only the user's
 * own finances are answered; anything else gets a kind no (AHORRO-AI.md).
 */
import type { Category, ISODate } from '../../types';
import { categoriesIn, categoryIn, normalizeMessage, parseAmount, parseTerm } from './parse';

export type Intent =
  | { kind: 'greeting' }
  | { kind: 'thanks' }
  | { kind: 'left' }
  | { kind: 'biggest' }
  | { kind: 'pending' }
  | { kind: 'budgets' }
  | { kind: 'whyUp'; categoryId: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'subscriptions' }
  | { kind: 'deliveries' }
  | { kind: 'rides' }
  | { kind: 'whereSave' }
  /**
   * `goal`: a total ("3M en 6 meses"), or with `perMonth` an amount a month
   * ("500 mil al mes", for `months` if given). `exclude`: categories the user
   * asked not to touch, on top of the plan's "No tocar".
   */
  | { kind: 'plan'; goal: number | null; months: number | null; exclude?: string[]; perMonth?: true }
  | { kind: 'investments' }
  /** Mis ahorros: the total, by pocket, and Saldo a favor (not this month's saving). */
  | { kind: 'savings' }
  | { kind: 'summary' }
  | { kind: 'offTopic' };

const has = (s: string, re: RegExp) => re.test(s);

const INVEST = /\b(invert\w*|inversion\w*|invest\w*|acciones|stocks?|cripto\w*|crypto\w*|bitcoin|btc|ethereum|forex|trading|cdt|fondos? de inversion|etf|dolares para invertir|bolsa de valores)\b/;
const GREETING = /^(hola|holi|buenas|buenos dias|buenas tardes|buenas noches|hey|hi|hello|good morning|good afternoon|que mas|q mas)\b[\s,.]*$/;
const THANKS = /^(gracias|muchas gracias|mil gracias|thanks|thank you|thx|listo|ok|vale|perfecto|genial|great)\b[\s,.!]*$/;
const LEFT = /\b(me queda|queda|quedan|me sobra|sobra|disponible|tengo libre|left|remaining|do i have)\b/;
const BIGGEST = /\b(mas grande|mas grandes|lo mas|en que gasto|en que se me va|en que me gasto|gasto mas|gaste mas|biggest|largest|spend the most|spend most|where does my money go|top)\b/;
const PENDING = /\b(pendiente|pendientes|falta pagar|me falta|por pagar|debo pagar|tengo que pagar|pending|to pay|bills|due)\b/;
const BUDGETS = /\b(presupuesto|presupuestos|tope|topes|budget|budgets)\b/;
const WHY_UP = /\b(por que|porque|why|subio|subieron|aumento|increased|went up|so high|tan alto|tanto)\b/;
const SUBS = /\b(suscripcion|suscripciones|netflix|spotify|subscription|subscriptions)\b/;
const DELIVERIES = /\b(domicilio|domicilios|rappi|delivery|deliveries|pedir comida)\b/;
const RIDES = /\b(uber|taxi|didi|cabify|indriver|rides?|transporte|transport)\b/;
const WHERE_SAVE = /\b(donde (puedo )?(ahorrar|recortar)|en que (puedo )?(ahorrar|recortar)|que recorto|recortar|where (can i )?(save|cut)|cut back|reduce|reducir|bajar (mis )?gastos|gastar menos|spend less)\b/;
const CUT_WORDS = /\b(recort\w*|baj\w*|reduc\w*|control\w*|ahorr\w*|gastar menos|gastando menos|cut\w*|lower|reduce|save|spend less)\b/;
const PLAN = /\b(plan|meta|metas|objetivo|ahorrar|ahorro|ahorre|juntar|reunir|guardar|save|saving|savings|goal|intensidad|suave|equilibrado|intenso|gentle|balanced|intense)\b/;
/** "Sin tocar comida", "no quiero recortar transporte", "except travel". */
const EXCLUDE = /\b(sin tocar|sin recortar|sin bajar|no toques|no tocar|no (quiero |me )?(toques|tocar|toque|recortar|recortes|recorte|bajar|bajes|quitar|quites)|excepto|salvo|except|without touching|without cutting|dont touch|don t touch|not touch|leave out)\b/;
/** A follow-up that changes one thing of the last plan: "¿y si son 2M?", "mejor 500 mil". */
const FOLLOW_UP = /^(y|e|mejor|entonces|ok|vale|bueno|pero|and|what about|how about|instead|better|then|si|que tal|y si|and if)\b/;
/** An amount a month, not a total: "500 mil al mes", "300k mensuales". */
const MONTHLY = /\b(al mes|mensual|mensuales|mensualmente|cada mes|por mes|a month|per month|monthly|each month|every month)\b/;
const HOW_MUCH_CAN = /\b(cuanto (puedo|podria|alcanzo|logro|junto|ahorro)|how much (can|could|would) i)\b/;
/** "Lo quiero…", "necesito…": a wish with a term but no amount yet. */
const WANT = /\b(quiero|lo quiero|la quiero|necesito|me gustaria|want|need|would like)\b/;
/**
 * What's already saved, not this month's saving or a plan: "mis ahorros",
 * "el ahorro total", "los bolsillos", "¿cuánto tengo ahorrado?".
 */
const SAVINGS = /\b(mis? ahorros?|ahorros? total\w*|total (de )?(mis )?ahorr\w*|ahorros? acumulad\w*|total ahorrado|tengo ahorrad\w*|llevo ahorrad\w*|bolsillos?|saldo a favor|my savings|total savings|savings total|saved so far|have i saved|do i have saved|pockets?)\b/;
const SUMMARY = /\b(resumen|como voy|como estoy|como van|como va|mis finanzas|mi plata|mi dinero|summary|how am i doing|my finances|my money|overview)\b/;
/** Money words: a message with none of these (and no amount or category) isn't about the user's finances. */
const FINANCE = /\b(gast\w*|plata|dinero|pesos|ahorr\w*|presupuest\w*|pag\w*|deud\w*|ingres\w*|sueldo|salario|quincena|recort\w*|categor\w*|cuenta|tarjeta|money|spend\w*|spent|sav\w*|budget\w*|pay\w*|income|salary|expens\w*|debt\w*|card|finanz\w*|financ\w*|cost\w*|cuesta|cobr\w*|compr\w*|meta|goal|plan)\b/;

/** The last plan the chat answered: what a follow-up changes. */
export interface PlanMemory {
  goal: number | null;
  months: number | null;
  exclude?: string[];
  perMonth?: true;
}

function planIntent(goal: number | null, months: number | null, exclude: readonly string[] = [], perMonth = false): Intent {
  return {
    kind: 'plan', goal, months,
    ...(exclude.length ? { exclude: [...new Set(exclude)] } : {}),
    ...(perMonth && goal !== null ? { perMonth: true as const } : {}),
  };
}

/**
 * The message's intent. Investments first (only spending and saving are
 * answered), then greetings, then follow-ups to the last plan, then the
 * specific questions, then plans. `prev`: the last plan, if the chat just
 * gave one, so "no en 20 meses, este mes" or "¿y si son 2M?" change it.
 */
export function classify(
  text: string, categories: readonly Pick<Category, 'id' | 'name' | 'isArchived'>[], today: ISODate, prev: PlanMemory | null = null,
): Intent {
  const s = normalizeMessage(text);
  if (!s) return { kind: 'offTopic' };
  if (has(s, INVEST)) return { kind: 'investments' };
  if (has(s, GREETING)) return { kind: 'greeting' };
  if (has(s, THANKS)) return { kind: 'thanks' };
  // "¿Cuánto tengo en mis ahorros?" (no amount: "ahorrar 3M con mis ahorros" is a plan).
  if (has(s, SAVINGS) && parseAmount(text, today) === null && !has(s, /\b(ahorrar|juntar|reunir|save up)\b/)) return { kind: 'savings' };

  // "al mes" says how often, not for how long: keep it away from the term.
  const monthly = has(s, MONTHLY);
  const bare = monthly ? s.replace(new RegExp(MONTHLY.source, 'g'), ' ') : text;
  const goal = parseAmount(bare, today);
  const term = parseTerm(bare, today);
  const categoryId = categoryIn(text, categories);
  const finance = has(s, FINANCE) || goal !== null || categoryId !== null;
  const exclude = has(s, EXCLUDE) ? categoriesIn(text, categories) : [];

  // "¿Cuánto me queda este mes?" right after a plan is a question, not a new term.
  const question = [LEFT, PENDING, BIGGEST, BUDGETS, SUBS, DELIVERIES, WHY_UP].some((re) => has(s, re));
  // "¿Cuánto puedo ahorrar en 6 meses?" is a new question, whatever came before.
  if (goal === null && term && has(s, HOW_MUCH_CAN)) return planIntent(null, term.months, prev?.exclude ?? []);
  if (prev && !question) {
    const kept = prev.exclude ?? [];
    const per = monthly || (goal === null && !!prev.perMonth) || (goal !== null && !!prev.perMonth && !term);
    if (exclude.length) return planIntent(goal ?? prev.goal, term?.months ?? prev.months, [...kept, ...exclude], per);
    if (goal === null && term) return planIntent(prev.goal, term.months, kept, per);
    if (goal !== null && !term && (monthly || has(s, FOLLOW_UP) || s.split(' ').length <= 4)) return planIntent(goal, prev.months, kept, per);
  }
  if (exclude.length && (has(s, PLAN) || goal !== null)) return planIntent(goal, term?.months ?? null, exclude, monthly);
  if (goal !== null && (has(s, PLAN) || term || monthly)) return planIntent(goal, term?.months ?? null, [], monthly);
  if (goal === null && term && has(s, WANT)) return { kind: 'plan', goal: null, months: term.months };
  if (categoryId && has(s, WHY_UP)) return { kind: 'whyUp', categoryId };
  if (has(s, SUBS)) return { kind: 'subscriptions' };
  if (has(s, DELIVERIES)) return { kind: 'deliveries' };
  // "¿Cómo recorto alimentación?", the per-category button's question: that category.
  if (categoryId && has(s, CUT_WORDS)) return { kind: 'category', categoryId };
  if (has(s, WHERE_SAVE)) return { kind: 'whereSave' };
  if (has(s, PENDING)) return { kind: 'pending' };
  if (has(s, BUDGETS) && !has(s, /\b(dame|arma|armame|crea|hazme|give me|make me|build)\b/)) return { kind: 'budgets' };
  if (has(s, LEFT) && finance) return { kind: 'left' };
  if (has(s, LEFT) && /\b(cuanto|how much)\b/.test(s)) return { kind: 'left' };
  if (has(s, BIGGEST)) return { kind: 'biggest' };
  if (has(s, RIDES) && !categoryId) return { kind: 'rides' };
  if (categoryId === 'cat-transporte' && has(s, /\b(uber|taxi|didi|cabify|indriver)\b/)) return { kind: 'rides' };
  if (has(s, PLAN)) return { kind: 'plan', goal, months: term?.months ?? null };
  if (categoryId) return { kind: 'category', categoryId };
  if (has(s, SUMMARY)) return { kind: 'summary' };
  return finance ? { kind: 'summary' } : { kind: 'offTopic' };
}

/** A plan intent wants the three cards (Suave / Equilibrado / Intenso). */
export function wantsCards(i: Intent): i is Extract<Intent, { kind: 'plan' }> {
  return i.kind === 'plan';
}
