# Changelog

Versions follow [Semantic Versioning](https://semver.org): MAJOR for a
change that breaks existing data or flows, MINOR for new features, PATCH
for fixes only. `package.json` holds the version; the app shows it in
Ajustes and the legal pages. Each change goes under `[Unreleased]` and,
when released, moves to its version with the date.

The numbers repeat in older entries: the project was renumbered more than
once. Entries from an earlier numbering carry `· series N` after their date,
so each heading is unique; the dates are the real ones.

## [Unreleased]

## [1.54.1] — 2026-12-15

### Added

- Préstamos: optional rate (monthly or efectiva anual) and term in months.
  With both, a fixed monthly payment like a bank (French system): the form
  and the loan show Cuota mensual, Intereses and Total con intereses, the
  loan lists its payments by date ("Cuota 2 de 12", "Pagada") and what's
  left counts the interest. Term alone splits the loan in equal parts; rate
  alone shows the month's interest. Recordarle por WhatsApp asks for the
  installment that's due ("la cuota 2 de 12 por $ 94.560, que vence…"). Interest stays out of Análisis like
  every loan movement. Data inside `loans.data` (no migration).
- Préstamos › Me deben: the money can come from a savings pocket. The
  pocket pays it (`fundedAmount`, as in Viajes): Mis ahorros and the pocket
  go down, Te queda doesn't. Each loan says where payments back go:
  Preguntar (default, the pocket preselected), always the pocket or always
  your disponible. Back to the pocket = the income plus an Ingresar of the
  same amount (`loan:<id>:<stamp>:sav`), deleted together.
## [1.54.0] — 2026-12-15

### Added

- Pasar de Mis ahorros a tu disponible (Root's option A, 2026-12-15): Sacar,
  in Mis ahorros, in each pocket and in the + Ahorro, asks "¿A dónde va?":
  "A tu disponible" (the default) or "Solo de mis ahorros" (the old Sacar).
  "A tu disponible" writes an income `fromsav:<uuid>` in the Ahorro
  category: it lowers Mis ahorros and the pocket and raises Te queda of the
  running period; "Puedes gastar hoy" goes up spread over the days left
  (Root's choice). It is no new money: Análisis, budgets, "Hoy llevas", the
  Monday summary, the radar, the renta and "Llegó tu pago" leave it out,
  and Análisis' Ahorro shows the month net of it (Root's choice). ConfirmSheet
  "¿Seguro?" with Mis ahorros, Te queda and Puedes gastar hoy before and
  after; Deshacer at the top. No migration. `pushText.gen.js` changed
  (countsInAnalytics): redeploy `ingest` and `send-reminders`.

## [1.53.1] — 2026-12-15

### Fixed

- "No se pudo sincronizar" on accounts that deleted the default Ahorro
  category in an early version: its old tombstone kept Ahorro off the cloud
  while the app recreates it and every Ingresar points to it, so Postgres
  rejected the whole push of movements (409, FK `transactions_category_fkey`).
  That tombstone is now ignored and lifted, Ahorro goes up again, and a
  movement whose category or card the cloud doesn't have goes up with that
  link empty instead of blocking the account.
- Buzón › Anotar with no category used Compras even if the user had deleted
  it; now Compras, else Otros, else none.

## [1.53.0] — 2026-12-15

### Added

- Radar de gastos (ideas 2026-12-14, idea 5): gasto hormiga (the same place
  6 times or more in 30 days, purchases up to $ 50.000 only: Root's choice), a repeating that went up in the last 60 days,
  and the same paid charge twice the same day. On Inicio at most once a week
  (until opened), and in Análisis › Radar de gastos with "Ya lo vi". Rules on
  the phone, no server.
- Metas con fecha (idea 6): a pocket with a goal takes an optional date
  ("Para cuándo"); Mis ahorros says how much to save each pay to get there,
  and "Llegó tu pago" suggests it when there is no earlier split. The date
  travels inside the pocket's `data` (no migration); backups keep it.
- Resumen para la renta (idea 7): Análisis › Resumen para la renta, only in
  pesos. Income, credit card purchases (cuotas whole, by purchase date) and
  all purchases of 2025 or 2026 against 1.400 UVT (UVT 2025 49.799, 2026
  52.374, rounded to the thousand as DIAN does), with the patrimonio and
  deposits limits as reference. "Te acercas al tope" from 80 %. Orientative,
  not tax advice, said at the top and at the end.
- "Qué cambió" notes for 1.53.

## [1.52.1] — 2026-12-15

### Fixed

- The app's first download was over its 1200 kB limit (1.51 already at 1204
  kB): Movimientos and Inicio's Préstamos row now load in their own chunks
  (1182 kB).

## [1.52.0] — 2026-12-15

### Added

- Préstamos (docs/PRESTAMOS.md): Me deben / Debo with a person who has no
  account, payments back ("Recibí" / "Pagué"), progress, a WhatsApp reminder
  with the text ready (no phone number kept) and a row on Inicio while one is
  open. In Ajustes › Tu plata and the ⋯ menus. Migration 0073 (table `loans`,
  RLS, size checks; `cleanup_expired` purges deleted loans after 180 days).
- The loan's money and each payment are movements (`loan:` ids): they move Te
  queda and the cuadre, never Análisis, budgets, "Hoy llevas" or "Llegó tu
  pago". What you owe sets nothing aside before you pay it (Root's choice).
- Privacy policy lists loans (name, amounts, dates, note). Backups carry them
  (schemaVersion 4).

## [1.51.0] — 2026-12-15

### Added

- Reglas del Buzón (ideas 2026-12-14, idea 3): "Si el comercio dice RAPPI →
  categoría y método". Se crea desde un SMS ("Crear regla para RAPPI") o desde
  la sugerencia "Ya anotaste 3 como …" en Por revisar; "Tus reglas" debajo de
  la lista, con editar y borrar. Solo gastos.
- "Anotar sin preguntar": un SMS de banco que llega después de crear la
  regla se anota solo al abrir la app, por el mismo camino que Anotar
  (repetidos, tarjeta, viajes), con un aviso y Deshacer. Se queda en Por
  revisar si parece repetido, está incompleto, es a futuro o pasa 3 veces el
  mayor de ese comercio en 90 días. Dos teléfonos abiertos no lo anotan dos
  veces; Deshacer no lo vuelve a anotar.
- Migración 0074: `inbox_rules` (RLS, máx. 100 por persona), `inbox.rule_id`;
  el resumen de las 10 a. m. no cuenta lo que se anota solo.
- ingest marca el SMS con la regla y su notificación dice "Se anota sin
  preguntar con tu regla". Redesplegar `ingest` y `send-reminders`.

## [1.50.0] — 2026-12-15

### Added

- Resumen del lunes (idea 8): every Monday at 8 a. m. (Colombia) a push says
  how much was spent last week against the week before and which payments
  fall due this week, with amounts (Root's choice). Same rules as the app:
  card purchases on the day they were made (A-7), a card's purchases due the
  same day are one payment, no savings, loans, carries or "Sacar". Sent only
  when there is something to tell; quiet after 14 days without activity.
  iPhone (Web Push) and Android (FCM). Switch in Ajustes › Notificaciones,
  on by default. Migration 0072 (settings.weekly_summary,
  weekly_summary_targets, Monday cron). Needs send-reminders and ingest
  redeployed (pushText.gen.js changed).

## [1.49.1] — 2026-12-14

### Changed

- Inicio: a card purchase paid in a later period no longer lowers "Puedes
  gastar hoy"; it shows apart as "Con tarjeta hoy $ X · Se paga el …"
  (Root, option B; replaces audit D2 b). A-7 is unchanged.
- ¿Me alcanza? with a card: two blocks, "Hoy" (no change) and "Cuando pagues
  la tarjeta" with its date and period. A card paid in this period counts
  today, like cash, as Inicio does.

### Fixed

- ¿Me alcanza?: the verdict said "desde mañana" for the per day of a later
  period; it now says from which day ("Desde el 25 de Octubre quedan …").
- Novedades 1.48 no longer says card purchases lower what's left today.

## [1.49.0] — 2026-12-14

### Added
- «¿Me alcanza?» (Inicio): antes de comprar, escribes el monto y eliges de
  contado (hoy o el día del pago) o con tarjeta a cuotas. Dice si te alcanza,
  si queda apretado o si no, y cómo quedan «Te queda hoy», lo de cada día y
  lo de la quincena. Con tarjeta usa el ciclo de la tarjeta (la primera cuota
  cae en la quincena de su fecha de pago, A-7), cuota de capital fijo más
  interés (la primera es la más alta) y la tasa al mes que tú pones; si
  parece anual (E.A.) ofrece convertirla. «Anotarlo» abre Nuevo movimiento
  lleno; no se guarda nada solo.
- «Cómo llegas al 25» (Inicio): saldo día a día hasta el próximo pago con lo
  programado (cuentas, la tarjeta agrupada por extracto, ingresos por llegar)
  y tu gasto del día a día (promedio de 6 semanas, sin compras con tarjeta;
  se puede cambiar). Dice si llegas tranquilo, justo o el día que te quedas
  corto. Pasar un pago al próximo pago es solo simulación. Si debes una
  tarjeta vencida de quincenas anteriores, lo dice aparte («Además debes…»).
- Todo se calcula en el teléfono con las mismas cifras de Inicio
  (`domain/period/forecast.ts`, 25 pruebas): no cambian «Puedes gastar
  hoy», el número grande (que ya baja con la tarjeta de hoy, 1.48.0) ni
  A-7. Sin servidor ni migración.

## [1.48.0] — 2026-12-14

Auditoría total 2026-12-14 (mesa de sabios, decisiones D1–D9 de Root).

### Added
- Ajustes › Atajos › «Claves de los Atajos»: cada clave con su último uso
  («Usada hoy», «Nunca se ha usado») y «Borrar» con «¿Seguro?» (SEC-3, D9).
- Cerrar sesión: casilla «Cerrar sesión en todos mis dispositivos» (D9).
  Sin marcarla, cerrar sesión ya solo cierra este dispositivo (supabase-js
  cerraba todas por defecto).
- CI: job de pgTAP que solo corre cuando un PR toca `supabase/migrations` o
  `supabase/tests`; `scripts/pgtap/run.sh` falla con un «not ok» (QA-1).
- Migración 0071: la purga diaria borra los avisos de congelar de más de
  30 días (PRIV-1, D6; Root la pega tras un dump).

### Changed
- «vs la anterior» del Resumen compara con la quincena anterior hasta el
  mismo día mientras la quincena corre (FIN-1, D1).
- El número grande de Inicio también baja con las compras con tarjeta de
  hoy; «Puedes gastar», «Te queda» y la regla A-7 no cambian (FIN-2, D2).
- Filas a menos de 380 px o con Texto grande: el nombre usa todo el ancho
  y hasta dos líneas, el monto baja a la línea del detalle; la fecha del día
  y «En tarjeta» no se cortan; la flecha de «Se paga el…» no queda sola
  (FE-1, D4).
- Ayúdame a ahorrar y Step up AI: cifras abreviadas con su «$»
  («$ 1,8 M», «$ 11 K») (FE-8, D3). «Recibido» sin «+» cuando es 0.
- Phone (WebKit) corre la e2e 72 (número grande) y la 80 en vez de la 77,
  que se saltaba en WebKit (QA-2).

### Fixed
- Repetidos acepta centavos en otra moneda: US$ 9,99 ya no se guarda como
  US$ 10 (FIN-3).
- Recientes no muestra cuotas 2..N ni repetidos con tarjeta antes de su día
  (FIN-5).
- Buzón › Revisados muestra montos de otra moneda con formato (FIN-6).
- Toques de 44 px: «‹ Análisis» y «Cambiar» de Ayúdame a ahorrar,
  interruptores, Presupuestos (nombre, Tope/Meta, stepper), Cristal/
  Translúcida/Sólida y la barra de transparencia, filtros de Revisados
  (FE-2, FE-3).
- «Te pasaste hoy» se anuncia así al lector de pantalla; en inglés
  «Over budget today» (FE-4).
- Nuevo gasto o ingreso de hoy o pasado ya no dice «Te lo recordamos un
  día antes» (FE-5).
- Anillo de foco blanco sobre la tarjeta índigo y nada enfocado queda
  detrás de la barra (FE-6); «$ COP» en oscuro a ≥ 4,6:1 (FE-7).
- Worker: `/api/assistant` y `/api/transcribe` cortan un cuerpo enviado
  por partes al pasar el tope, sin leerlo entero (SEC-2).
- `npm audit fix` sin `--force`: 0 críticas y 0 altas (quedan 4 moderadas
  solo de desarrollo) (SEC-1).

## [1.47.0] — 2026-12-13

### Changed
- Inicio: el número grande de «Puedes gastar hoy» es lo que te queda hoy
  (lo del día menos lo que ya llevas). Si te pasaste, la etiqueta dice
  «Te pasaste hoy» (en rojo) y el número es el exceso. «Hoy llevas X de Y»
  sigue igual debajo. En las tres apariencias (Tarjeta, Al aire, Grafito).

## [1.46.0] — 2026-12-11

### Changed
- unslop en toda la app (auditoría 2026-12-11, D7 opción A; mockup en
  `/mnt/project-files/auditoria-2026-12-11/unslop/`). Reglas de
  github.com/heydamir/unslop:
  - Pesos: ningún 700/800; títulos, cifras grandes, botones y `<b>/<strong>` en 600.
  - Sentence case: las 12 etiquetas en mayúsculas sostenidas (Tema y barra,
    Historial de compartidas, Mover, Pago de tarjeta, Análisis, onboarding,
    Buzón revisados, `Field`) quedan como están escritas, sin espaciado extra.
  - Texto pequeño sin espaciado negativo (`.figures` ya no lo pone).
  - Un solo icono para atrás y "ver más": `Chevron` (Tabler) en lugar de los
    caracteres ‹ ›, también en MonthNav, MiniCalendar, Buzón y la landing.
  - Un formato de cifra: signo pegado al símbolo ("+$ 915.100", "−$ 593.000",
    menos real U+2212) y espacio de no separación entre símbolo y cifra, así el
    "$" nunca queda solo al final de una línea (FE-3). `parseMoney` acepta "−".
  - Grafito con un solo acento (D6 a): botones, enlaces, radios, checks y
    anillos de selección siguen `--action`; el color de la quincena del 10 pasa
    a `--period-10`, que no cambia con el estilo (también avatar y bolsillo índigo).
  - Sin opacidades sueltas en texto: días que vienen en la franja de Grafito
    (FE-6) y filas dormidas de una cuenta congelada (FE-7) usan `--text-muted`.
- "Tu parte" y "Saldar antes en …" empiezan en mayúscula y sin "›" en el texto.
- "Qué cambió" de 1.46.

## [1.45.2] — 2026-12-11

Auditoría total 2026-12-11, PR-2 (pantallas, Novedades y back). Todo lo de
pantalla pasó por unslop. El acento único de Grafito (D6) y el "$" pegado a
la cifra (FE-3) van en el PR de unslop. Decisiones de Root: todas las ★. Migración 0070
(ya aplicada en prod por el conector).

### Arreglado

- **Movimientos a 360-375 px** (FE-1): "Ambas quincenas" ya no queda cortado
  ni tapado; Lista/Calendario bajan a su propia línea cuando no caben.
- **Contraste en Grafito** (FE-2, FE-6): iconos de la barra en claro ≥ 3:1 y
  días que vienen en la franja con el texto atenuado, sin opacidad.
- **Toques de 44 px con datos** (FE-5): filas de movimientos, chips de Inicio,
  "Ver todo", Resumen, "Pago Tarjeta ›", Análisis (Editar, Organizar, Definir,
  Variables/Débito/Crédito), buscador y "Listo" de Moneda, "‹ Inicio" de la AI.
- **Pulido** (FE-7, FE-9, FE-11, FE-12): filas dormidas de congelar sin
  opacidad; Ahorro con su propio ejemplo ("¿Para qué? ej. Viaje") y sin
  recordatorio para hoy o antes; "Cada semana"/"Cada mes" en singular; el "0"
  vacío del monto legible; una ruta que no existe lleva a Inicio; el control
  segmentado igual con "Oscuro" elegido a mano.
- **Novedades al saltar varias versiones** (PRD-1): primero una línea de cada
  versión; la e2e 84 lee la versión de `package.json` (QA-2).
- **send-reminders** deja rastro si fallan los avisos de congelar (BE-1).
  Hay que redesplegar `send-reminders`.
- **Política de privacidad** (LEG-1, D5 a): nombra el aviso de congelar y su
  paso por Firebase. Cambio de redacción: nadie vuelve a aceptar.

### Seguridad

- **0070** (SEC-1): `shared_freezes` y `shared_notices` sin permisos de tabla
  para `anon` ni `authenticated`, con su caso en pgTAP.

### Pruebas

- e2e 76 con datos a 360 px en los tres estilos; e2e 94 de ruta desconocida;
  Phone (WebKit) suma 56, 45, 52, 39 y 42.

## [1.45.1] — 2026-12-11

Auditoría total 2026-12-11, PR-1 (cifras y montos). Decisiones de Root: todas
las ★ (`/mnt/project-files/auditoria-2026-12-11/`).

### Arreglado

- **Inicio › Resumen cuenta como Análisis** (FIN-1, D1 a): "Recibido" ya no
  suma el Saldo a favor (que sale aparte) y "Gastado" deja fuera Ahorro,
  préstamos de compartidas y el Ajuste de cuadre. Solo lo ya pagado.
- **Movimientos recientes** (FIN-2): una compra con tarjeta sale el mismo día
  aunque el extracto no se haya pagado; "Pago tarjeta" no sale en Inicio.
- **Lo que se ve es lo que se guarda** (FIN-3): cambiar de moneda después de
  escribir 4,99 en dólares ya no muestra $ 5 y guarda $ 4.
- **Pegar un monto en el otro formato** (FIN-4): "1.234,56" en dólares es
  1.234,56 y "20.000" es 20.000.
- **Miles con centavos también al editar y en "Valor de la cuota"** (FIN-5):
  "4,99" en una moneda principal con centavos ya no se guarda como 499.
- **Grafito dice "· en tarjeta"** en "Hoy llevas", como Tarjeta y Al aire (FIN-6).

## [1.45.0] — 2026-12-11

### Added
- Aviso de versión nueva (auditoría 2026-12-11, D3; retoma T-10 sin la firma del APK).
  En la web el service worker pasa a modo `prompt`: un deploy nuevo ya no cambia
  los archivos bajo una hoja abierta, sale una barra "Hay una versión nueva de
  Step up" con "Recargar" (44 px), y la app instalada busca deploys cada hora.
  El service worker se registra al arrancar, en cualquier pantalla.
- `/version.json` en cada build; la app Android/iOS lo compara con la suya y
  avisa "Hay una versión nueva de la app (x.y.z)" (sin enlace de descarga hasta
  que haya un APK firmado).
- "Qué cambió" de 1.45.

## [1.44.0] — 2026-12-11

Congelar una cuenta compartida (pedido de Root, 2026-12-11; plan y mesa de
sabios en `/mnt/project-files/compartidas-congelar/`). Migración 0069.

### Agregado

- **Congelar / Descongelar cuenta** (Miembros, con "¿Seguro?"): cualquier
  miembro activo la pausa para todos. Mientras está congelada no se anotan
  repetidos ni movimientos, y nada nuevo aparece en las finanzas de nadie
  ("Puedes gastar", "Te queda", Análisis, presupuestos). Lo que cae en los
  días congelados no se cobra nunca, ni al descongelar.
- Los días congelados son los que quedan estrictamente entre el día en que
  se congeló y el día en que se descongeló: esos dos días cuentan normal.
  Lo que se debía antes se sigue viendo, con la nota "cuenta congelada", y se
  puede saldar.
- Chip "Congelada desde el …" en la cuenta y "Congelada" en la lista; en
  lugar de "Agregar gasto", "Descongelar cuenta". Historial › Congelamientos
  con quién la congeló y descongeló, y lo que no contó.
- Aviso por push a los demás miembros ("Mateo congeló Hogar"), mandado por
  `send-reminders` (hay que volver a desplegarla).
- El servidor manda lo dormido aparte y no manda repetidos mientras está
  congelada, así que las versiones viejas de la app también lo respetan.

## [1.43.1] — 2026-12-11

- En Nuevo movimiento, las monedas con centavos (dólar, euro…) también separan los miles mientras escribes: "20,000.5" en dólares, "20.000,5" en euros. Antes solo el peso lo hacía. La coma o el punto del teclado sirven para los centavos.

## [1.43.0] — 2026-12-11

Método de pago y moneda en Nuevo movimiento, con las opciones que Root eligió el 2026-12-11 (1A, 2A y 3B).

- Método de pago es una lista agrupada (Cuentas, Tarjetas, Otros): cada fila con una tarjetita del color de la billetera, el nombre, el tipo y un check. Un toque elige y vuelve.
- Moneda es una lista con buscador: "Las que usas" con la tasa de hoy y luego "Todas". Se fueron los chips y el "Ver más".
- Junto al monto, la moneda va en una cápsula con el texto en índigo ("$ COP" con una flecha), siempre visible, para que se entienda que ahí se cambia.
- Las subpáginas de la hoja miden lo que muestran: ya no queda un cuerpo vacío.
- Con el teclado abierto se oculta la barra de abajo, que en iPhone se veía detrás de la barra del teclado.

## [1.42.2] — 2026-12-11

Arreglos que Root pidió el 2026-12-11.

### Arreglado

- «Deshacer» sale arriba, en una píldora pequeña bajo la hora, y solo el botón recibe toques: la lista de abajo se puede seguir usando mientras se ve. Vale para todos los «Deshacer», el del Buzón incluido.
- En Grafito el avatar respeta el color que elegiste (el primero era el color de acción, que en Grafito es negro; ahora es el índigo de Step up).
- Ajustes › Barra de navegación: la Transparencia ajusta solo el estilo elegido y ya no salta entre Sólida, Translúcida y Cristal; en Sólida no hay nada que ajustar y no se muestra.
- En Grafito, Inicio muestra los movimientos recientes como los otros estilos; tocar un día en la tira muestra ese día y tocarlo otra vez vuelve a los recientes.

## [1.42.1] — 2026-12-11

Arreglos que Root encontró al probar la 1.42.0.

### Arreglado

- El Saldo a favor se puede cambiar otra vez: tocar «Saldo a favor» en Resumen abre su formulario para escribir la cifra, y la hoja «Qué hacer» del cierre tiene «Cambiar la cifra del saldo a favor».
- Al seleccionar movimientos, el azul llena la fila de borde a borde de la tarjeta, y la barra de abajo queda en tres botones iguales de una línea: Eliminar, Mover y Pagado o Pagados según cuántos elijas (en inglés Delete, Move, Paid).
- Step up AI se abre encima de Inicio y «‹ Inicio» te deja donde estabas; abierto desde el plan, vuelve a Análisis en vez de al plan.
- Ajustes › Mis ahorros y bolsillos abre tus ahorros, no el plan con la AI.
- Viajes abierto desde Ajustes vuelve a Ajustes.

### Cambiado

- Análisis ya no tiene el botón flotante de Step up AI: está en Inicio.
- + › Ahorro es más corto: «Tu ahorro» en una línea, y el bolsillo y «Ya lo tenía ahorrado» pasan a botoncitos (el bolsillo abre su lista), así la hoja no se sube.

## [1.42.0] — 2026-12-11

La app queda como el prototipo, pantalla por pantalla. Todo lo que ya hacía sigue.

### Cambiado
- Barra de abajo: pastilla con el nombre solo en la pestaña activa.
- Inicio sin flechas de mes: saludo con tu avatar, día y nombre, y los botones de
  Step up AI, Compartidas y Buzón. Héroe por estilo (Tarjeta, Al aire, Grafito con
  la tira de días); avisos como filas bajo el héroe; Resumen con Recibido, Gastado,
  Te queda y Saldo a favor; Mis ahorros; Falta pagar; Movimientos recientes con
  Todos, Gastos e Ingresos. Lista y Calendario con cada día en su tarjeta.
- Movimientos: el mes en una tarjeta ‹ Diciembre 2026 › con «Volver a hoy»; lupa con
  la búsqueda y los siete filtros en una sola fila; menú ⋯ con Seleccionar y Viajes;
  Esta quincena / Ambas quincenas junto a Lista y Calendario; cada día en su tarjeta.
  Se quitó «Restante»; cada quincena muestra lo que entró y salió.
- Filas de movimientos: ícono neutro, el monto a la derecha y el círculo de pagado
  al final.
- Análisis: la leyenda del balance con barras, «Tus gráficos» con Editar y
  «Nuevo gráfico» al final.
- Ajustes por grupos del prototipo: Tu plata (con Mis ahorros, Viajes y
  Compartidas), Buzón, Preferencias (Apariencia, Vista de Inicio, Barra de abajo,
  Idioma, Recordatorios, Step up AI, Notificaciones), Tus datos y Legal; íconos
  neutros.

## [1.41.0] — 2026-12-11

Rediseño minimalista (prototipo del 2026-12-10), lotes 1 a 8. Cambia cómo se
ve; todo lo que la app ya hacía sigue igual, con el logo y los íconos de marca.

### Agregado
- Ajustes › Tema y barra › Estilo: Tarjeta (A), Al aire (B) o Grafito (C). Cambia
  el héroe de Inicio, la barra de abajo y el color de los botones principales.
- Inicio: «Puedes gastar hoy» arriba, con los quince días de la quincena (hoy en
  ámbar); «Te queda» pasa a una tarjeta debajo.
- Nuevo movimiento compacto: la moneda se elige tocando el símbolo; fecha, método,
  cuotas y dividir son botones pequeños que abren su página dentro de la hoja
  (‹ Volver, misma altura); Repetir es un botón cuadrado junto a Guardar con
  Cada semana, Cada 2 semanas, Cada mes (día N), Cada año y Personalizar.
- Ingreso sin categoría, con «Es extra» opcional (categoría Extra, creada al usarla).
- Movimientos: Esta quincena o Ambas, cuando el mes tiene dos quincenas.
- Buzón: tocar un aviso completo abre su resumen con Anotar y Editar.
- Editar un movimiento: cambiar el método de pago pregunta antes (diálogo azul).
- Perfil: iniciales o símbolo, con ocho colores (en este teléfono); el correo se
  muestra fijo. Contraseña y Eliminar cuenta con ojito en cada campo.
- Entrar: portada con la tira de días animada (quieta si el teléfono pide menos
  movimiento) y paso a paso en la misma pantalla: correo, luego contraseña o
  «Crear cuenta con este correo». El correo solo nunca dice si tiene cuenta.
- Página web: las pantallas del tutorial con el diseño nuevo, y el teclado del
  teléfono en vez de uno propio.

### Cambiado
- Diálogos: los botones tienen el mismo ancho y se apilan cuando un texto no cabe.
- Botón principal con el color de acción del estilo (`--action`); ámbar más oscuro
  (`--q25-fill`) para que el texto blanco se lea.
- «Hola, Vicent. Te queda en Octubre» con el mes en mayúscula.

### Pruebas
- e2e al día con el paso a paso de Entrar, Repetir, la moneda en el símbolo,
  Dividir como botón y el resumen del Buzón.

## [1.40.1] — 2026-12-10

Prueba Phone (WebKit) en verde otra vez.

### Arreglado

- La × del aviso «Instálala en tu pantalla de inicio» (solo iPhone en Safari) ahora tiene 44 px al dedo, como los demás botones.
- Pruebas: las de monedas (41, 69) bloquean el service worker, que en WebKit hacía saltar el simulador de tasas y traía las reales.

## [1.40.0] — 2026-12-10

Saldo a favor a mano y menos ruido en Inicio (pedido de Root, 2026-12-10).

### Añadido

- El Saldo a favor se puede editar: la app lo propone y, si no es lo que tienes, escribes tu cifra. Desde ahí la app no lo recalcula («Lo pusiste tú»); «Volver a calcularlo» lo devuelve a automático. Columna nueva `transactions.carry_manual` (migración 0068, aditiva).

### Cambiado

- Las filas «Pago tarjeta …» ya no salen en la lista ni el calendario de Inicio: las compras ya están ahí y el pago solo sirve para cuadrar la cuenta. Siguen en Movimientos y en el cuadre con el banco.

### Arreglado

- «Marcar pagado» en Tarjetas guarda primero el «Pago tarjeta»: si salías de la pantalla enseguida, el pago se podía perder (e2e 79 fallaba a veces).

## [1.39.3] — 2026-12-10

### Arreglado

- "No se pudo sincronizar" en cada intento: al subir varios movimientos juntos y uno era un "Sacar" o un retiro a efectivo, los demás llegaban sin `savings_out` y el servidor los rechazaba (columna obligatoria). Ahora cada movimiento manda `savings_out` siempre.

## [1.39.2] — 2026-12-09

Mover, pagar la tarjeta antes y pulido de la auditoría 2026-12-09 (PR 2), con las decisiones ★ de Root (D4, D5, D8).

### Arreglado

- Lo ya pagado no se mueve: su plata ya salió. El formulario dice "Salió la plata · 5 Dic" sin flecha (D4). Un ingreso dice "Entra la plata" / "¿Cuándo entra la plata?" (FE-2).
- "¿Cuándo sale la plata?" muestra siempre el rango de cada quincena, así dos "Quincena del 25" ya no se confunden; el pago de tarjeta dice "Sale de: Quincena del 10 (10 – 24 Oct). Antes: …", que también sirve con un solo pago al mes (FE-3).
- "Pagarla antes" ya no ofrece "Volver al…" si no la habías movido (FE-4). "Otro día…" ignora días pasados aunque el calendario del teléfono los deje elegir (FE-5).
- Varios a la vez: sin "Donde está", "Mover" se activa si alguno cambia y el impacto en Te queda se separa por quincena de origen (FE-6).
- Las opciones se recorren con un solo Tab y las flechas; "Otro día…" es una opción más para el lector de pantalla. "Mover" en la barra de selección ya no usa el icono de deshacer (FE-9).
- Texto grande en 360 px: "Sale la plata" pone el valor debajo en vez de partirlo, y el concepto de un movimiento usa hasta dos líneas (FE-7).
- "Qué cambió" tiene viñetas y, si te saltaste una versión, muestra también sus notas (máximo 4) (FE-8, PRD-1).
- Deshacer un "Mover" devuelve también el recordatorio a su día y no falla en silencio (FE-11). En inglés lo nuevo dice "transaction" (FE-10).
- `send-reminders` deja en el log un fallo de `due_reminders` (BE-2). **Redesplegar `send-reminders`.**

### Quitado

- El APK público de prueba (`/descargas/step-up.apk`, 1.4.1, sin 18+ y que no sube filas largas desde la 0061) (D5, NAT-1).

### Otros

- Migración `0067` (topes de tamaño en `push_subscriptions` y `deletions`, SEC-1) con su deshacer en `supabase/manual/`. La pega Root en el SQL Editor (D8).
- Phone (WebKit) corre también las e2e 18, 83, 84 y 87, y CLAUDE.md pide correrlo antes de cada MINOR (QA-1).
- Manual de usuario con "Money leaves", "Pay it early" y "What's new" (PRD-2).

## [1.39.1] — 2026-12-09

Cifras de plata de la auditoría 2026-12-09 (PR 1), con las decisiones ★ de Root (D1, D2, D3, D7).

### Arreglado

- Inicio › Lista y Calendario dan las mismas cifras que Análisis: "Sacar" ya no sube el Ahorro (D1: Ahorro es lo ingresado en el mes), y Saldo a favor, préstamos de cuentas compartidas, el resto de un pago parcial y el Ajuste de cuadre no cuentan como ingreso o gasto (FIN-1, FIN-5).
- Una compra a cuotas en otra moneda guarda en cada cuota su parte en esa moneda, no el total: abrir una cuota y guardarla ya no la triplica. Si escribes el valor de la cuota del banco, el campo dice que es en tu moneda principal (FIN-2).
- Pasar de dos pagos al mes a uno ya no borra de Te queda lo fijado a la 2.ª quincena, y el Saldo a favor de esa quincena se recalcula con el mes (FIN-3).
- Moneda principal con centavos (USD, EUR, MXN…): "4,99" ya no se guarda como 499. El campo acepta la coma, guarda redondeado y dice "Se guarda como $5" (D2). Un movimiento nuevo abierto antes de cargar los ajustes toma la moneda principal real.
- Mover un repetido y volverlo a su día lo devuelve a la quincena a la que pertenecía (FIN-6). Cambiar la fecha o el método de un movimiento movido quita el día movido (FIN-7). "Sale la plata" con cambios sin guardar los guarda antes de mover (FE-1).
- Dos "Pagué otro monto" del mismo extracto dejan el resto correcto: lo ya pagado se descuenta (FIN-8). Pagar una parte antes de la fecha también pasa la plata a hoy, como "Marcar pagado" (D3, FIN-9). "Lo pagas el …" solo si todo el extracto se movió a ese día (FIN-10).
- Un segundo "Pago tarjeta" solo se anula como repetido si es del mismo monto y se anotó a menos de 24 h del otro (D7, BE-1): dos abonos reales quedan vivos.
- Buzón convierte un SMS en otra moneda con la tasa del día del SMS (FIN-11). El Excel exporta "Sale la plata"; un repetido en dólares movido sigue la tasa del día; Mis ahorros cuenta un Ingresar movido en su día nuevo (FIN-12).

### Interno

- `normalizePeriodKey` (periodo guardado → periodo que existe hoy) en `rangeFromKey`, `resolveRecordPeriod`/`resolveChargePeriod` y `planCarries`. `payOn` manda sobre `quincenaKey` y mover ya no borra la fijación.
- Unitarias nuevas: paridad Inicio/Análisis, cuotas en USD, dos pagos a uno, ida y vuelta de mover, dos pagos parciales, pago repetido, recordatorio con `payOn`, Excel. e2e 87 (FE-1) y 88 (centavos en la moneda principal).

## [1.39.0] — 2026-12-08

Mover un movimiento a otra quincena o mes, incluso el pago de una tarjeta (pedido de Root; diseño de la primera ronda, el recomendado por el consejo).

### Añadido

- Al editar un movimiento, la fila **Sale la plata** (día y quincena) abre **¿Cuándo sale la plata?**: esta quincena, las dos siguientes, la de su fecha ("Como dice el banco" en una tarjeta) u "Otro día…" con el calendario del teléfono. En una compra con tarjeta pregunta si mueves solo esa compra o todo el pago, y antes de confirmar dice cómo cambia Te queda en cada quincena. Lo de una cuenta compartida no se mueve aquí.
- **Mover** en la barra de selección, para varios a la vez.
- **Pago de la tarjeta**: tocar "Pago <tarjeta>" en Movimientos o "Pagarla antes" en Tarjetas abre el pago con "¿Lo pagas antes?" (hoy, cada día de pago antes del vencimiento, otro día o el del banco). Todo el extracto sale de esa quincena, Tarjetas muestra "Lo pagas el …" y el vencimiento del banco no cambia. "Ya la pagué" lo marca como siempre.
- Si marcas pagado un extracto antes de su fecha, la plata pasa sola a la quincena en que pagaste, con Deshacer.
- La fila movida lleva la etiqueta "Del 2 Ene" y donde estaba queda el eco gris "Se movió al …". El recordatorio sigue al día nuevo.
- "Novedades de la versión 1.39" en Inicio cuenta lo nuevo una vez.

### Interno

- Campo `payOn` / columna `transactions.pay_on` (migración 0066, aditiva): manda sobre la fecha de pago del extracto para Te queda, Puedes gastar, Análisis, la lista y recordatorios. Presupuestos siguen por fecha de compra (A-7) y el extracto que se le debe al banco no cambia.

## [1.38.2] — 2026-12-06

### Arreglado

- Una transferencia por QR que el atajo lee dos veces, cortada en sitios distintos pero ambas con el monto ("…$43,500.00 a" y "…$43,500.00"), ya no entra dos veces al Buzón: segundos después es el mismo SMS y queda la lectura más larga. Pide redesplegar `ingest`.

## [1.38.1] — 2026-12-06

The three details left from the 2026-12-05 audit.

### Fixed
- Two phones offline paying the same card statement (BE-6): on sync the
  older payment stays and the repeat is cancelled, so the account isn't
  charged twice; Cuadre con el banco says "Pago repetido" until the next cuadre.
- Two QR payments in a row (FIN-8): a pending entry cut to "Bancolombia: NAME"
  only joins a reading that arrives within 30 seconds; a later SMS, even cut
  the same way, is its own entry. A notice in capitals ("CODIGO DE SEGURIDAD")
  no longer enters the Buzón as a QR payment. Needs `ingest` redeployed.
- Análisis says "Egresos" everywhere: "Ingresos vs. egresos", its legend and
  "Egresos por categoría", and the Balance card on a computer (FE-9).

### Internal
- e2e: the setup fixture waits until "Guardando…" is gone, so a test that
  reloads right after no longer lands on the setup again.

## [1.38.0] — 2026-12-05

Audit 2026-12-05, T-05 to T-09 (Root chose every council recommendation, D1–D9).

### Added
- "Qué cambió" (T-09, PRD-2): once at the top of Inicio after the app moves
  to a new MINOR, with two or three lines; never on a first open or a PATCH.

### Changed
- Inicio › Lista and Calendario (FIN-3, D1 a): Ingresos, Egresos and Ahorro
  are the month's figures exactly as Análisis › Balance counts them (pending
  included, Ahorro apart and what was set aside this month, not the savings
  balance). A figure you can't tap is no longer a dimmed button, and the
  amounts stay on one line with Texto grande on 360 px (FE-8).
- "¿Anotaste lo de hoy?" goes quiet after 14 days with nothing added, and
  comes back once something is (BE-2, D7 a; migration 0065).
- Daily notices on Android expire after 3 hours with normal priority, like the
  web ones (NAT-1), and Android failures are logged.
- Ajustes › Notificaciones: without push on this device the daily notices say
  they won't reach it (FE-2); new intro text.
- Privacy policy (LEG-1, D5 a; D8 a): the two daily notices, FCM delivering
  them, and the iOS Shortcut URL in Supabase's logs. UPDATED moves to
  2026-12-05; no new acceptance asked.
- Análisis › Balance (FE-4, D2 a+b): the ‹ › arrows are there from the start
  and a thin part has a 14 px band to tap; arrows 44 px (FE-5). In the circle a
  trip pocket's share comes out of its category, so the parts add up to 100 %
  (FIN-6).
- Inicio: the ⋯ menu takes focus, keeps Tab inside and closes with Escape
  (FE-3); the grey echo of a card purchase opens Movimientos on its payment
  row, in the colour of its period (FE-7); calendar rows for screen readers
  and a darker "Falta pagar" ring (FE-6).
- react-router 7 (T-08, SEC-3): `npm audit` clean.

### Fixed
- Cuadre con el banco: the toast appears once the cuadre is saved, so a reload
  right after no longer loses it (a flaky e2e found it).
- A push URL like `/\otro.com` no longer opens another site from the Android
  app (SEC-3).
- A QR payment cut before its verb only completes with the QR SMS, not any
  other SMS of the same holder (FIN-8).
- Saves from Inicio's views, Notificaciones and the selection bar show an
  error instead of failing in silence (FE-10).
- Texts: "1 seleccionada", the Lista note, "transactions to confirm" in
  English (FE-9).

### Internal
- `pushText.gen.js` carries only the push texts (35 KB instead of 302 KB) and
  says that both `ingest` and `send-reminders` import it (OPS-1).
- pgTAP for who gets the daily notices (QA-2); CI fails if the first chunk
  passes 1 200 kB (FE-11); `dailyNudge.ts` removed (D9 a); the second spec 82
  is now 83.
- NOTIFICATIONS.md and USER_MANUAL.md cover the daily notices and Inicio's
  views (PRD-1).

## [1.37.2] — 2026-12-05

### Fixed
- Tarjetas (audit 2026-12-05, FIN-1): paying a statement whose purchases
  were partly ticked in Movimientos recorded a "Pago tarjeta" for the
  pending part only, and the cuadre showed a shortfall that wasn't there.
  The payment is now always the whole statement less the payments already
  recorded for it; unticking a purchase and paying again no longer records
  the money twice (FIN-5).
- Movimientos and Inicio › "Marcar pagados" (FIN-4): a selection that leaves
  a card statement paid asks which account paid it, like ticking its last
  purchase, and records the payment.
- Movimientos and Inicio › Lista (FIN-2): the day a card is paid showed its
  purchases twice (the purchases plus the "Pago tarjeta" row) in the day's
  header and the month's total. Card payments, cash withdrawals and "Sacar"
  are listed but no longer summed, as in Análisis.
- Inicio › Calendario (FE-1): between the 1st and the pay day it showed the
  calendar month before, with today grey and without dots. It now draws the
  pay-cycle month its title names, in whole weeks; today carries
  `aria-current`. "Gastaste" no longer counts card payments, withdrawals or
  bills still to pay (FIN-7).

### Docs
- OPERACION: real state of the migrations in prod, `pg_dump` backup without
  Docker, and `supabase/manual/deshacer-0061.sql`.

## [1.37.1] — 2026-11-25

### Fixed
- Inicio › Calendario (Root, 2026-11-24): the ⋯ menu opened under the tab
  bar and the + button and blended into the calendar. It now opens over
  everything with a dimmed background and its own edge, above the ⋯ when
  there's no room below, and "Ver todos los movimientos" fits on one line.

### Changed
- The calendar looks like the first design (0-comparacion.png, Root
  2026-11-24): no "más color, más gasto" fill; one small dot per movement
  under the day (three at most): grey spent, green income, an orange ring
  for what's left to pay. Today, or the day picked, is a black circle.
  Ajustes › Inicio's drawing shows the dots too.

## [1.37.0] — 2026-11-25

### Added
- Inicio in three views (Root, 2026-11-24), chosen in Ajustes › Inicio with
  drawings of each screen (like the iPhone's Apariencia) and in a new last
  step of the welcome, "¿Cómo quieres ver tu Inicio?":
  - Resumen: Inicio as before (the default).
  - Lista: under "Puedes gastar hoy", one row with Ingresos, Egresos and
    Ahorros, then what's left to pay this month and the latest days, with
    the same rows as Movimientos.
  - Calendario: the month big, each day colored by how much was spent, an
    orange ring on days with something to pay and a band on trip days.
    Tapping a day folds the month to its week (swipe for the next one) and
    lists that day; "Ver el mes completo" opens it again.
- In both views a row opens its form, a long press or ⋯ › Seleccionar starts
  the selection bar (Eliminar, Marcar pagados), and ⋯ has Buscar, Viajes,
  the other view and Ver todos. The Buzón and shared accounts stay where
  they are.
- Settings sync `home_view` (migration 0064).

### Fixed
- The welcome's category chips showed the icon's name instead of the icon,
  and the count read "13 selectedIds".
## [1.36.0] — 2026-11-24

### Changed
- Análisis: the first card is now "Balance de <periodo>", a circle of what
  came in (Root, 2026-11-24, design X5). Each spending category takes its
  part in its own color, then Ahorro and what is left (Libre, soft green).
  The middle says only "Libre N%"; under it, the sum that makes the balance:
  Ingresos + / Egresos − / Ahorro − / Pagado con ahorros + / = Balance, in
  whole pesos. Tapping a part (or the ‹ › arrows) lights it and the middle
  says its name, share and amount, with "Ver movimientos" (Ahorro and
  "Otros" open their list; Libre only explains). More out than in: the
  balance in red in the middle and no Libre. It replaces both the balance
  card and "Gastos por categoría" on the phone; desktop keeps its layout.
- A layout saved before 1.36.0 gets this card moved to the top and shown,
  once; after that it stays wherever the user moves it.

## [1.35.0] — 2026-11-24

### Added
- Avisos diarios (Root, 2026-11-24), on by default for anyone with
  notifications, one switch each in Ajustes › Notificaciones, saved in the
  account:
  - 10 a. m. (Colombia): "Tienes N movimientos por confirmar", only if the
    Buzón has entries waiting and one arrived in the last 3 days. The count
    only, no amounts; tapping opens the Buzón.
  - 8 p. m.: "¿Anotaste lo de hoy?", only on a day nothing came in, typed or
    through the Buzón. It now reaches the iPhone too.
- Both are sent by `send-reminders` in a new digest mode, from two daily
  crons (migration 0063: `settings.inbox_digest`, `settings.daily_nudge`,
  `inbox_digest_targets()`, `daily_nudge_targets()`).

### Changed
- "¿Anotaste lo de hoy?" is no longer a local notification of the Android
  app with its own hour: the server sends it at 8 p. m. to every device.

## [1.34.0] — 2026-11-23

### Added
- Movimientos: a credit-card purchase now shows in two places (Root,
  2026-11-23). Where it was bought it's a grey row with a card in a dashed
  ring instead of the circle: it can't be ticked, it adds to nothing, and
  "Se paga el 2 Dic ›" (in the colour of the payment period) takes you to
  where it's paid. There it's a normal row under the payment day ("2 Dic ·
  Pago Mastercard Black", "Compra del 12 Nov") and that's where it's ticked;
  once paid it leaves Pendientes in both. Council reports in
  `docs/consejo/audits/2026-11-23/`.
- Ticking the last pending purchase of a statement in Movimientos asks which
  account paid it, like "Marcar pagado" in Tarjetas (D11 a), so the cuadre
  con el banco still matches. Selecting several and marking them doesn't ask.

### Changed
- The day header no longer adds card purchases made that day (the Restante
  never did): it says "En tarjeta $X" apart. The month's count and +/− count
  card purchases where they're paid. No total, Restante, "Te queda",
  Análisis, budget or cuadre changes; a search still shows each purchase once.

## [1.33.1] — 2026-11-21

### Fixed
- A Bancolombia QR payment SMS ("NAME pagaste $30,000.00 por codigo QR desde
  tu cuenta *7145 a la llave …") that iOS hands to the Shortcut cut before
  its verb ("Bancolombia: ANDRES FELIPE PALACIOS SARMIENTO" and nothing more)
  was dropped by ingest as "not a movement". It now enters Buzón as "Pago QR"
  asking "¿Cuánto fue?", and a longer reading with the amount completes it.
  The holder's name is never taken as the merchant.

## [1.33.0] — 2026-11-16

Audit 2026-11-15 tasks T-12 to T-18 in one release.

### Added
- Ajustes › Tema y barra › "Tamaño del texto: Normal / Grande". Grande makes
  every letter in the app 12.5 % bigger on this phone; pinch zoom stays off.
  The six text sizes are now in rem (`var(--fs-N)`), and a test fails if one
  is written in px again (audit 2026-11-15 FE-4, decision D5).
- Turning "Respuestas con IA" off after accepting leaves its own
  `ai.2-revoked` row in `consents` (LEG-6).
- Repetidos: "Dos veces al mes" with two fixed days (10 and 25, 15 and 30):
  it saves as two monthly repeats, one per day, like the pay in onboarding
  (audit 2026-11-15, FIN-4, decision D12).
- Cuadre con el banco: "Sacar" from savings since the last cuadre comes back
  to accounts or cash, so the expected figure adds it, and the dialog says so
  (FIN-11, decision D10).
- `supabase/functions/ingest/policy.ts`: the function's pure rules
  (validation, caps, duplicate window, push payload, FCM or Web Push) with
  vitest tests (QA-4).

### Changed
- A hand-built iOS Shortcut sends a POST with JSON: Ajustes › Atajos shows the
  address and the three fields, and "Copiar" copies the key. The key and the
  SMS no longer ride in the URL. ingest still takes the old GET, so Shortcuts
  already installed keep working (SEC-4, decision D6).
- The budget sheet has "Cancelar" at the top, the blue save button and a red
  text "Quitar presupuesto", like the other sheets (FE-3).
- The red "Eliminar" button of every confirmation passes AA contrast in the
  light theme (FE-5).
- The toast with "Deshacer" waits while the finger, pointer or keyboard is on
  it, its button is 44 px to the finger, and screen readers announce the first
  message too (FE-6).
- "Marcar … como pagado" no longer says "selected" to VoiceOver (FE-8).
- With two dialogs open, Escape and Tab act only on the top one (FE-7).
- Errors in Sincronizar ahora, Cerrar sesión and the Shortcut keys show a
  plain message instead of "Failed to fetch"; "Ahora mismo", "Hace 3 min"
  start with a capital (FE-12).
- Faster: eight screens share one read of the movements instead of their
  own; Por revisar, the invite screen, "Repartir" and the period recap load
  when opened; 153 unused texts removed, with a test that keeps it so
  (FE-9, FE-10, FE-11).
- After a second update in the same session the app reloads by itself again
  instead of stopping on "La app se actualizó" (FE-13).
- Migration 0062 (Root pastes it in the SQL Editor): drops the old
  `shared_add_expense` and the 15-argument `shared_put_expense`, and takes
  `shared_edit_expense` away from the app (it's still used inside
  `shared_edit_movement`) (BE-6).

### Fixed
- Dictation with several figures: "2 pizzas de 30 mil" is $30.000, "cuota 2
  de 12 por 100 mil" is $100.000; "1 millón 200 mil" and "15 mil 500" are one
  figure; "2 kilos" is no longer 2.000 (FIN-5).
- "12,5 dólares" keeps its cents instead of rounding to 13 (FIN-13).
- A bank SMS with the balance before the amount ("Tu saldo es $1.500.000.
  Compraste $20.000") reads the purchase, not the balance (FIN-12).
- A repeating payment in dollars takes the rate of its day when that day
  comes, instead of the rate of the day the rule was made (FIN-8).
- 4×1000: cancelled rows no longer count; withdrawals and card payments from
  an account do (FIN-10).
- One monthly equivalent for Repetidos and the savings plan; "Cada 2 semanas"
  counts 26 a year, and a custom rule with no valid pattern counts 0 (FIN-14).
- "Saldo a favor" can't be typed by hand any more (the next recount overwrote
  it); the sheet explains where it comes from (FIN-15).
- Sync over the long run (audit 2026-11-15, T-14): savings pockets, their
  moves, trips and savings plans deleted more than 170 days ago are dropped
  on the device instead of being uploaded again after the server purges
  them, and a device away for months no longer brings back one deleted and
  purged elsewhere (BE-2).
- The incremental sync always re-reads two minutes before its cursor and
  moves the cursor by the server's clock, so a row confirmed late is never
  skipped, however long the device was away; rows it already has at the same
  version are dropped. Same for deletions (BE-4).
- Errors in production (T-17): a crash or an unhandled promise rejection is
  reported to the Worker's logs (`POST /api/error`), once per session and
  kind, with no amounts, concepts, email or ids (OPS-5). The privacy policy
  says so in "Registros técnicos".
- The Worker's `/api/*` no longer sends `access-control-allow-origin: *` and
  answers 413 to bodies over the cap (SEC-5).


## [1.31.0] — 2026-11-16

### Added
- Compartidas: "Cambiar enlace" makes a new invite link and the old one stops
  working; "Sacar" takes someone out of the account, with the same
  settled-up rule as leaving; "Invitar de nuevo" brings back someone who left
  or was taken out (audit 2026-11-15, SEC-1, decision D2). Migration 0058.
- Proof of consent after deleting the account: the acceptances are copied to
  `consents_archive` with only a hash of the email, for 2 years (LEG-4, D7).
- `admin_delete_account(uid)` and the "Solicitudes de datos personales"
  procedure in docs/OPERACION.md for requests by email (LEG-2).
- pgTAP tests of the real shared-accounts SQL (`supabase/tests/`, run with
  `npx supabase test db` or `scripts/pgtap/run.sh`) (QA-1, T-04).

### Changed
- Deleting the account is always allowed, even with balances in a shared
  account: they stay frozen under your name for the others to see and settle
  (LEG-1, D1). Migration 0059.
- Opening an old invite link after leaving or being taken out says "Ya no
  estás en esta cuenta" instead of rejoining.
- Privacy policy and "Eliminar tu cuenta" mention the imported bank
  statement, the 40-day purge of AI and dictation counts, the link and
  member controls and the consent archive (LEG-1, LEG-3, LEG-4, LEG-5);
  `UPDATED`/`CONSENT_VERSION` move to 2026-11-15 because what stays after
  deleting the account changed, so everyone accepts again.
- Concepts are capped at 200 characters, notes at 2000 and names at 80 before
  syncing, the same limits migration 0061 adds on the server (SEC-3).

### Fixed
- AI, Claude and dictation quotas can no longer be skipped with parallel
  requests (SEC-2). Migration 0060 also purges usage counts older than 40
  days and old pg_cron history (LEG-3, BE-8).

## [1.30.0] — 2026-11-16

### Added
- Tarjetas: "Marcar pagado" asks which account the payment left and records
  it as a "Pago tarjeta …" movement (audit 2026-11-15, FIN-1b, Root's D11 a).
  It is not spending: "Te queda", Análisis, budgets and "Hoy llevas" ignore
  it, since the purchases already counted; the cuadre con el banco and the
  cash wallet do subtract it, so the cuadre matches without an adjustment and
  the "Pagaste la tarjeta" notice no longer adds that statement again.
  "Solo marcar pagado" keeps the old behaviour. "Pagué otro monto" asks the
  account too.
- Bank SMS: more ways of paying the card are recognised as a card payment
  ("abono a tu tarjeta de credito *1234", "pagaste … a tu T.Cred *6648",
  with the bank's name in between), never as income or a new expense
  (FIN-6). Card purchases ("Compraste … con tu T.Cred") are unchanged.

### Fixed
- Sync between phones: the last cuadre, the pay accounts and the ignored
  merchants are merged field by field (migration 0057, `fields_updated_at`),
  so a theme change made offline on another phone no longer wipes them
  (audit 2026-11-15, BE-3).

## [1.28.0] — 2026-11-15

### Added
- Cuadre con el banco: when a card statement was paid since the last cuadre,
  the dialog says "Pagaste la tarjeta por $X…" and takes it off what was
  expected, so paying the card no longer proposes an "Ajuste de cuadre" that
  takes those purchases out of "Te queda" a second time (audit 2026-11-15,
  FIN-1).
- Your part of a shared expense with no payment method, after the last
  cuadre, no longer counts in the expected figure until it has one (it may
  have gone on a card); the dialog lists them (FIN-9).

### Fixed
- A double tap on Guardar (cuadre, Nuevo movimiento with Repetir, cuotas or
  viaje, and the movement form's Guardar, Duplicar and Eliminar) writes once.
  If the phone can't save, a toast says so and the sheet stays open (FE-1, FE-2).
- Editing a purchase in USD 12,99 keeps 12,99 (it was saved as USD 1.299);
  the amount field takes cents in a foreign currency (FIN-3).
- Deleting a card gives its movements a fresh update time, so the next sync
  sends them without the card (BE-1, client side; the database side is
  migration 0056).
- The repeat every 14 days reads "Cada 2 semanas", not "Quincenal" (FIN-4).

## [1.27.2] — 2026-11-15

### Fixed
Audit 2026-11-15 (T-01, /mnt/project-files/auditoria-2026-11-15/):
- A bank SMS whose amount closes the sentence ("$300,000.00.") is read as
  $300.000, not $30.000.000, in Buzón and in its notification (FIN-2).
- ingest joins two readings only when they are the same SMS: a cut reading
  completes a pending entry only if that one stopped right after its verb and
  the new one carries the amount; a cut SMS after a full one goes in on its
  own with "¿Cuánto fue?". The exact twin window drops from 10 to 2 minutes,
  so two equal messages without a time are two movements (FIN-7).
- The per-minute cap counts every message of the last minute, not only the
  pending ones (SEC-6).

### Added
- `npm run check`: typecheck (app + e2e), lint, unit tests and a check that
  `pushText.gen.js` is up to date. CLAUDE.md asks for it before each push.

## [1.27.1] — 2026-11-10

### Fixed
Shared accounts in Inicio and Movimientos (council audit,
docs/consejo/audits/2026-11-10/compartidas-auditoria.md):
- With a settle day, every expense and payment goes into the first
  settle day on or after its date (that same day included), the same for
  every member whatever their pay days. Muxi Org: 10 Dec now reads "Muxi Org
  te deberá US$15.96" (December's GitHub included), not "Le deberás US$4.04".
- Not simplified, the month's rows are per person ("Mateo te debe", "Le debes
  a Sofía"), so a debt with one person no longer hides another's.
- The category of your row follows the account's (an expense renamed or moved)
  until you pick your own.
- Copies of a repeat that was stopped stay pending instead of turning paid.
- A coming month that runs past the horizon is left out instead of shown
  short or with the wrong sign.

## [1.27.0] — 2026-11-10

### Added
- Shared accounts › Saldos › "Se saldan": the day of the month the account
  settles up, for everyone in it (migration 0055, `shared_groups.settle_day`;
  "Cuando sea" by default). What you owe the account, or it owes you, falls on
  that day in your finances; an expense on that same day goes into that
  payment. Design chosen by the council (option A, docs/consejo/audits/2026-11-10).

### Changed
- With no settle day, the month's row with an account ("Le debes a…",
  "… te debe") falls on your next pay day after that month, not on the
  month's last expense, so it no longer weighs on the period still running.
- A month with only repeats still to come reads as a forecast: "Le deberás
  a {cuenta}" / "{cuenta} te deberá". Amounts don't change.

## [1.26.2] — 2026-11-10

### Fixed
- Shared accounts: a repeating expense the server writes on its day (not
  the first one, which you wrote down yourself) shows up pending in your own
  finances when you pay it, until you tick it paid, like your own repeating
  ones. Before, it showed up already paid on its day, so "GitHub" looked paid
  when it still had to be paid. What the others owe you doesn't change.
- Fixing the name or category of a repeating shared expense right after
  creating it (before any other time was written) now fixes the next times
  too, without asking. Before, the rule kept the first name, so the next
  month came back as "Gasto" in Otros.

## [1.26.1] — 2026-11-10

### Fixed
- "Puedes gastar hoy" no longer jumps when you tick paid an expense that was
  already in Movimientos for today. A row written on an earlier day is a
  planned bill, already out of what's left, so paid or not it never counts
  in "Hoy llevas". Something written today for today counts in "Hoy llevas"
  as soon as it's written, ticked or not, so ticking it doesn't move the
  figure either.

## [1.26.0] — 2026-11-10

### Changed
- The last Cuadre con el banco is saved with your Settings and syncs to
  every device (migration 0054, `settings.reconcile_mark`), so two devices
  never start from different balances and create double adjustments. The
  newest settings row wins, like the rest. The cuadre kept on this phone
  by 1.25.0 is read once, until the next cuadre.

## [1.25.0] — 2026-11-10

### Changed
- Cuadre con el banco, redone with the council's review. One question,
  "¿Cuánto tienes hoy entre cuentas y efectivo?": accounts and cash are one
  pot (a cash withdrawal is neutral; credit cards and savings are out). If
  it differs from what the movements say, a dialog shows "Se esperaba / Tienes /
  Faltante (rojo) o Sobrante (verde)" and asks to match. Guardar writes an
  "Ajuste de cuadre" dated today that now DOES count in the quincena and the
  month (it still stays out of Análisis, budgets and "Hoy llevas");
  Cancelar writes nothing.
- The expected balance is the balance of the last cuadre plus the change in
  what is paid since (a running total), so marking an old pending row as
  paid moves it. The dialog lists pending rows already due with "Ya lo
  recibí" / "Ya lo pagué".
- If the movements imply a negative balance, no adjustment is made: only
  the balance is saved and the dialog says something is missing.
- The last cuadre is now one for the whole device (cuadres from 1.24.0 are
  ignored and the next one is the starting point).

## [1.24.0] — 2026-11-10

### Changed
- Cuadre con el banco: what you type is your balance from today. The app
  no longer creates an "Ajuste de cuadre" movement; it starts from your
  number. The button is now "Guardar saldo de hoy", the preview says what
  the app had and what it counts from now on, and the old adjustments
  already saved stay out of the quincena.
- "Falta por marcar": the screen lists income still pending (like a salary
  not received yet) with "Ya lo recibí".

## [1.23.0] — 2026-11-10

Lot 7 of the design review (council "después" items C1 to C3).

- One header for every sheet. A sheet that only shows has the title and ✕
  (Por pagar, Mis ahorros, Buzón, Viajes, Organizar, chart editor, category
  detail; the extra "Cerrar" button at the bottom of the category detail is
  gone). A sheet that saves has "Cancelar" on top and the one blue button at
  the bottom: Repeating, Categories, Payment methods and the card's partial
  payment no longer have "Guardar" up in the corner. New `SheetHeader`,
  `SheetFormHeader` and `SheetSave` in `components/ui/SheetHeader.tsx`.
- New shared `Chip` and more screens on `Button` (delete and archive buttons,
  the shared accounts' main and ghost buttons).
- CHANGELOG: removed a repeated 1.2.2 entry and a second `[Unreleased]`, and
  the entries from earlier numberings now carry `· series N` so no heading
  repeats. Added the missing 1.22.1 entry below.

## [1.22.1] — 2026-11-10

Root's fixes of 2026-11-10 (screenshots 8:36 to 8:41).

- Movimientos: the "Ahora · faltan N días" badge no longer overlaps the
  period's amount; the line wraps.
- "Ajuste de cuadre" (Cuadre con el banco) is no longer income or expense of
  the period: it stays visible in Movimientos but doesn't move "Te queda",
  "Restante", Análisis or budgets. Two cuadres had added $3.1 million to the
  quincena's leftover (Root's decision).
- Cuadre con el banco: amounts are typed with thousands separators, and the
  texts say plainly what it is and what the adjustment would be.
- Recordatorios: "El mismo día" is just a time. "1 hora antes", "Horas antes"
  and "Minutos antes" are gone (movements have a date, not an hour), also
  the "Mismo día · 1 h antes" chip of each movement. Saved rules with hours
  or minutes become the time they counted from.
- Cierre de quincena: the first option is "Dejarlos como saldo a favor";
  below, "O pásalos a un bolsillo de ahorro" with the pockets (Carro,
  Coomeva…) and a secondary button.

## [1.21.0] — 2026-11-10

- Inicio, "Puedes gastar hoy": tapping "Hoy llevas" lists the movements it
  adds up (concept and amount), or "Hoy no has gastado nada".
- Fix: a repeating shared-account expense written on its day (e.g. a monthly
  GitHub paid from a shared account) counted as "Hoy llevas". It is a bill,
  like your own repeating ones, so it no longer fills today's bar.
- Inicio's loading skeleton follows today's Esencial design: month and the
  two round buttons, hero with its two pills, "Puedes gastar hoy", the
  grouped Ingresos/Egresos/Mis ahorros list and "Falta este mes".

## [1.20.2] — 2026-11-10

The council's "pronto" items from the final audit
(`docs/consejo/audits/2026-11-10/99-action-items.md`, B1 to B5).

- Mis ahorros on Inicio shows what is really there today in every month, the
  same number the sheet opens with. The small line tells the month's part:
  "+ $ X ahorrado en Oct", or "+ $ X planeado · $ Y al 31 Dic" when some of
  it hasn't happened yet. Replaces the rule of 2026-10-19 (see
  `docs/CONTEXT.md`).
- The size and corner scale now also covers both sides of a ternary, sizes
  in the stylesheets and corners written as text: 60-odd leftovers fixed.
  Sheets and dialogs have 20 px corners; `--radius-l` and `--radius-xl` are
  gone.
- New e2e: a vertical swipe that starts on the Movimientos filters scrolls
  the page and the row stays put.
- Checked at 320×568 and 375×667, in Spanish and English with amounts over
  $ 10.000.000: nothing runs off the screen.

## [1.20.1] — 2026-11-10

Fixes decided by the council in the final audit of the design review
(`docs/consejo/audits/2026-11-10/`).

- Deleting a movement, a category or a payment method is now one atomic
  write with its tombstone first; deleting a selection is all or nothing. A
  reload right after deleting could bring a deleted recurring back.
- Filter chip rows no longer move up and down when dragged, and a vertical
  swipe that starts on them scrolls the page (Movimientos, Recurrentes,
  Presupuestos, reminder chips).
- "Saber más" (AI consent and long notes in Ajustes) can be closed again
  ("Ver menos"), announces its state and is 44 px tall.
- The month arrows in Movimientos no longer shift a pixel when paging
  between some months (Nov to Oct).
- AI consent: says the summary includes concepts, how to turn it off and
  links the Política de privacidad, all in sight.

## [1.20.0] — 2026-11-10

### Cambiado
- **Un solo sistema de tamaños:** seis tamaños de letra (12, 13, 15, 17, 22 y 34) y cuatro esquinas (10, 14, 20 y redondo) en toda la app. Una prueba falla si aparece un tamaño fuera de la lista.
- **Componentes compartidos nuevos:** `Button` (principal, secundario, texto, peligro) y `Notice` (una línea de aviso). El estado vacío ya usa `Button`.
- **Marcas dentro de la ficha:** Rappi, Uber y demás conservan su color, dentro de la misma ficha suave que los íconos de categoría.
- **Análisis:** el centro de la dona dice "Egresos", como el resto de la app.
- **Ajustes:** las notas largas muestran dos renglones y "Saber más". El selector de banco de Atajos usa el estilo de la app.

### Arreglado
- **Las fichas de filtro ya no se mueven hacia arriba y abajo** al arrastrarlas (Movimientos, Recurrentes y Presupuestos): solo se deslizan de lado.
- Datos de ejemplo: "Mercado" queda con fecha de hoy, para que aparezca también el día de pago.
- Pruebas al día con el menú "⋯" de Editar, el botón Viajes de Movimientos y el consentimiento `ai.2`.

## [1.19.0] — 2026-11-10

### Cambiado
- **Un solo color para el botón principal:** azul. El rojo queda solo para borrar; el verde, para montos de ingreso y estados terminados.
- **Suscripciones:** la tarjeta de cobros encontrados es una tarjeta normal, sin borde punteado ni etiqueta, y "Al año" ya no va en rojo.
- **Cierre de quincena:** encabezado neutro con el número grande, como Inicio. La comparación dice "20% más gasto" (sin espacio) y, cuando pasa del doble, "Más del doble de gasto".
- **Tarjetas:** "‹ Inicio" arriba del título, y bajo el nombre de la tarjeta cuándo corta ("Corta el 15 Nov · 5 días").
- **Step up AI:** sus interruptores pasan a una fila propia en Ajustes › Preferencias. El aviso para activar las respuestas con IA es corto, con "Saber más".
- **Compartidas:** el estado vacío usa la misma caja que Viajes y Recurrentes, con el botón de crear adentro.
- **/revisar:** las filas se ven igual que en el Buzón.

## [1.18.0] — 2026-11-10

### Cambiado
- **Inicio, encabezado más simple.** Bajo el número grande quedan dos pastillas: la quincena ("Quincena del 10 · Quedan $ 570.100 · 14 días", al tocarla muestra sus fechas) y el saldo a favor (al tocarlo dice de dónde viene).
- **"Puedes gastar hoy" ocupa menos.** Una barra delgada muestra lo que llevas hoy; las barras por día se abren con "Ver por día".
- **Mis ahorros muestra el mismo número en Inicio y en su hoja:** lo que de verdad tienes hoy. Lo planeado sigue en la línea pequeña.
- En la hoja de Mis ahorros, la barra de colores solo aparece cuando hay bolsillos.

## [1.17.0] — 2026-11-10

### Cambiado
- **Editar un movimiento se ve igual que crearlo.** En el teléfono, "Guardar" queda abajo, grande, como en Nuevo gasto. Duplicar y Eliminar pasan al botón "⋯" del encabezado, y el aviso y la moneda quedan plegados en dos fichas ("Aviso · General", "COP") que se abren al tocarlas. En pantallas anchas el diálogo sigue como estaba.
- La nota de la fecha pendiente deja de ir en ámbar: ese color queda solo para la quincena.
## [1.16.1] — 2026-11-10

### Fixed
- SMS Shortcut: reads the bank message three ways (Get Text, the Shortcut
  Input and its Content) and sends each one; ingest keeps the longest
  reading in the same Buzón entry, since iOS can hand one of them over cut
  (amount missing). One SMS still makes one entry and one notification.

## [1.16.0] — 2026-11-10

### Changed
- Movimientos on the phone (design review 2026-11-10, lot 2): the list
  starts higher. The month rides beside "‹ Inicio"; Calendario, Viajes and
  Seleccionar are three round buttons beside the title (Viajes fills in
  blue while a trip runs); the search has its row to itself; "Pendientes"
  is the first filter, so it no longer hangs off the right edge.
- Movimientos: under the Pendientes filter a row no longer repeats
  "Pendiente", and the bell shows only on a movement with a reminder of its
  own, not on every one that follows the general reminder.
- Movimientos, selecting: the bottom bar becomes the actions bar and covers
  the tab bar and its +. "Marcar pagados" is the one blue button; "Eliminar"
  is an outline with red text. No more green and pink buttons floating.

### Fixed
- Análisis, a category's movements: the date reads "12 Nov", not
  "2026-11-12".

## [1.15.0] — 2026-11-10

### Changed
- Buzón, one by one (design review 2026-11-10, option A): the green box
  ("Gasto de hoy. Cuenta en la quincena del 10.") is gone. The pay period
  rides on the date chip ("● Hoy · Quincena del 10"); a line shows only when
  there is something to tell (a likely duplicate, a pocket that falls short,
  a missing concept), as plain text and never as a coloured box.
- Buzón, one by one: always two buttons and a "⋯" menu. The blue button is
  the likeliest answer for that message (a retiro: "Pasar a efectivo" beside
  "Fue un gasto"; one half of a move between your accounts: "Es entre mis
  cuentas"; anything else: "Anotar"). "Descartar" and "Es entre mis cuentas"
  wait in "⋯" when they are not one of the two. "Anotar los N que están
  completos" stays on the list only, and the progress segments left the
  sheet (the ‹ N de M › control already moves between entries).
- Buzón, list: plain rows, the ✓ with a neutral outline (green is for income
  amounts), "Completar" as a blue link, a shorter second line so the name
  fits, and the swipe help shows on the first three visits only.
- /revisar uses the same names as the Buzón ("Por revisar · N", "Revisados")
  and a blue "Anotar"; the category chip lost its dashed coloured border.

### Fixed
- Mis ahorros: a payment out of a pocket no longer uses the amber reserved
  for the pay period (the `amberOnlyForQuincena` test was red on main).
## [1.14.3] — 2026-11-10

### Fixed
- A bank SMS that arrives cut anywhere after its verb ("Andrés, recibiste
  una") reaches the inbox to add the amount; before, only one cut right
  after the verb did, and the rest were dropped as "not a movement".
- The SMS Shortcut replaces invisible characters with spaces before
  sending: one of them cut the whole request, so the server got only the
  start of the message.

## [1.14.2] — 2026-11-10

### Fixed
- The SMS Shortcut waits 4 seconds before reading the message: a long bank
  SMS arrives in parts and iOS started the automation before the part with
  the amount was in. Replaces the diagnostic Shortcut of 1.14.1.

## [1.14.1] — 2026-11-10

### Changed
- Temporary: Ajustes > Atajos de iOS installs a diagnostic SMS Shortcut that
  sends the message read two ways ("A: … ||| B: …"), to find which one iOS
  doesn't cut when the SMS carries a date with time.

## [1.14.0] — 2026-11-10

### Changed
- Buzón: a movement without its amount shows "¿Cuánto fue?" in normal-size
  text in the amount field and a small line under it, "El mensaje llegó sin
  el monto", instead of a huge green "Escribe el monto" and a red box.

## [1.13.3] — 2026-11-10

### Fixed
- Ajustes > Atajos de iOS installs the new signed SMS Shortcut, the one
  that joins the whole message before sending it (1.13.2). Install it
  again and pick "Reemplazar".

## [1.13.2] — 2026-11-10

### Fixed
- A bank SMS with an amount after "$" always reaches the inbox with that
  amount, even when its wording isn't one we know yet. Bank ads with "$"
  arrive too and are discarded there with one tap.
- The SMS Shortcut joins every piece of the message before sending it:
  iOS could hand it over in pieces and only the first one, without the
  amount, arrived ("Transferencia recibida · Falta el monto" for a
  Bancolombia QR payment or transfer received). Needs the new signed
  Shortcut installed again from Ajustes.

## [1.13.1] — 2026-11-10

### Fixed
- Buzón: when a payment or retiro comes out of a savings pocket, the green line no longer says it counts in the pay period. It now says it comes out of the pocket and doesn't count; if the pocket falls short, it says how much of the rest does count.

## [1.13.0] — 2026-11-06

### Added
- Buzón: "Sale de un bolsillo" al revisar un gasto o un retiro. Si pagaste o
  retiraste con plata de un bolsillo de ahorros, eliges el bolsillo y se
  descuenta de él y de Mis ahorros (como paga un viaje, VIAJES.md). Un pago
  sigue contando en Análisis pero no baja lo que te queda; un retiro con
  "Pasar a efectivo" baja el bolsillo y sube el efectivo de la billetera.
  Nunca se descuenta más de lo que tiene el bolsillo: el resto es del mes.

## [1.12.1] — 2026-11-06

### Fixed
- Buzón: los retiros en corresponsal ("Retiraste … en Corresponsal",
  "Sacaste … en un corresponsal") también sugieren "Pasar a efectivo". La
  sugerencia ahora pregunta y aclara que, si el retiro fue para pagar algo,
  se anota como gasto.

## [1.12.0] — 2026-11-06

### Added
- Retiros del cajero: el Buzón los reconoce ("Retiro del cajero: pásalo a
  efectivo") y ofrece "Pasar a efectivo". Se guarda como movimiento interno:
  aparece en Movimientos, no cuenta como gasto (Te queda, presupuestos,
  Análisis) y sí cuenta como salida de la cuenta en el cuadre y en el 4×1000.
  No aplica a tarjetas de crédito (un avance es deuda).
- Métodos de pago: la tarjeta de Efectivo muestra "En la billetera", lo que
  pasaste a efectivo menos lo que pagaste en efectivo desde el primer retiro.

## [1.11.2] — 2026-11-05

### Fixed
- Nuevo gasto / ingreso: al dejar presionada una categoría y mover el dedo,
  la fila ya no se mueve de arriba a abajo ni se corta; solo se desliza de
  lado. Igual en las demás filas de opciones (monedas, bolsillos, recientes).
  Las opciones tampoco se seleccionan ni abren el menú de copiar al
  mantenerlas presionadas.

## [1.11.1] — 2026-11-05

### Fixed
- Cuadre con el banco: el botón Cuadrar ya no se sale de la tarjeta en el
  iPhone (el campo se encoge para dejarle sitio).
- La app ya no hace zoom al pellizcar ni con doble toque (viewport sin
  zoom, `touch-action` y el gesto de iOS bloqueado).
- Nuevo gasto / ingreso y las hojas: el contenido ya no se arrastra de lado
  ni rebota sacando la hoja de su sitio.

## [1.11.0] — 2026-11-05

### Added
- Mis ahorros muestra sus movimientos por mes: a qué bolsillo metiste plata,
  cuándo y cuánto, lo que sacaste, lo que pagó un bolsillo y lo que moviste,
  con filtro Todos / Ingresé / Saqué / Moví.
- Tocar un bolsillo (o Sin asignar) abre su detalle: saldo, meta, Ingresar /
  Sacar / Mover ya con ese bolsillo elegido, lo ingresado y lo que salió, y
  sus movimientos. Editar pasa arriba a la derecha.

## [1.10.0] — 2026-11-05

### Changed
- Inicio vuelve al estilo de antes con lo nuevo: saludo con tu nombre y
  "Te queda en …" centrados sobre el monto, la quincena y el saldo a favor
  debajo, también centrados. Se quedan las barras de Puedes gastar hoy y el
  bloque de tres filas.
- "Entró" y "Salió" ahora se llaman "Ingresos" y "Egresos" ("Income" y
  "Expenses" en inglés).
- Vuelven los íconos de antes: dibujo de color sobre un cuadro oscuro suave,
  con un solo componente (`IconTile`) en Ajustes, Inicio, el buzón,
  Categorías, Recurrentes y Presupuestos. Los títulos de grupo de Ajustes
  vuelven a como eran.

## [1.9.2] — 2026-11-05

### Fixed
- Inicio: a pay period that hasn't ended lists its days from the nearest to
  the farthest (what's due next on top). Finished periods stay newest first,
  and search results too.

## [1.9.1] — 2026-11-05

### Fixed
- Accessibility leftovers from audit 1.3.0 (F-5, F-6, F-8):
  - The last bottom sheets (the "+", Buzón, Por pagar, presupuesto,
    recurrente, editar movimiento, Cuéntale a la app, acciones rápidas,
    Análisis and its chart editor) now use the one `Sheet` frame: same veil,
    aria-modal, and sized to what's visible so the keyboard never covers
    the button.
  - Category chips are 44 px to the finger (36 px to the eye).
  - The legal texts load only when a document is opened from Crear cuenta
    or the consent screen.
- New e2e `76-tap-targets`: fails if Inicio, Movimientos or Nuevo
  movimiento show a button under 44×44.

## [1.9.0] — 2026-11-05

Producto II (auditoría 1.3.0, propuestas 5 a 10 y operación).

### Added
- Tarjeta: devoluciones y reversos. Un ingreso en una tarjeta resta del extracto de su ciclo y libera cupo.
- Tarjeta: "Pagué otro monto". Pago parcial del extracto; el resto pasa al siguiente extracto con el aviso de intereses.
- Tarjeta: alerta de cupo al 80 % y al 100 %, con el mismo interruptor de los avisos de presupuesto.
- Cuadre con el banco (Ajustes): "¿Cuánto tienes hoy en…?" y la diferencia queda como "Ajuste de cuadre" en Movimientos.
- Repetidos: sugeridos para Colombia (prima, cesantías, intereses de cesantías), fondo de emergencia de 3 a 6 meses de fijos y 4×1000 estimado en Análisis (opcional).
- "Escríbenos" en Ajustes y al final del Cierre de quincena, con versión, plataforma y pantalla prellenadas.
- Aviso opcional "¿Anotaste lo de hoy?" en Notificaciones (app de Android), apagado por defecto.
- Importar el extracto del banco (CSV o Excel .xlsx) al buzón para revisarlo como un SMS.
- Métricas agregadas sin rastreo: vista `owner_stats.metrics` solo para el dueño (migración 0053).
- `docs/OPERACION.md`: respaldo y restauración, monitor de disponibilidad, rotación de claves, cupo de Workers AI.

## [1.8.0] — 2026-11-05

### Changed
- Presupuestos: una compra con tarjeta de crédito cuenta en el presupuesto
  de su categoría y en la alerta del 80 % / 100 % el día que se hizo, no en
  el mes en que se paga el extracto (auditoría A-7, decisión de Root).
  "Te queda", "Puedes gastar hoy", el flujo de caja de Inicio y Análisis
  siguen por fecha de pago, así que nada se cuenta doble.
- Bajo las columnas de presupuesto (Presupuestos, Inicio, Análisis) una nota
  dice cuánto de lo contado es con tarjeta y que sale de tu plata al pagarla.
- Step up AI mide los presupuestos con la misma regla.

## [1.7.0] — 2026-11-05

### Added
- Buzón: el ✓ de cada fila queda al lado de la fila (no dentro), con contraste AA; Editar y Descartar dicen de qué movimiento son y solo existen para el lector de pantalla cuando se deslizan; la fila se abre también con Espacio y anuncia el importe con signo y moneda.
- Excel y CSV salen en el idioma de la app (columnas, estados, hojas); el CSV usa los mismos nombres con tilde que el Excel.
- Ejemplos del dictado rápido traducidos y con mayúscula inicial.

### Changed
- Barra "Cristal" por defecto más legible: 50 % y desenfoque de 22 px (antes 30 % y 12 px). Los dos deslizadores (barra y hojas) usan la misma escala "Transparencia", 0 = sólida; la nota de "Reducir transparencia" también sale en la barra. "Cristal iPhone" y "Liquid Glass" pasan a "Cristal" y "Hojas en cristal".
- Esencial sin restos de Índigo: splash, barra de estado (sigue el tema elegido, no solo el del sistema) y miniaturas del tema en #F2F2F7/#000. El ámbar queda para la quincena del 25, Hoy y avisos; "Pendiente", el buzón y el recordatorio usan gris o índigo.
- Un solo estilo de chip (activo en negro, como Esencial) y botón de estado vacío en índigo.
- Signo de importes igual en toda la app ("+ $ 3.498.300", "− $ 59.400").
- "Buzón" en todos los textos (antes también "bandeja"); en inglés "Inbox" en vez de "Mailbox".
- Viajes y Tema y barra fuera del paquete inicial (se cargan al abrirlos).

### Fixed
- Accesibilidad: se puede ampliar con dos dedos (sin maximum-scale); botones de marcar pagado en Inicio dicen el concepto; zonas de toque de 44 px en círculos de pagado, flechas de mes, chips, segmentados, buzón y Nuevo movimiento; hojas con aria-modal; el Buzón se ajusta al teclado de iOS; pestañas del Buzón con flechas y tabpanel; foco visible con teclado en los campos; subir al tope respeta "reducir movimiento".
- Contraste: texto sobre verde y rojo (deslizar en el buzón, Marcar pagados, planes) y gris claro en oscuro y en hojas en cristal llegan a 4.5:1; los dos bloques de modo oscuro ya no difieren.
- Compartidas sin nube: botón para volver al Inicio.
- Textos: "Tasa de hoy", "Solo la cuenta", "Les debes", "Te toca", "Martes, 4 de Noviembre" en escritorio, "Step up", "tu Inicio con datos" y "{pct}% less than" con mayúscula y bien escritos; se quitó el texto viejo "El dictado entiende español".

## [1.6.1] — 2026-11-05

- La app abre más rápido: el primer archivo que descarga pesa unos 180 KB menos (unos 55 KB menos comprimido). Los textos en inglés solo se descargan si la app está en inglés, los textos legales al abrir Legal, y Viajes, Compartidas, Tema y Legal ya cargan aparte de verdad (auditoría F-8).
- Con Inicio abierto, cada cambio (marcar pagado, sincronizar) lee la tabla de movimientos una sola vez en lugar de 4 o 5: Inicio, el saldo a favor, los avisos de presupuesto, los bolsillos y el + comparten la misma lectura (F-9).
- Buscar en Movimientos empieza desde 2 letras, no frena al escribir y muestra los 200 resultados más recientes con "Ver más" para el resto (F-9).

## [1.6.0] — 2026-11-05

### Added
- Onboarding: a new optional step asks how much comes in each pay (or each month). It saves a repeating income on your pay days, and a pay day already past counts as received, so "Puedes gastar hoy" works from day one (P-1).
- "Primeros pasos" card on Inicio: your pay, connect your bank, your first transaction. Each one ticks itself, and the card goes away when all three are done or with Ocultar (P-2).
- Buzón: "Es entre mis cuentas" records nothing and also clears the other half when both SMS are waiting (send and receipt of the same amount, a day apart at most). Such pairs say "Parece un movimiento entre tus cuentas" (A-3).
- Buzón: a ✓ on each complete row records it without swiping (F-4).
- The app icon shows how many items are waiting in the buzón (Badging API, on an installed PWA).
- "Compartir a Step up": on Android (APK and installed PWA) the text of a bank SMS can be shared to the app, and it lands in Por revisar.

### Fixed
- "Llegó tu pago" no longer shows money moved from another of your accounts (an expense of the same amount a day around it) (A-3).

## [1.5.1] — 2026-11-05

### Fixed
- "Actualizamos los términos" y Crear cuenta: Términos y Política de privacidad se abren encima de la pantalla y "← Volver" regresa a ella con las casillas marcadas, en vez de llevar a Legal o a Ajustes (en la app de inicio del iPhone no había forma de volver).

## [1.5.0] — 2026-11-04

- Claude vuelve a Step up AI para las preguntas complejas (inversiones, deudas, pensión, impuestos, planes a largo plazo), ahora con su propio tope: 3 por persona al día, 10 en total al día y 150 al mes, configurables en Supabase (`claude_limits`, migración 0052). Pasado el tope responde Workers AI gratis. Respuestas más cortas para que rinda el crédito.
- La política de privacidad y el "Acepto" de Respuestas con IA nombran a Anthropic. Quien ya había aceptado la IA lo ve otra vez (`ai.2`) y todos vuelven a aceptar los textos.

## [1.4.3] — 2026-11-04

- Un gasto repetido que llega por SMS (Netflix, arriendo, servicios) ya no se cuenta dos veces: el buzón lo une con la copia pendiente del repetido, como ya hacía con el salario.
- Las compras con tarjeta de crédito que entran por el buzón o el dictado rápido quedan pendientes hasta pagar el extracto: bajan el cupo y salen en "Falta pagar".
- Con dos tarjetas o dos cuentas, el buzón elige la que nombra el mensaje: los 4 últimos dígitos (si están en el nombre del método) o el banco.
- Cambiar el día de corte o de pago de una tarjeta mueve sus compras pendientes al nuevo ciclo, con Deshacer.
- Step up AI cuenta "este mes" con lo libre hoy, igual que "Puedes gastar hoy", y dice aparte lo que entra cuando llegue tu próximo pago. Ya no cuenta lo que te deben en Compartidas.
- El buzón avisa en ámbar cuando un movimiento parece ya anotado (mismo monto y día) y no lo incluye en "Anotar los N completos".

## [1.4.2] — 2026-11-04

- Buzón: "Completar" en una fila de Inicio y una notificación abren ese movimiento, no la lista; y en el movimiento abierto ‹ › y deslizar vuelven a pasar al siguiente sin regresar a la lista.
- Main limpio: sin marcas de conflicto en el CHANGELOG ni en el grafo, y los e2e al día con el rediseño Esencial.
- CI solo en los PR (no en cada push a main ni para docs o el grafo) y el APK solo a mano: menos minutos de Actions. Un paso del CI rechaza marcas de conflicto.

## [1.4.1] — 2026-11-04

- Inicio ya no muestra "Tienes N movimientos por confirmar": el buzón junto a Compartidas, con su número rojo, ya lo dice. La franja solo aparece de ejemplo en el recorrido de bienvenida cuando no hay buzón.

## [1.4.0] — 2026-11-04

- Step up AI ya no usa Claude: solo reglas en el teléfono y Workers AI gratis. Ninguna pregunta puede generar un cobro de IA.
- Cupos de IA dentro de las 10.000 neuronas gratis del día: 8 respuestas con IA por persona (30 en total) y 20 dictados por persona (100 en total). El dictado acepta audios de hasta unos 37 s. Las tablas de cupo ya no tienen privilegios para la app (migración 0051).
- Política de privacidad al día: Workers AI para "Respuestas con IA", Whisper en Cloudflare para el dictado, Avisos del banco de Android, conteo diario de cupos y estadísticas agregadas anónimas. Todos vuelven a aceptar los textos.
- La copia JSON exporta también las cuentas compartidas, el buzón, el chat de Step up AI y tus aceptaciones.

## [1.3.0] — 2026-11-04

- Recorrido de bienvenida completo: el + ya se ve y se resalta en su paso, Análisis y Ajustes resaltan su pestaña (no toda la barra), y hay pasos nuevos para Puedes gastar hoy, Cuentas compartidas, Todos tus movimientos y Ajustes. Análisis explica balance, presupuestos, categorías y comercios. Los pasos sin elemento en pantalla se saltan y el contador se ajusta.

## [1.2.3] — 2026-11-04

- Las hojas con muchos datos (por ejemplo el detalle de una categoría en Análisis) abren mostrando el principio, no el final: el foco inicial ya no desplaza la hoja hasta "Ver N más".

## [1.2.2] — 2026-11-04

- Recorrido de bienvenida al día con el Inicio Esencial: el paso 3 ahora es "Tu buzón" y resalta el buzón junto a Compartidas (desliza para anotar uno, o anota todos los completos); sin nube resalta la franja por confirmar. El saldo de ejemplo y las tarjetas del recorrido usan el estilo Esencial.

## [1.2.1] — 2026-11-04

La numeración vuelve a 1.2.1 por decisión de Root; las versiones siguientes
suben desde aquí. Viene después de 1.7.2.

### Changed
- Buzón › Por revisar es una lista (Esencial, opción A): cada fila dice el
  comercio con su ícono, de dónde llegó y el monto, sin el mensaje cortado.
  Desliza a la derecha para anotar solo esa (con Deshacer), a la izquierda
  para Editar o Descartar; al tocarla se abre para corregirla. "Anotar los N
  que están completos" anota todos de una vez.

<!-- Numbering restarted here: the entries below belong to an earlier series whose version numbers repeat the ones above (series 1). Dates are the real ones. -->

## [1.7.2] — 2026-11-04 · series 1

### Fixed
- Buzón: la pestaña elegida (Por revisar o Revisados) ya se distingue en
  modo oscuro, como en el iPhone.
- Buzón: el título y la ✕ para cerrar salen en las dos pestañas; antes en
  Revisados y con nada por revisar no había cómo cerrarlo.
- Con nada por revisar ya no dice "0 anotados · 0 descartados", sino de
  dónde llegan los movimientos.

## [1.7.1] — 2026-11-04 · series 1

### Fixed
- Inicio ahora sí como la lámina Esencial: arriba el mes completo con sus
  flechas y, a la derecha, el buzón y Compartidas (ya no se corta la
  pastilla del mes). Debajo la quincena, "Te queda en …", el número grande
  y el saldo a favor, todo a la izquierda.
- Puedes gastar hoy: más corta, con una barra por día de la quincena y hoy
  en su color.
- Entró, Salió y Mis ahorros en una sola lista, con lo que falta recibir o
  pagar en la segunda línea.
- Llegó tu pago, Cierre de quincena y Por confirmar como filas blancas con
  su ícono y un botón.
- "Venció el 3 Nov" con mayúscula.

## [1.7.0] — 2026-11-04 · series 1

### Changed
- Esencial en Análisis: Gastos por categoría vuelve a ser una dona con lo
  que salió en el centro, y cada categoría es una fila con su punto de
  color, el valor y una flecha. Tarjetas sin borde.
- Step up AI como Mensajes: ícono redondo con los dos colores del logo,
  burbujas azules para ti y blancas para la IA, sugerencias en gris y el
  botón de enviar dentro de la caja.
- Cuentas compartidas: el saldo va en su propia tarjeta blanca con un botón
  Saldar que abre Saldos; título grande y tarjetas sin borde.
- Entrar: ícono, título y frase centrados; correo y contraseña en una sola
  tarjeta agrupada y botón redondeado.
- Bienvenida: moneda y Cada cuánto te pagan como listas agrupadas de iOS
  con el círculo de check a la derecha; botones redondeados.
- Viajes, Suscripciones y Ayúdame a ahorrar: tarjetas sin borde.
## [1.6.1] — 2026-11-04 · series 1

### Changed
- Rediseño Esencial en Ajustes: lista agrupada como en el iPhone, con
  íconos cuadrados de color, títulos de grupo en mayúsculas y líneas
  finas. Grupos nuevos: Tu plata, Buzón, Preferencias y Avanzado.
- Perfil con las iniciales en un círculo índigo ("AP").
- Tema y barra: Claro, Oscuro y Sistema como teléfonos con su círculo de
  selección; la barra y las hojas de cristal (Liquid Glass) siguen ahí.
- Cómo te pagan muestra el día en su cuadrito de color; Presupuestos con
  barra por categoría (roja si te pasaste).
- Métodos de pago: la red (Visa, Mastercard) va en la franja visible de
  cada tarjeta, como en Wallet, y una nota explica cómo abrirlas.
- Tarjetas: cada ciclo en su tarjeta blanca con el total grande, la barra
  del cupo y "Marcar como pagada" a todo lo ancho.

## [1.6.0] — 2026-11-04 · series 1

### Added
- Esencial · Movimientos: íconos de las marcas conocidas (Netflix, HBO, Uber,
  DiDi, Rappi, Spotify, Disney+, Éxito, Juan Valdez, Nequi…) dibujados en la
  app, sin logos externos; si no hay marca, el de la categoría.
- Cada quincena se parte por día ("Hoy", "Ayer", "2 Nov") con el total del día.
- Filtro "Del buzón": solo lo que llegó solo y aceptaste.
- Viajes junto al buscador dice "En viaje" mientras dura uno, y su tarjeta
  sale arriba de la lista.
- Marcar pagados en la selección pide "¿Seguro?" con cada uno y el total.

### Changed
- Filas tipo Ajustes de iOS: categoría · método · cuota abajo, estado bajo el
  monto. Calendario es un botón redondo junto a "Seleccionar".
- Seleccionar como en Fotos: "Todos" y "Listo" arriba, y abajo dos botones
  grandes, Marcar pagados y Eliminar.
- Nuevo movimiento: los detalles (moneda, método, fecha, se repite) en una
  tarjeta agrupada y el botón Guardar redondeado. Mismos campos y el teclado
  del celular de siempre.
## [1.5.0] — 2026-11-04 · series 1

### Changed
- Esencial (base): fondo y tarjetas del iPhone (gris #F2F2F7 con tarjetas
  blancas; en oscuro negro con #1C1C1E), separadores y textos de iOS, y la
  letra del sistema (SF Pro en iPhone y Mac) en toda la app.
- Inicio: saldo alineado a la izquierda; Mis ahorros y Saldo a favor, y
  Ya recibiste / Falta recibir / Ya pagaste / Falta pagar, como listas
  agrupadas de iOS. Falta este mes sin bordes.
- Buzón en el celular: un buzón junto a Compartidas, con el conteo en rojo.

### Added
- Buzón › Revisados: lo anotado y lo descartado de los últimos 15 días; lo
  descartado se puede recuperar.
- El buzón mira cada minuto si llegó algo mientras la app está abierta.

## [1.4.2] — 2026-11-04 · series 1

### Fixed
- Regenerado `supabase/functions/ingest/pushText.gen.js` con los textos
  nuevos de 1.4.0 (dictado) y 1.4.1 (Step up AI); el CI de main estaba rojo
  por eso. Ningún texto de avisos cambió, así que no hace falta redeploy.

## [1.4.1] — 2026-11-04 · series 1

### Fixed
- Step up AI ve Mis ahorros: "el ahorro total", "mis ahorros" o "los bolsillos"
  responden el total acumulado (como Inicio), cada bolsillo con su meta y el
  saldo a favor, en el teléfono y sin gastar cupo. La categoría Ahorro ya no
  responde "es un gasto fijo: no lo recorto".
- La IA recibe Mis ahorros, bolsillos y saldo a favor, separa el ahorro del mes
  del acumulado y usa siempre las cifras reales (nada de $1.000.000 de ejemplo).
- Sin LaTeX crudo: el prompt lo prohíbe y la app limpia cualquier fórmula.
- Sin respuestas repetidas: si una regla daría lo mismo que antes, con IA la
  pregunta va al modelo con la conversación; sin IA se pide decirlo distinto.
  Lo que sigue a una respuesta de la IA se queda con la IA.
- Sin internet ni tasas del día: lo dice en una frase y pide la tasa.

## [1.4.0] — 2026-11-04 · series 1

### Added
- Dictado v2: en el iPhone como app de inicio el micrófono ya no depende
  del reconocimiento de voz de Safari (que ahí falla): graba la frase, se
  detiene solo al dejar de hablar (o a los 15 s) y la transcribe Whisper de
  Workers AI gratis en el Worker (`POST /api/transcribe`). Mientras tanto
  dice "Transcribiendo…".
- Si el reconocimiento del navegador falla en cualquier equipo (permiso,
  servicio o no responde), desde el siguiente toque usa grabar y transcribir.
- Cupo propio del dictado (migración 0050): 30 por persona al día y 300 en
  total, aparte de Step up AI. Mensajes claros sin permiso, sin sesión o sin
  cupo. El audio no se guarda.

## [1.3.0] — 2026-11-04 · series 1

### Added
- **Step up AI con modelo de IA, gratis** (Cloudflare Workers AI, plan Free): con "Acepto" y cuenta, responde como experto en finanzas personales, natural y cercano, con un resumen de tus finanzas (nunca nombre, correo ni cuentas). Las cifras siguen saliendo de la app; en inversiones da orientación general con aviso. El Worker `step-up` sirve `POST /api/assistant` (gpt-oss-120b, respaldo Llama 3.3 70B). Tres niveles para no gastar de más: todo lo que las reglas ya responden con tus datos (cuánto queda, pendientes, presupuestos, en qué gastas más, suscripciones, domicilios, plan) y lo que no es de finanzas se queda en el teléfono, sin IA; solo las preguntas abiertas, dónde ahorrar e inversiones van a Workers AI gratis; y solo las muy complejas (inversión, deudas, pensión, impuestos o largo plazo, preguntadas a fondo: largas o con varias preguntas) van a Claude Haiku 5.5, si el Worker tiene el secreto `ANTHROPIC_API_KEY`, con Workers AI de respaldo.
- Cupos: 10 respuestas con IA por persona al día y 60 en total (`ai_take_quota`, migración 0049), bajo las 10.000 neurons gratis. Sin cupo, sin red o sin cuenta, responden las reglas de siempre.
- Hoja de consentimiento en el chat (registro `ai.1` en consents), interruptor "Respuestas con IA" en Ajustes › Tus datos y Política de privacidad con Workers AI.
- **Liquid Glass para menús y hojas** (Ajustes › Tema y barra): las hojas que surgen (Nuevo movimiento, filtros, "¿Seguro?", menús) pueden verse en cristal, con un control de Claridad (nunca baja de 55 % de superficie, para mantener 4,5:1). Apagado por defecto.

### Changed
- **La barra de abajo es "Cristal iPhone" por defecto**: más clara, desenfoque corto con saturación alta, borde de luz, la pestaña activa como lente con el color de acento y el + también en cristal. Translúcida y Sólida siguen en Ajustes.
- El cristal se vuelve sólido si el teléfono pide Reducir transparencia, si el navegador no puede desenfocar o en teléfonos de gama baja (≤ 2 GB de memoria).

### Fixed
- Un texto en inglés de Cierre de quincena decía "Inicio".
## [1.2.1] — 2026-11-04 · series 1

### Fixed
- Avisos del banco (Atajos/ingest): el texto de los avisos se regeneró con el parser de 1.1.0, que entiende números en inglés; la Edge Function `ingest` tenía la copia vieja y el CI de main fallaba por eso.

## [1.2.0] — 2026-11-04 · series 1

### Changed
- Logo nuevo, "Guiño que sube": una carita que guiña con una sonrisa que sube hasta el punto ámbar. Está en toda la app (cabecera, menú, inicio de sesión, Ajustes, tarjetas de Métodos de pago y el billete de Efectivo), la landing, el favicon y los íconos de inicio.
- Sigue el tema: tile blanco en claro y casi negro en oscuro. El favicon cambia solo con el tema del sistema (Chrome, Edge, Firefox).
- Ícono de inicio índigo para la app web (iPhone y Android), que se ve bien en fondos claros y oscuros.
- App nativa: iOS trae ícono claro, oscuro y tintado; Android trae ícono adaptativo con monocromo (íconos temáticos de Android 13+), splash claro y oscuro e ícono de notificación con la carita.
- "Step up™" junto al logo en la cabecera, el menú lateral y el panel de inicio de sesión; el logo también al final de Ajustes.

## [1.1.1] — 2026-11-04 · series 1

### Changed
- Marca: "Step up™" en el título de la página de inicio, el final de Ajustes y el pie legal, con la línea "Step up™ es una marca de Andrés Palacios."

## [1.1.0] — 2026-11-04 · series 1

### Added
- Dictado en inglés: el parser entiende verbos, fechas, números en palabras, "million", dólares, métodos y categorías en inglés.
- La voz escucha en el idioma de la app (antes seguía la moneda).
- Si el micrófono no responde, Nuevo movimiento ofrece un cuadro para dictar con el micrófono del teclado.

### Fixed
- iPhone: el dictado se rendía ("Se quedó esperando") antes de que el micrófono abriera; ahora la espera cuenta desde que abre.

## [1.0.2] — 2026-11-04 · series 1

### Added

- Suscripciones, desde Análisis: junta los repetidos de gasto fijo con lo que cuestan al mes y al año, el próximo cobro de cada uno y un aviso si uno subió de precio en los últimos 3 meses. También detecta en el teléfono, sin IA, cobros del mismo comercio una vez al mes, 3 meses seguidos y con un monto parecido (±10 %) que aún no son repetidos, y ofrece "Hacerlos repetidos" o "Ignorar" (se recuerda). Ambos con Deshacer.
- Cierre de quincena: el último día de cada quincena (o mes) Inicio muestra un resumen en 3 pasos (cuánto sobró contra la anterior, en qué se fue la plata, qué hacer con lo que sobró: pasarlo a un bolsillo o dejarlo como saldo a favor), con un aviso por periodo y su interruptor en Ajustes > Notificaciones (#169).
- Ver todos los movimientos desde Presupuestos y Análisis (categorías, comercios de Dónde más gastas, métodos de pago, fijos/variables) y en Llegó tu pago (#168).

<!-- Numbering restarted here: the entries below belong to an earlier series whose version numbers repeat the ones above (series 2). Dates are the real ones. -->

## [1.4.1] — 2026-11-03 · series 2

Arreglos de la auditoría 1.4.0 (`/mnt/project-files/auditoria-1.4.0/informe.md`).

### Fixed (auditoría 1.4.0, parte 1: las novedades de Inicio)

- "Puedes gastar hoy" ya no sube el día que vence una cuenta (arriendo, repetidos o pendientes), ni cuenta como gastado hoy un pago de una deuda compartida o el "Gastado antes del día de pago". Lo que una cuenta compartida te debe no cuenta como plata para gastar hasta que te paguen. Las compras de hoy con tarjeta salen aparte ("+ $X con tarjeta"), porque se cobran al pagar el extracto. El monto se pone ámbar o rojo como la barra, y la nota dice para cuántos días alcanza.
- Sin ningún ingreso en el periodo, la tarjeta pide anotar el pago en vez de decir "Hoy mejor no gastar" en rojo.
- "Llegó tu pago": un pago ya repartido en otro equipo no se vuelve a ofrecer (los ahorros se sincronizan y lo marcan). Un doble toque en "Repartir" guarda una sola vez. La hoja abre sin el teclado encima. "Ahora no" esconde el pago solo por hoy, y "No repartir este pago" lo esconde del todo. Deshacer también devuelve los porcentajes anteriores y avisa si no pudo.
- Quien cobra una vez al mes ve "el mes" en vez de "la quincena" en estos textos.
- Avisos de presupuesto: si subes el tope a mitad de mes, vuelven a avisar con el tope nuevo. La nota aclara cuándo suenan, y si las notificaciones están apagadas sale "Activarlas". En inglés, "80%" va sin espacio. Sin presupuestos en el mes, ya no se leen todos los movimientos en cada cambio.

### Fixed (auditoría 1.4.0, parte B)

- Ingest: `pushText.gen.js` regenerado desde `src/`; las push de SMS en reales (BRL) vuelven a reconocer la moneda (auditoría 1.4.0 D-4). CI falla si el bundle se desfasa otra vez.
- e2e 17-dictation: el recorrido de bienvenida ya no tapa el + (QA F-1).

### Fixed (auditoría 1.4.0, parte A: Avisos del banco y legal)

- Avisos del banco (Android): cerrar sesión, eliminar la cuenta o no aceptar los términos apaga el servicio y borra su llave, y al entrar con otra cuenta en el mismo teléfono se apaga solo. Antes los SMS de quien entraba después llegaban a la bandeja de la cuenta anterior (auditoría 1.4.0 D-1).
- Avisos del banco: apagar el switch borra la llave del servidor; al prenderlo se crea otra (E-2).
- Avisos del banco: solo se leen las notificaciones de la app de SMS y de las apps de bancos, nunca de WhatsApp o Gmail (D-2), y los códigos de un solo uso y las claves dinámicas se descartan en el teléfono (E-1).
- "Otro banco" pide una palabra de al menos 4 letras que no sea común ("pago", "banco"…) y se guarda al salir del campo, no en cada tecla (G-1, D-3).
- La pantalla dice "Inicia sesión" sin cuenta y avisa si el plugin falla en vez de quedar en blanco, tiene su propio subtítulo y sus botones miden 44 px (C-11, C-12, G-3).

### Changed

- El APK de Android en stepup-finance.com/descargas/step-up.apk trae la versión 1.4.1 (versionCode 100056), con los arreglos nativos de Avisos del banco.

### Added (auditoría 1.4.0, parte A)

- Avisos del banco: antes del primer encendido, una divulgación con "Acepto" y "Ahora no"; la aceptación se guarda en `consents` (H-1). Textos legales con fecha 2026-11-03 y el párrafo de Avisos del banco al día (H-2), y `docs/DATA_SAFETY.md` con el listener (H-3).
- Pruebas: JUnit del filtro nativo (`BankNoticeFilterTest`) y unitarias de la palabra del banco (F-2).

## [1.4.0] — 2026-11-03 · series 2

Las tres primeras novedades que recomendó la mesa de sabios (`/mnt/project-files/novedades-producto/plan.md`).

### Added

- Inicio: tarjeta "Puedes gastar hoy". Toma lo que te queda de la quincena (con lo que falta pagar ya descontado), lo divide entre los días que faltan contando hoy y muestra cuánto llevas hoy, con una barra verde, ámbar o roja. Si gastas menos un día, los siguientes tienen más. Cuando la quincena ya no alcanza, dice "Hoy mejor no gastar". Solo sale en la quincena que va corriendo.
- Inicio: "Llegó tu pago". Cuando recibes un ingreso grande en los últimos 3 días (el salario o la prima, que sea al menos la cuarta parte de lo que entra en la quincena), sale una franja que abre una hoja para repartirlo. Muestra lo que ya tiene dueño (lo que falta pagar), cuánto va a cada bolsillo y cuánto queda libre, con lo que da al día. "Repartir" crea los ahorros de una vez y tiene "Deshacer". La próxima vez propone los mismos porcentajes. "Ahora no" la esconde para ese pago.
- Avisos de presupuesto: una notificación cuando un tope llega al 80 % y otra al 100 %, una vez por categoría y nivel cada mes, si tienes las notificaciones activadas. Se escoge en Ajustes › Presupuestos: "Al 80 % y 100 %", "Solo al 100 %" o "Apagados". Solo avisa por categorías con un gasto reciente, así un teléfono nuevo no suena por todo el historial.

## [1.3.0] — 2026-10-28 · series 2

### Added

- Android: Ajustes › Avisos del banco. Con un interruptor y el permiso "Acceso a notificaciones", la app lee los avisos que traen la palabra de tu banco (el SMS de Bancolombia o la notificación de la app del banco) y los manda solos a tu bandeja, como el atajo de SMS de iOS. Sin claves que copiar. Los textos legales lo mencionan.

## [1.2.1] — 2026-10-28 · series 2

### Changed

- El APK de Android en stepup-finance.com/descargas/step-up.apk ahora trae la versión 1.2.1, con los esqueletos de carga y el círculo de sincronización.

## [1.2.0] — 2026-10-28 · series 2

### Changed

- Al actualizar (deslizar hacia abajo o volver a la app) ya no sale el esqueleto de Inicio en todas las pestañas. Si tus datos ya están en el teléfono, ves de una vez la pestaña donde estabas, y un círculo gira arriba hasta que termina de sincronizar. Este círculo reemplaza la píldora "Sincronizando…", que ahora solo aparece si algo falla.
- Ajustes, Análisis y Movimientos (lista y calendario) tienen su propio esqueleto cuando aún no hay nada que mostrar, por ejemplo en un equipo nuevo. Se acomoda a cada usuario: Movimientos dibuja tantas filas y días marcados como tuvo la última vez, y Análisis tantos gráficos como tienes visibles.
- Las demás pantallas muestran el círculo girando en lugar de "Cargando…".

## [1.1.0] — 2026-10-28 · series 2

### Changed

- La pantalla "Trayendo tus datos…" ahora es un esqueleto de Inicio con una luz que lo cruza de lado a lado. El encabezado sale de una vez y, mientras cargan los movimientos, cada sección queda como bloques del mismo tamaño, así nada salta cuando llegan los números. Con "Reducir movimiento" la luz se queda quieta.

## [1.0.4] — 2026-10-27 · series 2

### Fixed

- Android: al activar las notificaciones ya no se abre siempre "Alarmas y recordatorios" dejándote atascado. Los recordatorios usan alarmas normales (pueden sonar unos minutos tarde), que no necesitan ese permiso.
- Descarga pública: el APK del link de siempre queda en 1.0.4.

## [1.0.3] — 2026-10-27 · series 2

### Fixed

- Métodos de pago: las tarjetas muestran el logo de Step up (el de la app) en vez de la "S" antigua, también como marca de agua del billete de Efectivo.

## [1.0.2] — 2026-10-27 · series 2

Los pendientes 2 a 8 de la auditoría total (`docs/consejo/audits/2026-10-26-total/`).

- Finanzas: con "Día hábil antes", solo el salario se pasa al periodo que paga, no un repetido del sábado (A-4); la bandeja ya no une sola una prima de igual monto cuatro días antes del salario (A-5); "Falta pagar" muestra lo que falta en cada fila y lo que puso el bolsillo (A-6); "Dónde más gastas" no junta comercios de otra categoría (A-7); al eliminar una tarjeta avisa cuántas compras quedan sin pagar (A-8); un repetido compartido que empieza el mes que viene ya se ve pendiente (B-1).
- Tasas: un movimiento con fecha pasada en otra moneda usa la tasa de su día (tabla `fx_rates_history`, migración 0047).
- Front: un solo marco de hoja (C-6), toques de 44 px (C-7), el consentimiento y el tour atrapan el foco (C-8, C-9), los errores al guardar en viajes, bolsillos, métodos y monedas se avisan (C-10), un viaje que no existe lo dice (C-11).
- Rendimiento: índice `tripId` y lecturas por índice en viajes y wallet (C-13); pantallas secundarias y textos de la landing fuera de la carga inicial (C-14).
- Back: send-reminders no se cae sin VAPID (D-12); lo borrado se purga a los 180 días y se quita un índice repetido (migración 0048, D-9, D-11).
- Android: el ícono de notificaciones sin recorte (algunos teléfonos mostraban solo el círculo); sin permiso de alarmas exactas ni ID de publicidad (H-14). `docs/DATA_SAFETY.md` con el formulario de Play y la guía para limitar la key de Firebase (H-13, D-10).
- QA: e2e de confirmaciones, borrado de método, página pública de borrado y viaje inexistente; reloj fijo en 10, 24, 35 y 49 (F-2).

## [1.0.1] — 2026-10-27 · series 2

Version reset again (Root): the app starts at 1.0.1 from this release. The
earlier 1.0.1 to 1.0.4 entries below are kept as history. Android's
versionCode comes from the CI run number, so APK updates still install.

### Added
- Diálogos de confirmación nuevos: archivar una categoría, generar una clave nueva de atajos y rechazar una invitación a una cuenta compartida.
- El respaldo incluye los viajes (formato 3); los respaldos anteriores se siguen importando.

### Changed
- Eliminar un repetido, eliminar un plan de ahorro e importar un respaldo usan el mismo diálogo de confirmación que el resto de la app.
- Textos legales: viajes, monedas, red y color de las tarjetas, nombre de perfil, datos para recibir pagos, dictado por voz y Turnstile al crear la cuenta y recuperar la contraseña. Todos vuelven a aceptar los términos.
- iOS: textos de permiso del micrófono y del reconocimiento de voz; PrivacyInfo declara nombre, datos de pago, SMS y contenido propio.
- Android: las notificaciones muestran el logo (el cuadro con la gráfica) en azul de la marca, no una línea que parecía un lápiz sobre ámbar.
- Más contraste en los textos tenues (claro y oscuro), mayúscula inicial en "Solo tú", "No participas", "Prestaste" y "Diciembre".

### Fixed
- Viajes: un bolsillo ya no paga dos veces el mismo dinero con gastos de fechas futuras, y borrar el bolsillo de un viaje lo deja pagando desde Sin asignar.
- Bolsillos, viajes y las hojas de Ajustes: el botón queda sobre el teclado.
- Monedas rápidas: dos toques seguidos ya no pierden el segundo, y una moneda agregada sale en el + al abrirlo directo.
- Ingest: el error de un servicio de notificaciones ya no vuelve en la respuesta, el tope de tamaño vale aunque falte content-length y el comercio ignorado respeta el límite por minuto.
- Supabase (0046): consents solo se lee y se inserta, un registro sin versión de términos ya no falla y hay checks para el monto pagado por bolsillo y las monedas extra.

<!-- Numbering restarted here: the entries below belong to an earlier series whose version numbers repeat the ones above (series 3). Dates are the real ones. -->

## [1.0.4] — 2026-10-26 · series 3

### Fixed
- Métodos de pago: el ícono y la barra de cupo excedido usan los colores del tema (CI volvía a estar en rojo). Los logos de Visa/Mastercard/Amex conservan sus colores de marca.

## [1.0.3] — 2026-10-26 · series 3

### Changed
- Métodos de pago: la tarjeta de Efectivo se ve como billete (líneas finas onduladas, doble marco y un rosetón con la S como marca de agua), siempre en verde.
- Efectivo ya no tiene selector de color en el editor (un color guardado antes se borra al guardar) y la tarjeta ya no muestra "Efectivo · sin fechas".

## [1.0.2] — 2026-10-26 · series 3

### Fixed
- Viajes: Desde y Hasta se ven centrados y del mismo alto que los demás campos en iPhone, Android y escritorio (etiqueta propia sobre el selector nativo).
- Viajes: el presupuesto opcional se esconde tras "+ Agregar presupuesto" (abierto al editar un viaje que ya lo tiene).

## [1.0.1] — 2026-10-26 · series 3

Version reset (Root): numbering continues from 1.0.1. Android's versionCode
keeps growing from the CI run number, so the APK still installs over 1.9.x.

### Added
- Métodos de pago: each card can take its own color (Índigo, Grafito, Vino,
  Verde, Azul, Negro, Dorado) in the card's editor; with none picked it keeps
  its type's color. Synced (migration 0045) and in backups.

### Changed
- Métodos de pago opens with every card closed and stacked; tapping one opens it.
- The card network (Visa, Mastercard, Amex) changes only in the card's
  editor; tapping the logo no longer cycles it, and "+ Red" is gone.

### Fixed
- Credit cards show again what has been used of them ("Usado"): unpaid
  purchases up to today, this month's and older ones still owed, with the
  "Cupo" bar when a limit is set and "Sin cupo" when not.

<!-- Numbering restarted here: the entries below belong to an earlier series whose version numbers repeat the ones above (series 4). Dates are the real ones. -->

## [1.9.1] — 2026-10-26 · series 4

### Fixed
- Viajes: in Nuevo viaje / Editar viaje, Desde and Hasta no longer overlap or run off the screen on iPhone; the dates sit side by side and stack on narrow screens, and the sheet never scrolls sideways. Trip cards, the summary and the movements list also wrap or trim long text on any width.

## [1.9.0] — 2026-10-26 · series 4

### Added
- Viajes (docs/VIAJES.md): a "Viajes" button in Movimientos opens the list
  of trips (En curso, Próximos, Pasados); a card on Inicio while one is on;
  each trip has a summary (spent, budget, from savings vs from the month,
  by category) and "Añadir gastos de antes", which only tags.
- A trip is paid from Mi disponible or from a savings pocket (all of it or
  an amount). Each expense takes from the pocket when it's recorded and
  doesn't lower the month's disponible; when the pocket runs out the rest
  comes from the disponible, with a notice.
- In the + during a trip: "Viaje" (on by default, can be turned off) and
  "Se paga con" (the pocket or Mi disponible).
- SMS and dictation during a trip go to the trip by default, with
  "De mi mes" to keep them out of it (a subscription, say).
- Editing an expense: put it in a trip or take it out (tag only; out of a
  trip, the pocket no longer pays it).
- Análisis: "Pagado con ahorros" under the balance when a pocket paid
  part of the period's spending.
- Migration 0044: `trips` table, `transactions.trip_id` and
  `transactions.funded_amount`.

## [1.8.0] — 2026-10-26 · series 4

### Added
- Ajustes → Moneda: real brasileño (BRL, R$) in the base list and "+ Agregar moneda", a country search (Spanish or English, accents and case ignored, also by currency name and code, up to 5 results) over a catalog of ~40 countries. Each result shows flag, country, currency, code, symbol and "1 XXX = {main} {value}"; one already on the list says "Agregada" and isn't duplicated. Added currencies (Settings.extraCurrencies, migration 0043) show in Principal and Monedas rápidas and work in expenses, income, recurring items and dictation.
- Every currency row shows its value in the main currency, from today's cached rates (fx_rates / ExchangeRate-API) with the catalog's rough rate as fallback, and recalculates when the main currency changes.
- Ajustes → Métodos de pago as a wallet: stacked cards showing their top strip; tapping one opens it (350 ms) and pushes the next down, one open at a time, the default one first; tapping the open card edits it. Débito indigo, Crédito graphite/gold (the second one wine), Efectivo green, with the Step up S and the profile name in capitals. "Usar por defecto" on the open card.
- Optional card network (Visa, Mastercard, American Express) for debit and credit: chosen in "Nuevo método", logo at the card's bottom right, tapping it on the open card cycles the network ("+ Red" when none). PaymentMethod.network (migration 0043, existing methods stay null), included in backups. No card number, expiry or CVV is ever asked.

## [1.7.0] — 2026-10-26 · series 4

### Added
- Análisis: optional "Dónde más gastas" card (fixed format, hidden by
  default, added from Organizar). Shows the period's top 5 merchants with
  their purchase count; branches go into their chain ("Exito Laureles"
  into "Exito" when both exist); Pago QR, Transferencia and Retiro are
  left out.

## [1.6.1] — 2026-10-26 · series 4

### Fixed
- Legal texts: the owner's domicile is Medellín, and contact is by email only.

## [1.6.0] — 2026-10-26 · series 4

### Added
- Step up is for people 18 or older: Crear cuenta asks to confirm it in a
  second box, separate from the terms, and neither comes pre-ticked.
- The acceptance is stored as proof (version, date, platform, app version)
  in the new `consents` table (migration 0042): sign-up sends it and a
  trigger writes it. Accounts without the current version accept the new
  terms and the age once, on a screen before the app.
- Legal › Eliminar tu cuenta: a public page (stepup-finance.com/legal/eliminar-cuenta)
  explaining how to delete the account with or without the app, as Google
  Play requires.
- iOS privacy manifest (PrivacyInfo.xcprivacy) and the export compliance
  key (HTTPS only).

### Changed
- Legal texts rewritten from the legal review: the owner is named, the
  hosting is Cloudflare, Firebase (Android notices), the push services and
  the Shortcuts inbox are listed, the rights procedure and deadlines from
  Ley 1581 are spelled out, shared accounts and shortcuts get their own
  terms, important changes are accepted again in the app, and "sin ánimo
  de lucro" is gone.

### Removed
- Location: the plugin and the location permissions on Android and iOS,
  which nothing used.

## [1.5.2] — 2026-10-26 · series 4

### Fixed
- A repeating Ahorro keeps its pocket: editing it in Repetidos no longer
  drops the pocket (new months used to land in "Sin asignar"). The repeat's
  form now shows the pocket chips for Ahorro, pending copies follow the
  rule's pocket, and copies written without it go back to it.

## [1.5.1] — 2026-10-26 · series 4

- Android app: native push turned on (Firebase config added).

## [1.5.0] — 2026-10-26 · series 4

- Android app: native push (Firebase Cloud Messaging) for the movements that
  arrive from Atajos/SMS, even with the app closed. Off until the Firebase
  config (`android/app/google-services.json`) and the `FCM_SERVICE_ACCOUNT`
  secret are in place. Reminders stay local notifications, so they never
  ring twice.

## [1.4.1] — 2026-10-26 · series 4

From the re-audit after 1.4.0 (/mnt/project-files/auditoria-flujos/reauditoria.md).

### Fixed
- Inbox: an income that matches a pending copy of a repeating income (amount within 5 %, date within 5 days), like the salary arriving on the business day before, marks that copy received with the SMS's date and amount instead of recording it again. It keeps counting in the period it was scheduled for; "Deshacer" puts the copy back to pending.
- The ingest bundle (`pushText.gen.js`) is regenerated with the current texts; the council's 1.4.0 review describes the final pay-day design.

## [1.4.0] — 2026-10-26 · series 4

From the audit of every flow (docs/consejo/audits/2026-10-26/).

### Added
- Pay day on a business day: "Si tu día de pago cae en fin de semana o festivo, ¿cuándo te pagan?" (That day / Business day before / Business day after), in Ajustes › Cómo te pagan and in the initial setup. Colombia's public holidays are worked out on the device (fixed, Ley Emiliani, Easter-based). The periods, biweekly or monthly, don't move: spending on the 23rd and 24th stays in the period of the 10th. Only the salary (a repeat's income) that arrives early counts in the period it pays: paid on the 25th, Sunday 25 October 2026, the pay that comes on Friday the 23rd belongs to the period of the 25th; a repeat moved to another day keeps its period. If the period of the 10th is already at 0 and you keep spending on those days, it closes at 0 and the excess comes off the new pay (\"Gastado antes del día de pago\"). Without an answer nothing changes. Migration 0041.

### Fixed
- Signing in no longer flashes the initial setup ("¿Cómo quieres que te llamemos?") on accounts that already did it, on the web and in the app; new accounts still get it.
- Saldo a favor is recalculated whenever its closed period changes (a late SMS, an edit, a shared repeat), instead of keeping the first amount and counting money twice; a period nobody opened the app in still passes its leftover on.
- Pay days 29 and 30 (or 30 and 31) no longer leave an empty period in February.
- Inbox: a movement takes the SMS's date ("el 16/10", or the day it arrived), not the day it's reviewed; dollar and euro purchases come in again with their currency; "Descartar siempre" is not offered on generic concepts (Transferencia, Retiro, Pago QR…); the same SMS twice within 10 minutes enters once; card payments and truncated "recibiste una transferencia" SMS are handled; better concepts for two bank templates; merchants you discard always no longer notify.
- Reminders from the server go in the subscription's language and the account's currency; shared "X te debe" rows don't get reminders; the Android/iOS app reschedules its reminders on every local change. Android versionCode no longer goes down when the version is reset.
- Compartidas: leaving an account removes its upcoming copies and month rows and re-splits or stops the repeats you took part in; editing a repeat asks "Solo esta / Esta y las siguientes"; only whoever wrote an expense down can delete it; simplified payments keep "Simplificar deudas" and the single currency from being turned off; the month row matches Saldos in a single currency; a payment whose expense was deleted no longer breaks syncing every shared account. Migration 0039.
- Backups keep every field (Sacar, pockets, savings opening, ignored merchants, plans, pocket moves); restoring marks what the backup doesn't hold as deleted and lets restored rows sync again. Older backups still import.
- Repeats: copies edited by hand keep their date and category; copies in another currency keep it. Pockets: negative pockets show in red with why; deleting a pocket unlinks its repeats.
- Deleting the account is blocked until every shared debt is settled ("Primero salda en X"). Migration 0040.
- On desktop, invite links and password links open the app instead of the landing.
- Sync reads every page of pocket moves, an old device can't bring back deleted categories, methods or repeats, and sync errors read in plain words.

## [1.3.1] — 2026-10-26 · series 4

### Fixed
- iPhone notifications that reached the phone but never showed a banner: each inbox entry now has its own notification tag (one tag per user made iOS replace an older notification in silence), pushes go with high urgency, and inbox pushes live 24 h instead of 1 h.

## [1.3.0] — 2026-10-26 · series 4

### Added
- Android/iOS app: reminders arrive as notifications from the phone itself (local notifications), with no server or network. The app asks once on Inicio, after the welcome tour; Ajustes › Notificaciones turns them on or off and sends a test one. Notices made on the server (Atajos, end of a savings plan) still need native push (FCM), coming next.
- Location permission declared on Android and iOS, with `src/lib/nativeLocation.ts` to ask for it, ready for "where this expense happened".

## [1.2.2] — 2026-10-26 · series 4

### Security
- Security audit (docs/consejo/audits/2026-10-25/seguridad.md).
- Content-Security-Policy and HSTS on stepup-finance.com: only the app's own scripts and Turnstile run; data goes only to Supabase, the exchange-rate API and Turnstile.
- Android app: no cloud backup or device transfer of the session and cached data (`allowBackup="false"`, data extraction rules).
- A link that opens the Android/iOS app (`https://stepup-finance.com//other.site`) can no longer send the app to another site.
- Tapping a notification only ever opens a page of the app.
- Migration 0038: the signed-out role loses every permission on user tables, and nobody keeps TRUNCATE (it skips RLS). RLS already protected each row.
- Dependencies updated within range (vite, zod, vitest and others: `npm audit fix`).
- docs/NOTIFICATIONS.md: the example VAPID keys are placeholders now.

## [1.2.1] — 2026-10-25 · series 4

### Added
- The test Android app can be downloaded at https://stepup-finance.com/descargas/step-up.apk (email providers block .apk attachments). The native builds leave that folder out.

## [1.2.0] — 2026-10-25 · series 4

### Added
- Android and iOS app with Capacitor (`android/`, `ios/`, docs/APP_NATIVA.md). The same web app, carried inside and served as https://stepup-finance.com, so sign-in, the captcha and the invite links work as on the web. The "Android" workflow builds a test APK on every change and leaves it as a download.
- App Links: stepup-finance.com links (invites, the sign-up and new-password emails) open the Android app (`public/.well-known/assetlinks.json`).

### Removed
- The unfinished Flutter app in `mobile/`.

## [1.1.3] — 2026-10-21 · series 4

### Fixed
- Confirmation dialogs with three options ("¿Descartar …?") had squashed buttons; they now keep the 50 px pills of the design, and the discard steps show the amber "!" icon.

## [1.1.2] — 2026-10-20 · series 4

### Fixed
- Compartidas: los gastos compartidos que se repiten y la fila "X te debe" / "Le debes a X" ya salen en cualquier mes que mires (hasta 2 años), igual que tus recurrentes. Antes se cortaban a los 95 días y desde febrero no salían. El límite se guarda en el dispositivo y solo crece, para no borrar y volver a escribir filas al reabrir la app.

## [1.1.1] — 2026-10-20 · series 4

### Fixed
- Compartidas: los meses que vienen ya muestran la fila "X te debe" / "Le debes a X" con lo que dejarán los gastos compartidos que se repiten (antes solo salía la copia del gasto, sin la deuda, y el Restante de esos meses quedaba por debajo). Los pagos siguen saldando solo los meses reales.

## [1.1.0] — 2026-10-20 · series 4

Version set back to 1.1.0 at Root's request (main was 1.8.0).

### Added
- Savings pockets (docs/BOLSILLOS.md): Mis ahorros split by purpose, with
  "Sin asignar" for the rest (everything saved before stays there). Inicio's
  Mis ahorros card shows a colour bar per pocket and opens the "Mis ahorros"
  sheet: list with goal progress, Ingresar / Sacar / Mover and create / edit /
  delete, without leaving Inicio. Sacar and Mover can't exceed the pocket's
  balance; Mover doesn't change the total or the available balance; deleting
  a pocket asks first and its balance goes to Sin asignar.
- Nuevo movimiento · Ahorro (+) keeps its form and adds the pocket row
  ("Ingresar en el bolsillo" / "Sacar del bolsillo") under "Tu ahorro",
  which now follows the chosen pocket.
- Migration 0037 (savings_pockets, savings_moves, pocket_id), applied.

### Changed
- "Apartar" is now "Ingresar" in Step up AI and the savings plan texts.

<!-- Numbering restarted here: the entries below belong to an earlier series whose version numbers repeat the ones above (series 5). Dates are the real ones. -->

## [1.8.0] — 2026-10-20 · series 5

### Added

- Confirmation before critical actions (docs/DIALOGOS.md): one `ConfirmSheet`
  (floating bottom sheet, or a centred dialog to leave without saving) with
  `useConfirm()`, Cancelar on the left and the action on the right, coloured
  red, blue or amber by what it does, with a summary card when a balance
  changes. Asks before: deleting one or several movements (with the effect on
  the saldo disponible), taking money out of Mis ahorros, marking a recurring
  saving as paid on Inicio, leaving the + sheet, a budget amount or the chart
  wizard with unsaved data, recording a payment in a shared account, leaving
  one, deleting a shared expense or stopping its repeat, deleting your own
  chart or resetting a built-in one, removing a budget or goal, creating a
  Step up AI plan, changing the main currency or the pay days, signing out,
  deleting a payment method and clearing the AI chat.
- Marking as paid (Inicio, Movimientos, selection, card statement) stays one
  tap and shows a toast with Deshacer instead.

### Changed

- Por revisar: Descartar asks "Solo este movimiento" or "Descartar siempre";
  only "siempre" remembers the merchant, after a second red step. Before, every
  discard remembered it.
- The browser's own `window.confirm` boxes in Compartidas are gone.

## [1.7.0] — 2026-10-20 · series 5

### Added

- Welcome tour over Inicio (docs/TUTORIAL.md): four steps that highlight the
  available balance, the +, "Movimientos por confirmar" and the tab bar,
  then "Todo listo" with "Registrar mi primer movimiento". Shown once after
  the initial setup (`onboardingTourDone` per user), "Omitir" on every
  step, step 1 follows "Cómo te pagan". With an empty Inicio it shows a
  balance and a strip marked "Ejemplo". Ajustes → "Ver el recorrido otra vez".

## [1.6.3] — 2026-10-20 · series 5

- The + sheet saves a gasto or ingreso with just the amount: "¿En qué fue?" is optional and an empty one takes the category's name, else "Gasto"/"Ingreso".

## [1.6.2] — 2026-10-20 · series 5

### Fixed

- Nuevo movimiento › Ahorro: "Ingresar" now goes on the Ingresar/Sacar
  selector, and the bottom button says "Ahorrar" again.

## [1.6.1] — 2026-10-20 · series 5

### Changed

- Inicio: the strip for movements that arrived from automations now reads
  "Tienes n movimientos por confirmar" with a "Confirmar ›" button.
- Nuevo movimiento › Ahorro: the bottom button says "Ingresar" instead of
  "Ahorrar" (the Ahorrar/Sacar selector stays the same).

## [1.6.0] — 2026-10-20 · series 5

### Added

- Shared accounts: each person can save up to five accounts in their payment
  details, national (bank, wallet, Bre-B key) or international (bank account
  with IBAN and SWIFT, PayPal, Wise), each with its own Copiar. Members and
  Saldar show them all. Migration 0036 (`settings.pay_accounts`,
  `shared_pay_accounts`); older versions keep seeing the first national one.

## [1.5.0] — 2026-10-20 · series 5

### Changed

- Shared accounts in Movimientos: only what you paid (or received) shows, for
  its full amount and in its category, and each account gets one row per month
  with what is left to settle ("Viaje te debe" or "Le debes a Viaje"). Tapping
  that row opens the account. Each payment is its own row and lowers the month;
  payments settle the oldest months first. No more per-expense "tu parte",
  "prestado" or "X te debe: <gasto>" rows. Análisis counts what you paid in full.
- The month rows add up to what Saldos says: upcoming copies of a repeating
  movement show your own row but count toward debts only once they are real.
- A shared charge in another currency follows the day's rate until its date and
  then stays at that day's rate (card charges in dollars).
- "Todo en una moneda" shows the rate the readable way round ("1 USD = 3.183
  COP" instead of "1 COP = 0 USD").

## [1.4.1] — 2026-10-19 · series 5

### Fixed

- Bank SMS that iOS hands over cut right after the verb ("Bancolombia:
  NAME pagaste", without the amount) were dropped as "not a movement".
  They now reach the inbox so the amount can be added there, named
  "Pago QR" or "Transferencia recibida" instead of the user's own name.
- Amounts written "COP272.007,00" (credit card purchases) count as a
  movement too; before, only "$" did.

## [1.4.0] — 2026-10-19 · series 5

### Added
- Cuentas compartidas: pestaña Historial con qué deuda se pasó a quién al
  simplificar y por qué, y cada pago de deuda.

### Changed
- Con "Simplificar deudas", tus movimientos solo dejan pendiente lo que de
  verdad vas a pagar o te van a pagar (una fila por pago simplificado); lo
  compensado queda pagado. Los totales de Compartidas cuentan igual.
  Al apagarlo, tus movimientos vuelven a como estaban: las filas que la
  cuenta borró regresan y lo que la cuenta marcó como pagado vuelve a
  pendiente si toca (lo que marcaste tú a mano se queda).
- En la lista de Compartidas, los totales y el saldo de cada cuenta van en
  tu moneda principal; dentro de la cuenta se mantiene la moneda de cada
  gasto o pago.

## [1.3.0] — 2026-10-19 · series 5

### Added
- Nuevo ahorro: a "¿Ya lo tenías ahorrado?" switch under Ahorrar. On, the
  big amount is saved as what you already had (dated "Lo tenías desde")
  and the note says it doesn't leave your available.
- A new user's first Ahorro asks "¿Empiezas de cero o ya tenías algo?".

### Removed
- The "Ajustar" link and its separate field for what you already had.

## [1.2.3] — 2026-10-19 · series 5

### Fixed
- Repeating movements in shared accounts show up in your own Movimientos
  for the coming months too, pending, like your own repeating ones (up to
  ~3 months ahead). Before, your part only appeared once the day came.
  On its day the real one takes the copy's place and keeps what you set
  on it (paid, category).
- Deleting the only movement of a repeating rule in a shared account also
  stops the rule; before, it stayed active with nothing to stop it from.

## [1.2.2] — 2026-10-19 · series 5

### Fixed
- Reminder pushes carry their own tag. iOS treated untagged ones as the
  same notification and swapped a new one in silently, with no banner.
  Needs send-reminders redeployed.

## [1.2.1] — 2026-10-19 · series 5

### Fixed
- Cerrar un modal con Escape devuelve el foco al botón que lo abrió también cuando el modal enfoca un campo al abrirse (el + del teléfono). `useDialogo` guarda el botón en el primer render, antes del autoFocus.

## [1.2.0] — 2026-10-19 · series 5

### Added
- A bell beside every movement whose reminder is still to fire, in
  Movimientos (phone and desktop) and in Inicio's scheduled list.

### Fixed
- Reminders are armed for every pending movement on each sync, wherever it
  came from: marked pending with the circle, recurring copies, installments,
  Shortcuts, the inbox. Before, only the + sheet and "Editar gasto" created
  one, so an expense turned pending from the list never reminded. Changing
  the rule in Recordatorios now moves the reminders still to come.
 — 2026-10-19

### Added
- Desktop landing (docs/LANDING.md): on desktop (≥ 1100 px) every route
  shows it, with the logo, "Tu plata," and the typewriter line, the
  "Próximamente" App Store and Google Play badges (not links yet), the link
  to stepup-finance.com and a ten-step tutorial on a phone (autoplay every
  5 s, arrows, dots, pause) with Vicent's sample data. ES/EN translates
  everything, the phone included.
- The legal pages on desktop in the landing's look; the footer links to
  Privacidad, Términos and Contacto (mail).
- SEO: title, description and og/twitter tags in index.html.

### Changed
- The desktop app is still in the code but not shown for now; the e2e
  builds turn the landing off (`VITE_DESKTOP_LANDING=off`) to keep testing it.

## [1.0.0] — 2026-10-19 · series 5

Step up starts its numbering again here (Root, 2026-10-19): this is the
first release of the Índigo design, and versions go up from 1.0.0 with the
usual rules. Everything up to 1.28.0 below is the history before the
restart. It gathers 1.0.0-beta.1 to 1.0.0-beta.8 below: the new phone
design and Ahorro as its own kind of movement (Ahorrar and Sacar, Mis
ahorros, Saldo a favor; migration 0031, applied).

### Added
- Compartidas: whoever created an expense can edit it (concept, category, amount, who paid, the split, the date and the currency), as long as nobody in it has left the account.
- Compartidas: "Simplificar deudas", a switch per account in Saldos. On, the account suggests the fewest payments that settle everyone (like Splitwise), per currency, and you settle yours from there; off, it goes back to pair by pair. Needs migration 0032.
- Compartidas: "Todo en una moneda", under Simplificar deudas. Whatever you owe each other in other currencies is converted at that day's rate, which then stays fixed, and the fewest payments are worked out in that currency: if Santi owes you dollars and you owe Emmanuel pesos, Santi pays Emmanuel your part and passes you the rest. The Saldos total becomes one number. Needs migration 0033 (applied).
- Inicio: Mis ahorros follows the month you are looking at. Each month shows what was saved up to its end, the current and coming ones with what is planned in them, like "Falta recibir" and "Falta pagar" do ("+ $5.000.000 planeado este mes"). Before your first saving it says "Aún no tienes ahorros". What you already had saved ("¿Ya tenías algo ahorrado?") now keeps the day you entered it and counts from that month on, never in the months before (migration 0034, applied). For saving every month, Nuevo ahorro has "Se repite cada mes".
- Compartidas: adding or editing a shared movement opens the same sheet as the +, with Gasto, Ingreso and Ahorro (Ahorrar and Sacar), the bell, the mic, the date and "Se repite cada mes". The only extras are who paid it (or received it) and how it's split. From the + itself, "Dividir con amigos" picks the account inside the sheet and keeps what you typed. Payment method and cuotas are not offered in a shared movement.
- Compartidas: "Cuenta compartida" as who paid or received a movement. It comes from or goes to the account's own fund: it touches nobody's personal finances and creates no debts, and the fund's balance shows at the top of the account. A shared income received by someone means they owe the others their parts, and each member gets their part as income; a shared saving goes to each member's Mis ahorros. Needs migration 0035 (applied).
- Nuevo movimiento: the mic dictates right there. What you say shows under the title and fills the amount, the name and the rest of the sheet, without opening another screen.

### Changed
- Nuevo movimiento, Compartidas, editing a movement and repeated movements: the phone's own keyboard instead of the built-in number pad. The amount opens the number keyboard (with a comma when the currency has cents) and the name opens the letters one; Guardar stays right above the keyboard. Every number field in the app (days, cuotas) asks for the number keyboard.
- Compartidas: who paid and how it's split are folded into one line, "Pagaste tú · Partes iguales ▾", like the currency and date line. Tap it to change them; if a split doesn't add up, the line says so.
- Ahorro: the button that puts money in your savings says "Ahorrar" ("Ahorrar $ 100.000") instead of "Apartar".
- Nuevo movimiento: the bell only turns the reminder on or off. On, it follows the general rule in Ajustes > Recordatorios; off, this movement has no reminder.
- Step up AI's bubble sticks to the closest side when you let it go, and never goes lower than the bottom bar.
- Movimientos > Lista opens on Pendientes on the phone; Todos and Pagados are one tap away. When nothing is pending, "Ver todos" shows the rest.
- English: "Transaction type" instead of "Movement type" in the new-transaction sheet.

### Fixed
- Bank SMS: the iOS automation runs on every message from the bank, so codes, notices and ads reached Por revisar with a notification. Now only a movement goes on (an amount after "$" and a verb like compraste, pagaste or recibiste); the rest is dropped without a trace. Needs the ingest function redeployed.

### Docs
- docs/FINANCIAL_LOGIC.md explains Mis ahorros (Ahorrar / Sacar) and Saldo a favor.
- docs/rediseno/REFACTOR-INDIGO.md: checklist done, with what changed from the spec and why.

## [1.0.0-beta.8] — 2026-10-15

Índigo phase 7: Ajustes.

### Added
- Ajustes > Notificaciones has "Enviar notificación de prueba" once notifications are allowed on this device, so you can check they arrive.

### Changed
- Reminders: the time is no longer moved with − and +. Tapping it opens a small panel under the row where you type it ("8", "8:30" or "830") and pick a. m. or p. m.; something that isn't a time is not saved and the panel says so.
- Cómo te pagan: the pay days are typed (1 to 31) instead of stepped. If a day lands too close to the other pay day, it moves to the nearest valid day and a message says where it went.

## [1.0.0-beta.7] — 2026-10-15

Índigo phase 6: Step up AI as a bubble.

### Added
- On the phone, a see-through ✦ bubble floats over Análisis, starting just above the +. Drag it anywhere with a finger or the mouse and it stays there on this device; a short tap opens Step up AI. It hides while a sheet or another screen is open, and it doesn't appear on other tabs.
- In that chat, "Crear este plan" creates the plan and its budgets right there, and the chat answers with a "Plan creado" card that has "Ver presupuestos". "‹ Análisis" closes the chat.

### Changed
- On the phone, the "Ayúdame a ahorrar" entry card is gone when you have no plan: the bubble is the way in. The plan screen still opens from an active plan's card and from Presupuestos, to adjust a plan by hand, and the card comes back if Step up AI is turned off. Desktop is unchanged. There is still no AI model: the answers are rules run on the device.

## [1.0.0-beta.6] — 2026-10-15

Índigo phase 5: Análisis on the phone.

### Added
- Drawn charts with a pencil: Ingresos vs. gastos (shown by default) plus Tendencia del gasto, Gasto por día and Ahorro acumulado (hidden until added from the Galería). Each one shows the value on each bar or at the end of the line, the average of each series and the highest, and a reading line like "Gastos en Septiembre: 7,5M, 3 % más que en Agosto". Tapping or hovering a column or point spells it out below, including "Sobra" when both income and expenses are shown.
- Editing a chart (the pencil) opens a sheet with a live preview: Barras | Línea | Combinado, Qué mostrar (Ingresos, Gastos, Ahorro, Balance; at least one), Agrupar por Día | Semana | Mes, and Periodo (14 days, 8 weeks, 6 or 12 months). The charts that come with the app can be restored to the original; your own can be deleted.
- "+ Crear gráfico propio": three steps (Datos, Cómo, Nombre) under a fixed preview. The new chart goes in second place.
- Organizar gráficos has Lista, Compacta and Galería views. In Lista and Compacta you drag by the handle or use ↑ ↓, and the eye shows or hides a chart. In Galería you tap a thumbnail to add or remove it.

### Changed
- Ahorro counts apart in Análisis, never as Gastos. The balance still subtracts what you set aside, and the card says "Ahorro $ X aparte, no cuenta como gasto."
- The phone's balance card is left-aligned: "Balance de {Mes}" with its days, the balance at 26px, and an Ingresos bar and a Gastos bar.
- The default order is Presupuestos, Gastos por categoría, Ingresos vs. gastos, Fijos vs. variables, Por método de pago. A saved order keeps its arrangement, and new charts are added at the end.
- "Organizar gráficos" now sits under the period selector, on the right. Its count only includes charts you hid yourself.

## [1.0.0-beta.5] — 2026-10-15

Índigo phase 4: shared accounts on the phone.

### Changed
- The phone's shared expense form is "Agregar movimiento" and looks like a normal movement: categories in one line with three and "Ver más", the currency behind a discreet "COP ▾", and a "Se repite" switch (monthly, with the other frequencies under it). ¿Quién pagó? and ¿Cómo se divide? stay as they were.
- The phone's new-account types sit in one chip line. Desktop dialogs are unchanged.

## [1.0.0-beta.4] — 2026-10-15

Índigo phase 3: Inicio.

### Added
- Inicio's header has a Cuentas compartidas button beside the month, with an amber dot while you owe something; the card at the end of Inicio is gone.
- "N movimientos llegaron solos · Revisar ›" under the hero opens Por revisar, a full screen with Pendientes | Anotados: change the category on the row, Descartar or Anotar right there ("Sin categoría" goes to Compras); one missing its amount says "Completar" and opens the one-by-one sheet, as does tapping the row. "Todo al día" when nothing is left.
- Mis ahorros and Saldo a favor cards. Mis ahorros shows the total and this month's change, and opens Nuevo movimiento on Ahorro. Saldo a favor is always there; it reads $ 0 when nothing passed or it was deleted.
- An Ahorro row in "Falta este mes" says "Se suma a tu ahorro".

### Changed
- Chip rows: a chosen chip past the cut takes the last visible slot instead of adding one more.

## [1.0.0-beta.3] — 2026-10-15

Índigo: new data for Inicio (Saldo a favor, Por revisar) and phase 3.

### Added
- Saldo a favor: when a pay period closes with money left, that money passes to the running one as income ("Saldo a favor · De la Quincena del 25", or "De Septiembre" when paid monthly). The closed period drops by the same amount, so the month counts it once. Only when something is left; no debt is carried. It can be edited or deleted like any income and, once deleted, doesn't come back. Análisis leaves it out.
- Por revisar remembers the merchants you discard and discards what comes from them later without asking; "Deshacer" forgets it again. Migration 0031 (`ignored_merchants`).

## [1.0.0-beta.2] — 2026-10-15

Índigo phase 2: the + and "Nuevo movimiento".

### Added
- On the phone the + opens "Nuevo movimiento" straight away: Gasto | Ingreso | Ahorro, the amount large, categories on one line, and "COP · Hoy · Débito ▾" for currency, date, method, installments and "Dividir con amigos". The bell sets a reminder and the mic opens "Contarle a la app", whose "Ajustar" fills this sheet.
- "Se repite cada mes" in the same sheet, with the day typed in, saves a recurring rule.
- Ahorro, a fixed category that can't be edited or archived. "Apartar" leaves the month's money as an outflow and adds to Mis ahorros; "Sacar" only lowers Mis ahorros (it never comes back to "Te queda") and can't take out more than there is. "Tu ahorro" shows the before and after, and "¿Ya tenías algo ahorrado?" sets the starting amount (40 M + 3 M set aside = 43 M). Migration 0031 (`savings_out`, `savings_opening`).

### Changed
- "Sacar" rows stay out of every sum (balance, Te queda, Análisis); showing Ahorro apart from Gastos in Análisis comes in phase 5.
- The tablet rail and the desktop "Nuevo movimiento" keep the menu for now; links (`?nuevo=1`, Atajos) keep opening the full form.

## [1.0.0-beta.1] — 2026-10-15

Índigo redesign (docs/rediseno/REFACTOR-INDIGO.md), phase 1: visual base. Lives on the integration branch until 1.0.0.

### Changed
- Light theme takes the Índigo tokens (paper, sunken, lines, text, amber, green, red); dark already matched. New `--text-2`. Readable text keeps its AA `-text` colors, and `--text-faint` stays at 4.5:1: the spec's `#99A0B3` goes to `--text-dim` (chevrons, decoration).
- Months always start with a capital, mid-sentence too ("Solo para Octubre", "1 Sep 2026").
- Currency chips on the phone: one line that scrolls, centred when it fits; "Ver más" only goes away when tapped and the rest appears on the same line. Picking one no longer folds the line back.
- WhatsApp button colors come from tokens; a unit test now fails on any hex literal in a component.

### Added
- `ChipRow`, the shared one-line chip row (categories, currencies, account types).

<!-- Numbering restarted here: the entries below belong to an earlier series whose version numbers repeat the ones above (series 6). Dates are the real ones. -->

## [1.28.0] — 2026-10-14 · series 6

### Added
- Shared accounts in dollars, euros and similar currencies count cents: 20 USD split equally in three is 6,67 / 6,67 / 6,66, and amounts can be typed with decimals ("20,50"). Pesos stay whole.
- Each member's Movimientos keep those cents in the label: "(equivale a $6.67 USD)". Migration 0030.

### Fixed
- Exact split in dollars or euros starts at whole dollars and moves by one, not by 10.000; Saldar steps follow the currency too.

## [1.27.2] — 2026-10-14 · series 6

### Fixed
- Shared accounts: an equal split spreads the leftover one unit per person, payer first, so 20 USD in three is 7/7/6 instead of 8/6/6.

## [1.27.1] — 2026-10-14 · series 6

### Fixed
- Pending copies of a recurring expense or income always follow their rule's
  day (dateDrift in domain/recurring/propagate.ts, applied in materialize),
  with their card cycle and reminders. A copy left on an old day showed, for
  example, iCloud "venció 13 Oct" while the rule said day 22.

## [1.27.0] — 2026-10-14 · series 6

### Changed
- Shared accounts: an expense stays in the currency it was entered in, and so do its shares (20 USD split in two is 10 USD each). Only each member's own Movimientos convert it to their main currency, labelled "(equivale a 10 USD)". Older expenses keep the account's currency.
- Shared balances are per currency ("te debe 10 USD y 50.000 COP"); Saldar settles one currency at a time, and leaving needs every currency at zero. Migration 0029.

## [1.26.0] — 2026-10-14 · series 6

### Added
- Ajustes > Notificaciones: the one switch that lets this device receive push, with what it covers (payment reminders, iOS Shortcut confirmations, the end of a savings plan).

### Changed
- Recordatorios only holds the rule for when to remind (new clock icon); while notifications are off it shows "Notificaciones apagadas · Activarlas", which opens Notificaciones. Atajos de iOS shows the same notice.
- Texts that said "recordatorios" when they meant notifications now say notificaciones.

## [1.25.0] — 2026-10-14 · series 6

### Changed

- Análisis: tapping a budget column opens the same sheet as Gastos por
  categoría, with the movements that column adds up and its spent of
  limit (%) on top, so it matches in Quincena, Mes, Trimestre and Año.
  It no longer jumps to Ajustes › Presupuestos; "Editar presupuestos"
  under the chart still does.

## [1.24.0] — 2026-10-14 · series 6

### Added
- Categories: any category can now apply to "Ambos" (expenses and income), not only the defaults that already were.
- Budgets: tapping a category's icon or name opens its budget sheet, not only the amount.
- Amount fields (budget, card limit, installment amount) group thousands as you type: 400000 → 400.000.

## [1.23.3] — 2026-10-14 · series 6

### Fixed
- Recurring payments moved out of "Otros" into new categories now carry that
  category to their pending copies from the current month on. Copies that had
  drifted from their rule (written by another device, or before the rule
  changed) stayed in "Otros" for good, because a mismatch read as a hand edit,
  so budgets, Análisis and Step up AI never saw the new categories in the
  coming months. Paid movements keep their category.

## [1.23.2] — 2026-10-13 · series 6

### Fixed

- Atajo SMS y Dictado: "URL Encode" ahora toma el texto del mensaje. En
  iOS 26 quedaba sin variable y el texto llegaba vacío a la bandeja.

### Changed

- Ajustes > Atajos de iOS: el paso a paso usa capturas reales del iPhone,
  recortadas y con lo que hay que tocar marcado, y nombra cada botón en
  inglés y en español. Incluye el truco de Skip Setup y la automatización
  armada desde el mismo atajo (Search → Automation → Message).

## [1.23.1] — 2026-10-13 · series 6

### Arreglado
- Atajos "Step Up SMS" y "Step Up Dictado": mandaban la clave como si fuera el texto (en iOS 26 "Obtener texto de" quedaba en "Entrada" y tomaba lo de la acción anterior, la clave). Ahora la entrada del atajo va bien enlazada, el texto se arma antes que la clave y la clave tiene su propio nombre ("Clave").

## [1.23.0] — 2026-10-13 · series 6

### Agregado
- Ajustes > Atajos de iOS: "Copiar la clave que ya tiene" copia otra vez la última clave que generó este dispositivo para ese atajo (el servidor solo guarda su huella). La tarjeta de la clave también vuelve a mostrarla.

### Arreglado
- Atajo "Step Up SMS": acepta cualquier tipo de entrada. La automatización de mensajes le pasa un Mensaje, no un Texto, y el atajo lo descartaba: llegaba sin texto ("Falta el texto"). Hay que volver a firmarlo en el Mac (`npm run shortcuts`).
- Notificaciones en iOS: una nueva de la bandeja reemplazaba en silencio a la anterior (misma etiqueta). Ahora se cierra la vieja y la nueva suena.
- Descargar atajo desde la app instalada en el inicio abre la hoja de compartir (Abrir en Atajos) en vez de dejar la app atrapada en la vista previa del archivo.

## [1.22.0] — 2026-10-13 · series 6

### Cambiado
- Ajustes > Atajos de iOS > Instalar con un toque: ahora son pasos numerados, cada uno con un dibujo pequeño de la pantalla de iOS y lo que hay que tocar resaltado (Archivos > Descargas, Agregar atajo con la clave pegada y, para el SMS, la automatización con la palabra de tu banco). El banco se elige antes de instalar y hay un botón Abrir Atajos.

## [1.21.0] — 2026-10-13 · series 6

### Agregado
- Cuentas compartidas: cada persona guarda una vez sus datos de pago (banco, tipo de cuenta: Ahorros, Corriente, Billetera digital o Llave Bre-B, y el número o la llave). Los ven con un botón Copiar los miembros de sus cuentas compartidas, en Miembros y al Saldar ("Transfiérele a …"); nadie más. Necesita la migración 0028.
- Gasto compartido con fecha: por defecto hoy, y se puede elegir otro día. Tu parte entra a tus movimientos con esa fecha, así que cuenta en el periodo de pago y el mes de Análisis y presupuestos de ese día. Si se repite, las repeticiones cuentan desde esa fecha.

## [1.20.3] — 2026-10-13 · series 6

### Arreglado
- Presupuestos en Análisis: Ahorro salía repetido varias veces. Si en el periodo una categoría pasaba de Tope a Meta, salía en dos columnas con la misma clave, y al cambiar de Mes a Trimestre quedaban columnas viejas pegadas. Ahora cada categoría es una sola columna, leída como su mes más reciente.

## [1.20.2] — 2026-10-12 · series 6

### Arreglado
- Step up AI en el iPhone: el teclado de iOS y su barra ✓ son translúcidos y seguían dejando ver las gráficas de Análisis. Ahora un fondo cubre toda la pantalla detrás del chat.

## [1.20.1] — 2026-10-12 · series 6

### Arreglado
- Step up AI en el teléfono: al abrir el teclado ya no se ven las gráficas de Análisis detrás del chat. El chat ocupa solo lo visible sobre el teclado y la página de fondo no se desplaza mientras está abierto.

## [1.20.0] — 2026-10-12 · series 6

### Cambiado
- Ayúdame a ahorrar mira también el mes en curso: si una categoría ya va alta (por ejemplo Entretenimiento o Uber), aparece primero y entra en "Dónde recortar" con "Este mes ya llevas X".
- Los recortes se redondean a 1.000 en vez de 10.000: Suave, Equilibrado e Intenso ya no dan lo mismo y Suave no queda en $0.
- Uber, taxis y domicilios se recortan como cualquier gasto opcional, sin tocar el bus ni el mercado.
- El plan muestra cuánto te sobra en promedio y cuánto puedes apartar apenas cobras; las tarjetas del chat lo suman a los recortes.
- Sin un mes completo de movimientos, después de 7 días hay un plan preliminar con el mes en curso.

### Añadido
- Step up AI recuerda el último plan: "no en 20 meses sino este mes", "¿y en 3 meses?", "mejor 500 mil" o "sin tocar comida" lo ajustan.
- Metas para este mes: responde con lo que te queda del mes y cuánto te quedaría al día.
- Montos al mes ("500 mil al mes", "300 mil al mes por 6 meses") y solo plazo ("¿cuánto puedo ahorrar en 6 meses?"); si apartar lo que te sobra ya alcanza, lo dice.

### Arreglado
- El gesto de recargar ya no se activa al subir dentro del plan, del chat o de cualquier lista con su propio scroll, ni con gestos de lado.

## [1.19.0] — 2026-10-12 · series 6

### Añadido
- Step up AI en "Ayúdame a ahorrar": un chat que responde con tus propios datos (cuánto te queda, lo más grande del mes, pendientes, presupuestos, por qué subió una categoría, suscripciones, domicilios, transporte) y arma tres opciones de plan (Suave, Equilibrado, Intenso) con un veredicto realista para tu meta. "Usar este plan" solo precarga el plan; nada se crea hasta que tocas "Crear".
- Funciona con reglas en tu dispositivo: no usa modelos de IA ni envía datos a terceros, no tiene costo y responde sin internet. Solo habla de tus finanzas personales.
- Móvil: paso "Asistente" dentro del plan. Escritorio: panel lateral de 460 px que deja usar la página, con entradas desde Análisis, el encabezado del plan y cada categoría.
- "Dónde recortar": cada categoría muestra un dato clave, tres consejos y un botón para preguntarle a Step up AI.
- Ajustes → Tus datos: explicación de privacidad e interruptor para apagar Step up AI.

### Arreglado
- Ayúdame a ahorrar ya no se reinicia cuando Análisis termina de cargar tus datos: lo que escribiste en el chat no se pierde.
- Pruebas e2e 18 (tarjeta de crédito) y 22 (quincena en Análisis) fijan su fecha y ya no fallan según el día del mes.

## [1.18.1] — 2026-10-09 · series 6

### Arreglado
- Restaurar un respaldo con la nube activa ahora deja la nube igual al respaldo: lo que no estaba en el respaldo ya no vuelve en la siguiente sincronización. Las filas de cuentas compartidas no se tocan.

## [1.18.0] — 2026-10-09 · series 6

### Añadido
- Movimientos: si ya saliste de una cuenta compartida, puedes eliminar sus movimientos de tu cuenta; el historial de la cuenta compartida no cambia.

### Arreglado
- Cuentas compartidas: un gasto con alguien que ya salió de la cuenta no se puede eliminar; se queda en el historial (migración 0027).
- Recordatorios: cada envío toma como máximo 20 recordatorios por persona, así nadie retrasa los de los demás (migración 0027).
- Bandeja (SMS/atajos): un cuerpo JSON que no es un objeto responde 400 en vez de 500.

## [1.17.9] — 2026-10-09 · series 6

### Arreglado
- Base de datos: el id de movimientos y recordatorios es único por usuario, así otro miembro de una cuenta compartida no puede bloquear la sincronización de otro.
- Cuentas compartidas: dos pagos o salidas al mismo tiempo (doble toque) ya no dejan la deuda mal.
- Permisos de escritura sobrantes en las tablas compartidas retirados; dos avisos del asesor de Supabase corregidos.

## [1.17.8] — 2026-10-09 · series 6

- Security: the site now sends basic security headers (nosniff, no
  framing, referrer policy, permissions policy with the microphone kept for
  dictation). Audit write-up in docs/consejo/audits/2026-10-09/.

## [1.17.7] — 2026-10-09 · series 6

- Fix: signing out left this device subscribed to the account's reminder
  and inbox notifications (they kept arriving after logout). Signing out now
  removes this device's subscription; wiping the phone also cancels it in the
  browser.
- Fix: restoring a backup that could not be written, or an export that
  failed, ended with no message. Both now say so (the restore rolls back, so
  the data stays as it was).

## [1.17.6] — 2026-10-09 · series 6

- Fix: texts in English and Spanish. Hardcoded Spanish ("Sincronizando…",
  "Reintentar", "Recargar", "de" in the card limit, currency names in
  onboarding) now follows the language; English month names keep their
  capital; plurals no longer read "1 personas", "3 pendiente", "1 items",
  "1 meses", "1 anotados" or "about 0 times a month"; English wording fixed
  ("was due", "due", Analytics instead of Insights, Description instead of
  Concept, US spelling).

## [1.17.5] — 2026-10-09 · series 6

- Fix: saving an edit to one installment dropped it from its plan (it lost
  "cuota N de M", stayed behind when the plan was deleted, and stopped
  holding credit). Movements that arrived on their own also lost their
  origin. The form now keeps those fields.
- Fix: "Duplicar" on a recurring occurrence did nothing (the copy clashed
  with the original) and on an installment it added a second "cuota N de M"
  to the plan. The copy is now a plain movement.

## [1.17.4] — 2026-10-09 · series 6

- Fix: deleting selected transactions said "Sí, eliminar" and then left
  rows from a shared account in place without a word (they are deleted
  from the shared account, not from Movimientos). The confirmation now
  counts and lists only what will really be deleted, says how many shared
  rows stay and where to delete them, and offers only "Cerrar" when every
  selected row is shared.

## [1.17.3] — 2026-10-09 · series 6

- Repo: `.claude/settings.json` enables the `ponytail` and `frontend-design`
  plugins for every Claude session on this repo, cloud included.

## [1.17.2] — 2026-10-09 · series 6

- Repo: Step Up has its own consejo de sabios (`docs/consejo/`, 31 experts
  including finanzas-personales, with `_CONTEXT.md` and `_RULES.md`) and its
  own `friday-*` agents in `.claude/agents/`, separate from any other vault.

## [1.17.1] — 2026-10-09 · series 6

- Repo: the graphify knowledge graph (`graphify-out/`) and the project skills
  (`.claude/skills/`, `.agents/skills/`) are now in git, so cloud sessions get
  them. `CLAUDE.md` says how to regenerate the graph and
  `docs/SKILLS.md` lists what each skill is for.

## [1.17.0] — 2026-10-09 · series 6

### Added
- Category colour intensity: under the colours in Nueva / Editar categoría
  (mobile and desktop) a 5-step bar from Suave to Intenso, the middle being
  the colour as it always looked. It previews live, is saved per category
  and paints that category everywhere. Synced: migration 0025 adds
  `categories.color_intensity` (-2 … 2, default 0).

### Changed
- Presupuestos in desktop Análisis uses the same columns as Ajustes ›
  Presupuestos instead of tiles stretched across the card: taller for a
  bigger budget, the amount and % inside, and a blown budget sticks out of
  its box in red with "+100K de más" under its limit.

### Fixed
- A default category moved to another palette colour kept painting with
  its original one.

## [1.16.1] — 2026-10-09 · series 6

### Fixed
- Análisis on desktop showed only its header, with no cards, for anyone
  with an ad blocker (AdBlock Plus, uBlock…): the 1.11.0 layout used class
  names starting with `ad-`, which those extensions hide as if they were
  ads. They're renamed, and a test now fails if a class ever looks like an
  ad slot again.

## [1.16.0] — 2026-10-08 · series 6

### Added

- A shared expense can be in another currency: pick it above the amount
  and it's converted to the account's currency at the day's rate, like a
  personal expense. The account keeps both ("$20 USD · $80.000").
- Every one of your expense categories can be used for a shared expense,
  your own ones too. Each member files it under their category with that
  name if they have one, else the usual one for it, else "Otros".
- "¿Se repite?": a shared expense can repeat weekly, every 2 weeks, monthly
  or yearly with the same split. Each one is added on its date (migration
  0024) and "Dejar de repetir" in the expense stops it; the ones already
  added stay.

## [1.15.1] — 2026-10-08 · series 6

### Fixed

- The app no longer looks signed out when it opens without network. After
  an hour away the session has to be renewed; if the phone had no
  connection at that moment (the iPhone waking the installed app, the
  subway, airplane mode), the sign-in screen showed up although the session
  was still saved and renews itself once online. Now it keeps the saved
  session and opens the app; only a session the server rejects signs you
  out. With a saved session the app also opens right away instead of
  waiting for the renewal.

## [1.15.0] — 2026-10-08 · series 6

### Changed

- "Ayúdame a ahorrar" no longer caps what you ask for at "lo máximo
  sensato". The plan saves what you ask: first with sensible cuts, then
  cutting down to each category's floor, then below it, and it says how
  hard that is ("Lograble", "Exigente", "Muy exigente", or how much is
  left that only fixed costs could cover). One-off spending like a trip is
  only cut when you ask for more than the sensible amount.
- Every cut can be changed by hand (− / + per category), fixed ones too,
  from "¿Bajar algo más?"; the target follows and "Volver a la sugerencia"
  undoes it.

### Fixed

- The plan no longer starts on a day already gone ("1 de septiembre" in
  October). "Hoy" starts today, "Próx. quincena" on the next payday,
  "Próx. mes" and "Otro" on the first day of a coming pay-cycle month. Its
  budgets go to the pay-cycle months it mostly covers.
- "Contarle a la app" doesn't open the keyboard over the mic any more: it
  only comes up when you tap the text box.

## [1.14.0] — 2026-10-08 · series 6

### Added

- Shared accounts: what the others still owe you for something you paid
  shows up in Inicio's "Falta recibir" ("Sofía te debe: Hotel"), in that
  expense's month, just like what you owe shows up in "Falta pagar". A
  partial payment lowers it to the peso and paying all of it removes it;
  the payment itself is still a reimbursement, so nothing counts twice and
  neither counts as income in Análisis.
- When what they owe you is settled by something they paid for you, that
  part shows as "Compensado con Sofía" (received, not income), so "Te
  queda" only ever loses your own share.

## [1.13.3] — 2026-10-08 · series 6

### Changed

- Workers Logs and Traces are on for the "step-up" Worker
  (`observability` in `wrangler.jsonc`), so requests can be inspected in
  the Cloudflare dashboard. The app itself is unchanged.

## [1.13.2] — 2026-10-08 · series 6

### Fixed

- The Cloudflare "Workers Builds" check no longer fails on every pull
  request: `wrangler.jsonc` describes the Worker (static assets in `dist/`,
  unknown routes answered with the app) so preview builds can upload it.
  Production deploys from main are unchanged.

## [1.13.1] — 2026-10-08 · series 6

### Fixed
- Migration `0023_reminder_cron_dedupe.sql`: a `supabase db push` that
  replayed 0010 brought back the old 15-minute reminder job next to the
  10-minute one, so reminders could arrive twice. Only the 10-minute job
  stays.

## [1.13.0] — 2026-10-08 · series 6

### Added
- Cuentas compartidas (docs/COMPARTIDAS.md, prototypes 1a and 6a): create
  an account for a trip, the house or a dinner, invite people with the
  app's link (WhatsApp or copy) or from people you already share with,
  add expenses split equally, by percent or exact amounts with a live
  check, see who owes whom, settle up and leave once settled. Phone: full
  screens with the button at the bottom; desktop: list on the left, the
  account on the right, forms as dialogs. Spanish and English.
- Each member only gets their own share in Movimientos (marked
  "Compartido"). What you lend and what they pay you back stay in
  Movimientos but don't count as spending or income in Análisis,
  budgets or "Ayúdame a ahorrar".
- Entry points: a card on Inicio, "Gasto compartido" in the + menu and
  "Compartidas" in the desktop sidebar (only with a cloud account).
- Invite links `/u/<code>` on the app's own domain; opened before signing
  in, they come back after login.
- Migration `0022_shared_accounts.sql`: tables with read-only RLS for
  members and every write through validated RPCs.
- The privacy policy explains what other members of a shared account see.

### Changed
- New 10d logo across the app, favicons and install icons.

## [1.12.3] — 2026-10-08 · series 6

### Changed
- Ready for a private repo: the web app lives only on Cloudflare Pages
  (https://stepup-finance.com/), which builds `main` itself, so the GitHub
  Pages deploy workflow is gone. Supabase's site URL is the new domain.
- The legal page no longer says the code is public.
- Removed the "Full guide in docs/ATAJOS_IOS.md" link under Atajos de iOS:
  it pointed at GitHub, which a private repo hides. The steps on that
  screen are the guide.

## [1.12.2] — 2026-10-08 · series 6

### Fixed
- stepup-finance.com had no account or sync: Cloudflare's own build had
  no Supabase or Turnstile values. They are public client values, so they
  now live in `.env.production` and every production build gets them
  (environment variables still win; the local e2e build blanks them).

## [1.12.1] — 2026-10-08 · series 6

### Fixed
- stepup-finance.com loaded blank: Cloudflare's own build used the
  GitHub Pages base (`/step-up/`), so the scripts never loaded. A build
  that Cloudflare runs (`CF_PAGES` or `WORKERS_CI` set) now uses `/`.
- The `cloudflare` deploy job failed because Wrangler 4 needs Node 22.

## [1.12.0] — 2026-10-08 · series 6

### Added
- The web app can live at the root of its own domain,
  https://stepup-finance.com/, on Cloudflare Pages. The build reads
  `VITE_BASE` (default `/step-up/`, GitHub Pages stays as it is); icons,
  fonts, manifest, service worker and email links follow it. A new
  `cloudflare` job in the deploy workflow publishes there once the
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets exist, and
  Supabase allows the new domain as a redirect.

## [1.11.0] — 2026-10-08 · series 6

### Added
- Análisis on desktop (from 1100px wide), reorganised in rows that fill
  evenly (docs/ANALISIS-DESKTOP.md, prototype 4a): the header holds the
  title, the period, the navigator and "Organizar gráficos" as an icon (the
  wide button at the end is gone there); then Balance (with a spent / left
  over bar and "Te sobra %") beside "Ayúdame a ahorrar" (with what the plan
  would save a month), Presupuestos across the whole width ("N excedido",
  Editar, all columns the same height), and Gastos por categoría in two
  columns with Fijos vs. variables and Por método de pago beside it. The
  rows follow the width available, from a 1100px laptop to a wide monitor;
  folding, order and hiding from "Organizar gráficos" still work, without
  gaps. Phone and tablet are unchanged; no figure is calculated differently.

## [1.10.2] — 2026-10-07 · series 6

### Changed
- Análisis > Trimestre uses calendar quarters (Jan–Mar, Apr–Jun, Jul–Sep,
  Oct–Dec, from the 1st to the last day) whatever the pay days, so 7
  October is already Oct – Dic. Its movements count by the day the money
  moves (a card purchase on its payment date). Mes and Año still follow the
  pay days.

## [1.10.1] — 2026-10-07 · series 6

### Fixed
- Análisis > Presupuestos, paid on the 10th: on 7 October "Septiembre"
  (10 Sep – 9 Oct) showed October's budgets, and the quarter Jul – Sep said
  Ahorro $0 although September had savings. Budgets now follow the pay-cycle
  month on screen, and spending counts in the pay-cycle month it belongs to
  (a saving on 3 October is September's), so a quarter never shows less
  than the month inside it. Same in Inicio (desktop).
- Ajustes > Presupuestos opens on that same month and measures spending the
  same way, and "Ayúdame a ahorrar" starts "this month" there too, so a
  budget set there is the one Análisis shows.

## [1.10.0] — 2026-10-07 · series 6

### Added
- Análisis > Presupuestos follows the range: Trimestre and Año add up the
  budgets of each of their months, each measured against what was spent in
  its own month (a month with no budget for a category doesn't count its
  spending). Under Quincena the card is hidden, since budgets are monthly.

### Fixed
- Análisis > Año, paid on the 10th: the range under the title read
  "10 – 9 Ene"; it now reads "10 Ene – 9 Ene 2027". Any range ending in the
  next year names that year.

## [1.9.2] — 2026-10-04 · series 6

### Fixed
- Atajos de iOS > Instalar: "Abrir en Atajos" failed on the iPhone ("La URL
  del atajo que se proporcionó no es válida"), because iOS only accepts
  `shortcuts://import-shortcut` for iCloud links. The button is now
  "Descargar atajo": it downloads the signed file, and opening it from
  Archivos imports it and asks for the key (checked on a real iPhone).
- The SMS automation steps now say to pick "Step Up SMS" from the list and
  not a blank automation, which saved an empty automation ("no contiene
  acciones").

## [1.9.1] — 2026-10-04 · series 6

### Fixed
- Atajos de iOS > Instalar > "Abrir en Atajos" showed "404 Not Found" on
  the installed app: the service worker answered the Shortcut file with the
  app itself. The files are now left to the network, and the button opens
  Atajos straight on the import screen (`shortcuts://import-shortcut`),
  which downloads the signed file itself. A small "download the file" link
  stays as a fallback.

## [1.9.0] — 2026-10-04 · series 6

### Added
- Ajustes > Atajos de iOS > Instalar con un toque: the dictation and bank
  SMS Shortcuts install from signed files the app serves
  (`public/atajos`). The app creates a key for that
  Shortcut and copies it; Atajos asks for it when adding the Shortcut, so
  nothing else needs typing. For SMS, the user picks their bank and the app
  shows the automation steps with that bank's word (not any "$", which ads
  carry too) and Run Immediately.
- One key per installed Shortcut: installing one no longer invalidates the
  other. "Generar una clave nueva" still revokes all of them.

## [1.8.1] — 2026-10-04 · series 6

### Fixed
- Movimientos on a 390px iPhone (12, 13, 14): the "back to today" button
  and the month arrows drew over the word "Movimientos". The title now
  keeps its full width and the navigator drops under it, at the right edge,
  when both don't fit. The button is always laid out (hidden on the current
  month), so the navigator doesn't change width or jump when it appears.

## [1.8.0] — 2026-10-04 · series 6

### Fixed
- **Análisis with a monthly pay day**: Mes, Trimestre and Año now follow
  the pay days, like Inicio and Movimientos. Paid on the 30th, October
  is 30 Sep – 29 Oct, so the salary of the 30th and October's expenses
  land in the same month (Análisis used calendar months and showed
  "Ingresos $0"). Paid on the 1st nothing changes; paid on the 10th/25th,
  Análisis' month is now the same 10th → 9th window Inicio shows.
- Análisis counts a transaction moved to another period by hand where it
  was moved, as Inicio does.

### Added
- A month of periods is named after the month holding most of its days:
  paid on the 30th, 30 Sep – 29 Oct is "Octubre" on Inicio, Movimientos
  and Análisis (it said "Septiembre" all through October).
- Inicio shows the real days of the period and how many are left
  ("Ahora: 25 Sep – 9 Oct · faltan 5 días"); Análisis shows the days of
  the month when they aren't the calendar's.
- Movimientos puts the pay period running today first, tagged "Ahora ·
  faltan N días".
- Paid once a month, Análisis hides "Quincena" (it was the whole month again).

## [1.7.1] — 2026-10-03 · series 6

### Fixed
- Phone tab bar: fixed practically at the bottom edge (into the home
  indicator area) instead of 12px above it, and every phone screen now
  scrolls at least 1px, so iOS no longer leaves the bar floating above the
  bottom on a short Inicio.

## [1.7.0] — 2026-10-03 · series 6

Ready for App Store and Google Play review: both require deleting the
account from inside the app, and a privacy policy that matches what the
app does.

### Added
- **Eliminar cuenta** (Ajustes → Perfil): lists what gets deleted, offers
  "Exportar mis datos antes", asks for the password again (and the
  captcha), then deletes the account and every row it owns, wipes this
  phone and returns to the login with "Tu cuenta y sus datos fueron
  eliminados." Needs migration `0021_delete_account.sql` (the
  `delete_account()` RPC; every table already cascades from `auth.users`).

### Fixed
- Privacy policy: it said "No hay más terceros", but sign-in uses
  Cloudflare Turnstile and today's rates can come from ExchangeRate-API.
  Both are listed now, with what they receive.
- Privacy policy and terms: they said the app works in full without an
  account; the published app requires one. They now say so, and explain
  how to delete the account (in the app, or by email).
- Cookie policy: notes that the Cloudflare check runs from Cloudflare's
  domain under its own policy.

## [1.6.2] — 2026-10-03 · series 6

### Fixed
- Por revisar: the concept takes spaces again ("Transferencia de…"); it was
  trimmed on every keystroke. It's trimmed only when it's saved.
- Por revisar: after Anotar, the "Deshacer" toast no longer covers
  Descartar and Anotar on the next entry; the sheet makes room for it.
- Inicio (iPhone): marking the last "Falta este mes" while scrolled down
  could leave the tab bar floating above the bottom. The scroll is re-set
  when the page gets shorter so iOS places it again.

## [1.6.1] — 2026-10-01 · series 6

### Fixed
- Ayúdame a ahorrar: the pace note no longer says "la línea blanca" (in
  light mode the mark is dark): "La marca vertical muestra dónde deberías
  ir hoy". Amounts in the plan keep "$" and the figure on the same line.

## [1.6.0] — 2026-10-01 · series 6

Ayúdame a ahorrar. Plan: `docs/presupuestos/PRESUPUESTOS-Y-AHORRO.md`
(part B, checklist and decisions there). Prototype:
`docs/presupuestos/Step Up Rediseno.dc.html` (1a, 3a).

### Added
- **Ayúdame a ahorrar**: from Análisis (a card under the balance) or
  Ajustes → Presupuestos (the dashed green button). On the phone a full
  screen from the right, over the tab bar, in three steps:
  - **Tu plan**: "Puedes ahorrar $X más al mes", the start pill, "Cómo
    quedaría tu plata" (Fijos, Día a día, Ya ahorras, Plan, Libre),
    "Dónde recortar" with "Promedio A → tope B" and, on tap, the why from
    the user's own data (deliveries, rides, above average, a one-off,
    the priciest subscription, the biggest spends), and "No se tocan".
  - **Personalizar**, live: a monthly amount (±50 mil, "Lo máximo sensato
    hoy") or a goal (name, ±500 mil, "la cumples en N meses");
    Suave/Equilibrado/Intenso (10/20/30 %); ¿Cuándo empieza? (este mes,
    próxima quincena, próximo mes, otro hasta 14 meses); duration in days,
    weeks (limits also per week), months or a year, or "Hasta cumplir la
    meta"; each category "Se puede ajustar" / "No tocar" (Hogar is Fijo,
    Salud starts as No tocar).
  - **Listo**: the limits and the goal created.
- Desktop: a page inside Análisis, the plan on the left (whys always
  visible, as a table) and Personalizar as a sticky panel on the right.
  Análisis in two columns: the plan card beside Presupuestos.
- With a plan: "Plan de ahorro · Quincena/Mes/Trimestre/Año" in Análisis,
  the period's goal, what's saved with a white pace line, each category
  against its limit (ahead of pace in --q25, named in the note), the
  quarter's coverage or the projection to December; before the start or
  after the end, it says so.
- Eliminar plan (with confirmation): budgets back to how they were
  before the plan (snapshot), movements untouched, toast "Plan eliminado".
  At the end date: "¿Renovar o terminar?" in Análisis and one local
  notification.
- Engine `src/domain/savings/plan.ts` (pure): 3-month averages without
  outliers, fixed categories and "No tocar" never cut, floors (groceries
  without deliveries, bus without rides…), cap by intensity × weight,
  rounded to 10.000 COP / 10 USD, the warning when asking for more than
  is sensible, and no cut without data behind it. `progress.ts` reads a
  plan against a period; `apply.ts` writes and restores its budgets.
- `SavingsPlan` in Dexie (v5) and Supabase: migration
  `0020_savings_plans.sql`. Until it runs, the plan stays on the device.
- A generic toast for one-line confirmations.

### Tests
- Unit: `plan.ts` (fixed/locked, floors, over, goal months, outliers,
  reasons, rounding), `progress.ts`, `apply.ts` (snapshot, update,
  restore).
- E2E 50-help-me-save: phone flow (Entretenimiento No tocar, Intenso, a
  3M goal → Crear → Presupuestos → Análisis → Año → Eliminar restores),
  the "too much" warning, no history, desktop page, English. E2E 48 also
  sweeps /analisis/ahorrar.

## [1.5.0] — 2026-10-01 · series 6

Presupuestos: Tope y Meta. Plan: `docs/presupuestos/PRESUPUESTOS-Y-AHORRO.md`
(part A). Prototype: `docs/presupuestos/Step Up Rediseno.dc.html`.

### Added
- A budget is a **Tope** (limit: the most you want to spend) or a **Meta**
  (goal: what you want to save up). `Budget.kind`, default `limit`; budgets
  of savings categories (the savings icon, like "Ahorro") are born goals.
- Goal columns: a green gradient fill under a faint green dashed border,
  with a "Meta" tag on top; at 100 % the border turns solid and the tag
  reads "✓ Meta". The % is green and going over is never red.
- Budget stats over the columns, Gastos and Ahorro (each only if it
  exists), in Análisis, Ajustes → Presupuestos and the desktop Inicio
  card (now with "Editar"). The Análisis card header reads
  "Gastos 89% · Ahorro 86%"; Presupuestos, "Gastaste … · Ahorraste …".
- Ajustes → Presupuestos: a mini **Tope | Meta** under each budgeted
  category (the viewed month and the later ones that have a budget; past
  months keep theirs). Goals read "Ahorrado $X de $Y · faltan $Z" or
  "· meta cumplida". The intro explains both.
- Zero amounts in the columns read "$ 0".
- Supabase migration `0019_budget_kind.sql`: `kind`, plus `plan_id`,
  `goal_name`, `goal_amount` for the savings plan (part B). Until it runs,
  sync uploads budgets without those columns instead of failing.

### Tests
- Unit: `budget/kind.ts` (kind, savings categories, summary), Tope/Meta
  kept across edits in `planBudgetSet`, mapper round-trip and fallback.
- E2E 49-budget-goals (ES and EN).

## [1.4.1] — 2026-10-01 · series 6

### Fixed
- Inicio and Movimientos open on the month of today's pay period, not the
  calendar month. Paid on the 10th and the 25th, the 1st–9th belong to the
  period of the 25th of the previous month, so an expense recorded on
  October 1st showed up nowhere: October's view only holds its own periods.
  "Hoy" (back to the current month) follows the same rule.

### Tests
- Unit: `periodMonthOf`. E2E 42 and 10 no longer assume the date: they
  hard-coded "Hogar" having spending this month, "Septiembre" and
  "Quincena del 5", and failed on October 1st.

## [1.4.0] — 2026-09-30 · series 6

Redesign v4, inbox v2, tab-bar transparency, cost audit and bank-SMS
reading. Each part below lists its own changes.

### Bank SMS amounts and the sign-up email link

#### Fixed
- Bank SMS: the amount is the figure right after "$" ("$300,000.00",
  "$17.686,00", "$72,000"), never "una transferencia" (read as 1) nor a
  card or account number (*7145). New `bankSms.ts` reads the verb
  (compraste / pagaste / enviaste / retiraste… → gasto; recibiste / te
  consignaron / abono… → ingreso) and the counterpart: "Rappi Colombia",
  "Didi" (DLO*Didi), "Pago QR", "Consignación", the sender's name. Messages
  can be longer or shorter; only "$" + a verb are required. The push text
  (ingest) uses the same parser (`pushText.gen.js` regenerated).
- Sign-up and password-reset emails now link back to the app
  (`emailRedirectTo` = origin + /step-up/) instead of the bare domain,
  which gave a 404. An expired or used link (`#error_code=otp_expired`)
  lands on the sign-in screen with an explanation, and the hash is cleared.

#### Tests
- Unit: `bankSms.test.ts` with the real messages; parse expectations updated.
- E2E 45: an expired confirmation link shows the explanation.

### Tab bar transparency

Plan and checklist: `docs/BARRA.md`. Prototype: `docs/barra/Step Up Barra.dc.html`.

#### Changed
- Ajustes → "Tema y barra" (was "Tema"), now its own screen on the phone.
  Under the three themes, "Barra de navegación": a live preview, Sólida /
  Translúcida / Cristal (100 / 88 / 40 %), an opacity slider (15–100 %),
  "Botón + también transparente" and a note per mode. The Ajustes row
  reads e.g. "Oscuro · Cristal".
- The tab bar and the + read `--nav-*` / `--fab-*`, written on <html>
  before the first paint from localStorage (per device, not synced).
  Glass adds a stronger blur, a light edge and a top highlight.
  `prefers-reduced-transparency` forces Sólida. The desktop sidebar is
  untouched.

#### Tests
- Unit: `navBarVars` (100 / 88 / 40 / reduced transparency), presets,
  slider range, persistence.
- E2E 42-navbar-transparency (Cristal → blur → reload → still Cristal;
  Sólida; a value between presets); 43 and 38 follow the new screen; 27
  also checks Ajustes → Theme & bar in English.

### Inbox v2, part 2: web and moving between entries

Plan and checklist: `docs/BANDEJA-WEB.md`. Prototype: `docs/bandeja/Step Up Bandeja.dc.html` (3b, 4a, 4b).

#### Changed
- Move between what arrived on its own without deciding: `‹ N de M ›`,
  tappable progress segments (resolved in --q10, missing something in
  red) and a swipe on the card. What was typed in an entry survives
  moving away and back.
- Desktop: "Por revisar" in the sidebar (any screen, amber count), a
  40 px inbox button between the search and "Nuevo movimiento", and a
  480 px side panel instead of the dialog — the whole queue on top,
  the same editable card with the original message always open, a fixed
  foot with ⌫ / ⏎. Keys: ⏎ ⌫ ↑↓ ←→ Esc.
- The Movimientos table puts what was just recorded from the inbox first
  in its group, with a faint amber wash for a few seconds.
- One hook, `useInboxReview()`, behind both the sheet and the panel.

#### Tests
- Unit: moving stays in range, edits are kept per entry, queue colours.
- E2E 41-inbox-navigate (phone: ›, swipe, segments; desktop: ↓, queue
  click, ↑/←, Esc) and 27-english-has-no-spanish-inbox (sheet and panel
  in English). E2E 40 follows the panel on desktop.

### Inbox v2: what arrives on its own

Plan and checklist: `docs/BANDEJA.md`. Prototype: `docs/bandeja/Step Up Bandeja.dc.html`.

#### Changed
- The inbox banner is gone. Inicio has an inbox button beside the month
  (amber count) and a "N por revisar" card between the flow grid and
  "Falta este mes", only while something waits.
- Review one at a time: progress bar, and everything editable in place
  (expense/income, amount, concept, category, method, date, currency).
  A coloured hint says how sure it is (green learned/complete, blue
  scheduled, red missing) and "Anotar" stays off while the amount or the
  concept is missing. "Anotar los N completos" records the complete ones
  only. Every action leaves a 5 s "Deshacer"; discarding no longer asks.
- Desktop: a 520 px dialog; ⏎ records, ⌫ discards, Esc closes.
- What arrived on its own carries an amber bolt in every list and
  "Origen: SMS Bancolombia" in its detail (`Transaction.source`,
  `sourceLabel`).
- The ingest Edge Function sends a push saying what it understood ("Gasto
  de $ 500.000 en Restaurante El Cielo"), grouped per user; tapping it opens
  the review on that entry (`/?revisar=<id>`).

#### Database
- `0018_inbox_v2.sql`: `transactions.source` / `source_label` and
  `push_subscriptions.language`. Run it before recording from the inbox.

#### Tests
- Unit: review logic (drafts, hints, bulk, conversion), the sheet's
  "Anotar" button, the push text and its bundle, source round-trip.
- E2E 40-inbox-review-one-by-one: type the missing amount, record, undo;
  the deep link; desktop shortcuts.

### Cost audit: C1, C2, C3

Audit: `docs/auditoria/COSTOS.md`.

#### Changed
- C1, sync egress: the push reuses the lists the pull just downloaded
  instead of asking for them again, and the remote transaction versions are
  kept on the device: each incremental sync only asks for the ones changed
  since the cursor, instead of id + updated_at of the whole history.
- C3, exchange rate: with Supabase configured, the day's table is read from
  `public.fx_rates`, which the new `fx-rates` Edge Function fills once a day
  for everyone. A missing or old row (more than 2 days) falls back to
  open.er-api, as before.

#### Fixed
- "Sync now" always said "3 uploaded, 14 downloaded" even with nothing
  changed. A budget with the same timestamp on both sides was re-uploaded on
  every sync, and every reminder in the cloud was counted (and rewritten) as
  downloaded. Now only what actually changed travels and is counted.

#### Database
- `0016_rls_select_auth_uid.sql` (C2): re-runnable; rewrites any RLS policy
  still using `auth.uid()` as `(select auth.uid())`, as 0009 did.
- `0017_fx_rates.sql` (C3): the `fx_rates` table (public read, written only
  by the service role) and the daily `fx-rates-daily` cron job.

#### Tests
- Unit: known remote versions (merge, reuse), the shared rate table (any base
  from the USD row, freshness, fallback to the API).
### Redesign v4: visual polish against the prototype

The phases implemented `REDISENO.md`; this pass compares every screen with
the prototype (`Step Up Rediseno.dc.html`, rendered locally) at 390px and
1440px, in Spanish and English, and closes the gaps: sizes, weights,
colours, spacing, labels and element order.

#### Changed
- Home: month pill with grey arrows (34px phone, 40px desktop), hero line at
  400, "$" top-aligned like a superscript, flow cells at 12/17px with zeros
  in grey, 19px "Falta este mes", 38px avatars and 26px checks.
- Transactions: the month beside the title, search with its icon, 14px
  filter chips (and a new "Tarjeta" chip: credit-card purchases only), the
  count and totals on one line, pay-period headers with the range underneath
  and the remainder when folded, rows at 11px/14px with dividers.
- Months and dates written as in the prototype: "Sep", "1 Oct",
  "29 de Septiembre", "10 – 24 Sep"; in English "Sep 29", "Sep 10 – 24".
- Calendar in its own card; out-of-month days dimmed; the day's list with
  category subtitles and a dashed "Nada este día".
- Every sheet: 28px corners and a 36×5 handle. The + menu with coloured
  icon tiles. New expense: the sheet's own keypad (the amount stays a real
  input), the concept as centred text, category chips with coloured icons,
  method and date on one row, and a bell before the reminder chips.
  "Contarle a la app": mic label, the reading as the row it will become.
  "Falta pagar": the total, three counters and the list.
- New recurring: the same sheet as a new expense (Gasto | Ingreso, "Cada
  mes, el día", keypad); frequency, schedule, dates and "active" in "Más
  opciones".
- Analytics: the period navigator beside the title, "+$" in colour with the
  figure in white, "Ingresos $X  Gastos $Y", foldable cards at 16/13px,
  "Presupuestos" with "Llevas 4,2M de 4,7M", split-bar legends as in the
  prototype, "Orden original".
- Settings: text chevrons, values in 14px, the prototype's icons, Legal as a
  pushed sub-screen on the phone. Sub-screens: currencies in the prototype's
  order, reminders with "Cuándo", compact steppers and the "Así te llega"
  notification, payment methods with "sale al instante" / "corte 15, paga
  el 2" / "sin fechas", budgets with the month beside the title.
- Desktop: header aligned to the title, 13px chips and tabs, pending in
  grey, Ajustes as a plain list of 40px rows with each sub-screen in a card,
  the profile as cards, the new-transaction dialog with "Moneda /
  Categoría / Método de pago / Aviso" labels and the prototype's mini
  calendar; the sign-in panel with the legal links at its foot.
- Sign-in: blue logo tile, inset tabs, a drawn checkbox, "Crear cuenta" on
  the button (its accessible name stays "Crear mi cuenta").
- English labels aligned with the prototype's ("To pay", "Pay period 25",
  "Analytics", "Pending", "Remaining", "Left for September"…), US spelling.

#### Tests
- Updated the E2E whose labels or layout changed on purpose (placeholders,
  "Nuevo método", "Orden original", the analytics navigator beside the
  title, export rows named "JSON / CSV / Excel", the reminder "A las",
  English strings); none removed.

### Redesign v4, phase 10: language

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 10; §11 item 12).

#### Fixed
- Hard-coded Spanish that English users saw, now in the dictionary: the
  "Still to pay" breakdown sheet (title, statuses, rows), the empty state of
  Transactions, the "Cancelled" status, the new-transaction dialog names,
  the new-password placeholders, the onboarding name field and its buttons,
  and the lazy-screen "Loading…".
- The Spanish text of the Shortcut instructions was in English.

#### Tests
- New E2E 48: walks every screen AND the main sheets (+ menu, new expense
  and income with "More options", new recurring, "Tell the app", the "Still
  to pay" breakdown) in English, at phone and desktop widths. The
  Spanish-only word list is derived from the dictionary itself (Spanish
  words that never appear in the English texts), so any hard-coded label
  reusing app vocabulary fails it; a control test proves the detector
  flags the Spanish interface.
- The dictionary has no key missing in English.

### Redesign v4, phase 9: desktop and tablet

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 9; §9g). The
desktop sign-in (2d, §9h) shipped with phase 8. One component tree for every
width: `useBreakpoint()` picks the arrangement ('phone' < 760, 'tablet'
760–1099, 'desktop' ≥ 1100) and `index.css` media queries do the rest. Below
760px nothing changes.

#### Added
- Tablet (760–1099px): the tab bar becomes a 72px rail down the left edge
  (icon + small label) with the + on top of it; screens keep their centred
  560px column.
- Every sheet (`role="dialog"`) opens as a centred 480px dialog with 24px
  corners and no drag handle from 760px up. Done once in `index.css` over the
  sheets' shared structure (backdrop → panel → handle); a dialog laid out for
  wide screens opts out with `.dialog-wide`.
- Desktop (≥1100px):
  - `AppLayout` is a `248px 1fr` grid. The sidebar (`app/Sidebar.tsx`) has
    the logo, Inicio / Análisis / Ajustes (the same `TABS`), a card with the
    pay period you're in and its progress ("25 sep - 9 oct · día 6 de 15",
    from `calculatePeriod`), and the account with its sync state.
  - Inicio in two columns. Header: greeting and date, `MonthNav`, a search
    box and "Nuevo movimiento" (opens the same quick-action menu as the +,
    now exported from `TabBar` as `QuickActions`). Left column (410px): the
    hero card with the four flows, "Falta este mes" and the budget columns.
    Right: Movimientos embedded as a table (`32px 1fr 90px 100px 96px 140px`:
    check, concept + category, date, method, status, amount) with the
    foldable period groups, the filters and Lista | Calendario in its header.
  - ⌘K / Ctrl+K focuses the search from any screen (it lives on Inicio); it
    searches the whole history like the phone's box. Esc clears it.
  - Selecting in the table: "Seleccionar" turns the checks into selectors
    and a bar on top of the card shows "N seleccionados · Todos · Marcar
    pagado · Eliminar"; Eliminar asks with the list and the total, as on the
    phone.
  - Calendario in the card: the whole month in 88px cells, each with up to
    two transactions (category dot + concept) and "+N más", and the selected
    day's detail below.
  - `/movimientos` redirects to `/` keeping the query, so `?nuevo=1`,
    `?tipo=ingreso`, `?texto=` (iOS Shortcuts, the + menu) and
    `?vista=calendario` still work.
  - New transaction (2d): the same `TransactionForm`, laid out as a centred
    780px dialog: Gasto | Ingreso | Recurrente on top (Recurrente hands over
    to the recurring form), the amount in a large input typed with the
    keyboard, concept, currencies, categories (wrapping), method, reminder
    and "Más opciones" on the left; the mini calendar always visible on the
    right; Cancelar / Guardar bottom right; Esc closes. Same fields and
    validation.
  - Análisis: the controls keep a phone's width, centred; the cards sit in a
    `repeat(auto-fill, minmax(420px, 1fr))` grid.
  - Ajustes (2c): two columns. On the left, a 250px navigation with the same
    groups and rows as the phone (the current one marked); on the right, the
    `/ajustes/*` screen, rendered in place instead of pushed (the routes are
    now children of `SettingsLayout`; `/ajustes` opens Perfil). Idioma and
    Tema share `/ajustes/preferencias`; Moneda lists the currencies in two
    columns; Legal (`/ajustes/legal/:slug`) shows the documents on the left
    and the chosen one on the right. On a phone those two routes send you to
    the sheets and to `/legal`, as before.
  - Hover on rows and navigation (`--surface` → `--hover`, pointer cursor),
    only on pointer devices; nothing depends on it.
- Texts in ES and EN (`// Fase 9 — Escritorio`).

#### Changed
- `Screen` takes its width from the `.screen` class; `wide` lets a screen use
  the desktop width, and inside the Ajustes panel it drops "‹ Ajustes".
- `LanguageSheet` / `ThemeSheet` expose their content (`LanguageOptions`,
  `ThemeOptions`) so the desktop panel reuses it.

#### Not done (on purpose)
- The sheets that 2c shows beside the list (nueva categoría, nuevo método,
  cambiar contraseña, cerrar sesión) stay centred dialogs on desktop, and
  Cambiar contraseña opens in the right panel; the plan makes this optional.

#### Tests
- New e2e: `46-desktop-layout` (sidebar, two-column Inicio with the table,
  selection bar and confirmation, ⌘K search, the 780px form with the
  calendar, Ajustes in two panels) and `47-tablet-rail` (the rail and the
  centred 480px dialogs at 900px).
- The default Playwright project is Desktop Chrome (1280×720), so the suite
  now runs the desktop layout. Specs about the phone layout (the pill and the
  +, bottom sheets, the Movimientos screen, the grouped Ajustes list) pin a
  390×844 viewport; `switchLanguage` in `fixtures.ts` uses the preferences
  panel on desktop.

#### Also in this release
- The + is always visible (it used to hide on scroll down).
- The + now really steps aside while a sheet is open, in every language:
  the CSS rule matched the Spanish aria-label and lost to the button's
  inline `display`, so since phase 2 it stayed on top of open sheets.

### Cost and security audit

Reports: `docs/auditoria/COSTOS.md` and `docs/auditoria/SEGURIDAD.md`.
No critical or high findings. Only changes that users can't see were applied;
everything that changes behaviour, data or infrastructure waits for approval.

#### Changed
- Exchange-rate request gives up after 8 s and falls back to the cached table.
- `ingest` Edge Function refuses bodies over 16 KB (413) before parsing them.
- `send-reminders` logs only the push status code, not the error object
  (which carried the device's push endpoint).
- The backup code and `zod` load only when exporting or importing (−27 KB
  gzip on the first load).
- The manual cron template reads the secret from Vault instead of a
  plain-text placeholder.

#### Removed
- `recharts` dependency (unused since the Analytics redesign).

### Redesign v4, phase 6: Settings

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 6; §7, §9d, §9e,
§9f; pending 4 and 5).

#### Changed
- Settings (§7) is an iOS-style grouped list instead of one long page: a
  profile card (initial, name, email, "Sincronizado"), then Preferencias
  (Idioma, Tema, Moneda), Tu plata (Cómo te pagan, Recordatorios), Organizar
  (Categorías, Métodos de pago, Recurrentes, Presupuestos, with counts),
  Avanzado (Atajos de iOS, Tus datos, Legal), "Cerrar sesión" in red (only
  with an account) and "Step up v1.3.0 · © 2026". 52px rows, a tinted 30px
  icon square, the value in `--text-faint` and a chevron. Each row opens its
  own screen (`ajustes/cuenta`, `ajustes/cuenta/contrasena`, `ajustes/moneda`,
  `ajustes/pagos`, `ajustes/recordatorios`, `ajustes/atajos`, `ajustes/datos`,
  plus the existing ones) with "‹ Ajustes" on top; Idioma and Tema are sheets.
- Cómo te pagan (§9d): "Dos veces al mes | Una vez al mes", steppers for the
  pay days (first + 2 ≤ second) and a 30-day preview strip coloured by pay
  period (`periodsOfMonth`), with each period's range.
- Categorías: avatar, name and all-time total, dashed "+ Nueva categoría".
  The category sheet (§9f) is new: big avatar preview, the name under it,
  Gasto | Ingreso, the 12 `--cat-*` colours in a grid of 6 and 10 icons in a
  grid of 5 ("Más íconos" opens the rest). Same saved fields.
- Métodos de pago (§9f): type icon, "Por defecto" tag, "Crédito · corte 15,
  paga 2" and a usage bar for cards with a limit ("Usado $ … · Cupo $ …").
  The method sheet: Débito | Crédito | Efectivo, name, cutoff/payment
  steppers, an amber line computed with `cycle.ts` ("Compras del 1 al 15 se
  pagan el 2 de noviembre. Del 16 en adelante, el 2 de diciembre.") and a
  "Usar por defecto" switch (writes `settings.defaultPaymentMethodId`).
- Recurrentes: "Entran al mes / Salen al mes" summary (monthly equivalent of
  every active rule), Ingresos and Gastos groups sorted by day. A rule can be
  entered in another currency (CurrencyChips + today's fetched rate); it keeps
  `currency`/`originalAmount`/`fxRate`, `amount` stays converted.
- Presupuestos: the §9c columns on top and one row per category with "spent
  of limit" (red "· te pasaste" when over) and a ±$50.000 stepper, or a
  dashed "Definir". Tapping the amount still opens the full sheet.
- Atajos de iOS: "Clave activa · Solo puede enviar" card with the key masked
  and "Copiar", "Generar una clave nueva" with its warning, "Cómo armarlo" in
  3 steps and a link to `docs/ATAJOS_IOS.md`.
- Perfil (§9e): 84px avatar, editable name (the greeting on Inicio), the
  account's sync state ("Sincronizado · hace 2 min") with "Sincronizar
  ahora", "Cambiar contraseña" and "Cerrar sesión".
- Idioma sheet (two rows with a check and the note) and Tema sheet (three
  thumbnails). The theme applies at once, cross-fading background, text and
  border colours over 350ms. The light theme gets the §9e values
  (`--paper #F2F4F7`, `--line-strong #D5DAE2`, `--q25 #B7650F`, …).
- Moneda: the main currency with flag, name, code and sample, and "Monedas
  rápidas" chips (max 3, `settings.quickCurrencies`) that the new-transaction
  sheet shows before "Más".
- Recordatorios: "Avisarme en este dispositivo" switch (push), "Días de aviso
  antes" stepper 0–7, the fixed 9:00 a. m. and a preview of the notification
  with the 1c icon. (Reminder modes v2 come with phase 7.)
- Tus datos: Exportar (JSON, CSV, Excel, each with what it's for) and
  Restaurar (import a JSON backup, confirmed as before). The import sheet is
  translated.

#### Added
- Change the password in the app (pending 5): current, new (with a 4-segment
  strength meter) and repeat, with a live "Coinciden / No coinciden". It
  re-authenticates with the current password (`signInWithPassword`, with the
  Turnstile token when the captcha is on) and then `auth.updateUser`. "¿No la
  recuerdas?" sends the recovery link. Errors go through `translateError`.
- Sign-out sheet (pending 4): "Tus datos siguen en tu cuenta…" and an
  optional "Borrar también de este teléfono": after signing out it deletes and
  reopens the local database and clears the device preferences in
  localStorage, then reloads to a blank login.
- `PasswordStrength` (`passwordStrength(pw): 0–4` and the meter), shared with
  the new login (phase 8).
- Shared Settings building blocks (`features/settings/ui.tsx`): group card,
  row, stepper, switch and bottom sheet.
- `data/sync/lastSynced.ts`: when this device last finished a sync.

#### Removed
- `BudgetBar` (the budget rows are steppers now; the columns show the fill).

#### Tests
- Unit: `passwordStrength`, the pay-days preview, the recurring monthly
  equivalents.
- E2E updated: 10 (Cómo te pagan is its own screen), 13 (new case: the wipe
  leaves no data and no preferences), 19 and 20 (card steppers, usage bar),
  22 (exports in Tus datos), 25, 26 and 27 (language from the Idioma sheet;
  27 walks the new screens), 33 (budget stepper), 38 (the new screens and
  sheets in English). New: 43 (grouped list, theme, profile name, pay days,
  quick currencies, reminders, data, new category, new method, recurring in
  dollars) and 44 (change password and sign out with/without wiping, on the
  fake-Supabase build).

#### Integration (with phases 7 and 8)
- Ajustes → Recordatorios mounts the v2 editor (days before at a time, or the
  same day: 1 h / N hours / N minutes before, or at an exact time) with its
  live preview; the Settings row shows the mode. The legacy days field is
  kept in step.
- Signing out returns to the login with the email already typed and a green
  notice ("Cerraste sesión…"), also after "Borrar también de este teléfono".
- The password meter is the one from phase 8 (same API).

### Redesign v4, phase 7: reminders v2 (backend)

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 7; §9f
"Recordatorios v2"; pending 3, the schedule and the cron).

> **Deploy note:** run Supabase migration `0015_reminder_v2.sql` before
> deploying this version (the app always sends `settings.reminder`). Redeploy
> the Edge Function: `supabase functions deploy send-reminders --no-verify-jwt`.
> The migration also moves an existing reminder cron from every 15 to every
> 10 minutes; a new project gets that from `supabase/manual/0003_reminder_cron.sql`.

#### Added
- `Settings.reminder` (the general reminder: `{ mode: 'days' | 'sameDay',
  days, time, sameDay: { kind: 'hours' | 'minutes' | 'at', value } }`).
  Absent = derived from `reminderDefaultDaysBefore` (N days before at 09:00),
  so nobody's reminders move.
- `domain/reminders/schedule.ts` gains `reminderInstant` (the instant in UTC,
  Colombia time UTC−5 with no DST: N days before at a time; same day N hours
  or minutes before the transaction's `time`, 09:00 if it has none; or at an
  exact clock time; `'none'` = no reminder), `generalReminderRule`,
  `effectiveReminderRule` (the transaction's own rule > the general one) and
  `planReminder` (what to write locally). `calculateReminderTime` is untouched,
  and with the default rule `reminderInstant` returns exactly the same instant
  (tested for 0–7 days across month, leap-year and year boundaries).
- Migration `0015_reminder_v2.sql`: `settings.reminder jsonb` (null or an
  object) and the cron rescheduled to `*/10 * * * *` by copying the existing
  job's command (no URL or secret in the migration; a no-op without pg_cron
  or without the job).
- `ReminderRuleEditor` (not mounted yet; Ajustes → Recordatorios mounts it):
  "Días antes | El mismo día"; days 1–7 and the time in half-hour steps; or
  1 hora antes · Horas antes [− 2 +] · Minutos antes [− 30 +] (steps of 5) ·
  A una hora exacta [8:00 a. m.]; a live notification preview ("GYM vence
  mañana · $ 100.000 · Salud · Débito") with the time it would arrive.
  Texts in ES and EN.

#### Changed
- Saving a transaction schedules its reminder with `reminderInstant`, so the
  per-transaction chips from phase 4 now take effect. Choosing "Sin aviso"
  dismisses a still-pending reminder. Saving a transaction without changing
  when its reminder fires no longer re-arms one that was already sent.
- `send-reminders` Edge Function, now every 10 minutes:
  - Sends only reminders due in (now − 24 h, now]; older ones are never sent
    late.
  - Claims each chunk with a conditional update (`scheduled` → `sent`,
    `sent_at`, `updated_at`) and sends only what the update returned, so
    overlapping runs can't send one twice; the ones no device received end
    as `failed`. `updated_at` moves so the server's `sent` wins on sync.
  - Hard caps: 500 reminders per run, chunks of 100 ids, 10 s per push,
    10 pushes in flight, 60 s of claiming per run; it never calls itself —
    whatever is left waits for the next tick. It answers
    `{ sent, failed, deferred }`.
  - Limits and pure helpers live in `supabase/functions/send-reminders/policy.ts`.
- `supabase/manual/0003_reminder_cron.sql` schedules `send-reminders-every-10-min`
  and removes the old 15-minute job. Docs: `DEPLOYMENT.md`,
  `supabase/manual/README.md`, `docs/NOTIFICATIONS.md`, `docs/FINANCIAL_LOGIC.md`.
- Mappers carry `settings.reminder` (always sent, `null` when absent); the
  backup schema accepts it (optional, validated like the per-transaction one).

#### Tests
- Unit: `reminderInstant` for every mode, month/leap-year/year boundaries,
  crossing midnight backwards, bad data, override precedence, and identical
  output to `calculateReminderTime` for the default rule; `planReminder`;
  settings mapper round-trips for each rule kind and for rows from before
  0015; backup schema; the editor's stepper/clock/preview helpers; the Edge
  Function's window, chunking, bounded concurrency, time budget and payload
  (`vitest` now also runs `supabase/functions/**/*.test.ts`).
- The reminder function skips a reminder whose transaction was paid or
  cancelled after it was scheduled: marked `dismissed`, no push sent.
### Redesign v4, phase 8: sign-in

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 8; §9f "Login y
registro", §9g 2d, §9h).

#### Changed
- Sign-in screen (§9f), same auth logic (password sign-in, sign-up,
  `resetPasswordForEmail`, `translateError`, captcha token): left-aligned,
  no card; the 60px 1c logo tile; a big title per mode ("Hola de nuevo",
  "Crea tu cuenta", "Recupera tu contraseña") and a subtitle; the shared
  `Segmented` control for "Ya tengo cuenta | Crear cuenta" (still
  `aria-pressed`; the sign-up submit is now "Crear mi cuenta" so no two
  controls share a name); fields with the label above and a mail/lock icon;
  an eye button to show or hide the password; "¿Olvidaste tu contraseña?"
  right-aligned; the footer "Tus datos viven en tu teléfono y se respaldan
  en tu cuenta. Sin anuncios ni rastreo."
- The primary button stays disabled (grey) until the form is valid: a
  well-formed email, plus a password to sign in, or — to sign up — a
  password of at least 8 characters and the accepted terms.
- Turnstile renders with `appearance: 'interaction-only'`, inside a discreet
  row ("Verificación de seguridad lista · Cloudflare") that shows
  "Verificando…" until the token arrives.
- The recovery-link notice is translated (it was Spanish-only).

#### Added
- Sign-up: a 4-segment strength meter and a required "Acepto los Términos y
  la Política de privacidad" checkbox, linking to `/legal/terminos` and
  `/legal/privacidad` (opened in a new tab so the form isn't lost).
- `components/ui/PasswordStrength`: `passwordStrength(pw)` → 0 empty ·
  1 "Muy corta" (< 8) · 2 "Débil" · 3 "Buena" · 4 "Fuerte", scored by length
  ≥ 12 and how many of lowercase/uppercase/digits/symbols it mixes; the
  `<PasswordStrength value>` meter (`role="meter"`).
- Desktop (≥ 1100px) split screen (§9g 2d, §9h): a brand panel with a
  typewriter headline ("Tu plata," + "quincena a quincena." ↔ "mes a mes.";
  "paycheck by paycheck." ↔ "month by month." in English; 80ms per letter,
  2s hold, 40ms deleting, blinking 4px cursor), a preview of Inicio's number
  on **sample data** labelled "Datos de ejemplo" that rotates every 3.4s
  through the four `DEMO_MONTHS` (`features/auth/demo.ts`) with
  `AnimatedNumber` (700ms, ease-out cubic), and three points (offline,
  privacy, no tracking). The form sits on the right at 400px. With
  `prefers-reduced-motion`, the first phrase is shown fixed and the card
  doesn't rotate. Phones and tablets get the form only.

#### Tests
- Unit: `passwordStrength` levels.
- E2E updated: 28 (exact "Contraseña" label and "Entrar" button, now that
  the eye button is named "Mostrar contraseña"). New: 45 (tabs switch the
  title and never share a name with the submit button; sign-up disabled
  until email + password + terms; eye toggle; sign-in validity; forgot
  password sends the link with the captcha token; desktop split panel with
  "Datos de ejemplo", rotation and typewriter at 1280px; reduced motion;
  English). It runs in the `cloud-sync` project (the only build with the
  sign-in screen): `CLOUD_SYNC` in `playwright.config.ts` now also matches
  `login-redesign`.

### Redesign v4, phase 5: Análisis

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 5; §6, §9c;
pending 9 and 10).

#### Changed
- Period selector is the shared segmented control (Quincena · Mes ·
  Trimestre · Año); the centred navigator stays under it.
- Hero: "Balance de {periodo}" at 50px (`+$` green / `−$` red) with
  "Ingresos $X · Gastos $Y" underneath.
- "Gastos por categoría" merges the balance bar and the donut: one stacked
  bar with 3px gaps and a row per category (avatar, amount, 5px bar, %).
  Tapping a row opens the category detail, which is what the donut did.
- "Débito vs. tarjeta" became "Por método de pago" with three slices
  (Débito, Crédito, Efectivo).
- Every card folds from its header, which shows a summary ("$ 2.029.900",
  "89% usado", "87% fijos", "100% débito"); the state is kept in
  `localStorage` (`analytics.collapsed`).
- Budgets as columns (§9c): biggest limit first, 84px wide; the dashed
  border is the limit (height proportional to it), the fill rises with the
  spend in the category's colour and overflows up to 114% in `--danger`;
  tapping a column opens Budgets. With none: a dashed card with "Definir".
- "Organizar gráficos": outline button, rows on `--paper`, a hidden row at
  45%.
- The category detail sheet had hard-coded Spanish (and a literal
  `{t('analytics.percentOfSpend')}` label); it's translated now.

#### Removed
- "Ingresos vs. gastos" (the hero already says both) and the donut. Saved
  layouts are migrated: old ids map onto the new cards.

#### Tests
- Unit: layout migration and folded cards, spend by method, short amounts.
- E2E updated: 25. New: 42 (balance hero, folding survives a reload, a row
  opens its detail, "Definir" goes to Budgets).

### Redesign v4, phase 4: the new-transaction sheet

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 4; §5, §9b;
pending 1 and 2, per-transaction reminder UI).

> **Deploy note:** run Supabase migrations `0013_currency_cash.sql` and
> `0014_transaction_reminder.sql` before deploying this version.

#### Changed
- New-transaction sheet (§5, §9b), same fields and validation, new order:
  Cancelar · title · Guardar pill on top; the amount at 48px with its
  currency symbol small and grey; the concept centred; currency chips;
  category chips; Débito | Crédito | Efectivo (the card names show when a
  type has several) with the amber "Corte 15 · se paga el 2 nov" line; the
  date chip; reminder chips; instalments and the paid toggle behind "Más
  opciones". The sheet is as tall as its content (max: screen − 54px).
- "Contarle a la app": 72px mic, example phrases as chips, an "Entendí" card
  with the parser's reading, and the same category, currency and method
  chips to correct it. "Ajustar" opens the full sheet, "Guardar" saves.
- A row entered in another currency shows its original as a note
  ("$20 USD · tasa 4.000").

#### Added
- Per-transaction currency (pending 1): COP · USD · EUR chips (from
  `settings.quickCurrencies`) plus "Más" (MXN, ARS, CLP, PEN); the chosen one
  stays as a chip. Outside the main currency, "≈ $ 80.000 COP · tasa de hoy
  4.000". The rate is **fetched, not typed**: today's market rate from
  open.er-api.com (no key, CORS), cached for the day and used offline with
  its date; with no network and no cached table, a foreign amount can't be
  saved. A saved transaction keeps its rate, so editing it never changes
  what it cost.
  `amount` is still the integer in the main currency
  (`Math.round(originalAmount * fxRate)`), so nothing in the domain changes.
- Types: `Transaction`/`RecurringRule` gain `currency`, `originalAmount`,
  `fxRate`; `Transaction` gains `time` and `reminder`; `Settings` gains
  `quickCurrencies`. Mappers (with round-trip tests) and the backup schema
  carry them.
- Migrations `0013_currency_cash.sql` (currency columns, quick currencies,
  `cash` re-asserted in the method type check) and
  `0014_transaction_reminder.sql` (reminder jsonb + time).
- "Efectivo" (pending 2) is seeded with the default methods on a new install.
- `domain/nlp`: "dólares / usd / euros" set the currency ("en efectivo"
  was already the cash method).
- Reminder chips per transaction: General · Sin aviso · 1 día antes · Mismo
  día · 1 h antes · Mismo día · 8:00 a. m. (the schedule itself: phase 7).
- `CurrencyChips`, `MethodPicker`, `ReminderChips`, `lib/currencies`,
  `lib/fxRates` (CSP `connect-src` allows `https://open.er-api.com`).

#### Tests
- Unit: mapper round-trips (currency, reminder, quick currencies), currency
  helpers, NLP currency words, rate fetching (inversion, daily cache,
  offline fallback).
- E2E updated: 04, 05, 09, 11, 12, 14, 18, 19, 20. New: 41 (dollars in cash
  at today's rate, no rate field, offline blocks saving, "Más" currencies,
  quick entry with currency and method), with the rates API mocked.

### Redesign v4, phase 3: Inicio and Movimientos

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 3; §3, §4;
pending 6, 7 and 8).

#### Changed
- Inicio (§3): its own header (logo + "Step up" and a compact month pill)
  replaces the global brand bar. Centred hero with no coloured card: "Hola,
  {name}. Te queda en {mes}", the amount at 56px with the `$` smaller and
  grey, and one line with the active pay period and what's left in it
  (replaces the period cards). The four flows sit in one card; "Falta pagar"
  opens its breakdown (the separate breakdown button and the two "Esperas…"
  cards are gone). "Falta este mes" gets a 19px title and "Ver todos"; a paid
  row shows its amount struck through.
- Movimientos (§4): "‹ Inicio" back link and "Seleccionar" on top, compact
  month pill; filter chips in `--text`/`--paper`; group headers (dot, name,
  range) outside the card, which only holds rows and "Restante".
- Calendar view: selected day in a 34px `--text` circle, today in `--q10`,
  dots for income / expense / card payment, and the day's net next to its
  date.
- `MonthNav` gains a `compact` pill variant; `Screen` a `backAction` slot.

#### Added
- Folding period groups (pending 7): the header folds its group to "N mov. ·
  Restante $X", remembered per period key in `localStorage`. Groups read
  10 → 25; with one pay day there is a single month group.
- Selection bar (pending 6): floating above the tab bar with "N
  seleccionados · Todos · Pagado · Eliminar". The delete confirmation lists
  the transactions and their total; deletes keep recording tombstones so
  they sync.
- Date chip with a mini calendar in the new-transaction sheet (pending 8):
  "Hoy / Ayer / Mañana / 3 oct", month navigation, today ringed, the chosen
  day filled; a past date counts as paid, a future one stays pending with
  "Queda pendiente y te avisamos".
- `BigAmount` (one big number with a small grey symbol) and `MiniCalendar`.

#### Removed
- The global `BrandBar`.

#### Tests
- E2E updated: 08, 10, 12, 18. New: 08 ("Falta pagar" opens the breakdown,
  "Ver todos" → Movimientos → Inicio), 12 ("Todos", folding survives a
  reload), 40 (date chip: tomorrow stays pending).

### Redesign v4, phase 2: navigation

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 2).

#### Changed
- Tab bar (§2): three tabs — Inicio, Análisis, Ajustes — in a floating pill,
  with the + as a 62px circle beside it (same line, never over the list).
  Inicio stays active on `/movimientos`. The + still hides on scroll down and
  while a dialog is open.
- Calendar is no longer a screen: its body moved to `CalendarView`, shown by
  Movimientos behind a Lista | Calendario control that lives in the URL
  (`?vista=calendario`). `/calendario` redirects there.
- The legal footer left the app screens; it stays in the legal pages and in
  Ajustes → Legal.
- Main content, the selection toolbar and the sync indicator are spaced for
  the floating bar.

#### Added
- `Segmented`: the single segmented control of the redesign (§0).

#### Removed
- The floating refresh button over the +. Pull-to-refresh (home-screen app)
  and Ajustes → "Sincronizar ahora" remain.

#### Tests
- E2E updated: 24 (plus: `/calendario` redirects), 25, 29 (no floating
  refresh; pull-to-refresh proves a real reload), 31, 32.
- New E2E 39: three tabs, Inicio lit on Movimientos, + beside the pill.

### Redesign v4, phase 1: foundations

Plan and checklist: `docs/rediseno/REDISENO.md` (§12, phase 1).

#### Changed
- Dark theme tokens (§1): blacker paper (`#0B0D12`), new surfaces, lines and
  text greys. Accents and category colors unchanged.
- Logo 1c "S escalonada" (§9): five right-angled blocks with the amber accent.
  The tile is solid (`--brand-tile`), no gradient. `public/icons/*` and
  `apple-touch-icon.png` regenerated; manifest and `theme-color` follow the
  new dark paper.
- `Screen`: optional `back` link (`‹ label`) above a 32px title.
- Buttons filled with an accent use `--on-accent` (white in light, `--paper`
  in dark) instead of a hard-coded white; switch knobs use `--knob`.
- The category color picker offers the twelve `--cat-*` colors (stored as
  their portable hex, painted with the token). Analytics' fallback chart
  colors became the "no category" grey.

#### Added
- Tokens `--radius-card`, `--tabbar-h`, `--hover`, `--on-accent`, `--knob`,
  `--brand-tile`, `--on-brand-tile`.
- `useBreakpoint()` (`phone` < 760 ≤ `tablet` < 1100 ≤ `desktop`) with tests.
- `docs/rediseno/`: the redesign plan and the prototype.

#### Fixed
- E2E setup fixture: waited for the "Tu nombre" field to disappear, which
  raced with the Settings field of the same name on tests that start on
  `/ajustes`.

## [1.3.0] — Scheduling by voice, flexible budgets and recurring items · series 6

### Added
- Voice/Shortcut entries understand the future: "Pagaré 200 mil el 15 de
  noviembre", "Recibiré 300 mil el 15" are scheduled as pending on that date
  (the inbox shows "Programado · 15 nov" and a "Programar" button). "Recibiré"
  used to be classified as an expense.
- Budgets for several months at once (this month, 3 months, whole year or
  chosen months, amount per month), month navigation on the Budgets screen,
  and editing/removing a budget with a confirmation. Removing = amount 0, which
  syncs between devices by (category, year, month).
- Recurring items: advanced schedule behind "Más opciones" — every N months or
  weeks ("mes y medio" = 6 semanas) or specific months, with a preview of the
  next dates. Editing a recurring item now updates its pending future copies
  (paid and past ones keep their history; hand-edited values are kept).
  Deleting a recurring item asks for confirmation and removes its pending
  future copies.
- Supabase migration 0012: `custom` frequency and the interval/months columns.

### Fixed
- The + and refresh buttons now hide on scroll on every screen, Calendar
  included.
- Hard-coded Spanish in Calendar, Budgets, Recurring and the inbox moved to the
  dictionary (English everywhere).

### Known limitation
- Switching a recurring item's pattern back and forth doesn't regenerate the
  pending months removed in between; add them by hand. Planned for 1.3.1.

## [0.2.0] — Phase 2: financial logic + tests

### Added
- `domain/dates.ts`: a pure date kernel over the UTC epoch (never a local
  `Date`). Everything else in the domain goes through here to add/subtract
  months and days without time-zone bugs.
- `calculateCreditCardCycle(purchaseDate, cutoffDay, paymentDay)`: credit-card
  cutoff and payment, generic (not hard-wired to 2026 or to day 15/2). 15
  tests, including the 10 exact cases from the brief, the year boundary and
  the clamps.
- `calculateQuincena(date, startDays)`: the 10th and 25th pay periods (not
  halves of the month), with Q2 crossing the month boundary. 12 tests,
  including the "Rent" case (paid on October 1st, falls in September's 25th
  pay period).
- `calculateQuincenaBalance` / `calculateMonthBalance`: remainder per pay
  period and the month's leftover. **Checked against the real numbers from
  your spreadsheet**: Q1 remainder = $1,215,000, Q2 remainder = $1,167,006,
  leftover = $2,382,006.
- `calculateAvailableBalance`: available / committed / really free.
- `expandRecurringRule`: separates rule from instance for recurring expenses
  (monthly, weekly, biweekly, yearly), with an idempotent `periodKey`.
- `calculateBudgetStatus`: informs (ok / warning / exceeded), never blocks.

### Verified in this environment
- `npm test` → 64/64 tests passing.
- `npm run typecheck` → no errors.
- `npm run lint` → no errors.
- `npm run build` → production build successful.

### Fixed
- A bug in the TEST for `calculateCreditCardCycle` (not in the logic): the
  expectation assumed the payment lands in the same month as the cutoff; it
  actually lands the following month. Caught by running the suite for real.
- A type error in `parseISO` under `noUncheckedIndexedAccess`.

## [0.3.0] — Phases 3 to 12: complete local-first MVP

### Phase 3 — Transactions
- Full CRUD over IndexedDB (create/edit/delete/duplicate).
- A quick 4-field form (concept, amount, category, payment method;
  date=today by default), with a "paid on X" preview when a credit card is
  chosen, before saving.
- List grouped by pay period (`groupByQuincena`), with a one-tap
  paid/pending toggle.
- Sample data loadable from the empty state (made-up amounts, never the
  user's real ones).

### Phase 4 — Dashboard
- Really free / Available / Committed, both pay periods, the month's
  leftover, chips for pending/scheduled/card, and upcoming payments — all
  from `domain/`, with no calculations in the components.

### Phase 5 — Categories
- CRUD with icon and colour, and the visible month's spend per category in
  the list.

### Phase 6 — Income
- Covered by the Expense/Income toggle on the Phase 3 form; recurring income
  is handled in Phase 7.

### Phase 7 — Recurring
- CRUD for rules (fixed expenses and recurring income) kept separate from
  their instances. `materializeRecurringRules` generates the future
  instances when the app opens and when a rule is saved, never duplicating
  (protected by the unique index from Phase 1).

### Phase 8 — Hybrid credit card
- Each individual purchase, with its own payment day, and the total
  aggregated per cycle (`groupByCycle`) — the computed equivalent of "card
  purchase payment".

### Phase 9 — Calendar
- Monthly grid with per-day income/expense/card-payment indicators, and the
  selected day's detail.

### Phase 10 — Budgets
- Per category and month. It only informs (ok/warning/exceeded), never
  blocks.

### Phase 11 — Analytics
- Income vs. expenses (month/quarter/year), spend per category, fixed vs.
  variable, debit vs. card. Recharts split into its own chunk
  (`React.lazy`) so it doesn't inflate the initial load.

### Phase 12 — PWA + iPhone + data
- Manifest, service worker (`vite-plugin-pwa`), generated icons (192, 512,
  maskable, apple-touch-icon), iOS meta tags.
- A banner that detects Safari/iOS without the app installed and explains
  how to add it to the home screen (needed for the Phase 14 notifications to
  work at all).
- Export the full JSON and a CSV of transactions. Import a backup with Zod
  validation and a confirmation screen before replacing data.
- Fully editable Settings: currency, format, pay periods, card
  cutoff/payment, reminder days.

### Verified in this environment
- 91/91 tests, clean typecheck, clean lint, production build successful
  (with code-splitting: initial bundle ~150kB gzip, Analytics separate).

## [0.4.0] — Phases 15 to 17: E2E, deployment and final documentation

### Phase 15 — E2E testing
- 8 flows with Playwright (create/edit/delete an expense, a card expense +
  seeing its payment date, a recurring expense, income, the dashboard),
  running on Chromium and on iPhone Safari emulation — 16 tests in total.
- Its own `tsconfig.e2e.json`: `playwright test --list` doesn't really
  typecheck, and without this file `e2e/` never went through TypeScript in
  strict mode.
- Wired into CI (`.github/workflows/ci.yml`): it installs Chromium and runs
  the E2E suite against a real production build on every push.
- **An honest limitation of this development environment:** I couldn't run
  these tests myself — the Chromium binary downloads from
  `cdn.playwright.dev`, outside the sandbox's network allowlist. They were
  verified by a real typecheck and by `--list`, and will run for real on
  GitHub Actions.

### Phase 16 — Deployment
- `DEPLOYMENT.md`: a complete guide from zero — clone, push to GitHub,
  enable Pages, configure Supabase (optional), install on an iPhone, update,
  and troubleshoot the common problems.

### Phase 17 — Final documentation
- `docs/USER_MANUAL.md`, `docs/FINANCIAL_LOGIC.md`, `docs/NOTIFICATIONS.md`,
  `docs/TESTING.md`, `CONTRIBUTING.md` — all new. `docs/ARCHITECTURE.md` and
  `README.md` rewritten with the project's final state.
- The VAPID key generation command (`npx web-push generate-vapid-keys`)
  verified by actually running it in this environment, not just documented
  from memory.

### Verified in this environment (final state)
- 104/104 unit tests, clean typecheck (`src/` and `e2e/` separately), clean
  lint, production build successful.
- Initial bundle for a fully local user: ~59kB gzip (Recharts and
  Supabase-js code-split, loaded only if used).
