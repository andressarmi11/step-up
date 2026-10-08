/**
 * Rasteriza la marca (src/components/ui/Logo.tsx) a los PNG que el manifest
 * y iOS exigen — ninguno de los dos acepta SVG para el ícono de inicio.
 *
 * Usa el Chromium de Playwright, que ya está instalado para los e2e, en vez
 * de sumar sharp/resvg solo para esto. Se corre a mano cuando cambia la
 * marca: `node scripts/generar-iconos.mjs` (opcional: `CHROMIUM_PATH=/ruta/chrome`).
 *
 * El SVG está duplicado acá a propósito. Importar el .tsx obligaría a montar
 * React y un bundler dentro de un script de build; son quince líneas de
 * geometría que cambian una vez cada nunca. Si tocas Logo.tsx, tocá esto.
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));

/**
 * La marca 10d ("Área de crecimiento"), variante oscura.
 * `maskable` (y apple-touch) va a sangre: ni el fondo ni el recorte del
 * gráfico llevan esquinas redondeadas, porque Android/iOS recortan solos y
 * si el PNG ya viene redondeado quedan orejas. Los demás llevan el rx 5.5/24
 * del tile.
 */
function svg({ maskable = false } = {}) {
  const rx = maskable ? 0 : 5.5;
  const curva = 'M0 19.5C4 19 6 15 10 14.5S15 9.5 18.5 8.6S22 5 24 4.2';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">
  <defs>
    <clipPath id="su-clip"><rect width="24" height="24" rx="${rx}"/></clipPath>
    <linearGradient id="su-fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6B8AFF" stop-opacity=".95"/>
      <stop offset="1" stop-color="#6B8AFF" stop-opacity=".15"/>
    </linearGradient>
  </defs>
  <rect width="24" height="24" rx="${rx}" fill="#0B0D12"/>
  <g clip-path="url(#su-clip)">
    <path d="M0 6H24M0 12H24M0 18H24" stroke="#6B8AFF" stroke-width=".4" opacity=".25"/>
    <path d="${curva}V24H0Z" fill="url(#su-fill)"/>
    <path d="${curva}" fill="none" stroke="#FFB340" stroke-width="1.7"/>
  </g>
  <circle cx="18.5" cy="8.6" r="2.2" fill="#0B0D12"/>
  <circle cx="18.5" cy="8.6" r="1.4" fill="#FFB340"/>
</svg>`;
}

const salidas = [
  { archivo: 'public/icons/favicon-16.png', px: 16 },
  { archivo: 'public/icons/favicon-32.png', px: 32 },
  { archivo: 'public/icons/favicon-64.png', px: 64 },
  { archivo: 'public/icons/icon-192.png', px: 192 },
  { archivo: 'public/icons/icon-512.png', px: 512 },
  { archivo: 'public/icons/icon-maskable-512.png', px: 512, maskable: true },
  // iOS ignora el redondeo del PNG y recorta él mismo, pero el suyo es un
  // squircle más cerrado: si el PNG ya viene redondeado quedan orejas.
  { archivo: 'public/apple-touch-icon.png', px: 180, maskable: true },
];

// Si el Chromium que fija Playwright no está descargado (p. ej. en un
// contenedor con otra versión en /opt/pw-browsers), CHROMIUM_PATH apunta a
// otro binario. Sin la variable se comporta como siempre.
const navegador = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const pagina = await navegador.newPage();
await mkdir(new URL('public/icons/', new URL(raiz, 'file:')), { recursive: true }).catch(() => {});

for (const { archivo, px, maskable } of salidas) {
  await pagina.setViewportSize({ width: px, height: px });
  await pagina.setContent(
    `<style>html,body{margin:0;padding:0}svg{display:block;width:${px}px;height:${px}px}</style>${svg({ maskable })}`,
  );
  const png = await pagina.locator('svg').screenshot({ omitBackground: true });
  await writeFile(new URL(archivo, new URL(raiz, 'file:')), png);
  console.log('✓', archivo, `${px}×${px}`);
}

await navegador.close();
