import type { CardColor, PaymentMethod } from '@/domain/types';

/** Background and ink of a card finish (MONEDAS-Y-METODOS.md §2). Every ink keeps contrast on its background. */
export type CardLook = readonly [string, string];

export const CARD_COLORS: Record<CardColor, CardLook> = {
  indigo: ['linear-gradient(135deg,#1B2A78 0%,#2F4FE0 60%,#5B7BFF 100%)', '#FFFFFF'],
  graphite: ['linear-gradient(135deg,#0E0F13 0%,#2A2D38 100%)', '#F1DFAE'],
  wine: ['linear-gradient(135deg,#3A1226 0%,#8C2F52 100%)', '#FFE6EE'],
  green: ['linear-gradient(135deg,#0B3D26 0%,#1B7F4A 100%)', '#E9FFF2'],
  blue: ['linear-gradient(135deg,#06325A 0%,#1670C2 100%)', '#FFFFFF'],
  black: ['linear-gradient(135deg,#000000 0%,#18191D 100%)', '#FFFFFF'],
  gold: ['linear-gradient(135deg,#4A3408 0%,#8E6B22 100%)', '#FFF3D1'],
};

export const CARD_COLOR_KEYS = Object.keys(CARD_COLORS) as CardColor[];

/** The look by type when no color was picked: debit indigo, cash green, credit cards alternate graphite and wine. */
export function defaultCardColor(type: PaymentMethod['type'], creditIndex: number): CardColor {
  return type === 'credit' ? (creditIndex % 2 ? 'wine' : 'graphite') : type === 'cash' ? 'green' : 'indigo';
}
