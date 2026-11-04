/**
 * Known brands (Esencial, 10-iconos-de-marcas): when a concept names one,
 * the row shows a tile in the brand's colors instead of the category's.
 * Drawn in the app (a letter or a short word on its color): no logos are
 * downloaded, nothing depends on anyone. Kept in a .ts file because these
 * colors are the brands', not the theme's (noLooseHex only checks .tsx).
 */
export interface Brand {
  id: string;
  name: string;
  /** What the tile says: a letter, a short word or a symbol. */
  mark: string;
  bg: string;
  fg: string;
  /** Matched against the concept, lowercased and without accents. */
  match: RegExp;
}

export const BRANDS: readonly Brand[] = [
  { id: 'netflix', name: 'Netflix', mark: 'N', bg: '#000000', fg: '#E50914', match: /\bnetflix\b/ },
  { id: 'hbo', name: 'HBO Max', mark: 'hbo', bg: '#4B1FA8', fg: '#FFFFFF', match: /\bhbo\b/ },
  { id: 'uber', name: 'Uber', mark: 'Uber', bg: '#000000', fg: '#FFFFFF', match: /\buber\b(?!\s*eats)/ },
  { id: 'ubereats', name: 'Uber Eats', mark: 'Eats', bg: '#06C167', fg: '#000000', match: /\buber\s*eats\b/ },
  { id: 'didi', name: 'DiDi', mark: 'DiDi', bg: '#FF7A2F', fg: '#FFFFFF', match: /\bdidi\b/ },
  { id: 'rappi', name: 'Rappi', mark: 'R', bg: '#FF441F', fg: '#FFFFFF', match: /\brappi\b/ },
  { id: 'spotify', name: 'Spotify', mark: '♫', bg: '#1DB954', fg: '#000000', match: /\bspotify\b/ },
  { id: 'disney', name: 'Disney+', mark: 'D+', bg: '#0E3EA8', fg: '#FFFFFF', match: /\bdisney\b/ },
  { id: 'prime', name: 'Prime Video', mark: 'prime', bg: '#00A8E1', fg: '#FFFFFF', match: /\bprime\b|\bamazon\b/ },
  { id: 'applemusic', name: 'Apple Music', mark: '♪', bg: '#FA2D48', fg: '#FFFFFF', match: /\bapple\s*music\b/ },
  { id: 'icloud', name: 'iCloud', mark: '☁', bg: '#3D9BF5', fg: '#FFFFFF', match: /\bicloud\b/ },
  { id: 'youtube', name: 'YouTube', mark: '▶', bg: '#FF0000', fg: '#FFFFFF', match: /\byoutube\b/ },
  { id: 'exito', name: 'Éxito', mark: 'é', bg: '#FFE500', fg: '#1A1A1A', match: /\bexito\b/ },
  { id: 'juanvaldez', name: 'Juan Valdez', mark: 'JV', bg: '#5B3A22', fg: '#F3E3C3', match: /\bjuan\s*valdez\b/ },
  { id: 'mercadolibre', name: 'Mercado Libre', mark: 'ML', bg: '#FFE600', fg: '#2D3277', match: /\bmercado\s*libre\b/ },
  { id: 'claro', name: 'Claro', mark: 'C', bg: '#DA291C', fg: '#FFFFFF', match: /\bclaro\b/ },
  { id: 'movistar', name: 'Movistar', mark: 'M', bg: '#019DF4', fg: '#FFFFFF', match: /\bmovistar\b/ },
  { id: 'tigo', name: 'Tigo', mark: 'tigo', bg: '#00377B', fg: '#FFFFFF', match: /\btigo\b/ },
  { id: 'bancolombia', name: 'Bancolombia', mark: 'B', bg: '#FDDA24', fg: '#1A1A1A', match: /\bbancolombia\b/ },
  { id: 'nequi', name: 'Nequi', mark: 'N', bg: '#200020', fg: '#E6007E', match: /\bnequi\b/ },
  { id: 'davivienda', name: 'Davivienda', mark: 'D', bg: '#ED1C24', fg: '#FFFFFF', match: /\bdavivienda\b/ },
  { id: 'smartfit', name: 'Smart Fit', mark: 'SF', bg: '#FFC20E', fg: '#1A1A1A', match: /\bsmart\s*fit\b/ },
  { id: 'd1', name: 'D1', mark: 'D1', bg: '#E30613', fg: '#FFFFFF', match: /\bd1\b/ },
  { id: 'ara', name: 'Ara', mark: 'ara', bg: '#E4002B', fg: '#FFFFFF', match: /\bara\b/ },
  { id: 'starbucks', name: 'Starbucks', mark: '★', bg: '#00704A', fg: '#FFFFFF', match: /\bstarbucks\b/ },
  { id: 'mcdonalds', name: "McDonald's", mark: 'M', bg: '#DA291C', fg: '#FFC72C', match: /\bmc\s*donald'?s?\b/ },
];

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** The brand a concept names, or null. "Netflix noviembre" → Netflix. */
export function brandFor(concept: string | undefined | null): Brand | null {
  if (!concept) return null;
  const text = normalize(concept);
  return BRANDS.find((b) => b.match.test(text)) ?? null;
}
