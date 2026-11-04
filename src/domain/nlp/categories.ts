/**
 * Category guess by keyword.
 *
 * This is the FLOOR, not the ceiling: it's only used while the concept
 * index (domain/inference) hasn't learned anything about that concept
 * yet. As soon as the user saves "almuerzo" once with a different
 * category, the index takes over and this table stops having an
 * opinion. That's why it can afford to be crude.
 *
 * The ids are the ones from defaultCategories.ts. If the user deleted
 * that category during onboarding, the caller detects it and doesn't
 * use it.
 */
import { normalizeText } from './numbers';

const WORDS: Array<{ categoryId: string; keywords: string[] }> = [
  { categoryId: 'cat-alimentacion', keywords: [
    'almuerzo', 'comida', 'mercado', 'restaurante', 'cafe', 'desayuno', 'cena',
    'domicilio', 'rappi', 'exito', 'd1', 'ara', 'olimpica', 'carulla', 'jumbo',
    'panaderia', 'supermercado', 'pizza', 'hamburguesa', 'almorzar', 'tienda',
    'lunch', 'dinner', 'breakfast', 'food', 'groceries', 'grocery', 'restaurant', 'coffee', 'snack', 'burger', 'supermarket', 'meal', 'bakery', 'takeout',
  ] },
  { categoryId: 'cat-transporte', keywords: [
    'uber', 'taxi', 'gasolina', 'bus', 'transmilenio', 'parqueadero', 'peaje',
    'didi', 'cabify', 'pasaje', 'metro', 'combustible', 'lavada', 'monteria',
    'parking', 'toll', 'fuel', 'gasoline', 'train', 'subway', 'ride', 'flight', 'car wash',
  ] },
  { categoryId: 'cat-suscripciones', keywords: [
    'netflix', 'spotify', 'disney', 'hbo', 'max', 'youtube', 'icloud', 'prime',
    'suscripcion', 'plan celular', 'chatgpt',
    'subscription', 'phone plan',
  ] },
  { categoryId: 'cat-entretenimiento', keywords: [
    'cine', 'bar', 'concierto', 'teatro', 'fiesta', 'salida', 'cerveza',
    'discoteca', 'juego', 'videojuego',
    'movie', 'movies', 'cinema', 'concert', 'party', 'beer', 'drinks', 'game', 'games', 'video game',
  ] },
  { categoryId: 'cat-hogar', keywords: [
    'arriendo', 'administracion', 'internet', 'wifi', 'aseo', 'muebles',
    'ferreteria', 'homecenter', 'hogar',
    'rent', 'furniture', 'cleaning', 'home', 'hardware store',
  ] },
  { categoryId: 'cat-servicios', keywords: [
    'luz', 'agua', 'gas', 'energia', 'celular', 'factura', 'recibo', 'epm',
    'acueducto', 'telefono', 'claro', 'movistar', 'tigo',
    'electricity', 'water', 'bill', 'phone bill', 'power',
  ] },
  { categoryId: 'cat-salud', keywords: [
    'drogueria', 'farmacia', 'medico', 'eps', 'medicina', 'odontologo',
    'cruz verde', 'locatel', 'gimnasio', 'gym', 'consulta',
    'pharmacy', 'drugstore', 'doctor', 'medicine', 'dentist', 'health',
  ] },
  { categoryId: 'cat-compras', keywords: [
    'ropa', 'zapatos', 'amazon', 'mercadolibre', 'falabella', 'zara', 'regalo',
    'tecnologia', 'celular nuevo', 'compra',
    'clothes', 'shoes', 'gift', 'shopping', 'new phone',
  ] },
  { categoryId: 'cat-educacion', keywords: [
    'curso', 'universidad', 'matricula', 'libro', 'semestre', 'colegio', 'clase',
    'course', 'university', 'tuition', 'book', 'books', 'school', 'class',
  ] },
  { categoryId: 'cat-deudas', keywords: ['cuota', 'prestamo', 'credito', 'deuda', 'loan', 'debt', 'installment'] },
  { categoryId: 'cat-ahorro', keywords: ['ahorro', 'ahorre', 'cdt', 'inversion', 'savings', 'investment'] },
];

/**
 * Suggested category for a text, or null if no word matches.
 * The longest match wins: "plan celular" before "celular".
 */
export function guessCategory(text: string): string | null {
  const t = normalizeText(text);
  let best: { categoryId: string; length: number } | null = null;

  for (const { categoryId, keywords } of WORDS) {
    for (const key of keywords) {
      // Word boundary so "max" doesn't match inside "maxima".
      const re = new RegExp(`(^|\\s)${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
      if (re.test(t) && (!best || key.length > best.length)) {
        best = { categoryId, length: key.length };
      }
    }
  }
  return best?.categoryId ?? null;
}
