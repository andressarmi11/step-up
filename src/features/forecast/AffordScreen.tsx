import { useMemo, useState } from 'react';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { formatMoney } from '@/domain/money/format';
import {
  afford, cardPaymentDate, forecast, installmentPlan, LOOKS_ANNUAL, MAX_MONTHLY_RATE, monthlyFromAnnual, parseRate, periodMoney,
} from '@/domain/period/forecast';
import { calculatePeriod } from '@/domain/period/period';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { NewMovementSheet } from '@/features/movement/NewMovementSheet';
import { Verdict, Kv, Notes, SR, box, chip, fieldLabel } from './parts';
import { useMoneyNow } from './useMoneyNow';

const CUOTAS = [1, 2, 3, 6, 12, 24, 36] as const;
const RATE_KEY = 'stepup.afford.rate';

/** The card's monthly rate this phone remembers, only if it still reads as one (security, mesa 2026-12-14). */
function savedRate(): string {
  try {
    const v = localStorage.getItem(RATE_KEY) ?? '';
    const r = parseRate(v);
    return r !== null && r <= MAX_MONTHLY_RATE ? v : '';
  } catch { return ''; }
}

const group = (digits: string) => (digits ? new Intl.NumberFormat('es-CO').format(Number(digits)) : '');

/**
 * ¿Me alcanza? (1.48.0): a purchase tried out before it's made. Cash today
 * counts like "Hoy llevas" does; cash on the next pay day, or a card's first
 * instalment, is a bill of the period it falls in. Nothing is written
 * unless "Anotarlo" opens Nuevo movimiento and the person saves it there.
 */
const blockTitle = { margin: '0 0 4px', fontSize: 'var(--fs-13)', fontWeight: 500, color: 'var(--text-muted)' } as const;
const blockSub = { margin: '0 0 4px', fontSize: 'var(--fs-13)', lineHeight: 1.4, color: 'var(--text-muted)' } as const;

export function AffordScreen() {
  const t = useT();
  const { today, schedule, methods, rows, base, next, usual, repeating } = useMoneyNow();
  const cards = methods.filter((m) => m.type === 'credit');
  const [digits, setDigits] = useState('');
  const [how, setHow] = useState<'cash' | 'card'>('cash');
  const [when, setWhen] = useState<'today' | 'pay'>('today');
  const [cardId, setCardId] = useState<string | null>(null);
  const [n, setN] = useState(1);
  const [rateText, setRateText] = useState(savedRate);
  const [writing, setWriting] = useState(false);

  const amount = Math.min(Number(digits || 0), Number.MAX_SAFE_INTEGER);
  const card = how === 'card' ? cards.find((c) => c.id === cardId) ?? cards[0] ?? null : null;
  const payDate = card ? cardPaymentDate(card, today) : null;
  const typedRate = parseRate(rateText);
  const rate = typedRate !== null && typedRate <= MAX_MONTHLY_RATE ? typedRate : null;
  const plan = installmentPlan(amount, card ? n : 1, rate);
  const payDay = Number(base.payDay.slice(8));

  const cardKey = payDate ? calculatePeriod(payDate, schedule).key : null;
  const target = !card ? (when === 'today' ? base : next)
    : !cardKey ? null
    : cardKey === base.key ? base : periodMoney(rows, cardKey, today, schedule, repeating);
  // The period's lowest day, with your usual spending: money still to come in doesn't count yet (mesa F6).
  const lowest = useMemo(() => forecast(rows, base, today, usual).lowest, [rows, base, today, usual]);

  // Cash today, or a card paid in this same period: it counts in "Hoy llevas", as Inicio will show.
  // A card paid in a later period leaves today alone (Root, 2026-12-14, option B).
  const spendsToday = card ? cardKey === base.key : when === 'today';
  const later = !!card && !!target && !target.current;
  const result = target && amount > 0 ? afford({ out: plan.first, base: target, spendsToday, usual, lowest }) : null;
  const todayNow = base.perDay - base.spentToday;

  const setRate = (text: string) => {
    const clean = text.replace(/[^\d.,]/g, '').slice(0, 7);
    setRateText(clean);
    const r = parseRate(clean);
    try {
      if (r !== null && r <= MAX_MONTHLY_RATE) localStorage.setItem(RATE_KEY, clean);
      else if (!clean) localStorage.removeItem(RATE_KEY);
    } catch { /* storage blocked: just not remembered */ }
  };
  const asMonthly = typedRate !== null && typedRate > LOOKS_ANNUAL
    ? (monthlyFromAnnual(typedRate) * 100).toFixed(2).replace('.', ',') : null;

  const until = target ? Number(target.payDay.slice(8)) : payDay;
  let note = '';
  if (result) {
    if (result.verdict === 'unknown') note = fill(t('afford.unknownNote'), { day: until });
    else if (result.verdict === 'no') note = fill(t('afford.noNote'), { amount: formatMoney(-result.left) });
    else if (result.today && result.today.after < 0 && result.perDay) note = fill(t('afford.overToday'), { amount: formatMoney(-result.today.after), perDay: formatMoney(result.perDay.after) });
    else if (result.perDay && target && !target.current) note = fill(t('afford.fromNote'), { date: dateLabel(target.start, t, 'long'), amount: formatMoney(result.perDay.after) });
    else note = result.perDay ? fill(t('afford.perDayNote'), { amount: formatMoney(result.perDay.after) }) : fill(t('afford.leftNote'), { amount: formatMoney(result.left), day: until });
    if (card && n > 1 && plan.interest) note += ` ${fill(t('afford.interestNote'), { amount: formatMoney(plan.interest) })}`;
  }

  return (
    <Screen title={t('afford.title')} subtitle={t('afford.subtitle')} back={{ label: t('nav.home'), to: '/' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 24 }}>
        <section style={{ ...box, gap: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={SR}>{t('afford.amount')}</span>
            <input
              data-testid="afford-amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={group(digits)}
              onChange={(e) => setDigits(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12))}
              className="figures"
              style={{
                flex: 1, minWidth: 0, border: 'none', background: 'none', color: 'var(--text)', font: 'inherit',
                fontSize: 40, fontWeight: 500, letterSpacing: '-0.02em', textAlign: 'center', padding: '4px 0', outline: 'none',
              }}
            />
            <span style={{ flex: 'none', height: 32, padding: '0 12px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)', fontSize: 'var(--fs-13)' }}>
              $ COP
            </span>
          </label>
          {cards.length > 0 && (
            <Segmented label={t('afford.how')} value={how} onChange={setHow} tall options={[{ value: 'cash', label: t('afford.cash') }, { value: 'card', label: t('afford.card') }]} />
          )}
          {card && cards.length > 1 && (
            <div>
              <span style={fieldLabel}>{t('afford.whichCard')}</span>
              <div role="radiogroup" aria-label={t('afford.whichCard')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {cards.map((c) => (
                  <button key={c.id} type="button" role="radio" aria-checked={c.id === card.id} onClick={() => setCardId(c.id)} style={chip(c.id === card.id)}>{c.name}</button>
                ))}
              </div>
            </div>
          )}
          {card && !payDate && (
            <p role="note" style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--danger-text)' }}>{fill(t('afford.cardNoDays'), { card: card.name })}</p>
          )}
          {card && payDate && (<>
            <div>
              <span style={fieldLabel}>{t('afford.installments')}</span>
              <div role="radiogroup" aria-label={t('afford.installments')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {CUOTAS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={c === n} onClick={() => setN(c)} className="figures" style={{ ...chip(c === n), minWidth: 44 }}>{c}</button>
                ))}
              </div>
            </div>
            {n > 1 && (
              <div>
                <label htmlFor="afford-rate" style={fieldLabel}>{t('afford.rate')}</label>
                <input
                  id="afford-rate"
                  data-testid="afford-rate"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={t('afford.ratePlaceholder')}
                  value={rateText}
                  onChange={(e) => setRate(e.target.value)}
                  className="figures"
                  style={{ width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 10, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text)', font: 'inherit', fontSize: 'var(--fs-17)' }}
                />
                {asMonthly && (
                  <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
                    {fill(t('afford.rateAnnual'), { rate: asMonthly })}{' '}
                    <button type="button" onClick={() => setRate(asMonthly)} style={{ minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: 'var(--q10-text)', font: 'inherit', fontWeight: 500, cursor: 'pointer' }}>
                      {fill(t('afford.rateUseMonthly'), { rate: asMonthly })}
                    </button>
                  </p>
                )}
              </div>
            )}
          </>)}
          {!card && (
            <div>
            <span style={fieldLabel}>{t('afford.when')}</span>
            <div role="radiogroup" aria-label={t('afford.when')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" role="radio" aria-checked={when === 'today'} onClick={() => setWhen('today')} style={chip(when === 'today')}>{t('afford.today')}</button>
              <button type="button" role="radio" aria-checked={when === 'pay'} onClick={() => setWhen('pay')} style={chip(when === 'pay')}>{fill(t('afford.onPay'), { day: Number(next.start.slice(8)) })}</button>
            </div>
            </div>
          )}
        </section>

        {result ? (
          <Verdict testId="afford-verdict" verdict={result.verdict} title={t(`afford.${result.verdict}`)} note={note} />
        ) : (
          amount === 0 && <p style={{ margin: 0, padding: '0 4px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('afford.enterAmount')}</p>
        )}

        {result && later && (
          <section style={box} data-testid="afford-today">
            <h2 style={blockTitle}>{t('afford.todayBlock')}</h2>
            <p style={blockSub}>{t('afford.todayNoMoney')}</p>
            <Kv label={t('afford.leftToday')} text={`${formatMoney(todayNow)} · ${t('afford.noChange')}`} />
          </section>
        )}

        {result && target && (result.verdict !== 'unknown' || (card && n > 1)) && (
          <section style={box} data-testid="afford-effect">
            <h2 style={blockTitle}>
              {later ? t('afford.onCardPay') : card && payDate ? fill(t('afford.firstOn'), { date: dateLabel(payDate, t, 'long') }) : fill(t('afford.howUntil'), { day: until })}
            </h2>
            {later && payDate && (
              <p style={blockSub} data-testid="afford-pay-range">
                {fill(t('afford.payRange'), { date: dateLabel(payDate, t, 'long'), start: dateLabel(target.start, t), end: dateLabel(target.end, t) })}
              </p>
            )}
            {result.today && <Kv label={t('afford.leftToday')} before={result.today.before} after={result.today.after} />}
            {result.verdict !== 'unknown' && result.perDay && <Kv label={t(spendsToday ? 'afford.perDayTomorrow' : 'afford.perDay')} before={result.perDay.before} after={result.perDay.after} />}
            {result.verdict !== 'unknown' && <Kv label={fill(t('afford.leftUntil'), { day: until })} before={later ? target.free : undefined} after={result.left} />}
            {card && n > 1 && <Kv label={t('afford.cuotaFirst')} text={formatMoney(plan.first)} />}
            {card && n > 1 && <Kv label={t('afford.interest')} text={plan.interest === null ? t('afford.interestUnknown') : formatMoney(plan.interest)} />}
            {card && n > 1 && plan.interest !== null && <Kv label={t('afford.total')} text={formatMoney(amount + plan.interest)} />}
          </section>
        )}

        {result && (
          <button
            type="button"
            data-testid="afford-write"
            onClick={() => setWriting(true)}
            style={{ minHeight: 50, borderRadius: 14, border: 'none', background: 'var(--surface)', color: 'var(--text)', font: 'inherit', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer' }}
          >
            {t('afford.write')}
          </button>
        )}

        <Notes lines={[
          ...(card && n > 1 && plan.interest === null ? [t('afford.rateMissing')] : []),
          ...(card && n > 1 ? [t('afford.cuotaNote'), fill(t('afford.restNote'), { n: n - 1 })] : []),
          t('afford.note'),
        ]} />
      </div>
      {writing && (
        <NewMovementSheet
          onClose={() => setWriting(false)}
          prefill={{
            type: 'expense',
            amountText: String(amount),
            paymentMethodId: card?.id,
            date: !card && when === 'pay' ? next.start : today,
            installments: card ? n : undefined,
          }}
        />
      )}
    </Screen>
  );
}
