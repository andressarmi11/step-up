/** As in i18n/language; kept here because the e2e typecheck reads this file without the `@/` alias. */
type Language = 'es' | 'en';

/**
 * The legal documents, in both languages.
 *
 * They are written on facts VERIFIED in the code, not on a template.
 * What they state was checked before being written (2026-10-26, plan in
 * /mnt/project-files/legal/plan.md):
 *   - there is no analytics or tracking of any kind (no Google Analytics,
 *     no Sentry, no pixels) and no ads;
 *   - the app never writes document.cookie;
 *   - the font is served from the app itself;
 *   - the third parties that receive requests are exactly: Cloudflare
 *     (hosting of stepup-finance.com and the Turnstile captcha), Supabase
 *     (account, sync, inbox, reminders), ExchangeRate-API (open.er-api.com,
 *     fallback for today's rates), the browser's push service for Web Push
 *     and Google Firebase Cloud Messaging for the Android app — the CSP in
 *     public/_headers allows nothing else;
 *   - the inbox (iOS Shortcuts) keeps the raw text it receives and
 *     cleanup_expired() deletes it after 15 days (0009);
 *   - the Step up AI chat runs on the device and its history stays there;
 *   - the app asks for no location (removed in 1.6.0);
 *   - the account is for people 18 or older, and the acceptance is stored
 *     in public.consents (0042);
 *   - the account can be deleted in the app (Ajustes → Perfil → Eliminar
 *     cuenta, 0021 + 0040) or by email (the 'eliminar-cuenta' page).
 *
 * If any of those things changes, THIS FILE LIES. Anyone adding analytics,
 * a third party, a permission or a cookie has to come back here, and bump
 * UPDATED (meta.ts) when the change matters: everyone accepts again (ConsentGate).
 *
 * Honest note: they were written carefully, but they are not legal advice
 * and no lawyer reviewed them yet.
 */

export { UPDATED, CONSENT_VERSION, SLUGS, type LegalSlug } from './meta';
import type { LegalSlug } from './meta';

/** Who answers for the app and the data (Decreto 1377 de 2013, art. 13). */
const OWNER = 'Andrés Palacios';
const EMAIL = 'andresarmi11@gmail.com';
const DELETE_URL = 'https://stepup-finance.com/legal/eliminar-cuenta';

export interface Block {
  /** Section heading. */
  h?: string;
  /** Parrafos. */
  p?: string[];
  /** Bullet list. */
  ul?: string[];
}

export interface LegalDocument {
  title: string;
  entrada: string;
  bloques: Block[];
}

const ES: Record<LegalSlug, LegalDocument> = {
  aviso: {
    title: 'Aviso legal',
    entrada: 'Quién es responsable de Step up y cómo contactarlo.',
    bloques: [
      {
        h: 'Titular',
        p: [
          `Step up es una aplicación de finanzas personales desarrollada y operada de forma independiente por ${OWNER}, persona natural, con domicilio en Medellín, Colombia. No es un producto de una entidad financiera ni está vigilada por la Superintendencia Financiera de Colombia.`,
          `Contacto: ${EMAIL}. La atención es solo por correo electrónico.`,
        ],
      },
      {
        h: 'Qué es y qué no es Step up',
        p: [
          'Step up es una herramienta para que registres y organices tu propio dinero. Te ayuda a anotar gastos e ingresos, agruparlos por quincena o por mes, seguir los ciclos de tus tarjetas de crédito, ponerte presupuestos, ahorrar y dividir gastos con otras personas.',
        ],
        ul: [
          'No mueve dinero, no hace pagos y no se conecta con tus bancos.',
          'No presta dinero ni intermedia créditos.',
          'No es asesoría financiera, contable ni tributaria. Los números que ves salen de lo que tú registras.',
          'No sustituye tus extractos bancarios. Ante una diferencia, manda el extracto de tu banco.',
        ],
      },
      {
        h: 'Precio',
        p: [
          'Hoy Step up es gratuita. Si algún día hay funciones de pago, sus condiciones y su precio se informarán antes de cobrar nada, y lo gratuito que ya usas no dejará de estarlo sin aviso.',
        ],
      },
      {
        h: 'Alojamiento',
        p: [
          'La aplicación se sirve desde Cloudflare, Inc. (stepup-finance.com). La cuenta y la sincronización usan Supabase, Inc. Las apps para Android y iOS llevan la misma aplicación dentro.',
        ],
      },
      {
        h: 'Disponibilidad',
        p: [
          'Step up se ofrece tal cual está, sin compromiso de disponibilidad continua. Puede dejar de actualizarse o de estar disponible. Por eso puedes exportar todos tus datos cuando quieras, desde Ajustes, en JSON, CSV o Excel: no quedas encerrado. Si el servicio va a cerrar, se avisará con tiempo para que los exportes.',
        ],
      },
    ],
  },

  privacidad: {
    title: 'Política de privacidad',
    entrada: 'Qué datos se guardan, dónde, quién puede verlos y cómo ejercer tus derechos.',
    bloques: [
      {
        h: 'Lo corto',
        p: [
          'Step up no tiene analítica de terceros, ni rastreadores, ni anuncios, ni cookies propias. No se vende ni se comparte tu información con nadie para sus propios fines: el modelo de negocio de esta app no son tus datos. Lo único que otras personas pueden ver es lo que tú pones en una cuenta compartida.',
          'Tus movimientos se guardan en tu dispositivo y en tu cuenta, en Supabase, para que puedas verlos desde otro teléfono. Viajan siempre cifrados (HTTPS). Puedes eliminar la cuenta y todos sus datos cuando quieras.',
        ],
      },
      {
        h: 'Responsable del tratamiento',
        p: [
          `${OWNER}, persona natural, con domicilio en Medellín, Colombia. Canal de atención, solo por correo electrónico, para cualquier asunto de datos personales: ${EMAIL}. Esta política cumple la Ley 1581 de 2012 y el Decreto 1377 de 2013 (compilado en el Decreto 1074 de 2015).`,
        ],
      },
      {
        h: 'Qué datos se tratan',
        ul: [
          'Tu cuenta: tu correo electrónico y una contraseña, que se guarda con hash y nunca en texto plano.',
          'Una copia de tus datos en tu dispositivo (el almacenamiento del navegador o de la app), para que funcione sin conexión.',
          'Tus datos financieros: movimientos, conceptos, montos, fechas, categorías, presupuestos, ahorros y bolsillos, viajes (nombre, fechas, presupuesto y el bolsillo que los paga), préstamos con otras personas (el nombre que escribes, montos, fechas y una nota; no guardamos su teléfono ni otros datos de contacto), las monedas que agregas, reglas recurrentes y recordatorios.',
          'Tus métodos de pago tal como tú los escribes: un nombre, la red (Visa, Mastercard…), el color que eliges, el día de corte, el día de pago y el cupo. Nunca se pide ni se guarda el número de una tarjeta, su CVV ni su fecha de vencimiento.',
          'Tu nombre de perfil y, si los agregas, tus datos para recibir pagos (banco, tipo y número de cuenta o llave, IBAN/SWIFT).',
          'Si usas los Atajos de iOS o importas el extracto de tu banco (CSV o Excel): el texto que el atajo envía (por ejemplo, el SMS de tu banco) o las filas del extracto, y la llave de cada atajo. El texto se guarda hasta que lo confirmas o descartas, y se borra solo a los 15 días como máximo.',
          'Si activas Avisos del banco en la app de Android (antes te lo explicamos y lo aceptas, y guardamos la fecha de esa aceptación): la app revisa en tu teléfono solo las notificaciones de tus SMS y de las apps de bancos, y solo envía el texto de las que traen la palabra de tu banco (por ejemplo, el SMS de una compra). Los códigos de un solo uso y las claves dinámicas se descartan en el teléfono. Las demás notificaciones no salen del teléfono ni se guardan. Ese texto sigue las mismas reglas que el de los atajos. Al apagarlo o cerrar sesión se borra su llave.',
          'Si activas las notificaciones: la suscripción push de tu navegador o el identificador de notificaciones de tu teléfono Android.',
          'Si dictas un movimiento desde la app del iPhone o un navegador sin reconocimiento de voz: el audio del dictado, solo mientras se convierte en texto; no se guarda.',
          'Si usas Step up AI con "Respuestas con IA" o el dictado: cuántas respuestas con IA y cuántos dictados usaste cada día, para el cupo diario gratis. Ese conteo se borra solo a los 40 días.',
          'Tu aceptación de estos textos: la fecha, la versión aceptada, que confirmaste tener 18 años o más, la plataforma y la versión de la app. Se guarda como prueba de tu autorización.',
          'Registros técnicos que guardan los proveedores (por ejemplo, dirección IP y hora de una petición) por un tiempo limitado, para seguridad. Si la app falla, envía un aviso del error (el mensaje técnico, la versión, la plataforma y la pantalla, sin montos, conceptos, correo ni identificadores) que queda en esos mismos registros.',
        ],
        p: [
          'La app no pide tu ubicación, ni tus contactos, ni acceso a tus SMS: lo que llega de un SMS es lo que tu atajo de iOS envía o, en Android, los avisos del banco que tú activas. Sin "Respuestas con IA", Step up AI responde con reglas dentro de tu dispositivo y nada sale de él; con ellas, un resumen va a Cloudflare Workers AI y, para preguntas complejas, a Anthropic (ver Encargados). El historial del chat se guarda solo en tu dispositivo.',
        ],
      },
      {
        h: 'Para qué',
        p: [
          'Para prestarte el servicio y nada más: mostrarte tus cuentas, sincronizarlas entre tus dispositivos, leer los movimientos que tú envías, dividir gastos en las cuentas compartidas que elijas, avisarte de un pago o de un movimiento nuevo si tú lo pediste y, con las notificaciones activas, mandarte dos avisos diarios: a las 10 a. m. si tienes movimientos por confirmar en el Buzón y a las 8 p. m. si ese día no anotaste nada; y avisarte cuando alguien congela o descongela una cuenta compartida tuya. Los dos avisos diarios vienen encendidos y los apagas en Ajustes › Notificaciones. No se usan para perfilarte, no alimentan publicidad y no se cruzan con otras fuentes.',
          'Además, para mejorar el servicio, el responsable mira estadísticas agregadas y anónimas que se cuentan de los datos que ya existen (por ejemplo, cuántas personas usaron la app en la semana o cuántas quincenas cerraron en positivo). No identifican a nadie, no salen del servidor y no se recoge ningún dato nuevo para ellas.',
        ],
      },
      {
        h: 'Cuentas compartidas',
        p: [
          'Solo si creas una cuenta compartida o te unes a una: las demás personas de esa cuenta ven tu correo o el nombre que muestras, los gastos y pagos de esa cuenta (quién pagó, cuánto y cómo se dividió) y, si los agregas, tus datos para recibir pagos (banco, tipo de cuenta y número o llave). Nunca ven tus otros movimientos, tus métodos de pago ni tus saldos. Se entra solo con el enlace de invitación que comparte un miembro. Cualquier miembro puede cambiar el enlace (el anterior deja de servir) y sacar a quien esté a paz y salvo. Puedes salir de una cuenta cuando estés a paz y salvo; quien sale o es sacado solo vuelve si lo invitan. Lo que registraste en ella sigue en su historial para los demás.',
        ],
      },
      {
        h: 'Quién los procesa (encargados)',
        ul: [
          'Supabase, Inc. — base de datos, autenticación, Buzón de atajos y avisos, y recordatorios. Servidores en Estados Unidos (región us-west-2). Si tu atajo de iOS envía el SMS dentro de la dirección web (algunos atajos lo hacen así), esa dirección queda en los registros técnicos de Supabase por un tiempo limitado.',
          'Cloudflare, Inc. — aloja la aplicación en stepup-finance.com y hace la verificación anti-bots (Turnstile) al crear la cuenta, iniciar sesión, recuperar o cambiar la contraseña y eliminar la cuenta. Recibe tu dirección IP y datos técnicos del navegador.',
          'Cloudflare, Inc. (Workers AI) — solo si activas "Respuestas con IA" en Step up AI: recibe un resumen de tus finanzas (totales, categorías, conceptos, presupuestos y metas) y tus preguntas para generar la respuesta. No recibe tu nombre, correo ni cuentas, no guarda el contenido después de responder y no lo usa para entrenar modelos. Es una transferencia internacional que autorizas con "Acepto" (Ley 1581 de 2012) y puedes revocar en Ajustes › Tus datos. Step up AI orienta y no es asesoría de inversión.',
          'Anthropic, PBC (Claude) — solo con "Respuestas con IA" activas y solo para preguntas complejas (inversiones, deudas, pensión, impuestos o planes a largo plazo, bien desarrolladas), con un cupo diario: recibe el mismo resumen de tus finanzas y tus preguntas para generar la respuesta. Servidores en Estados Unidos. No entrena modelos con ellos y los conserva por un tiempo limitado por seguridad, según su propia política. Es una transferencia internacional que autorizas con el mismo "Acepto" y puedes revocar en Ajustes › Tus datos.',
          'Cloudflare, Inc. (Workers AI, Whisper) — solo si dictas un movimiento desde la app del iPhone o un navegador sin reconocimiento de voz: el clip de audio se envía cifrado, se convierte en texto y no se guarda ni se usa para entrenar modelos.',
          'Google LLC (Firebase Cloud Messaging) — solo en la app de Android con las notificaciones activas: entrega los avisos (un movimiento nuevo, los recordatorios, los dos avisos diarios y los de cuentas compartidas). Recibe el identificador de tu teléfono para notificaciones y el texto del aviso (el monto y el comercio que la app entendió, o quién congeló qué cuenta compartida).',
          'El servicio de notificaciones de tu navegador (Apple, Google o Mozilla, según cuál uses) — solo en la web con las notificaciones activas. El contenido viaja cifrado de extremo a extremo: ese servicio no puede leerlo.',
          'El servicio de voz de tu navegador o teléfono (Google o Apple) — si tocas dictar y tu navegador o teléfono reconoce la voz: convierte tu voz en texto para anotar un movimiento. Step up no guarda el audio.',
          'ExchangeRate-API (open.er-api.com) — las tasas de cambio del día, si usas otra moneda. Normalmente las trae el servidor una vez al día para todos; si no están, tu dispositivo las pide directamente y ese servicio recibe tu dirección IP. No se le envía ningún dato tuyo.',
        ],
        p: [
          'No hay más terceros. Cada uno trata los datos solo para prestar su servicio y bajo sus propias condiciones de protección de datos.',
        ],
      },
      {
        h: 'Transferencia internacional',
        p: [
          'Tus datos se almacenan en servidores en Estados Unidos. Al registrarte autorizas esa transferencia y su tratamiento por los encargados anteriores, en los términos de la Ley 1581 de 2012. Puedes revocar la autorización en cualquier momento eliminando tu cuenta.',
        ],
      },
      {
        h: 'Cuánto tiempo',
        p: [
          `Mientras tengas la cuenta. Al eliminarla se borran tu cuenta y todos sus datos de la base de datos, y lo guardado en ese dispositivo. Los textos del Buzón de atajos y avisos y los recordatorios vencidos se borran solos a los 15 días, y los conteos de uso de la IA y del dictado a los 40 días. Como prueba de tu autorización, al eliminar la cuenta se guarda por 2 años un registro de tus aceptaciones sin tu correo (solo una huella cifrada de él). Cómo eliminar la cuenta, con o sin la app: ${DELETE_URL}`,
        ],
      },
      {
        h: 'Tus derechos',
        ul: [
          'Conocer, actualizar y rectificar tus datos.',
          'Pedir prueba de la autorización que diste.',
          'Saber qué uso se les ha dado.',
          'Revocar la autorización y pedir que se supriman.',
          'Acceder gratis a ellos.',
          'Presentar quejas ante la Superintendencia de Industria y Comercio, después de haber hecho tu solicitud aquí.',
        ],
        p: [
          'Buena parte la ejerces tú solo: editas y borras tus movimientos dentro de la app, exportas todo desde Ajustes y eliminas la cuenta desde Ajustes → Perfil.',
        ],
      },
      {
        h: 'Cómo hacer una consulta o un reclamo',
        p: [
          `Escribe a ${EMAIL} desde el correo de tu cuenta, diciendo qué necesitas. Las consultas se responden en máximo 10 días hábiles (prorrogables 5 más, con aviso). Los reclamos (corregir, actualizar, suprimir o revocar) se resuelven en máximo 15 días hábiles (prorrogables 8 más, con aviso). Si el reclamo está incompleto, se te pide lo que falta dentro de los 5 días siguientes.`,
        ],
      },
      {
        h: 'Seguridad',
        p: [
          'La comunicación va siempre por HTTPS. Cada cuenta solo puede leer y escribir sus propias filas: eso lo impone la base de datos con reglas a nivel de fila, no solamente la aplicación. Aun así, ningún sistema es infalible y nadie puede prometerte lo contrario.',
        ],
      },
      {
        h: 'Edad mínima',
        p: [
          'Step up es solo para personas de 18 años o más, y al crear la cuenta lo confirmas. No se recogen a sabiendas datos de menores de edad; si se sabe de una cuenta de un menor, se elimina.',
        ],
      },
      {
        h: 'Cambios y vigencia',
        p: [
          'Esta política rige desde la fecha indicada abajo. Si cambia algo importante, la app te lo mostrará y te pedirá aceptarla de nuevo antes de seguir. Tus datos se tratan mientras tengas la cuenta.',
        ],
      },
    ],
  },

  terminos: {
    title: 'Términos y condiciones',
    entrada: 'Las reglas de uso de la aplicación.',
    bloques: [
      {
        h: 'Aceptación',
        p: [
          'Al crear tu cuenta aceptas estos términos y la política de privacidad. Si no estás de acuerdo con alguno, lo correcto es no usar la aplicación.',
        ],
      },
      {
        h: 'Edad',
        p: [
          'Debes tener 18 años o más para crear una cuenta y usar Step up. Al registrarte confirmas que es así. Si no es cierto, la cuenta puede eliminarse.',
        ],
      },
      {
        h: 'Qué se te ofrece',
        p: [
          'Una herramienta gratuita para registrar y organizar tu dinero, en la web y en las apps para Android y iOS. Necesitas una cuenta: con ella tus datos se guardan y te siguen a otros dispositivos.',
        ],
      },
      {
        h: 'Tu cuenta',
        ul: [
          'Eres responsable de tu contraseña, de las llaves de tus atajos y de lo que ocurra en tu cuenta.',
          'Debes dar un correo válido: es el único camino para recuperar el acceso.',
          'Puedes dejar de usar la aplicación cuando quieras. Exporta antes tus datos si te importan.',
          'Puedes eliminar tu cuenta y todos sus datos cuando quieras, desde Ajustes → Perfil → Eliminar cuenta.',
        ],
      },
      {
        h: 'Cuentas compartidas',
        ul: [
          'Lo que registras en una cuenta compartida lo ven todos sus miembros. Registra solo lo que esas personas deben ver.',
          'Invita solo a personas que conoces, con el enlace de la app.',
          'Las deudas entre miembros son acuerdos entre ustedes: Step up solo las calcula y no cobra ni garantiza ningún pago.',
          'Para salir de una cuenta o eliminar la tuya debes estar a paz y salvo en ella. Lo que registraste sigue en su historial.',
        ],
      },
      {
        h: 'Atajos y notificaciones',
        p: [
          'Los atajos de iOS, los Avisos del banco de Android y las notificaciones son opcionales. Tú decides qué envía un atajo y puedes desactivarlo o borrar su llave cuando quieras. La app interpreta esos textos lo mejor que puede, pero puede equivocarse: revisa cada movimiento antes de confirmarlo.',
        ],
      },
      {
        h: 'Uso aceptable',
        p: [
          'No uses Step up para actividades ilícitas, ni intentes acceder a datos de otras personas, ni sobrecargues deliberadamente la infraestructura. Una cuenta que haga eso puede suspenderse o eliminarse, con aviso al correo de la cuenta cuando sea posible.',
        ],
      },
      {
        h: 'Los números son tuyos',
        p: [
          'La aplicación calcula sobre lo que tú registras. Si anotas mal un monto o una fecha, el resultado será consistente con ese error. Las proyecciones, los ciclos de tarjeta, los presupuestos y las sugerencias de Step up AI son ayudas de organización, no verdades contables ni asesoría financiera. Para decisiones que importen, contrasta con tu banco y, si hace falta, con un profesional.',
        ],
      },
      {
        h: 'Garantías y responsabilidad',
        p: [
          'El servicio se presta tal cual está y según disponibilidad, sin garantía de que esté libre de errores o interrupciones. Por eso puedes exportar tus datos cuando quieras. En la medida que permita la ley, no se responde por perjuicios indirectos derivados del uso o de la imposibilidad de uso.',
          'Nada de esto excluye ni limita los derechos que la ley colombiana te reconoce como consumidor y que no pueden renunciarse.',
        ],
      },
      {
        h: 'Funciones de pago',
        p: [
          'Si algún día hay funciones de pago, tendrán sus propias condiciones (precio, renovación, derecho de retracto y cómo cancelar), que verás y aceptarás antes de pagar. En las apps, los pagos se harán por la tienda (Google Play o App Store).',
        ],
      },
      {
        h: 'Cambios',
        p: [
          'Estos términos pueden cambiar. La fecha de abajo indica la última versión. Si un cambio es importante, la app te lo mostrará y te pedirá aceptarlo antes de seguir; si no lo aceptas, puedes exportar tus datos y eliminar tu cuenta.',
        ],
      },
      {
        h: 'Ley aplicable',
        p: [
          'Se rigen por la ley colombiana, y cualquier controversia se someterá a los jueces competentes de Colombia.',
        ],
      },
    ],
  },

  cookies: {
    title: 'Política de cookies',
    entrada: 'La app no escribe cookies. Pero sí hay almacenamiento local, y merece explicación.',
    bloques: [
      {
        h: 'Step up no usa cookies propias',
        p: [
          'Ni técnicas ni de análisis ni de publicidad. La aplicación no escribe cookies en ningún momento, y por eso no verás un banner pidiéndote que las aceptes.',
          'Cloudflare, que aloja la app y hace la verificación anti-bots al iniciar sesión, puede usar cookies técnicas estrictamente necesarias para su seguridad. No sirven para seguirte ni para publicidad, y se rigen por la política de Cloudflare.',
        ],
      },
      {
        h: 'Lo que sí se usa, que es distinto',
        p: [
          'La aplicación guarda cosas en tu propio navegador o en el almacenamiento de la app en tu teléfono. No son cookies: no viajan en cada petición, no sirven para seguirte entre sitios y nadie más puede leerlas.',
        ],
        ul: [
          'IndexedDB — tus movimientos, categorías, presupuestos y ajustes. Es el corazón de la app: gracias a esto funciona sin conexión.',
          'localStorage — tu sesión, el idioma que elegiste, las llaves de tus atajos y marcas como si ya viste el recorrido de bienvenida o cerraste el aviso de instalación.',
          'sessionStorage — una marca temporal que evita un bucle de recargas cuando una actualización falla. Se borra al cerrar la pestaña.',
          'Caché del service worker (solo en la web) — una copia de la aplicación para que abra sin red.',
          'Notificaciones programadas (solo en las apps) — los recordatorios que tu teléfono hará sonar, guardados en el propio teléfono.',
        ],
      },
      {
        h: 'Cómo borrarlo',
        p: [
          'En la web, borrando los datos del sitio desde tu navegador (en iOS: Ajustes, Safari, Avanzado, Datos de sitios web). En las apps, cerrando sesión con "Borrar también de este teléfono" o desinstalando la app. Eso borra la copia de ese dispositivo; lo que está en tu cuenta sigue ahí. Para borrar también la cuenta: Ajustes → Perfil → Eliminar cuenta.',
        ],
      },
    ],
  },

  propiedad: {
    title: 'Copyright y propiedad intelectual',
    entrada: 'De quién es el código, de quién es el nombre y de quién son tus datos.',
    bloques: [
      {
        h: 'Tus datos son tuyos',
        p: [
          'Lo primero, porque es lo que más importa: todo lo que registras en Step up te pertenece. No se reclama ningún derecho sobre tus movimientos ni sobre la información que introduces, y puedes llevártela completa cuando quieras desde Ajustes.',
        ],
      },
      {
        h: 'La aplicación',
        p: [
          `El código fuente, el diseño, la interfaz y los textos de Step up están protegidos por derechos de autor de ${OWNER}. El código no es público y se reservan todos los derechos.`,
        ],
      },
      {
        h: 'El nombre y el logo',
        p: [
          'El nombre «Step up» y su logotipo identifican la aplicación. Puedes citarlos para referirte a ella; no puedes usarlos de forma que sugiera respaldo, afiliación u origen si no lo hay.',
        ],
      },
      {
        h: 'Lo que es de otros',
        ul: [
          'Instrument Sans, la tipografía, bajo SIL Open Font License 1.1.',
          'Tabler Icons, los iconos, bajo licencia MIT.',
          'Las bibliotecas de código abierto listadas en el repositorio, cada una bajo su propia licencia.',
        ],
        p: [
          'Se agradece el trabajo de quienes las hicieron. Sus licencias se respetan y sus créditos se conservan.',
        ],
      },
      {
        h: 'Si algo tuyo aparece aquí',
        p: [
          `Si crees que algún contenido de la aplicación vulnera tus derechos, escribe a ${EMAIL} indicando cuál es y por qué. Se revisa y, si procede, se retira.`,
        ],
      },
    ],
  },

  'eliminar-cuenta': {
    title: 'Eliminar tu cuenta',
    entrada: 'Cómo borrar tu cuenta de Step up y todos sus datos, con la app o sin ella.',
    bloques: [
      {
        h: 'Desde la app',
        p: [
          'Abre Step up en la web, Android o iOS y ve a Ajustes → Perfil → Eliminar cuenta. Confirma, y en ese momento se borran tu cuenta y todos sus datos.',
        ],
      },
      {
        h: 'Sin la app',
        p: [
          `Escribe a ${EMAIL} desde el correo de tu cuenta, con el asunto «Eliminar mi cuenta de Step up». Se confirma que la cuenta es tuya y se elimina en máximo 15 días hábiles. Recibirás una respuesta cuando esté hecho.`,
        ],
      },
      {
        h: 'Qué se borra',
        ul: [
          'Tu cuenta: correo y contraseña.',
          'Tus movimientos, categorías, presupuestos, ahorros, bolsillos, viajes, préstamos, métodos de pago, reglas recurrentes, recordatorios, atajos y su Buzón con tus reglas ("si el comercio dice…"), suscripciones de notificaciones y el registro de tus aceptaciones.',
          'Tu lugar en cada cuenta compartida, incluido tu correo.',
        ],
      },
      {
        h: 'Qué queda',
        ul: [
          'Lo que registraste en una cuenta compartida sigue en el historial de esa cuenta para los demás miembros, sin tu correo pero con el nombre con el que aparecías.',
          'Si te deben o debes algo en una cuenta compartida, ese saldo queda en su historial a tu nombre, para que los demás lo vean y lo salden.',
          'Como prueba de que aceptaste los textos legales: la fecha, la versión, la plataforma y una huella cifrada de tu correo (no el correo). Se guarda 2 años y luego se borra sola.',
          'Registros técnicos de los proveedores (por ejemplo, dirección IP y hora), que ellos borran solos en poco tiempo.',
        ],
        p: [
          'Puedes eliminar tu cuenta aunque tengas saldos pendientes en una cuenta compartida. Antes de eliminar, puedes exportar todo desde Ajustes.',
        ],
      },
    ],
  },
};

const EN: Record<LegalSlug, LegalDocument> = {
  aviso: {
    title: 'Legal notice',
    entrada: 'Who is behind Step up and how to reach them.',
    bloques: [
      {
        h: 'Owner',
        p: [
          `Step up is a personal finance app developed and run independently by ${OWNER}, an individual domiciled in Medellín, Colombia. It is not a product of a financial institution and is not supervised by Colombia's Financial Superintendence.`,
          `Contact: ${EMAIL}. Support is by email only.`,
        ],
      },
      {
        h: 'What Step up is and is not',
        p: [
          'Step up is a tool for you to record and organise your own money. It helps you note expenses and income, group them by pay period or by month, follow your credit card cycles, set budgets, save and split expenses with other people.',
        ],
        ul: [
          'It does not move money, make payments or connect to your banks.',
          'It does not lend money or broker credit.',
          'It is not financial, accounting or tax advice. The numbers you see come from what you record.',
          'It does not replace your bank statements. If there is a difference, your bank statement wins.',
        ],
      },
      {
        h: 'Price',
        p: [
          'Step up is free today. If paid features ever come, their terms and price will be shown before anything is charged, and what you already use for free will not stop being free without notice.',
        ],
      },
      {
        h: 'Hosting',
        p: [
          'The app is served from Cloudflare, Inc. (stepup-finance.com). The account and sync use Supabase, Inc. The Android and iOS apps carry the same app inside.',
        ],
      },
      {
        h: 'Availability',
        p: [
          'Step up is offered as is, with no promise of continuous availability. It may stop being updated or become unavailable. That is why you can export everything whenever you want, from Settings, as JSON, CSV or Excel: you are not locked in. If the service is going to close, you will be told in time to export your data.',
        ],
      },
    ],
  },

  privacidad: {
    title: 'Privacy policy',
    entrada: 'What data is kept, where, who can see it and how to exercise your rights.',
    bloques: [
      {
        h: 'The short version',
        p: [
          'Step up has no third-party analytics, no trackers, no ads and no cookies of its own. Your information is not sold or shared with anyone for their own purposes: this app\'s business model is not your data. The only thing other people can see is what you put in a shared account.',
          'Your transactions are kept on your device and in your account, at Supabase, so you can see them from another phone. They always travel encrypted (HTTPS). You can delete the account and all its data whenever you want.',
        ],
      },
      {
        h: 'Data controller',
        p: [
          `${OWNER}, an individual domiciled in Medellín, Colombia. Contact channel, by email only, for any personal data matter: ${EMAIL}. This policy follows Colombia's Law 1581 of 2012 and Decree 1377 of 2013 (compiled in Decree 1074 of 2015).`,
        ],
      },
      {
        h: 'What data is processed',
        ul: [
          'Your account: your email address and a password, stored hashed and never in plain text.',
          'A copy of your data on your device (the browser\'s or the app\'s storage), so it works offline.',
          'Your financial data: transactions, descriptions, amounts, dates, categories, budgets, savings and pockets, trips (name, dates, budget and the pocket that pays for them), loans with other people (the name you type, amounts, dates and a note; we don’t keep their phone number or other contact details), the currencies you add, recurring rules and reminders.',
          'Your payment methods as you write them: a name, the network (Visa, Mastercard…), the colour you choose, the statement day, the payment day and the limit. A card number, CVV or expiry date is never asked for or stored.',
          'Your profile name and, if you add them, your details for receiving payments (bank, account type and number or key, IBAN/SWIFT).',
          'If you use iOS Shortcuts or import your bank statement (CSV or Excel): the text the shortcut sends (for example, your bank\'s SMS) or the statement\'s rows, and each shortcut\'s key. The text is kept until you confirm or dismiss it, and is deleted after 15 days at most.',
          'If you turn on Bank notices in the Android app (we explain it first, you accept, and we keep the date of that acceptance): the app checks on your phone only the notifications from your SMS and bank apps, and only sends the text of those that carry your bank\'s word (for example, a purchase SMS). One-time codes and dynamic keys are dropped on the phone. Other notifications never leave the phone and are not stored. That text follows the same rules as the shortcuts\' text. Turning it off or signing out deletes its key.',
          'If you turn on notifications: your browser\'s push subscription or your Android phone\'s notification identifier.',
          'If you dictate a transaction from the iPhone app or a browser without speech recognition: the dictation audio, only while it is turned into text; it is not kept.',
          'If you use Step up AI with "AI answers" or dictation: how many AI answers and dictations you used each day, for the free daily quota. That count is deleted on its own after 40 days.',
          'Your acceptance of these texts: the date, the version accepted, that you confirmed being 18 or older, the platform and the app version. It is kept as proof of your authorisation.',
          'Technical logs kept by the providers (for example, IP address and time of a request) for a limited time, for security. If the app fails, it sends an error notice (the technical message, the version, the platform and the screen, with no amounts, descriptions, email or identifiers) that stays in those same logs.',
        ],
        p: [
          'The app does not ask for your location, your contacts or access to your SMS: what arrives from an SMS is what your iOS shortcut sends or, on Android, the bank notices you turn on. Without "AI answers", Step up AI answers with rules on your device and nothing leaves it; with them, a summary goes to Cloudflare Workers AI and, for complex questions, to Anthropic (see processors). The chat history is kept only on your device.',
        ],
      },
      {
        h: 'What for',
        p: [
          'To provide the service and nothing else: show you your accounts, sync them across your devices, read the transactions you send, split expenses in the shared accounts you choose, remind you of a payment or a new transaction if you asked for it and, with notifications on, send you two daily notices: at 10 a.m. if you have transactions to confirm in the Inbox and at 8 p.m. if you added nothing that day; and tell you when someone freezes or unfreezes a shared account of yours. The two daily notices come on by default and you turn them off in Settings › Notifications. They are not used to profile you, do not feed advertising and are not combined with other sources.',
          'Also, to improve the service, the controller looks at aggregated, anonymous statistics counted from data that already exists (for example, how many people used the app this week or how many pay periods closed in the black). They identify no one, never leave the server and no new data is collected for them.',
        ],
      },
      {
        h: 'Shared accounts',
        p: [
          'Only if you create or join a shared account: the other people in it see your email or the name you show, that account\'s expenses and payments (who paid, how much and how it was split) and, if you add them, your details for receiving payments (bank, account type and number or key). They never see your other transactions, your payment methods or your balances. You can only join with the invite link a member shares. Any member can change the link (the old one stops working) and remove someone who is settled up. You can leave an account once you are settled up; whoever leaves or is removed only comes back if invited. What you recorded in it stays in its history for the others.',
        ],
      },
      {
        h: 'Who processes it (processors)',
        ul: [
          'Supabase, Inc. — database, authentication, shortcut inbox and reminders. Servers in the United States (us-west-2 region). If your iOS shortcut sends the SMS inside the web address (some shortcuts do), that address stays in Supabase\'s technical logs for a limited time.',
          'Cloudflare, Inc. — hosts the app at stepup-finance.com and runs the anti-bot check (Turnstile) when creating the account, signing in, recovering or changing the password and deleting the account. It receives your IP address and technical browser data.',
          'Cloudflare, Inc. (Workers AI) — only if you turn on "AI answers" in Step up AI: it receives a summary of your finances (totals, categories, concepts, budgets and goals) and your questions to generate the answer. It does not receive your name, email or accounts, does not keep the content after answering and does not use it to train models. It is an international transfer you authorise with "I agree" (Ley 1581 de 2012) and can revoke in Settings › Your data. Step up AI gives guidance and is not investment advice.',
          'Anthropic, PBC (Claude) — only with "AI answers" on and only for complex questions (investments, debt, pension, taxes or long-term plans, worked out in detail), with a daily cap: it receives the same summary of your finances and your questions to generate the answer. Servers in the United States. It does not train models on them and keeps them for a limited time for security, under its own policy. It is an international transfer you authorise with the same "I agree" and can revoke in Settings › Your data.',
          'Cloudflare, Inc. (Workers AI, Whisper) — only if you dictate a transaction from the iPhone app or a browser without speech recognition: the audio clip is sent encrypted, turned into text and neither kept nor used to train models.',
          'Google LLC (Firebase Cloud Messaging) — only in the Android app with notifications on: it delivers the notices (a new transaction, reminders, the two daily notices and the shared-account ones). It receives your phone\'s notification identifier and the notice text (the amount and merchant the app understood, or who froze which shared account).',
          'Your browser\'s push service (Apple, Google or Mozilla, depending on which you use) — only on the web with notifications on. The content travels end-to-end encrypted: that service cannot read it.',
          'Your browser\'s or phone\'s speech service (Google or Apple) — if you tap dictate and your browser or phone recognises speech: it turns your voice into text to log a transaction. Step up does not keep the audio.',
          'ExchangeRate-API (open.er-api.com) — today\'s exchange rates, if you use another currency. Usually the server fetches them once a day for everyone; if they are missing, your device asks for them directly and that service receives your IP address. None of your data is sent to it.',
        ],
        p: [
          'There are no other third parties. Each one processes the data only to provide its service and under its own data protection terms.',
        ],
      },
      {
        h: 'International transfer',
        p: [
          'Your data is stored on servers in the United States. By signing up you authorise that transfer and its processing by the processors above, under Law 1581 of 2012. You can withdraw the authorisation at any time by deleting your account.',
        ],
      },
      {
        h: 'How long',
        p: [
          `For as long as you have the account. When you delete it, your account and all its data are removed from the database, along with what is stored on that device. Shortcut inbox texts and past reminders are deleted on their own after 15 days, and AI and dictation usage counts after 40 days. As proof of your authorization, when you delete the account a record of your acceptances is kept for 2 years without your email (only an encrypted fingerprint of it). How to delete the account, with or without the app: ${DELETE_URL}`,
        ],
      },
      {
        h: 'Your rights',
        ul: [
          'Know, update and correct your data.',
          'Ask for proof of the authorisation you gave.',
          'Know how it has been used.',
          'Withdraw the authorisation and ask for it to be deleted.',
          'Access it free of charge.',
          'File complaints with Colombia\'s Superintendence of Industry and Commerce, after making your request here.',
        ],
        p: [
          'You can exercise much of this on your own: you edit and delete your transactions in the app, export everything from Settings and delete the account from Settings → Profile.',
        ],
      },
      {
        h: 'How to make a query or a claim',
        p: [
          `Write to ${EMAIL} from your account's email address, saying what you need. Queries are answered within 10 business days at most (extendable by 5, with notice). Claims (correct, update, delete or withdraw) are resolved within 15 business days at most (extendable by 8, with notice). If a claim is incomplete, you will be asked for what is missing within the following 5 days.`,
        ],
      },
      {
        h: 'Security',
        p: [
          'Communication always goes over HTTPS. Each account can only read and write its own rows: the database enforces that with row-level rules, not just the app. Even so, no system is infallible and nobody can promise you otherwise.',
        ],
      },
      {
        h: 'Minimum age',
        p: [
          'Step up is only for people aged 18 or older, and you confirm it when creating the account. Data from minors is not knowingly collected; if an account is known to belong to a minor, it is deleted.',
        ],
      },
      {
        h: 'Changes and effective date',
        p: [
          'This policy applies from the date shown below. If something important changes, the app will show it to you and ask you to accept it again before going on. Your data is processed for as long as you have the account.',
        ],
      },
    ],
  },

  terminos: {
    title: 'Terms and conditions',
    entrada: 'The rules for using the app.',
    bloques: [
      {
        h: 'Acceptance',
        p: [
          'By creating your account you accept these terms and the privacy policy. If you disagree with any of them, the right thing is not to use the app.',
        ],
      },
      {
        h: 'Age',
        p: [
          'You must be 18 or older to create an account and use Step up. You confirm it when signing up. If it is not true, the account may be deleted.',
        ],
      },
      {
        h: 'What you get',
        p: [
          'A free tool to record and organise your money, on the web and in the Android and iOS apps. You need an account: with it your data is saved and follows you to other devices.',
        ],
      },
      {
        h: 'Your account',
        ul: [
          'You are responsible for your password, your shortcut keys and whatever happens in your account.',
          'You must give a valid email address: it is the only way to recover access.',
          'You can stop using the app whenever you want. Export your data first if it matters to you.',
          'You can delete your account and all its data whenever you want, from Settings → Profile → Delete account.',
        ],
      },
      {
        h: 'Shared accounts',
        ul: [
          'What you record in a shared account is seen by all its members. Only record what those people should see.',
          'Only invite people you know, with the app\'s link.',
          'Debts between members are agreements between you: Step up only calculates them and does not collect or guarantee any payment.',
          'To leave an account or delete yours you must be settled up in it. What you recorded stays in its history.',
        ],
      },
      {
        h: 'Shortcuts and notifications',
        p: [
          'iOS shortcuts, Android Bank notices and notifications are optional. You decide what a shortcut sends and can turn it off or delete its key whenever you want. The app reads those texts as well as it can, but it can get them wrong: check each transaction before confirming it.',
        ],
      },
      {
        h: 'Acceptable use',
        p: [
          'Do not use Step up for unlawful activities, do not try to access other people\'s data and do not deliberately overload the infrastructure. An account that does so may be suspended or deleted, with notice to the account\'s email when possible.',
        ],
      },
      {
        h: 'The numbers are yours',
        p: [
          'The app calculates on what you record. If you note an amount or a date wrongly, the result will be consistent with that mistake. Projections, card cycles, budgets and Step up AI suggestions are organisation aids, not accounting truths or financial advice. For decisions that matter, check with your bank and, if needed, a professional.',
        ],
      },
      {
        h: 'Warranties and liability',
        p: [
          'The service is provided as is and as available, with no guarantee that it is free of errors or interruptions. That is why you can export your data whenever you want. To the extent the law allows, there is no liability for indirect damages arising from use or inability to use.',
          'None of this excludes or limits the rights Colombian law grants you as a consumer that cannot be waived.',
        ],
      },
      {
        h: 'Paid features',
        p: [
          'If paid features ever come, they will have their own terms (price, renewal, right of withdrawal and how to cancel), which you will see and accept before paying. In the apps, payments will go through the store (Google Play or the App Store).',
        ],
      },
      {
        h: 'Changes',
        p: [
          'These terms may change. The date below shows the latest version. If a change is important, the app will show it to you and ask you to accept it before going on; if you do not accept it, you can export your data and delete your account.',
        ],
      },
      {
        h: 'Governing law',
        p: [
          'They are governed by Colombian law, and any dispute will go before the competent courts of Colombia.',
        ],
      },
    ],
  },

  cookies: {
    title: 'Cookie policy',
    entrada: 'The app writes no cookies. But it does use local storage, and that deserves an explanation.',
    bloques: [
      {
        h: 'Step up uses no cookies of its own',
        p: [
          'Not technical, not analytics, not advertising. The app never writes cookies, which is why you will not see a banner asking you to accept them.',
          'Cloudflare, which hosts the app and runs the anti-bot check at sign-in, may use technical cookies strictly needed for its security. They are not used to follow you or for advertising, and are governed by Cloudflare\'s policy.',
        ],
      },
      {
        h: 'What is used, which is different',
        p: [
          'The app keeps things in your own browser or in the app\'s storage on your phone. They are not cookies: they do not travel with every request, cannot be used to follow you across sites and nobody else can read them.',
        ],
        ul: [
          'IndexedDB — your transactions, categories, budgets and settings. It is the heart of the app: thanks to it, it works offline.',
          'localStorage — your session, the language you chose, your shortcut keys and marks such as whether you saw the welcome tour or closed the install prompt.',
          'sessionStorage — a temporary mark that avoids a reload loop when an update fails. It is cleared when the tab closes.',
          'Service worker cache (web only) — a copy of the app so it opens without network.',
          'Scheduled notifications (apps only) — the reminders your phone will ring, kept on the phone itself.',
        ],
      },
      {
        h: 'How to clear it',
        p: [
          'On the web, by clearing the site\'s data from your browser (on iOS: Settings, Safari, Advanced, Website Data). In the apps, by signing out with "Also delete from this phone" or uninstalling the app. That clears this device\'s copy; what is in your account stays there. To delete the account too: Settings → Profile → Delete account.',
        ],
      },
    ],
  },

  propiedad: {
    title: 'Copyright and intellectual property',
    entrada: 'Who owns the code, who owns the name and who owns your data.',
    bloques: [
      {
        h: 'Your data is yours',
        p: [
          'First, because it matters most: everything you record in Step up belongs to you. No rights are claimed over your transactions or the information you enter, and you can take all of it with you whenever you want from Settings.',
        ],
      },
      {
        h: 'The app',
        p: [
          `Step up's source code, design, interface and texts are protected by ${OWNER}'s copyright. The code is not public and all rights are reserved.`,
        ],
      },
      {
        h: 'The name and the logo',
        p: [
          'The name «Step up» and its logo identify the app. You may cite them to refer to it; you may not use them in a way that suggests endorsement, affiliation or origin where there is none.',
        ],
      },
      {
        h: 'What belongs to others',
        ul: [
          'Instrument Sans, the typeface, under the SIL Open Font License 1.1.',
          'Tabler Icons, the icons, under the MIT licence.',
          'The open source libraries listed in the repository, each under its own licence.',
        ],
        p: [
          'Thanks are due to the people who made them. Their licences are respected and their credits kept.',
        ],
      },
      {
        h: 'If something of yours is here',
        p: [
          `If you believe any content in the app infringes your rights, write to ${EMAIL} saying what it is and why. It will be reviewed and, if appropriate, removed.`,
        ],
      },
    ],
  },

  'eliminar-cuenta': {
    title: 'Delete your account',
    entrada: 'How to delete your Step up account and all its data, with or without the app.',
    bloques: [
      {
        h: 'From the app',
        p: [
          'Open Step up on the web, Android or iOS and go to Settings → Profile → Delete account. Confirm, and your account and all its data are deleted right then.',
        ],
      },
      {
        h: 'Without the app',
        p: [
          `Write to ${EMAIL} from your account's email address, with the subject «Delete my Step up account». Once it is confirmed the account is yours, it is deleted within 15 business days at most. You will get a reply when it is done.`,
        ],
      },
      {
        h: 'What is deleted',
        ul: [
          'Your account: email and password.',
          'Your transactions, categories, budgets, savings, pockets, trips, loans, payment methods, recurring rules, reminders, shortcuts and their inbox with your rules ("if the merchant says…"), notification subscriptions and the record of your acceptances.',
          'Your place in each shared account, including your email.',
        ],
      },
      {
        h: 'What remains',
        ul: [
          'What you recorded in a shared account stays in that account\'s history for the other members, without your email but with the name you appeared under.',
          'If you are owed or owe something in a shared account, that balance stays in its history under your name, so the others can see and settle it.',
          'As proof that you accepted the legal texts: the date, the version, the platform and an encrypted fingerprint of your email (not the email). It is kept for 2 years and then deleted on its own.',
          'The providers\' technical logs (for example, IP address and time), which they delete on their own shortly.',
        ],
        p: [
          'You can delete your account even with pending balances in a shared account. Before deleting, you can export everything from Settings.',
        ],
      },
    ],
  },
};

export function documentsFor(language: Language): Record<LegalSlug, LegalDocument> {
  return language === 'en' ? EN : ES;
}
