# Step up — Landing web (solo escritorio)

> **Alcance:** únicamente la página de aterrizaje `Step Up Landing` para escritorio. **No toques la app, ni los otros diseños.** Es una página pública y estática (sin sesión ni datos reales).
>
> **Prototipo de referencia:** `docs/prototipo/Step Up Landing.dc.html` (fuente de verdad visual y de comportamiento).
> **Referencia de estilo:** `landing-assets/referencia-getfin.png` (carrusel de un teléfono a la derecha, texto a la izquierda).
> **En el código:** `src/features/landing/` (assets en `src/features/landing/assets/`), montada desde `src/main.tsx` en escritorio. Las capturas `ios-*.png` y `referencia-getfin.png` no están en el repo a propósito (datos personales). Cambios de Root del 2026-10-19 sobre el prototipo: el ejemplo es Vicent (no Valeria) y los contactos de compartir son Maricela y Anfe.
>
> **Dirección de la app:** https://stepup-finance.com/
> **Idiomas:** español (por defecto) e inglés, con un selector ES | EN. Todo el texto cambia, incluido el contenido del teléfono.

## 1. Estructura (1280 px máx., padding 40 px)

1. **Barra superior:** solo el selector **ES | EN** a la derecha (segmentado de 2 botones de 46 × 30 px; activo en `#6B8AFF` con texto `#0B0D12`).
2. **Hero en dos columnas** (`flex-wrap`, gap 40 × 56): texto a la izquierda (420–560 px) y teléfono a la derecha.
3. **Pie:** "© 2026 Step up · Privacidad · Términos y condiciones · Contacto" (13 px, `#A3ABBA`; enlaces `#9DB0FF`). Los enlaces son `#` por ahora.
- Fondo: `#0B0D12` con 3 degradados radiales: indigo `rgba(47,79,224,.55)` a la derecha-centro, `rgba(107,138,255,.22)` arriba-izquierda y ámbar `rgba(255,179,64,.16)` abajo.
- Fuente: **Instrument Sans** (400–700).

## 2. Columna de texto

- **Logo 10d** (96 × 96 px, radio 22, sombra suave) **arriba** del título, como en la referencia. Archivo: `landing-assets/logo-stepup-10d.svg`.
- **"Step up"** a 64 px / 700 / `letter-spacing -0.04em`.
- **Frase en dos líneas** (30 px / 500):
  - Línea 1 fija: **"Tu plata,"** / "Your money,".
  - Línea 2, en `#8FA6FF` con **efecto de máquina de escribir**: alterna **"quincena a quincena."** ↔ **"mes a mes."** (EN: "paycheck by paycheck." ↔ "month by month."). Escribe a 75 ms por letra, espera ~2 s, borra a 75 ms por letra y cambia. **El cursor es una barra ámbar de 3 px (`#FFB340`) que parpadea y va en la MISMA línea, pegada al texto** (dentro del mismo `span`, nunca en una línea aparte), de modo que parezca que borra y escribe.
  - Respeta `prefers-reduced-motion`: sin animación, se muestra "quincena a quincena." fija.
- **Botones de tienda "Próximamente"** (58 px de alto, radio 14, fondo `#000`, borde `rgba(255,255,255,.22)`): **App Store** (icono Apple blanco) y **Google Play** (el icono real de colores, ver §5). Arriba del nombre, en 11 px, "Próximamente en" / "Coming soon to". **No son enlaces** (todavía no están publicadas); sin hover ni cursor de mano.
- **Descripción** (18 px, `#D5DAE8`): "Sabes cuánto te queda, qué falta pagar y cuándo, sin hojas de cálculo. Organiza tus ingresos, gastos y ahorros por quincena o por mes, divide gastos con amigos y mira en qué puedes ahorrar." y debajo "Funciona sin conexión · Tus datos son solo tuyos."
- **Enlace:** "Ábrela en el navegador: **stepup-finance.com ↗**" (abre `https://stepup-finance.com/` en pestaña nueva).
- **No** hay tarjeta ni aviso de "Úsala hoy en tu iPhone": el tutorial ya lo explica.

## 3. El teléfono y el tutorial interactivo

- Marco de 340 × 700 px, radio 56, bisel negro de 10 px, sombra `0 40px 90px rgba(0,0,0,.55)` y aro `0 0 0 1.5px #2a2f3a`; notch/isla de 104 × 30; barra de estado "9:41"; indicador de inicio abajo.
- A los lados, **dos flechas** circulares de 48 px (anterior / siguiente).
- Debajo, **caption** (máx. 520 px, centrado): grupo en ámbar y mayúsculas ("INSTALAR", "ENTRAR", "CONÓCELA"), "· Paso N de 10", título de 22 px y descripción de 15 px.
- **Controles:** botón pausa/reanuda (30 px) y **10 puntos** (el activo mide 30 px y se va rellenando en ámbar con el progreso del paso; los anteriores en `#6B8AFF`). Cada punto es clicable.
- **Autoplay:** avanza solo cada **5 s**, en orden y en bucle. Retroceder y avanzar manuales reinician el temporizador del paso. No pausar al pasar el mouse.
- Cada paso de instalación marca con un **aro ámbar pulsante** (`@keyframes ring`, 1,6 s) el elemento que hay que tocar.

### Los 10 pasos (ES / EN)

Las pantallas 1–6 **copian la interfaz real de iOS/Safari** de las capturas de `landing-assets/ios-*.png` (botones, hojas y teclado), solo con **datos genéricos** (los contactos de la hoja de compartir son inventados: Maricela, Anfe, Familia, Trabajo; no se usan los de las capturas).

| # | Grupo | Título | Pantalla (ver captura) |
|---|---|---|---|
| 1 | Instalar | Abre stepup-finance.com en Safari | Login "Hola de nuevo" en Safari. Barra inferior de iOS: círculo de atrás, píldora con ícono ≡ + dirección + recargar, círculo de pestañas. Aro en la píldora. `ios-1` |
| 2 | Instalar | Abre el menú de la página | Menú flotante desde el ícono ≡: Pedirle a Siri, Traducir a inglés, **Compartir** (resaltado), Agregar a Favoritos, Agregar marcador a…, Buscar en la página, Zoom de la página. `ios-2` |
| 3 | Instalar | Elige "Compartir" y luego "Ver más" | Hoja de compartir (alto automático): cabecera con ícono de la app, "Step up", la dirección y "Opciones ›"; fila de contactos; fila de apps (AirDrop, Mensajes, Mail, Notas); fila de acciones (Copiar, Agregar a Favoritos, Agregar a Lecturas, **Ver más** resaltado). `ios-3` |
| 4 | Instalar | Toca "Agregar a Inicio" | La misma hoja expandida (con ✕) y la lista Agregar marcador a…, Agregar a Favoritos, Agregar a nota rápida, Buscar en la página, **Agregar a Inicio** (resaltado). `ios-4` |
| 5 | Instalar | Confirma con "Agregar" | Hoja "Agregar a Inicio": ✕, título, botón azul **Agregar** (resaltado); fila con el ícono, nombre "Step up" y `https://stepup-finance.com/`; interruptor "Abrir como app web" activado; texto de ayuda; teclado de iOS (QWERTY con ñ, 123, espacio, ✓ azul). `ios-5` |
| 6 | Instalar | Encuentra el ícono en tu inicio | Pantalla de inicio de iOS con fondo de color, íconos genéricos y el **ícono real de Step up** (resaltado), buscador y dock. `ios-6` |
| 7 | Entrar | Entra o crea tu cuenta | Login "Hola de nuevo" dentro de la app (sin barra de Safari), botón **Entrar** resaltado. |
| 8 | Conócela | Mira cuánto te queda | Inicio con datos de ejemplo. |
| 9 | Conócela | Anota un movimiento en segundos | Hoja "Nuevo gasto" con monto $ 86.500, tipo, categorías y teclado. |
| 10 | Conócela | Entiende a dónde se va tu plata | Análisis: balance, gastos por categoría y barras. |

Los textos de iOS también cambian de idioma (Share, Add to Home Screen, View More, Add, Open as Web App…).

### Datos de ejemplo (pasos 8–10)

**No usar datos del usuario real.** Persona ficticia **"Vicent"**, octubre 2026:
- Te queda **$ 2.348.600**; Quincena del 15, quedan $ 1.126.000.
- Ya recibiste $ 6.100.000 · Falta recibir $ 850.000 · Ya pagaste $ 3.212.400 · Falta pagar $ 538.900.
- Falta este mes: Netflix $ 29.900 (19 oct · Suscripciones), Gimnasio $ 120.000 (21 oct · Salud), Seguro de la moto $ 389.000 (28 oct · Transporte).
- Gasto de ejemplo: $ 86.500 · "Cena con amigos" · Alimentación · COP · Hoy · Débito.
- Análisis: balance +$ 2.887.600; categorías Arriendo $ 1.600.000, Mercado $ 1.020.000, Transporte $ 330.000, Salidas $ 262.400.
- En inglés los montos usan coma para miles ($ 2,348,600).
- Los textos de las pantallas ("Quincena del 15", "Pay period of the 15th", etc.) están en el prototipo.

## 4. Colores y tipografía

| Uso | Valor |
|---|---|
| Fondo / superficie / elevada | `#0B0D12` / `#151922` / `#1D222C` |
| Texto / secundario / apagado | `#F4F6FA` / `#C4CAD8` / `#A3ABBA` |
| Acento (acciones) | `#6B8AFF` (hover `#9DB0FF`) |
| Aviso y resaltado del tutorial | `#FFB340` |
| Positivo / negativo | `#3DD16B` / `#FF7A70` |

Mayúscula al iniciar cada frase; los meses siempre con mayúscula.

## 5. Assets (carpeta `landing-assets/`)

- `logo-stepup-10d.svg` — logo 10d "Área de crecimiento" (SVG exacto). Úsalo como **imagen independiente** (`<img src="…svg">` o data URI), no como SVG en línea repetido: así los `id` del degradado y del recorte no chocan y el logo no se ve mal. Mismo archivo para header, hoja de compartir, diálogo de Agregar a Inicio, ícono de la pantalla de inicio e Inicio de la app.
- `icono-google-play.svg` — triángulo de Google Play con sus 4 colores (`#32A0FF`, `#00F076`, `#FFD500`, `#FF3A44`). Reemplazar por el material oficial de marca si se publica.
- `icono-apple.svg` — glifo de Apple en blanco. Idem, usar el badge oficial al publicar.
- Capturas de referencia (solo para copiar la **apariencia** de iOS, no para publicarlas porque tienen datos personales): `referencia-getfin.png`, `ios-1-safari-login.png`, `ios-2-menu-pagina.png`, `ios-3-compartir.png`, `ios-4-ver-mas-agregar-a-inicio.png`, `ios-5-agregar-a-inicio.png`, `ios-6-pantalla-de-inicio.png`.
- **No incluir** en la página final ninguna de esas capturas: el tutorial se dibuja con HTML/CSS.

## 6. Cosas a tener en cuenta

- Solo **escritorio** (≥ 1100 px). Por debajo, las dos columnas se apilan (texto arriba, teléfono abajo) y el teléfono se mantiene de 340 px; no se diseña una versión móvil aparte en esta tarea.
- Accesibilidad: `aria-label` en flechas, puntos y pausa (traducidos); contraste ≥ 4,5:1; foco visible; el autoplay se detiene con `prefers-reduced-motion`.
- SEO: `<title>` "Step up · Tu plata, quincena a quincena" / EN, `meta description`, `og:image` con el logo, `lang` según el idioma, y recordar la elección ES/EN en `localStorage` (inicial por `navigator.language`).
- Los botones de tienda se activan cuando existan las fichas: entonces pasan a ser enlaces a las URL reales.
- Rendimiento: el tutorial es solo CSS/HTML; sin imágenes pesadas, un único archivo de fuente y precargar el SVG del logo.

## 7. Checklist

- [ ] Selector ES/EN que traduce todo, incluido el teléfono
- [ ] Logo 10d arriba del título y como imagen independiente en todos los lugares
- [ ] Frase "Tu plata," + máquina de escribir con el cursor en la misma línea
- [ ] Insignias "Próximamente" de App Store y Google Play (icono real), sin enlace
- [ ] Sin aviso de "Úsala hoy en tu iPhone"; enlace a https://stepup-finance.com/
- [ ] 10 pasos con autoplay de 5 s, flechas, puntos clicables y pausa
- [ ] Pasos 1–6 fieles a iOS (Safari, menú, compartir, agregar a inicio, teclado, pantalla de inicio)
- [ ] Datos de ejemplo de "Vicent"; ningún dato ni contacto real
- [ ] Revisión en Chrome y Safari de escritorio; sin errores en consola
