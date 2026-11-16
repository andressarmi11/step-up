---
project: step-up
type: context
tags: [project, step-up, finanzas-personales]
---

# Step Up — Contexto

## Qué es
App de finanzas personales para Colombia (COP), organizada por quincenas
(periodos de pago desde el 10 y el 25, configurables). Responde en tres
segundos cuánto queda en cada quincena y en el mes. Local-first con cuenta
obligatoria (decisión D9, 2026-11-15): los datos viven en el teléfono y se
sincronizan con Supabase (plan Free); notificaciones push en iPhone y Android.
PWA instalable en iPhone, y app Android/iOS con Capacitor (`android/`, `ios/`, docs/APP_NATIVA.md).

## Stack
React 18 + TypeScript estricto + Vite · Dexie (IndexedDB) · Supabase (Postgres,
Auth, Edge Functions) · Vitest + Playwright · Cloudflare Workers (+ Workers AI) · Capacitor.

## Dónde mirar
- Mapa del código: `graphify-out/GRAPH_REPORT.md` (primero, ahorra tokens).
- Reglas de negocio y decisiones: `docs/CONTEXT.md`, `docs/FINANCIAL_LOGIC.md`.
- Arquitectura: `docs/ARCHITECTURE.md` · Versión e historial: `CHANGELOG.md`.
- Auditorías anteriores: `docs/auditoria/`, `docs/consejo/audits/`.

## Estado actual
Ver la última entrada de `CHANGELOG.md` (la versión vive en `package.json`).
