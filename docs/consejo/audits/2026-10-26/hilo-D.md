# Auditoría de flujos · Hilo D (flujos 4, 5, 6, 7 y 10)

Fecha: 2026-10-26 · Código en `main` a70ffaf (1.3.1) · Solo lectura: sin cambios de código ni de datos. Consultas a Supabase solo `select`. Pruebas unitarias de los flujos tocados (pockets, backup, sync, recurring, data/local): 144/144 en verde, pero ninguna cubre los hallazgos de abajo.

## Resumen

| Gravedad | Cantidad |
|---|---|
| Crítico | 2 |
| Alto | 2 |
| Medio | 5 |
| Bajo | 4 |

Lo más urgente: **restaurar un respaldo corrompe Mis ahorros y el saldo disponible** (D-1), y con sesión iniciada esa corrupción sube a la nube y llega a todos los dispositivos.

---

## Críticos

### D-1 · Respaldos: importar convierte cada "Sacar" en "Ingresar" y borra el ahorro inicial
- **Flujo:** 7 (respaldos)
- **Qué pasa:** el esquema del respaldo (zod) descarta en silencio los campos que no declara. Al importar se pierden:
  - en movimientos: `savingsOut` (Sacar), `pocketId`, `source` y `sourceLabel` (origen SMS/atajo);
  - en ajustes: `savingsOpening` ("¿Ya lo tenías ahorrado?"), `savingsOpeningSince` e `ignoredMerchants` ("Descartar siempre");
  - en repetidos: `pocketId`.
  Sin `savingsOut`, un retiro de $100.000 pasa a ser un ingreso al ahorro: Mis ahorros sube $200.000 de más por cada retiro, y como `affectsBalance` vuelve a ser verdadero, ese retiro además baja el saldo disponible y entra en Análisis.
- **Con sesión** (`replaceCloud`), todo se sella con `updatedAt = ahora` y gana en la nube: el daño llega a todos los dispositivos.
- **Cómo reproducir:** hacer un Sacar, exportar el JSON, importarlo. Comprobado sin la app: `BackupSchema.parse` sobre un movimiento con `savingsOut: true, pocketId, source` y unos ajustes con `savingsOpening: 500000` devuelve los objetos sin esos campos.
- **Evidencia:** `src/data/backup/schema.ts:30-61` (Settings), `:106-137` (Transaction), `:139-166` (RecurringRule) sin esos campos; `src/data/backup/exportImport.ts:117` (`safeParse`, que recorta por defecto); `src/domain/types.ts` (`savingsOut`, `pocketId`, `affectsBalance`, `countsInAnalytics`).
- **Arreglo propuesto:** declarar todos los campos de `Transaction`, `Settings` y `RecurringRule` en el esquema, y agregar una prueba que compare las llaves del tipo con las del esquema para que no vuelva a pasar. Incluir bolsillos, movimientos entre bolsillos y planes de ahorro en el respaldo (lo pendiente ya sabido), y al importar limpiar `savingsPockets` y `savingsMoves`, que hoy quedan con los datos viejos.
- **Versión:** parche.

### D-2 · Respaldos con sesión: lo borrado después del respaldo vuelve solo en este dispositivo y puede trabar la sincronización
- **Flujo:** 7 y 4
- **Qué pasa:** `importBackup` no toca las lápidas (`deletions`) que ya existían. Si el respaldo trae un movimiento, una categoría, un método o un repetido que se borró después, se restaura en el dispositivo, pero:
  - el push lo salta porque su id tiene lápida, así que nunca sube y los otros dispositivos no lo ven;
  - si es una **categoría** (o un método), sus movimientos sí suben con `updatedAt = ahora`, pero la categoría no existe en la nube. La llave foránea `transactions(user_id, category_id) → categories` rechaza el lote, `upsertMany` lanza el error y **cada ciclo de sincronización falla de ahí en adelante**.
- **Cómo reproducir:** exportar el respaldo, borrar una categoría con movimientos, restaurar el respaldo con sesión iniciada y sincronizar.
- **Evidencia:** `src/data/backup/exportImport.ts:147-191` (no borra lápidas para los ids restaurados); `src/data/backup/replaceCloud.ts:69-72` (`already` solo se usa para saltar); `src/data/sync/syncService.ts:445-464` (filtra `deletedCat`/`deletedTx` antes de subir); FK en prod: `transactions.user_id,category_id → categories` (consulta a `pg_constraint`).
- **Arreglo propuesto:** al restaurar con sesión, quitar las lápidas de los ids que trae el respaldo, en local y en la nube (`deleteRemoteTombstones` ya existe), antes del push.
- **Versión:** parche.

## Altos

### D-3 · Repetidos: cambiar la fecha o la categoría de una sola copia pendiente se deshace sola
- **Flujo:** 5
- **Qué pasa:** `categoryDrift` y `dateDrift` corren en cada `materializeRecurringRules` (al abrir la app y al cambiar de mes) y devuelven a la categoría y al día de la regla toda copia **pendiente** del mes actual en adelante. No distinguen una copia que vino mal de otro dispositivo de una que el usuario editó a mano. Ejemplo: el arriendo del día 5 se corre al 8 este mes, sin pagarlo todavía, y al reabrir la app vuelve al 5, con el recordatorio corrido también. Lo mismo pasa con la categoría.
- **Evidencia:** `src/data/local/materialize.ts:149-184`; `src/domain/recurring/propagate.ts:170-215` (solo filtran por `status === 'pending'` y `date >= from`).
- **Arreglo propuesto:** corregir solo las copias sin tocar (`isUntouched` o `updatedAt === GENERATED_AT`), o marcar la copia editada a mano, por ejemplo con `detached: true`.
- **Versión:** parche.

### D-4 · En escritorio, los enlaces de invitación y de "olvidé mi contraseña" abren solo la landing
- **Flujo:** 10 y 4
- **Qué pasa:** en pantallas de 1100 px o más, cualquier ruta muestra solo la landing. Un enlace de invitación (`/u/<código>`) o el correo de restablecer contraseña (`redirectTo: appUrl()`) abierto en el computador nunca llega a `JoinScreen` ni a `NewPasswordScreen`: la invitación no se acepta y el token de recuperación se pierde.
- **Evidencia:** `src/main.tsx:28-38`; `src/app/router.tsx:108` (`u/:code`); `src/features/auth/SignInScreen.tsx:160` y `ChangePasswordScreen.tsx:74` (redirect a la raíz).
- **Arreglo propuesto:** dejar pasar a la app, aun en escritorio, `/u/*` y las URLs con `type=recovery` o `access_token`. Otra opción: que la landing diga "Abre este enlace en tu celular" con un QR del mismo enlace.
- **Versión:** parche.

## Medios

### D-5 · Repetidos en moneda extranjera: las copias pierden la moneda y quedan con la tasa del día en que se creó la regla
- **Flujo:** 5
- **Qué pasa:** `materialize` copia solo `amount`, no `currency`, `originalAmount` ni `fxRate`. Las copias se ven como pesos fijos y nunca muestran "USD 20".
- **Evidencia:** `src/data/local/materialize.ts:221-238`. En prod hay una regla activa en USD 20 (amount 67.338) con 15 copias y **0** con moneda (consulta a `recurring_rules`/`transactions`).
- **Arreglo propuesto:** copiar los campos de moneda a cada copia y convertir con la tasa del día (como hacen los movimientos en otra moneda), o al menos mostrar el original.
- **Versión:** parche.

### D-6 · Bolsillos: la tarjeta de Inicio y la hoja Mis ahorros muestran totales distintos
- **Flujo:** 6
- **Qué pasa:** Inicio muestra Mis ahorros con todo lo planeado hasta fin de mes (`savingsPlannedTotal`, regla de Root del 2026-10-19). La hoja de bolsillos y la barra de colores usan lo de hoy (`savingsTotal`). Con un ahorro repetido más adelante en el mes, la tarjeta dice un número y, al tocarla, la hoja dice otro. Además la hoja usa `savingsOpening` sin respetar `savingsOpeningSince`.
- **Evidencia:** `src/features/dashboard/DashboardScreen.tsx:256-258`; `src/features/pockets/PocketsSheet.tsx:28-36`.
- **Arreglo propuesto:** decidir una regla. Lo más simple es que la hoja muestre "hoy" y la tarjeta diga "planeado" cuando difieran, o que los dos usen la misma.
- **Versión:** parche.

### D-7 · Bolsillos: un bolsillo puede quedar en negativo
- **Flujo:** 6
- **Qué pasa:** el saldo se calcula (filas + movimientos entre bolsillos), y validar que no se saque de más solo protege el momento de sacar o mover. Si después se borra o se baja el Ingresar original, el bolsillo queda negativo. Ejemplo: Ingresar 100 en A, Mover 100 de A a B y borrar el Ingresar deja A en −100 y B en 100. Igual pasa con Sin asignar si se baja "lo que ya tenías". La barra lo esconde (`Math.max(0, …)`), pero la lista muestra el negativo.
- **Evidencia:** `src/features/pockets/balance.ts:19-39`; `PocketsSheet.tsx:47-56`.
- **Arreglo propuesto:** avisar al borrar o editar un ahorro que deja un bolsillo en negativo, o mostrar el negativo en rojo con una opción para cuadrarlo.
- **Versión:** parche.

### D-8 · Borrar la cuenta deja deudas de cuentas compartidas sin saldar y el correo guardado
- **Flujo:** 4
- **Qué pasa:** salir de una cuenta compartida exige saldar todas las monedas, pero `delete_account` no revisa nada. Al borrar el usuario, `shared_members.user_id` queda en null (`on delete set null`): el miembro sigue en el grupo con sus deudas, nadie puede saldarlas por él y su **correo** sigue guardado en `shared_members.email`. Si alguien se registra luego con ese correo, hereda el lugar (las funciones emparejan por correo cuando `user_id is null`).
- **Evidencia:** `supabase/migrations/0021_delete_account.sql:16-26`; FK en prod: `shared_members.user_id → auth.users` con `on delete set null`; `0035_shared_kinds_and_pot.sql:323` (emparejar por correo); `src/features/settings/DeleteAccountScreen.tsx:60-73` (sin chequeo de compartidas).
- **Arreglo propuesto:** antes de borrar, aplicar la misma regla de salir (pendientes saldados) o marcar al miembro como `left` y borrar su correo.
- **Versión:** parche (incluye migración).

### D-9 · Respaldos: no incluyen planes de ahorro y al restaurar se termina el plan activo
- **Flujo:** 7
- **Qué pasa:** `exportAll` no lleva `savingsPlans` y `importBackup` marca como borrado todo plan local y de la nube. Restaurar un respaldo de ayer termina el plan de "Ayúdame a ahorrar" sin avisar.
- **Evidencia:** `src/data/local/localRepository.ts:174-187`; `src/data/backup/exportImport.ts:171-173`; `replaceCloud.ts:131-139`.
- **Arreglo propuesto:** exportar los planes y restaurarlos, o al menos avisarlo en la confirmación de importar.
- **Versión:** parche.

## Bajos

### D-10 · Sync: los movimientos entre bolsillos se leen sin paginar (tope de 1000)
- `listRemote` hace `select('*')` sin `range`, y Supabase corta en 1000 en silencio. Pasado ese número, otro dispositivo no recibe todos los movimientos y este vuelve a subir los que "no vio" en cada ciclo. Hoy en prod: 1 bolsillo y 1 movimiento. Lo mismo pasa con `listCategories`, `listPaymentMethods` y `listRecurringRules`, que por volumen no es un riesgo real.
- **Evidencia:** `src/data/supabase/pockets.ts:37-43`; `supabaseRepository.ts:144-200`.
- **Arreglo:** usar `selectAll` como en movimientos. **Versión:** parche.

### D-11 · Sync: un dispositivo sin abrir más de 170 días resucita categorías, métodos y repetidos borrados en otro
- `goneWhileAway` solo limpia movimientos. Las lápidas del servidor vencen a los 180 días; una categoría borrada en otro dispositivo que este todavía tiene se vuelve a subir (`newerThanRemote` la ve como nueva).
- **Evidencia:** `src/data/sync/syncService.ts:250-252, 329-335, 445-447`.
- **Arreglo:** aplicar la misma regla de `goneWhileAway` a categorías, métodos y reglas cuando el dispositivo está viejo. **Versión:** parche.

### D-12 · Bolsillos borrados siguen recibiendo copias de ahorros repetidos
- Una regla con `pocketId` de un bolsillo borrado sigue generando copias con ese `pocketId`. El saldo cae bien en Sin asignar, pero la regla nunca se actualiza y, si el borrado se deshiciera, el bolsillo recibiría esas copias.
- **Evidencia:** `src/data/local/materialize.ts:235`; `src/data/local/pockets.ts` (`deletePocket` no toca reglas).
- **Arreglo:** al borrar un bolsillo, pasar a `null` el `pocketId` de sus reglas. **Versión:** parche.

### D-13 · Errores de sincronización se muestran en texto técnico
- `setError(e.message)` muestra el mensaje crudo de Supabase o Postgres (en inglés, por ejemplo "insert or update on table … violates foreign key constraint"), que es lo que vería el usuario en el caso D-2.
- **Evidencia:** `src/data/sync/useCloudSync.ts:110-113`.
- **Arreglo:** texto propio en `texts.ts`, con el detalle solo en la consola. **Versión:** parche.

---

## Revisado sin hallazgos
- **Idioma:** todas las llaves de `texts.ts` existen en inglés (0 faltantes). Las 29 iguales en ES y EN son nombres propios o símbolos ("Total", "PayPal", "Step up AI"). No hay textos en español escritos directo en los TSX.
- **Step up AI:** el saldo disponible sale de `calculateMonthBalance` con el mismo ciclo de pago que Inicio, y excluye compartidas, retiros y saldos a favor con `countsInAnalytics`. Coincide con Inicio.
- **Aislamiento de cuentas:** `ensureOwner` borra todo IndexedDB antes del primer sync cuando entra otra cuenta. Borrar la cuenta limpia el dispositivo (`clearLocalDevice`). El resto de tablas borra en cascada.
- **Repetidos:** días 29 a 31 se ajustan al último día del mes (`clampDay`), los ids deterministas evitan duplicados y lo borrado no resucita (lápidas). En prod, las 26 reglas activas mensuales tienen copias en oct/nov, salvo una que empieza en diciembre (correcto).
- **Tour y onboarding:** la bandera del tour va por usuario, y el onboarding espera el primer sync (`firstSyncDone`).

## Qué arreglaría primero
1. D-1 y D-2 juntos (un PR de respaldos, parche): son los únicos que dañan dinero o datos y pueden propagarse a la nube.
2. D-3 (ediciones que se deshacen) y D-4 (enlaces en escritorio).
3. D-5 a D-9 en un segundo lote. D-10 a D-13 cuando se toque esa zona.
