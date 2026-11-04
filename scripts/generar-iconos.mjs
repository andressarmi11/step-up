/**
 * Rasteriza la marca (src/components/ui/Logo.tsx) a todos los PNG que piden
 * la app web (manifest, iPhone, favicon), Android e iOS — ninguno acepta SVG
 * para el ícono de inicio.
 *
 * Usa el Chromium de Playwright, que ya está instalado para los e2e, en vez
 * de sumar sharp/resvg solo para esto. Se corre a mano cuando cambia la
 * marca: `node scripts/generar-iconos.mjs` (opcional: `CHROMIUM_PATH=/ruta/chrome`).
 *
 * La geometría (src/components/ui/logoMark.ts) está repetida acá a propósito:
 * importar el .ts obligaría a montar un bundler dentro de un script de build.
 * Si tocas logoMark.ts, toca esto, public/favicon.svg, la landing
 * (src/features/landing/assets/logo-stepup.svg) y los vectores de Android
 * (ic_launcher_monochrome.xml, ic_stat_stepup.xml).
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));

// Las variantes de Logo.tsx. 'blue' es el ícono de inicio: se ve bien sobre
// fondos de pantalla claros y oscuros, y la app web solo admite uno.
const COLORES = {
  blue: { bg: '#2F4FE0', face: '#FFFFFF', dot: '#FFB340' },
  dark: { bg: '#0B0D12', face: '#6B8AFF', dot: '#FFB340' },
  // iOS 18 "tintado": escala de grises sobre fondo negro; el sistema la tiñe.
  tinted: { bg: '#000000', face: '#FFFFFF', dot: '#B8B8B8' },
};

function cara({ face, dot }) {
  return `<circle cx="36" cy="42" r="6.5" fill="${face}"/>
  <g fill="none" stroke="${face}" stroke-linecap="round">
    <path d="M55 40Q62 32 69 39" stroke-width="6.5"/>
    <path d="M27 62C38 74 55 74 70 56" stroke-width="9"/>
  </g>
  <circle cx="75" cy="50" r="7.5" fill="${dot}"/>`;
}

/**
 * `aSangre` (maskable, apple-touch, Android, iOS) va sin esquinas: el sistema
 * recorta solo y si el PNG ya viene redondeado quedan orejas. Los demás llevan
 * el rx 23/100 del tile. `sinFondo` deja solo la cara (capa frontal de Android).
 */
function icono({ variante = 'blue', aSangre = false, sinFondo = false } = {}) {
  const c = COLORES[variante];
  const fondo = sinFondo ? '' : `<rect width="100" height="100" rx="${aSangre ? 0 : 23}" fill="${c.bg}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${fondo}${cara(c)}</svg>`;
}

/** Splash nativo: el ícono (24 % del lado corto) centrado sobre el fondo. */
function splash(w, h, noche) {
  const lado = Math.round(Math.min(w, h) * 0.24);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${noche ? '#0B0D12' : '#F4F5F9'}"/>
  <svg x="${(w - lado) / 2}" y="${(h - lado) / 2}" width="${lado}" height="${lado}" viewBox="0 0 100 100">
    <rect width="100" height="100" rx="23" fill="#2F4FE0"/>${cara(COLORES.blue)}
  </svg></svg>`;
}

const salidas = [
  // App web
  { archivo: 'public/icons/favicon-16.png', px: 16, svg: icono() },
  { archivo: 'public/icons/favicon-32.png', px: 32, svg: icono() },
  { archivo: 'public/icons/favicon-64.png', px: 64, svg: icono() },
  { archivo: 'public/icons/icon-192.png', px: 192, svg: icono() },
  { archivo: 'public/icons/icon-512.png', px: 512, svg: icono() },
  // Maskable: el sistema recorta hasta un círculo del 80 %; la cara cabe.
  { archivo: 'public/icons/icon-maskable-512.png', px: 512, svg: icono({ aSangre: true }) },
  { archivo: 'public/apple-touch-icon.png', px: 180, svg: icono({ aSangre: true }) },
  // iOS nativo: claro, oscuro y tintado (Contents.json los declara).
  { archivo: 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', px: 1024, svg: icono({ aSangre: true }) },
  { archivo: 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-dark.png', px: 1024, svg: icono({ variante: 'dark', aSangre: true }) },
  { archivo: 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-tinted.png', px: 1024, svg: icono({ variante: 'tinted', aSangre: true }) },
];

// Android: ícono clásico (Android 7 y antes) y la capa frontal del adaptativo
// (el fondo es el color ic_launcher_background y el monocromo un vector).
const densidades = { ldpi: 36, mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(densidades)) {
  const res = `android/app/src/main/res/mipmap-${d}`;
  salidas.push(
    { archivo: `${res}/ic_launcher.png`, px, svg: icono() },
    { archivo: `${res}/ic_launcher_round.png`, px, svg: icono().replace('rx="23"', 'rx="50"') },
    { archivo: `${res}/ic_launcher_foreground.png`, px, svg: icono({ sinFondo: true }) },
  );
}

// Splash de Android (mismos tamaños que generó @capacitor/assets) y de iOS.
const splashAndroid = {
  'drawable': [320, 480], 'drawable-night': [320, 480],
  ...Object.fromEntries(Object.entries({ ldpi: [240, 320], mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] })
    .flatMap(([d, [w, h]]) => [
      [`drawable-port-${d}`, [w, h]], [`drawable-port-night-${d}`, [w, h]],
      [`drawable-land-${d}`, [h, w]], [`drawable-land-night-${d}`, [h, w]],
    ])),
};
for (const [carpeta, [w, h]] of Object.entries(splashAndroid)) {
  salidas.push({ archivo: `android/app/src/main/res/${carpeta}/splash.png`, w, h, svg: splash(w, h, carpeta.includes('night')) });
}
for (const escala of [1, 2, 3]) {
  const base = `ios/App/App/Assets.xcassets/Splash.imageset/Default@${escala}x~universal~anyany`;
  salidas.push(
    { archivo: `${base}.png`, w: 2732, h: 2732, svg: splash(2732, 2732, false) },
    { archivo: `${base}-dark.png`, w: 2732, h: 2732, svg: splash(2732, 2732, true) },
  );
}

const navegador = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const pagina = await navegador.newPage();

for (const { archivo, px, w = px, h = px, svg } of salidas) {
  await pagina.setViewportSize({ width: w, height: h });
  await pagina.setContent(
    `<style>html,body{margin:0;padding:0}body>svg{display:block;width:${w}px;height:${h}px}</style>${svg}`,
  );
  const png = await pagina.locator('body>svg').screenshot({ omitBackground: true });
  const destino = new URL(archivo, new URL(raiz, 'file:'));
  await mkdir(dirname(fileURLToPath(destino)), { recursive: true });
  await writeFile(destino, png);
  console.log('✓', archivo, `${w}×${h}`);
}

await navegador.close();
