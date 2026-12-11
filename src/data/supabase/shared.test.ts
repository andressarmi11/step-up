import { describe, expect, it } from 'vitest';
import { sharedErrorCode, snapshotFromJson, withPayAccounts } from './shared';
import { frozenSince } from '@/domain/shared/types';

describe('sharedErrorCode', () => {
  it('reads the shared:<code> the RPCs raise', () => {
    expect(sharedErrorCode({ code: 'P0001', message: 'shared:over_balance' })).toBe('over_balance');
    expect(sharedErrorCode({ message: 'shared:unsettled' })).toBe('unsettled');
  });
  it('a missing function means the migration is not applied', () => {
    expect(sharedErrorCode({ code: 'PGRST202', message: 'Could not find the function public.shared_snapshot' })).toBe('unavailable');
    expect(sharedErrorCode({ code: '42883', message: 'function does not exist' })).toBe('unavailable');
  });
  it('anything else is unknown, never a made-up code', () => {
    expect(sharedErrorCode({ message: 'shared:drop_tables' })).toBe('unknown');
    expect(sharedErrorCode(null)).toBe('unknown');
    expect(sharedErrorCode({ message: 'TypeError: Failed to fetch' })).toBe('offline');
  });
});

describe('snapshotFromJson', () => {
  it('maps the server snake_case into the domain', () => {
    const s = snapshotFromJson({
      groups: [{
        id: 'g1', name: 'Casa', type: 'hogar', currency: 'COP', invite_code: 'ABCD2345', created_at: '2026-10-01T00:00:00Z', me_id: 'm1',
        members: [
          { id: 'm1', user_id: 'u1', email: null, display_name: 'Ana', role: 'admin', status: 'active', pay_info: { bank: 'Nequi', account_type: 'wallet', number: '3001234567' } },
          { id: 'm2', user_id: null, email: 'b@x.co', display_name: 'b', role: 'member', status: 'pending' },
        ],
        expenses: [{
          id: 'e1', concept: 'Mercado', category_key: 'alimentacion', amount: '90000', currency: 'COP', paid_by: 'm1',
          split_mode: 'pct', date: '2026-10-02', created_at: '2026-10-02T10:00:00Z',
          splits: [{ member_id: 'm1', amount: 45000, pct: 50 }, { member_id: 'm2', amount: 45000, pct: 50 }],
        }],
        settlements: [{ id: 's1', from: 'm2', to: 'm1', amount: 45000, currency: 'COP', method: 'nequi', date: '2026-10-03', created_at: '2026-10-03T00:00:00Z' }],
      }],
      invites: [{ member_id: 'm9', group_id: 'g9', group_name: 'Viaje', group_type: 'viaje', inviter_name: 'Leo', member_count: 3 }],
    });
    const g = s.groups[0]!;
    expect(g.meId).toBe('m1');
    expect(g.members[0]!.payAccounts).toEqual([{ bank: 'Nequi', accountType: 'wallet', number: '3001234567' }]);
    expect(g.members[1]!.payAccounts).toEqual([]);
    expect(g.inviteCode).toBe('ABCD2345');
    expect(g.members[1]).toMatchObject({ email: 'b@x.co', status: 'pending', userId: null });
    expect(g.expenses[0]).toMatchObject({ amount: 90000, categoryKey: 'alimentacion', paidBy: 'm1', splitMode: 'pct' });
    expect(g.expenses[0]!.splits[1]).toEqual({ memberId: 'm2', amount: 45000, pct: 50 });
    expect(g.settlements[0]).toMatchObject({ from: 'm2', to: 'm1', method: 'nequi' });
    expect(s.invites[0]).toEqual({ memberId: 'm9', groupId: 'g9', groupName: 'Viaje', groupType: 'viaje', inviterName: 'Leo', memberCount: 3 });
  });
  it('brings the freezes and what fell on frozen days apart (0069)', () => {
    const g = snapshotFromJson({
      groups: [{
        id: 'g1', me_id: 'm1', currency: 'COP',
        freezes: [{ id: 'f1', from: '2026-12-11', to: null, frozen_by: 'm2', thawed_by: null }],
        dormant: [{ id: 'e9', concept: 'Internet', amount: 95000, currency: 'COP', paid_by: 'm1', date: '2026-12-15', kind: 'expense', mine: true }],
      }],
    }).groups[0]!;
    expect(g.freezes).toEqual([{ id: 'f1', from: '2026-12-11', to: null, frozenBy: 'm2', thawedBy: null }]);
    expect(frozenSince(g)).toBe('2026-12-11');
    expect(g.dormant).toEqual([{ id: 'e9', concept: 'Internet', amount: 95000, currency: 'COP', paidBy: 'm1', date: '2026-12-15', kind: 'expense', mine: true }]);
    expect(sharedErrorCode({ message: 'shared:frozen' })).toBe('frozen');
  });
  it('an older server sends no freezes: never frozen', () => {
    expect(frozenSince(snapshotFromJson({ groups: [{ id: 'g1' }] }).groups[0]!)).toBeNull();
  });
  it('takes every active member\'s accounts from shared_pay_accounts (0036)', () => {
    const s = snapshotFromJson({
      groups: [{
        id: 'g1', me_id: 'm1', members: [
          { id: 'm1', status: 'active', pay_info: { bank: 'Nequi', account_type: 'wallet', number: '300' } },
          { id: 'm2', status: 'pending' },
        ],
      }],
    });
    withPayAccounts(s, {
      m1: [
        { bank: 'Nequi', accountType: 'wallet', number: '300' },
        { bank: 'Banco X', accountType: 'intl', number: 'DE00 1234', swift: 'abcd ef12' },
        { bank: '', accountType: 'wise', number: 'yo@correo.co' },
        { bank: '', accountType: 'savings', number: '' },
      ],
      m2: [{ bank: 'Nequi', accountType: 'wallet', number: '301' }],
    });
    expect(s.groups[0]!.members[0]!.payAccounts).toEqual([
      { bank: 'Nequi', accountType: 'wallet', number: '300' },
      { bank: 'Banco X', accountType: 'intl', number: 'DE00 1234', swift: 'ABCDEF12' },
      { bank: 'Wise', accountType: 'wise', number: 'yo@correo.co' },
    ]);
    // Not active: nothing, whatever arrives.
    expect(s.groups[0]!.members[1]!.payAccounts).toEqual([]);
    // Before 0036 (null): the snapshot's account stays.
    expect(withPayAccounts(snapshotFromJson({ groups: [{ id: 'g1', members: [{ id: 'm1', status: 'active', pay_info: { bank: 'Nequi', account_type: 'wallet', number: '300' } }] }] }), null)
      .groups[0]!.members[0]!.payAccounts).toHaveLength(1);
  });
  it('reads the original currency, the category name and the repeating expenses (0024)', () => {
    const s = snapshotFromJson({
      groups: [{
        id: 'g1', currency: 'COP', me_id: 'm1', members: [],
        expenses: [{
          id: 'e1', concept: 'Netflix', category_key: 'otros', category_name: 'Streaming', amount: 80000, currency: 'COP',
          original_currency: 'USD', original_amount: 20, fx_rate: '4000', recurring_id: 'r1', paid_by: 'm1',
          split_mode: 'equal', date: '2026-10-08', created_at: '', splits: [],
        }, {
          id: 'e2', concept: 'Pan', category_key: 'alimentacion', amount: 5000, currency: 'COP', paid_by: 'm1',
          split_mode: 'equal', date: '2026-10-08', created_at: '', splits: [],
        }],
        recurring: [{ id: 'r1', concept: 'Netflix', frequency: 'monthly', start_date: '2026-10-08', next_date: '2026-11-08' }],
      }],
    });
    const g = s.groups[0]!;
    expect(g.expenses[0]).toMatchObject({
      categoryName: 'Streaming', original: { currency: 'USD', amount: 20, rate: 4000 }, recurringId: 'r1',
    });
    expect(g.expenses[1]).toMatchObject({ categoryName: null, original: null, recurringId: null });
    expect(g.recurring).toEqual([{ id: 'r1', concept: 'Netflix', frequency: 'monthly', startDate: '2026-10-08', nextDate: '2026-11-08' }]);
  });
  it('reads what each rule will write next, who wrote each one and the simplified payments (0039)', () => {
    const s = snapshotFromJson({
      groups: [{
        id: 'g1', currency: 'COP', me_id: 'm1', members: [],
        expenses: [{ id: 'e1', concept: 'Pan', category_key: 'alimentacion', amount: 5000, currency: 'COP', paid_by: 'm1',
          split_mode: 'equal', date: '2026-10-08', created_at: '', created_by: 'u-2', splits: [] }],
        recurring: [{
          id: 'r1', concept: 'Netflix', frequency: 'monthly', start_date: '2026-10-08', next_date: '2026-11-08',
          category_key: 'otros', category_name: null, amount: 90000, currency: 'COP', paid_by: 'm1', split_mode: 'equal',
          kind: 'expense', splits: [{ member_id: 'm1', amount: 45000 }, { member_id: 'm2', amount: 45000 }], mine: true,
        }],
        settlements: [{ id: 's1', from: 'm2', to: 'm1', amount: 100, currency: 'COP', method: 'cash', date: '2026-10-09', created_at: '', simplified: true }],
      }],
    });
    const g = s.groups[0]!;
    expect(g.expenses[0]!.createdBy).toBe('u-2');
    expect(g.recurring[0]).toMatchObject({
      mine: true,
      template: { amount: 90000, paidBy: 'm1', splitMode: 'equal', splits: [{ memberId: 'm1', amount: 45000, pct: null }, { memberId: 'm2', amount: 45000, pct: null }] },
    });
    expect(g.settlements[0]!.simplified).toBe(true);
  });
  it('an empty or odd answer is an empty snapshot, and unknown values fall back', () => {
    expect(snapshotFromJson(null)).toEqual({ groups: [], invites: [] });
    const s = snapshotFromJson({ groups: [{ id: 'g', type: 'castillo', members: 'x' }] });
    expect(s.groups[0]).toMatchObject({ type: 'otro', currency: 'COP', members: [] });
  });
});
