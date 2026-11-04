import { describe, expect, it } from 'vitest';
import { brandFor } from './brands';

describe('brandFor', () => {
  it('finds the brand inside the concept, any case and accents', () => {
    expect(brandFor('Netflix noviembre')?.id).toBe('netflix');
    expect(brandFor('UBER')?.id).toBe('uber');
    expect(brandFor('Uber Eats almuerzo')?.id).toBe('ubereats');
    expect(brandFor('Mercado en el Éxito')?.id).toBe('exito');
    expect(brandFor('Café Juan Valdez')?.id).toBe('juanvaldez');
  });

  it('leaves unknown concepts alone', () => {
    expect(brandFor('Mercado')).toBeNull();
    expect(brandFor('Arriendo')).toBeNull();
    expect(brandFor('Para el almuerzo')).toBeNull();
    expect(brandFor('')).toBeNull();
    expect(brandFor(undefined)).toBeNull();
  });
});
