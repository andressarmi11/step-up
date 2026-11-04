import { expect, it } from 'vitest';
import { enteredToday, nudgeTimes } from './dailyNudge';

it('¿Anotaste lo de hoy?: la semana que viene, sin hoy si ya entró algo', () => {
  const now = new Date(2026, 10, 4, 18, 0);
  expect(nudgeTimes('20:00', now, false)).toHaveLength(7);
  expect(nudgeTimes('20:00', now, true)[0]!.getDate()).toBe(5);
  expect(nudgeTimes('09:00', now, false)[0]!.getDate()).toBe(5);
  expect(enteredToday([{ createdAt: new Date(2026, 10, 4, 8).toISOString() }], now)).toBe(true);
  expect(enteredToday([{ createdAt: new Date(2026, 10, 3, 23).toISOString() }], now)).toBe(false);
});
