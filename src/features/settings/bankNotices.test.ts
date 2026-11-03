import { describe, expect, it } from 'vitest';
import { bankWordProblem } from './bankNotices';
import { SMS_BANKS } from './smsBanks';

describe('bankWordProblem (audit 1.4.0 G-1, D-3)', () => {
  it('rejects words shorter than 4 letters', () => {
    expect(bankWordProblem('a')).toBe('short');
    expect(bankWordProblem(' de ')).toBe('short');
    expect(bankWordProblem('')).toBe('short');
  });

  it('rejects words most notifications carry', () => {
    expect(bankWordProblem('Pago')).toBe('common');
    expect(bankWordProblem('BANCO')).toBe('common');
    expect(bankWordProblem('Notificación')).toBe('common');
  });

  it('accepts every listed bank and a real other bank', () => {
    for (const b of SMS_BANKS) expect(bankWordProblem(b.word)).toBeNull();
    expect(bankWordProblem('Bancoomeva')).toBeNull();
  });
});
