---
proyecto: step-up
fecha: 2026-10-26
experto: costos-optimizacion, cloud-infra, testing-qa, security, product-strategy (PM y PO)
tags: [audit]
---

# Revisión del consejo — PR 1.4.0 (arreglos de la auditoría + día hábil de pago)

## Costos e infraestructura — OK
- **Sin servicios ni APIs nuevas.** Los festivos se calculan en el dispositivo, sin red y sin costo.
- **Supabase (plan gratis):**
  - Tres migraciones pequeñas: 0039 (funciones de Compartidas), 0040 (`delete_account`) y 0041 (una columna `pay_day_shift`).
  - No crean tablas grandes ni cron nuevos.
  - Las lecturas paginadas (D-10) evitan el tope de 1000 filas sin traer más datos de los necesarios.
- **Ingest:** el chequeo de duplicados (C4) consulta `inbox` por usuario, texto y últimos 10 minutos. La tabla es pequeña hoy.
  - P3: crear un índice `(user_id, created_at)` si la bandeja crece.
- **Cliente:**
  - El saldo a favor se recalcula 800 ms después de un cambio en movimientos, con lecturas de Dexie que Inicio ya hace. El costo es de 6 periodos por la cantidad de movimientos, insignificante.
  - La app nativa reprograma recordatorios con `liveQuery`. Tampoco suma costo de red.
- **Orden de despliegue (obligatorio):**
  1. Pegar `pegar-en-supabase-0039-0041.sql`. Es compatible con la app actual, que ignora lo nuevo.
  2. Fusionar el PR (Cloudflare despliega).
  3. Redesplegar `ingest` y `send-reminders`.

## QA — OK
- **typecheck y lint en verde.** Lint queda sin errores, con una advertencia que ya existía.
- **Unitarias:** 1022 de 1022.
- **e2e:** 233 de 233 en Chromium, aislamiento, sincronización y landing, con estas condiciones:
  - Dos fallos de la primera corrida se corrigieron. El 10 se debía a un nombre accesible que chocaba con "Día de pago". El 12 dependía de la fecha en que corría la suite y ahora tiene una fecha fija.
  - La suite de mobile-safari solo corre en CI, porque el contenedor no tiene WebKit.
- **e2e nuevos:**
  - 66: la bienvenida nunca aparece en una cuenta configurada, con red rápida y lenta, dispositivo limpio, recarga y cierre de sesión borrando el teléfono, y sí aparece en una cuenta nueva.
  - 67: día hábil de pago.
  - 40: fecha del SMS revisado días después.
  - 56: salir con repetidos.
  - 63 y 65.
- **Datos viejos y nuevos:**
  - Los respaldos v1 se siguen importando.
  - Settings sin `payDayShift` funcionan igual que antes.
  - Una prueba con `Required<Settings>` rompe el typecheck si un campo nuevo no llega al esquema del respaldo.
  - La app vieja con la base nueva sigue funcionando. La app nueva necesita las migraciones antes (ver el orden).
- **Pendiente para Root en el teléfono:** probar en iPhone (Safari/PWA) y en el APK el inicio de sesión, la bandeja y Cómo te pagan.

## Seguridad — OK
- **Las funciones nuevas o cambiadas siguen el patrón de 0038:**
  - Todas usan `security definer` con `search_path = ''`.
  - Revocan `public` y `anon`, y dan `execute` solo a `authenticated`.
  - Validan la membresía (`shared_is_member` / `shared_my_member`) y la autoría (`not_creator`).
- **`delete_account`** exige `auth.uid()`. Reutiliza `shared_leave`, que falla con deudas, y borra el correo de las cuentas compartidas.
- **El diff no tiene secretos.**
- **`npm audit`:** 2 moderadas que ya existían en react-router 6. Las dos tocan funciones que no usamos (SSR, y `Link` con backslash), y arreglarlas exige un cambio mayor a v7. P3, en un PR aparte.
- **Los enlaces de escritorio `/u/` y de recuperación de contraseña** solo abren rutas de la propia app.

## PM y PO — OK
- **Decisiones aplicadas:** el saldo a favor se encadena con un tope de 6, solo quien creó un gasto lo borra, y no se puede borrar la cuenta con deudas.
- **Trimestre (A6)** queda como está.
- **A3 (tarjeta con pago después del corte en el mismo mes)** no se cambió. Contradice la regla original de Root, que tiene pruebas, y hoy ninguna tarjeta está configurada así. Queda como decisión de Root.
- **Día hábil de pago:**
  - La pregunta es "¿cuándo te pagan?", no "¿trabajas fines de semana?".
  - Por defecto es "Ese día", así que nada cambia sin que la persona lo elija.
  - Aplica a pago quincenal y mensual.
  - Las quincenas no se mueven: mantienen su nombre y sus fechas ("Quincena del 25", del 25 al 9). Solo el salario que llega antes cuenta en la quincena que paga (diseño final de Root, antes del merge).
- **Siguiente fase:** la misma opción en cada repetido (arriendo, servicios) y festivos de otros países si un día salen las tiendas fuera de Colombia.
