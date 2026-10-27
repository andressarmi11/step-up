# Mesa C+G — Front/UX, accesibilidad y rendimiento de front

Auditoría de solo lectura de Step Up (`main`, 1.0.4 en HEAD al auditar; el encargo decía 1.0.3), 26-10-2026.
Expertos: frontend, ui-ux-design, ux-research, mobile, content-copywriting, performance-scalability.
Fuera de alcance: los diálogos de confirmación (ConfirmSheet/confirmAction), que revisa otro equipo.
No se cambió código ni se corrieron tests. El árbol de trabajo tenía cambios sin commitear de otro equipo; no se tocaron.

Gravedad: P0 bloquea · P1 degradación seria · P2 mejora importante · P3 detalle.

## Reglas de producto de Root

| Regla | Estado |
|---|---|
| "Saldo disponible" en vez de "Te queda" | **No se cumple** (C-1) |
| Meses con mayúscula | Se cumple en general (`dateLabel`/`monthName`), con excepciones (C-2) |
| Texto de la UI en mayúscula inicial | Excepciones en etiquetas sueltas (C-3) |
| Claves en ES y EN | Se cumple: 2156 claves en cada idioma y ninguna falta en el otro. No encontré textos hardcodeados en `.tsx` (solo nombres propios: "Step up", "Visa", "Español"/"English") |
| Teclado del dispositivo | Se cumple: no hay teclado propio (`TransactionForm.tsx:365`) |
| Guardar sobre el teclado | **No se cumple en los flujos nuevos** (C-4) |
| Sin clases "ad/ads/advert" | Se cumple (`fab-add` no coincide; hay un test) |
| Sin hex sueltos | Se cumple en `.tsx` (test `noLooseHex`). Excepciones a propósito: Logo, landing y CardNetworkLogo. `cardLooks.ts` queda fuera del test (C-15) |
| Escritorio ≥1100 px solo muestra la landing | Se cumple (`main.tsx` + `DESKTOP_MIN = 1100`, la landing es lazy) |

## Hallazgos

### C-1 · P1 · Sigue apareciendo "Te queda" en vez de "saldo disponible"
- `src/i18n/texts.ts:40` `home.youHaveLeft` "Te queda este mes"; `:46-47` `home.heroLine` / `heroLineNoName` "Te queda en {month}" (es el titular de Inicio, `DashboardScreen.tsx:208,331,585`); `:68` `budgets.youHaveLeft` "Te quedan"; `:695` `login.leftIn`; `:1565` `ai.left` "Te queda {left}."; `:2116` `landing.p.hi`. En EN, "Left for {month}" (`:2263`, `:2898`).
- Además se contradice con el tour (`tour.s1.title` "Tu saldo disponible", `:1868`) y con `pk.note*`/`cf.deleteTxBody`, que ya dicen "saldo disponible".
- **Arreglo:** cambiar esas claves a "Saldo disponible en {Mes}" / "Available balance in {Month}". Revisar `answers.test.ts:50` y los e2e que buscan "Te queda".

### C-2 · P2 · Meses en minúscula
- `texts.ts:1236-1237` `save.projection*` "Proyección a diciembre…"; `:2116` "…en octubre"; `:2147` "Balance de octubre" (landing).
- `DashboardScreen.tsx:502-514`: `dateLine` de escritorio con `Intl` saca "Lunes, 26 de octubre" (solo se pone mayúscula la primera letra). Hoy está oculto por la landing.
- **Arreglo:** "Diciembre"/"Octubre" en los textos; `dateLine` hecho con `monthName()`.

### C-3 · P2 · Etiquetas que se ven sueltas y empiezan en minúscula
- `GroupParts.tsx:105-117` muestra `shared.justYou` "solo tú", `shared.notInvolved` "no participas" y `shared.youLent` "prestaste {amount}" como etiqueta propia de una fila (`texts.ts:1311-1312`).
- También `methods.subDebit`/`subTransfer` "sale al instante" en la tarjeta de la wallet, aunque ahí va después de "Débito · " (válido).
- De las 113 claves ES que empiezan en minúscula, casi todas son trozos de frase; las anteriores no lo son.
- **Arreglo:** "Solo tú", "No participas", "Prestaste {amount}" (y lo mismo en EN).

### C-4 · P1 · Guardar queda detrás del teclado en bolsillos, viajes y métodos de pago
- `NewMovementSheet`, `TransactionForm`, `RecurringRuleForm` y `HelpMeSave` usan `useVisualViewport` para mantener Guardar sobre el teclado.
- Los flujos nuevos no lo usan:
  - `PocketsSheet.tsx:225-231`: el monto tiene `autoFocus` + `inputMode="numeric"`, y el botón principal (`:334`, `:408`) está al final de una hoja con `maxHeight: 88%`.
  - `TripSheet.tsx:91-95,130-133`: monto con autofocus y botón al final (`:159`).
  - `PaymentMethodForm.tsx:159` (cupo): el Guardar de arriba (`SheetTopBar`) se va con el scroll.
  - `CurrencyScreen.tsx:134` (buscador).
- En iOS el teclado tapa el botón.
- **Arreglo:** usar `useVisualViewport` en `TripSheetFrame` (`trips/ui.tsx`), en el marco de `PocketsSheet` y en `BottomSheet` (`settings/ui.tsx:268`), igual que en `NewMovementSheet.tsx:414`. Añadir `enterKeyHint="done"`.

### C-5 · P2 · Hojas sin `aria-modal`
- Hay 19 `role="dialog"` y solo 4 llevan `aria-modal="true"` (ConfirmSheet, Forms, ConsentGate, ChartEditor).
- Les falta a `BottomSheet` (`settings/ui.tsx:276-279`, que usa PaymentMethodForm y todos los de Ajustes), `TripSheetFrame` (`trips/ui.tsx:11-14`), `PocketsSheet.tsx:111-114`, TabBar, QuickEntry, Inbox, ToPay, BudgetAmount, etc.
- Sin él, VoiceOver lee lo que hay debajo aunque `useDialogo` atrape el Tab.
- **Arreglo:** añadir `aria-modal="true"` en cada marco de hoja.

### C-6 · P2 · Tres marcos de hoja copiados
- `BottomSheet` (`settings/ui.tsx:268`), `TripSheetFrame` (`trips/ui.tsx:7`) y el marco en línea de `PocketsSheet.tsx:110-128` son casi iguales, pero cambian `maxHeight` (100dvh−54 / 90% / 88%), el color del fondo (45%/40%) y el token del asa (`--line-strong` / `--handle`).
- Por eso C-4 y C-5 hay que arreglarlos tres veces.
- **Arreglo:** un solo `Sheet` en `components/ui` que traiga `useDialogo`, `aria-modal` y el viewport.

### C-7 · P2 · Botones de menos de 44 px (`--tap` = 44 px)
- `SheetTopBar` Guardar 34 px (`settings/ui.tsx:322`): afecta a todas las hojas de Ajustes y a métodos de pago.
- Cerrar ✕ 30 px (`trips/ui.tsx:69`, `PocketsSheet.tsx:431`); "Lista" de bolsillos 30 px (`PocketsSheet.tsx:246`).
- "Usar por defecto" en la tarjeta, 28 px (`PaymentMethodsScreen.tsx:230-231`).
- "Editar" del viaje, 34 px (`TripsScreen.tsx:134`).
- Botones del tour, 42 px (`GuidedTour.tsx:96,145`).
- Chips de moneda, 38 px (`CurrencyScreen.tsx:189`).
- Cabecera de la tarjeta de la wallet, 24 px (`PaymentMethodsScreen.tsx:216`). La tarjeta entera responde al toque, así que es leve.
- **Arreglo:** `minHeight: var(--tap)` o ampliar la zona de toque con padding o un pseudo-elemento, sin cambiar el aspecto.

### C-8 · P2 · ConsentGate no atrapa el foco
- `ConsentGate.tsx:58-61` tiene `aria-modal` pero no usa `useDialogo`, y renderiza la app debajo (`{children}`, `:31-34`). Con Tab o un teclado externo el foco pasa a la app de detrás.
- `signOut` (`:52`) no tiene catch.
- **Arreglo:** `useDialogo(() => {})` sin cerrar con Escape (o bien `inert` en los hijos mientras se ve), y un catch con mensaje.

### C-9 · P2 · El tour no lleva foco ni semántica de diálogo
- `GuidedTour.tsx:81,113` es un `role="region"` y solo enfoca "Siguiente" (`:70`). El Tab sale a la pantalla de detrás (que tiene `pointerEvents: none`, pero sigue siendo enfocable).
- Los puntos de progreso son `aria-hidden` (`:140`). Comprobar que el texto de `aria-live` (`:127`) diga "Paso X de N".
- **Arreglo:** atrapar el Tab con `useDialogo` y meter "Paso X de N" en el texto vivo.

### C-10 · P2 · Las escrituras de los flujos nuevos fallan en silencio
- Sin try/catch y sin mensaje: `TripSheet.save/remove` (`TripSheet.tsx:44-71`), `AddEarlierSheet.add` (`:41-48`, que además guarda en bucle uno a uno, así que un fallo a medias deja parte asignada), `PocketsSheet` save/remove (`:276-306`, `:349-368`), `PaymentMethodsScreen.handleSave/makeDefault` (`:86-103`) y `CurrencyScreen.addCurrency` (`:72`).
- No hay `unhandledrejection` global, y ErrorBoundary solo captura errores de render.
- **Arreglo:** un wrapper `runSafe(fn, t('error.saveFailed'))` que muestre un toast de error, y una sola transacción Dexie en AddEarlier.

### C-11 · P2 · Detalle de viaje: confunde "cargando" con "vacío"
- `TripsScreen.tsx:121-122`: mientras `useLiveQuery` no ha cargado, o si el viaje no existe, sale "Aún no tienes viajes" con el cuerpo vacío. Hay un parpadeo al entrar, y el texto es falso si el usuario sí tiene viajes.
- **Arreglo:** `undefined` muestra un esqueleto o nada; un viaje inexistente muestra "Este viaje ya no existe" y un enlace a Viajes.

### C-12 · P2 · Contraste de `--text-faint` en claro
- `tokens.css:52` dice 4.57:1 "sobre blanco", pero las pantallas usan `--paper` #F4F5F9: ahí da 4.19:1, y sobre `--surface-sunken` 3.94:1.
- En oscuro, sobre `--surface-sunken`, da 4.29:1.
- Se usa en unos 160 sitios como texto pequeño (12-13 px): títulos de sección, pistas, el `role="status"` de `CurrencyScreen.tsx:167`, etc. No llega a AA (4.5).
- **Arreglo:** oscurecer `--text-faint` claro a ~#646C7C y aclarar el oscuro a ~#858E9E. Medirlo con el mismo script del comentario.

### C-13 · P2 · Lecturas de toda la tabla de movimientos en vivo
- `PaymentMethodsScreen.tsx:70` hace `db.transactions.toArray()` solo para contar usos y el cupo usado. Se pasa entero a cada `WalletCard`.
- `TripsScreen.tsx:37,113,222` y `AddEarlierSheet.tsx:25` usan `filter()`, que recorre todo: no hay índice `tripId` en `src/data/db.ts`.
- Con años de datos, cada cambio vuelve a leer la tabla entera en cada pantalla abierta.
- **Arreglo:** índice `tripId` (nueva versión de Dexie) con `where('tripId')`. Para la wallet, usar `where('paymentMethodId')` o un conteo agregado en el repositorio.

### C-14 · P2 · Bundle inicial: todos los textos y casi todas las pantallas en el chunk principal
- `texts.ts` pesa 246 KB en crudo, con ES + EN + unas 250 claves `landing.*`. Se importa entero en el arranque, aunque el móvil nunca ve la landing y solo usa un idioma.
- `router.tsx:1-30` importa en directo todas las pantallas (Ajustes, Viajes, Métodos de pago, Compartidas, Legal con `documents.ts` de 43 KB…). Solo `AnalyticsScreen` es `lazy`.
- Lo pesado ya está bien hecho: supabase-js, zod, write-excel-file y la landing se cargan con `import()` dinámico.
- **Arreglo:** pasar a `lazy()` las rutas secundarias (Ajustes/*, Viajes, Compartidas, Legal, Créditos). Separar `landing.*` en un archivo que importe solo `Landing.tsx` y, en una segunda fase, cargar el idioma no activo bajo demanda. Medir antes y después con `vite build` + `rollup-plugin-visualizer`.

### C-15 · P3 · `cardLooks.ts` con hex fuera del test
- `payment-methods/cardLooks.ts:7-13`: los colores de tarjeta en hex, que son decorativos y fijos a propósito, no los cubre `noLooseHex` (el test solo mira `.tsx`).
- **Arreglo:** documentar la excepción en el test o moverlos a `tokens.css` como `--card-*`.

### C-16 · P3 · Tarjeta de la wallet: lo que hace el toque no se anuncia
- `PaymentMethodsScreen.tsx:200-222`: la tarjeta abierta se edita al tocarla, pero el botón solo anuncia el nombre y `aria-expanded`. Quien usa lector de pantalla no sabe que un segundo toque edita.
- La wallet tampoco tiene estado vacío si se borran todos los métodos.
- **Arreglo:** con la tarjeta abierta, `aria-label` = "Editar {name}". Añadir `EmptyState` con "Añadir método".

### C-17 · P3 · Detalles de copy
- `trips.emptyBody` usa comillas dobles en el TS (estilo distinto, sin efecto en la UI).
- `AddEarlierSheet.tsx:82`: `fill(t('trips.addN'), { n: picked.size || '' }).trim()` puede dejar "Añadir " con un espacio raro según el texto. Mejor dos claves (`addNone` / `addN`).

## Lo que está bien
- `useDialogo` es sólido: atrapa Tab también en Safari, cierra con Escape y devuelve el foco.
- La regla de no usar teclado propio se cumple.
- ES y EN tienen las mismas 2156 claves.
- Los hex los vigila un test.
- La landing de escritorio es lazy.
- El código pesado (backup, xlsx, supabase-js) se carga bajo demanda.
- ConsentGate muestra el error con `role="alert"`.

## Orden recomendado
1. C-1 y C-4: son reglas de Root y se ven a diario.
2. C-6, que de paso resuelve C-5 y parte de C-7.
3. C-10, C-11 y C-12.
4. C-13 y C-14, midiendo antes y después.
