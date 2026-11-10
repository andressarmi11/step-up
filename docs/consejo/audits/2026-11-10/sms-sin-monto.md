# Consejo 2026-11-10: SMS de Bancolombia sin monto en el Buzón

Caso: pago por QR ("pagaste $30,000.00 por codigo QR…") y transferencia
recibida ("recibiste una transferencia de PABLO VELASQUEZ MARIN por
$105,000.00…") llegan al Buzón como "Transferencia recibida · Falta el monto".

Hallazgo: con el texto completo el lector ya saca bien tipo, monto y
contraparte (tests nuevos con los textos exactos). "Transferencia recibida"
sin monto solo sale cuando el texto llega cortado en "recibiste una
transferencia" (o "pagaste" para el QR): el "$" nunca llegó a ingest.

- integrations (P1): la falla está entre iOS y el Atajo. El servidor no
  puede recuperar un monto que no recibe. Arreglo: el Atajo SMS une todas
  las piezas del mensaje (Combinar texto con espacios) antes de codificar.
- mobile (P1): la automatización entrega un Mensaje; "Obtener texto" puede
  dar varias piezas y la URL solo llevaba la primera. Requiere firmar en la
  Mac y reinstalar el Atajo desde Ajustes (Reemplazar).
- testing-qa (P2): tests con los textos reales de las capturas.
- security (P3): sin cambio de superficie; el texto sigue con tope de 2.000.
- risk-analyst: la regla de Root "siempre leer lo que va después de $"
  cierra el hueco de verbos desconocidos (antes se descartaban en
  silencio), a cambio de que las publicidades con "$" lleguen al Buzón.
  Decisión de Root (revierte el filtro del 2026-10-19). Hipótesis del corte
  sin confirmar: se verifica con el próximo SMS tras reinstalar el Atajo.
