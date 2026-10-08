import { describe, expect, it } from 'vitest';
import type { Category } from '@/domain/types';
import { categoryFor } from './shared';
import { sharedCategory } from '@/features/shared/Forms';

const cat = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id, name, icon: 'other', color: '#888', kind: 'expense', isArchived: false, sortOrder: 0, updatedAt: '', ...extra,
});

describe('categories of a shared expense', () => {
  it('stores a seeded category by its key and a custom one as "otros", both with their name', () => {
    expect(sharedCategory(cat('cat-hogar', 'Hogar'))).toEqual({ key: 'hogar', name: 'Hogar' });
    expect(sharedCategory(cat('c-1234-uuid', 'Mascotas'))).toEqual({ key: 'otros', name: 'Mascotas' });
  });

  it('files it under the category with that name, else the seeded one, else Otros', () => {
    const mine = [cat('cat-hogar', 'Hogar'), cat('cat-otros', 'Otros'), cat('c-9', 'Mascotas'), cat('c-in', 'Bonos', { kind: 'income' })];
    expect(categoryFor(mine, 'otros', 'mascotas')).toBe('c-9');
    expect(categoryFor(mine, 'hogar', 'Home')).toBe('cat-hogar');
    expect(categoryFor(mine, 'otros', 'Gatos')).toBe('cat-otros');
    expect(categoryFor(mine, 'hogar')).toBe('cat-hogar');
    // Never an income category, never an archived one.
    expect(categoryFor(mine, 'otros', 'Bonos')).toBe('cat-otros');
    expect(categoryFor([cat('c-9', 'Mascotas', { isArchived: true }), cat('cat-otros', 'Otros')], 'otros', 'Mascotas')).toBe('cat-otros');
  });
});
