import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// Where the app lives. GitHub Pages serves it under the repo name
// (https://<usuario>.github.io/step-up/); its own domain on Cloudflare Pages
// (https://stepup-finance.com/) serves it at the root, so that build sets
// VITE_BASE=/. Everything else (manifest, service worker, router, links
// Supabase emails) follows from it.
// A build Cloudflare runs itself (Pages sets CF_PAGES, Workers Builds sets
// WORKERS_CI) is also for the root of a domain.
const base = process.env.VITE_BASE || (process.env.CF_PAGES || process.env.WORKERS_CI ? '/' : '/step-up/');

/**
 * GitHub Pages sirve archivos estaticos: /step-up/legal no es un archivo y
 * devolvia 404 en visita fria. Afectaba a TODAS las rutas, no solo a
 * legal — compartir un enlace a cualquier pantalla fallaba. La PWA lo
 * tapaba una vez instalada, via el navigateFallback de Workbox, asi que
 * solo lo veia quien llegaba por primera vez o por un enlace compartido.
 *
 * Pages usa 404.html para cualquier ruta desconocida. Siendo una copia de
 * index.html, la app arranca igual y el router resuelve la URL.
 *
 * (El status sigue siendo 404 para los rastreadores. Para una app privada
 * de finanzas eso da igual; si algun dia importa el SEO, la alternativa es
 * el redirect de spa-github-pages.)
 */
function copiarIndexA404() {
  return {
    name: 'copiar-index-a-404',
    closeBundle() {
      // At the root of its own domain the app is on Cloudflare Pages, which
      // answers unknown routes with index.html and a 200 when there is NO
      // 404.html. Copying it there would turn that into a 404.
      if (base === '/') return;
      const dist = fileURLToPath(new URL('./dist/', import.meta.url));
      copyFileSync(`${dist}index.html`, `${dist}404.html`);
    },
  };
}

/**
 * /version.json with the version being published (audit T-10). The Android
 * app compares it with its own to say a newer one exists, and links the APK
 * only when public/descargas/step-up.apk is there (signed with the
 * distribution key, docs/APP_NATIVA.md).
 */
function versionJson(): Plugin {
  return {
    name: 'version-json',
    apply: 'build',
    generateBundle() {
      const apk = existsSync('public/descargas/step-up.apk') ? 'https://stepup-finance.com/descargas/step-up.apk' : undefined;
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, apk }) + '\n' });
    },
  };
}

/**
 * Content-Security-Policy, build only. GitHub Pages can't send headers, so
 * it goes in a <meta>. The app has no inline scripts and talks to exactly
 * one origin, its Supabase; this is the second wall if an XSS ever slips
 * in — the session lives in localStorage, and without a CSP an injected
 * script could send it anywhere.
 *
 * Not in dev: Vite injects inline scripts there (React refresh) that this
 * would block. frame-ancestors is ignored in a <meta>, so it isn't listed.
 */
function contentSecurityPolicy(): Plugin {
  let supabase = '';
  // Cloudflare Turnstile (sign-in captcha) loads a script and an iframe from
  // here. Only allowed when the build actually has a captcha key.
  let captcha = '';
  return {
    name: 'content-security-policy',
    apply: 'build',
    configResolved(config) {
      supabase = config.env.VITE_SUPABASE_URL ?? '';
      captcha = config.env.VITE_TURNSTILE_SITE_KEY ? ' https://challenges.cloudflare.com' : '';
    },
    transformIndexHtml() {
      const policy = [
        "default-src 'self'",
        `script-src 'self'${captcha}`,
        `frame-src 'self'${captcha}`,
        // React sets style attributes and the charts inline theirs.
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        // open.er-api.com: today's exchange rates (src/lib/fxRates.ts).
        `connect-src 'self' https://open.er-api.com${supabase ? ` ${new URL(supabase).origin}` : ''}`,
        "worker-src 'self'",
        "manifest-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ].join('; ');
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }];
    },
  };
}

// Shown in the footer: the version baked into the code that is RUNNING,
// so after a deploy it's plain whether the phone already has it.
// Bumped by hand in package.json on every change: patch = small fix,
// minor = new feature, major = big overhaul.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base,
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(version),
    // Native push on Android (FCM) turns on by itself once the Firebase
    // config is in the repo: without it, registering crashes the app.
    'import.meta.env.VITE_FCM': JSON.stringify(existsSync('android/app/google-services.json') ? '1' : ''),
  },
  plugins: [
    contentSecurityPolicy(),
    versionJson(),
    react(),
    tailwindcss(),
    VitePWA({
      // The Android/iOS app (VITE_NATIVE=1) ships its files inside: a service
      // worker would only keep old versions around after an app update.
      disable: process.env.VITE_NATIVE === '1',
      // 'prompt': a new deploy waits until the user taps "Recargar" (or closes
      // the app), instead of swapping files under an open sheet (audit FE-13).
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg', 'icons/favicon-16.png', 'icons/favicon-32.png', 'icons/favicon-64.png'],
      manifest: {
        id: base,
        name: 'Step up',
        short_name: 'Step up',
        description: 'Finanzas personales por quincenas, para Colombia.',
        lang: 'es-CO',
        start_url: base,
        scope: base,
        display: 'standalone',
        // El splash usa el --paper oscuro de Esencial (negro puro).
        // El color real de cada tema lo define la app en runtime via
        // prefers-color-scheme (ver index.html).
        background_color: '#000000',
        theme_color: '#000000',
        orientation: 'portrait',
        // "Compartir a Step up" from Android's share sheet (installed app):
        // the text of a bank SMS lands in Por revisar (InboxProvider).
        share_target: {
          action: base,
          method: 'GET',
          params: { title: 'titulo', text: 'compartir' },
        },
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell + assets con cache-first (via el precache de Workbox).
        // No hay llamadas de red propias que cachear todavia (todo es
        // IndexedDB local); esto se revisa de nuevo en la Fase 13.
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        navigateFallback: `${base}index.html`,
        // The signed Shortcuts (public/atajos) are files, not app routes:
        // answering them with index.html gave the router's 404.
        navigateFallbackDenylist: [/\/atajos\//],
        // Sin esto quedan cachés de despliegues viejos apuntando a
        // archivos con hash que ya no existen: el import de Análisis
        // fallaba y la pantalla quedaba en blanco.
        cleanupOutdatedCaches: true,
        // Push lives in its own file (public/push-sw.js): Workbox generates
        // this worker and has no notion of push, so without it every
        // reminder reached the phone and nothing displayed it.
        importScripts: ['push-sw.js'],
      },
      devOptions: { enabled: false },
    }),
    // Despues de VitePWA: necesita el index.html ya procesado.
    copiarIndexA404(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    // The first chunk is ~1 100 KB raw / ~330 KB gzip at 1.6.1, ~180 KB less since audit F-8 (texts in
    // English and the legal texts load on demand). Above this, something heavy
    // slipped back into it: look before raising the number.
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'node',
    globals: true,
    // + the Edge Functions' pure helpers (no Deno APIs, see send-reminders/policy.ts).
    include: ['src/**/*.test.ts', 'supabase/functions/**/*.test.ts', 'worker/**/*.test.ts'],
    // Stylesheets come back empty in tests unless listed: typeAndRadiusScale reads them as text.
    css: { include: [/src\/styles\/.+\.css/] },
  },
});
