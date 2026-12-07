# Mensajes post-R2 (sección temporal, diciembre 2026)

Sección del panel `/admin/post-r2` para que John mande a mano, desde su WhatsApp, un mensaje personal a cada piloto
que corrió la R2 (Campillos, 22-11-2026) antes de la R3 (12-12-2026). Nada se envía solo.

- Una tarjeta por piloto: segmento (pagado / no pagado R3, limpio / sancionado, menor), mensaje ya generado y
  editable, línea personal, botón "Abrir en WhatsApp" (al tutor si es menor) y casilla Enviado con fecha.
- Marcar Enviado = se le ofreció el descuento de 10 €. En cuanto el piloto tiene inscripción en la R3, su precio baja
  de 99 a 89 € (en el circuito paga 10 € menos). Lo aplican la propia sección y Cobros al abrirse; el cambio de precio
  queda en el historial de la inscripción.
- Los textos son los de John (lib/post-r2/textos.js). Las sanciones salen de la hoja de temporada
  (lib/post-r2/sanciones.js) y John las corrige en el panel.

## Piezas

| Pieza | Qué es |
|---|---|
| `db/migrations/0021_mensajes_post_r2.sql` | tablas `mensaje_post_r2` y `mensaje_post_r2_ajuste` |
| `lib/post-r2/` | textos, sanciones de la hoja y API de la sección |
| `src/pages/admin/post-r2.astro`, `src/scripts/admin/post-r2.ts` | pantalla |
| `tests/post-r2.test.ts` | tests |
| `api/admin.js` | 4 rutas `post-r2*` y su import (marcadas TEMPORAL) |
| `src/layouts/Admin.astro` | entrada "Mensajes post-R2" del menú |
| `lib/panel/cobros.js`, `src/scripts/admin/cobros.ts` | aplica el descuento al abrir Cobros y enseña "Dto. R2" |
| `lib/panel/acciones.js`, `src/pages/admin/persona.astro` | línea del descuento en la ficha del piloto |

Todas las líneas fuera de `lib/post-r2` llevan el comentario `TEMPORAL post-R2`: `grep -rn "post-R2\|post-r2" api lib src`.

## Quitarla (después de la R3)

1. Comprobar en Cobros de la R3 que todo el que tenía "Dto. R2" pagó lo que tocaba. Si alguno sale con
   "Ya pagó la R3 entera: devolverle 10 €", resolverlo antes.
2. Borrar las piezas de la tabla (los archivos enteros y las líneas `TEMPORAL post-R2`) y este documento.
3. Nueva migración `0022_quitar_mensajes_post_r2.sql` con `DROP TABLE mensaje_post_r2; DROP TABLE mensaje_post_r2_ajuste;`.
   La 0021 se queda en `db/migrations` (db/migrar.mjs se queja si falta una migración ya aplicada).
4. Los precios rebajados se quedan en las inscripciones de la R3: no hay que hacer nada con ellos.
