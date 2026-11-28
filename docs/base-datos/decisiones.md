# Base de datos RUKC · Decisiones tomadas durante la construcción

Complementa `diseno-v1.0.md` (fuente de verdad) y `prompt-maestro-v1.0.md`. Cada entrada resuelve una contradicción entre el diseño y el código que había, o una duda que el diseño no cerraba. Si una decisión cambia el diseño, se anota aquí y en la siguiente versión del diseño.

| # | Fecha | Tema | Decisión | Fase |
|---|---|---|---|---|
| D1 | 30 oct 2026 | Origen de cada visita | Se empieza a capturar la atribución: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid`, página de llegada y referrer, guardados en el navegador (`rukc_origen`) y registrados en `atribucion`. `fbc` y `fbp` solo con consentimiento de cookies. Hasta ahora `rukc_origen` solo guardaba la palabra `landing`. | 2 |
| D2 | 30 oct 2026 | Calendario y galerías | Mixto. Fecha, circuito y estado de cada ronda salen de la base de datos al publicar. Fotos, vídeos, bandera roja (`carrera`) y resultados siguen en la Google Sheet, unidos por el número de ronda. Si fecha o circuito no coinciden entre la Sheet y la base de datos, la publicación falla con un mensaje claro. | 2 |
| D3 | 30 oct 2026 | Cierre de inscripción | Manual, como el diseño: cada categoría se abre y cierra desde el panel (`cupo_ronda.estado_inscripcion`). Se quita el cierre automático del martes anterior (`DIAS_CIERRE` en `src/config/reserva.js`). La landing puede seguir anunciando la fecha de cierre como texto. | 2 |
| D4 | 30 oct 2026 | Reservas existentes | Se importan las reservas de la T2 ya cobradas (Stripe y Bizum) con un script al terminar la fase 2, a partir del CSV de pagos exportado de Stripe y de una lista de los Bizum que facilite John. | 2 |
| D5 | 30 oct 2026 | Propiedad del esquema | `rukc_migraciones` no es propietario del esquema `public` (en Postgres 18 el administrador de Neon no puede cederlo, error 42501): tiene `CREATE, USAGE` sobre él y es propietario de todo lo que crea. | 0 |
| D7 | 30 oct 2026 | Plan de Vercel y tareas programadas | El proyecto está en Vercel **Hobby**, no Pro. Todas las tareas programadas se agrupan en **una sola tarea diaria** (Vercel Cron, UTC, con `CRON_SECRET`), que ejecuta en orden: Bizum sin confirmar en 72 h a `pago_abandonado`, feedback caducado, copia de seguridad, consumo de Neon y, el día 1 de cada mes, la lista de anonimización. Consecuencia: un Bizum abandonado o un feedback caducado puede tardar hasta un día más en cambiar de estado. Los enlaces de feedback dejan de aceptar respuestas a su hora exacta, porque se comprueba `expira_en` al usarlos. El Blob privado se comprobará en Hobby cuando haga falta (fase 4). | 6 |
| D8 | 4 nov 2026 | Textos legales de la ficha | Se firman los textos del reglamento v1.1 que revisó el abogado (visto bueno del 4-11-2026): reglamento, Anexo D, Art. 60 y Arts. 23 bis y 59. Sin consentimiento de peso, Pesados con 10 kg de lastre (Art. 23 bis f). Imagen: solo el uso publicitario lleva casilla (Art. 60); web y redes son cobertura informativa. Cambia el diseño, que pedía tres casillas de imagen. | 4 |
| D6 | 30 oct 2026 | Claves de Stripe | Las fases 2 a 6 se prueban con las claves de modo prueba (Sandbox) en local y en Preview. La clave restringida de producción necesitará el permiso `Refunds: Write` en la fase 6. | 2–6 |

## Fase 1 · decisiones de implementación del esquema

Detalles que el diseño no fija y que el esquema resuelve así. Se pueden cambiar con una migración nueva.

- **Extensión `btree_gist`** (además de pgcrypto y citext): permite impedir en la base de datos que se solapen las tarifas de un producto y que haya dos versiones vigentes del mismo documento legal.
- **Quién hace cada cambio:** la aplicación fija `rukc.actor` (`publico`, `sistema`, `stripe`, `admin:<id>`) y `rukc.ip` por transacción. El historial (`evento`) los copia y guarda solo las columnas de estado e importes, nunca datos personales.
- **Códigos legibles:** solicitud `RK-XXXX` (sin 0, O, 1 ni I), inscripción `T2-R2-0043`, pedido `T2-P-0001`, pago `PG-00001`.
- **Límite de lo aplicado a una inscripción:** cuentan también los pagos pendientes de verificar (Bizum avisado), para no comprometer dos veces la misma plaza. El estado de cobro, en cambio, solo cuenta los pagos confirmados.
- **Reembolsos:** antes de emitir un reembolso hay que reducir lo aplicado de ese pago a inscripciones, para que siempre se cumpla "aplicado ≤ importe − reembolsado". El panel de la fase 6 lo hará en un solo paso.
- **Traslados:** una inscripción solo pasa a `trasladada` si ya existe su fila en `traslado`. Los días de antelación se cuentan en hora de Madrid.
- **Envío de una solicitud:** para pasar a `enviada` hacen falta ronda, contacto y `acepta_documentos`.
- **Peso:** solo se guarda si la persona tiene un consentimiento de peso vigente y no revocado.
- **`evento`:** además de los permisos de `rukc_app`, un trigger impide modificarlo, borrarlo o vaciarlo a cualquier rol.
- **Borrado físico:** `rukc_app` conserva DELETE en las tablas de negocio, para corregir aplicaciones de pago, borrar borradores caducados, vistas guardadas y límites. La regla "nunca borrar" de las tablas de negocio la cumple la aplicación. En `evento` y `aceptacion` no tiene DELETE.
- **Valores no definidos en el diseño:** `solicitud_rgpd.tipo` (acceso, rectificación, supresión, oposición, limitación, portabilidad, retirada de consentimiento) y `estado` (pendiente, resuelta, rechazada). `consentimiento.origen` es texto libre.
- **Seed T2:** temporada `en_curso` del 17-10-2026 al 03-07-2027, tarifas vigentes desde el 01-09-2026, cupos todos `cerrada` (hay que abrirlos desde el panel antes de vender en la fase 2), documentos versión `borrador-1` sin activar y plantilla de feedback `v1` vacía e inactiva.

## Fase 2 · decisiones de implementación de la captura web

- **Enlace de onboarding en la página de éxito:** la base de datos solo guarda el hash del token, así que el enlace no se puede volver a leer. `GET /api/checkout/estado` genera un token nuevo cada vez que se consulta (y sustituye el hash), mientras el administrador no haya enviado ya el enlace por WhatsApp. Un enlace anterior deja de valer cuando se genera otro.
- **Lista de espera:** el diseño no tiene tabla de lista de espera. Si el cupo está cerrado o en lista de espera, la web lo dice y ofrece un botón de WhatsApp con el código de la solicitud. La solicitud se queda en borrador con su ronda, a la vista en "Recuperar".
- **Categoría elegida en el formulario:** se guarda en la inscripción con `categoria_origen = por_peso` (la declara el piloto según su peso). "Aún no lo sé" deja la categoría pendiente.
- **Oportunidad:** la que pasa a "ganada" es la del pagador (quien contactó y pagó). Si paga por otra persona, el piloto se crea como persona aparte y es quien recibe la inscripción y el onboarding.
- **Método del pago con Stripe:** el webhook lee el tipo real del cobro (tarjeta, Bizum…) desde el PaymentIntent. Con la clave restringida de producción hace falta el permiso `PaymentIntents: Read`; sin él, se guarda `stripe_tarjeta`.
- **Documentos aceptados en el formulario:** mientras los documentos de la base de datos estén en BORRADOR, `acepta_documentos` guarda las versiones de las páginas publicadas (`web-2026-10-22` para condiciones y privacidad).
- **Aviso de borradores:** mientras el documento `aviso_borradores` no esté activado, el formulario muestra un texto provisional con la etiqueta "Texto provisional".
- **Pago repetido:** si el piloto ya tenía una inscripción activa en esa ronda y categoría, el pago se aplica a ella y se deja una nota para revisar, en vez de fallar.
- **Sesiones de Stripe antiguas** (anteriores a la base de datos, sin `solicitud_id`): el webhook las registra en `stripe_evento` y no hace nada más.
- **`src/config/site.ts` pasa a `site.js`** para que las funciones de `api/` puedan importarlo sin compilar TypeScript.
- **Versión de prueba:** `rukc-pruebas.vercel.app` (alias de la última publicación de prueba), con las variables de Preview (Neon desarrollo y Stripe en modo prueba). Stripe entra con el secreto de "Protection Bypass for Automation" en la URL del webhook.

## Fase 3 · decisiones de implementación del panel

- **Tablas de login:** las de Better Auth 1.7.10 con el prefijo `auth_` (`auth_usuario`, `auth_sesion`, `auth_cuenta`, `auth_verificacion`, `auth_dos_factores`) y sus columnas originales en inglés. Dentro de ellas se borra en cascada, como hace Better Auth. El rol del panel está en `admin`, unido por email.
- **Bloqueo:** 5 fallos en 15 min bloquean el email (contraseña) y la IP (código TOTP), con `limite_peticion`. Además, Better Auth bloquea el segundo factor tras sus propios intentos fallidos.
- **Segundo factor:** quien no lo tiene activado puede iniciar sesión, pero el panel solo le deja ir a `/admin/seguridad` para activarlo.
- **Funciones de Vercel:** todo `/api/admin/*` es una sola función y todo `/api/auth/*` otra, por el límite de 12 funciones del plan Hobby (vercel.json reescribe las rutas).
- **Venta con varios pagos:** el dinero confirmado cubre primero las rondas más próximas; lo pendiente de verificar va detrás.
- **Descuentos:** se reparten entre las inscripciones en proporción a su precio. El motivo de un descuento manual queda como nota en la ficha del pagador (el pedido no tiene columna de motivo).
- **Fusión de duplicados:** no se hace si el duplicado tiene documentos firmados (hay que fusionar al revés) o si los dos tienen onboarding, acceso al grupo, oportunidad, dorsal o ficha de piloto en la misma temporada. El duplicado queda anonimizado como "Fusionada".
- **Aplazar una ronda** cambia la fecha en la base de datos: hay que cambiarla también en la hoja, porque si no coinciden la web no se publica (D2). El panel lo avisa.
- **Exportaciones:** los datos sensibles posibles son fecha de nacimiento y peso, solo desde Inscripciones, con casilla y confirmación, y quedan en `evento`. El número de documento nunca se exporta.
- **Mensaje de confirmación por WhatsApp:** genera un enlace de onboarding nuevo y marca `enlace_enviado_en`; desde ese momento la página de éxito ya no genera otro.
- **Pantallas que llegan después:** Catálogo, Onboarding y grupo (fase 4), Feedback (fase 5), Documentos y RGPD (fase 6), como en el prompt maestro.

## Fase 4 · decisiones de implementación del onboarding y el grupo

- **Página y estado HTTP:** la web es estática, así que `/onboarding/<token>` es siempre la misma página (vercel.json la reescribe) y responde 200. Quien decide es la API: con un token falso, caducado, sin token o de una persona anonimizada, `/api/onboarding/*` responde siempre `404 {"error":"No encontrado."}` y la página muestra "Este enlace no es válido" sin más pistas. El token va a la API en la cabecera `Authorization`, nunca en la URL de la API.
- **Una sola función** `api/onboarding.js` para todo el onboarding (9 funciones de 12 en Hobby).
- **Dónde se guarda cada paso:** en su tabla en cuanto se puede (persona, tutela, perfil, dorsal, datos sensibles, aceptaciones). `datos_sensibles_piloto` exige el contacto de emergencia, así que la fecha de nacimiento y el peso esperan hasta ese paso dentro de `onboarding.borrador`, **cifrados** con `RUKC_DATA_KEY`. El autoguardado de lo que se está escribiendo nunca guarda fecha de nacimiento, peso ni documento. Al completar se borra la parte cifrada.
- **Documento del tutor:** se pide en el paso del tutor y se comprueba que coincide con el de la firma. No hay columna para el documento completo del tutor: solo quedan sus 3 últimos caracteres en cada aceptación que firma. El documento completo solo se guarda (cifrado) para pilotos adultos.
- **Tutor con el mismo teléfono que el piloto** (el menor reservó con el móvil de su madre): el tutor se crea como persona aparte sin repetir ese teléfono, con una nota en su ficha. Necesita entonces un email propio.
- **Consentimiento de peso:** firma el piloto o, si es menor, su tutor. Sin consentimiento no se guarda el peso y, como dice el reglamento v1.1 (Art. 23 bis f), corre en Pesados con 10 kg de lastre: sus inscripciones pasan a la categoría sin límite de peso con origen `sin_consentimiento_peso` (migración 0008), que se ve en la lista para el circuito. Si lo retira, se revoca la aceptación y se borra el peso. El peso que se pide es el de competición (Art. 23 bis b: equipación más 1,5 kg del casco).
- **Categoría:** sale de `regla_categoria` y se aplica a sus inscripciones activas de la temporada (`por_peso`, o `eleccion_franja` si elige en la franja). No se toca una ronda donde ya corre en las dos categorías. Si en la franja quiere correr en las dos y la temporada lo permite, queda una nota en su ficha (la segunda inscripción se vende aparte).
- **Imagen (desviación del diseño, D8):** el diseño pedía tres casillas (web, redes, anuncios). El reglamento revisado por el abogado (Art. 60) trata la web y las redes como cobertura informativa, a la que el piloto se puede oponer, y solo pide consentimiento para el uso publicitario. La ficha explica la cobertura y tiene una sola casilla opcional de anuncios, oculta a menores (Art. 60 c). La aceptación del documento de imagen guarda `opciones = {anuncios}`; a un menor nunca se le guarda `anuncios = true`, aunque llegue en la petición.
- **Documentos legales (D8):** los que se firman salen palabra por palabra del reglamento v1.1 publicado, revisado por el abogado (visto bueno del 4-11-2026): reglamento entero, asunción de riesgos = Anexo D, imagen = Art. 60, peso = Arts. 23 bis y 59. Versión `reglamento-v1.1`. Los carga y activa `npm run db:documentos` (desarrollo ya; producción en la fase 7). Al activar una versión nueva, los onboardings completados que no la tienen firmada pasan a `requiere_actualizacion`. Un test comprueba que las palabras coinciden con la página y que el texto no cambia: si el reglamento cambia, hace falta una versión nueva.
- **Documentos de prueba (solo desarrollo):** `npm run db:documentos-prueba` activa versiones `prueba-1` con texto "PRUEBA" para probar sin textos reales. Exige `RUKC_ENTORNO=desarrollo` y se niega si hay algún documento real vigente. Desde que están cargados los del reglamento ya no se usa (el test solo lo llama si faltan documentos). Las aceptaciones no se borran, así que las personas de los tests que firmaron quedan anonimizadas en la rama de desarrollo.
- **Foto:** el navegador la reduce a 1200 px en JPEG antes de subirla (el límite de una función de Vercel es 4,5 MB; el servidor acepta hasta 4 MB y comprueba que de verdad es JPG, PNG o WebP). Va al almacén privado de Vercel Blob y solo se sirve por la API: al piloto con su token y al panel con sesión, con `Cache-Control: private, no-store`. En local y en los tests se guarda en `RUKC_BLOB_LOCAL_DIR`.
- **Límite de peticiones:** 400 cada 10 min por IP en el onboarding (el autoguardado hace muchas) y 20 cada 10 min para tokens que no existen.
- **Aviso de edad mínima:** sale en "Hoy" y en "Onboarding y grupo" en cuanto existe la fila de datos sensibles (paso de emergencia). Compara la edad el día de la ronda con `circuito.edad_minima`.
- **Grupo:** el enlace del grupo se guarda en `temporada.enlace_grupo_whatsapp` desde la pantalla "Onboarding y grupo" (solo el propietario). "Ya está dentro" desde `aprobado` pasa antes por `enlace_enviado`, como exige la máquina de estados.
- **Acreditación:** en Rondas, botón "Acreditación" por ronda. Asistió sin onboarding completado pide motivo; la base de datos también lo impide sin motivo.

## Fase 5 · decisiones de implementación del feedback

- **Enlaces:** al generar, cada envío guarda el hash de un token que nadie conoce. "Enviar" y "Recordar" crean un token nuevo y preparan el WhatsApp con él, porque en la base de datos solo queda el hash (como en el onboarding). Consecuencia: al recordar, el enlace del primer mensaje deja de valer; el recordatorio lleva el nuevo. El panel lo avisa antes.
- **Caducidad:** 14 días desde que se genera (regla 7). Pasada la fecha, el enlace responde 404 y no acepta respuestas, aunque la tarea diaria (fase 6) todavía no lo haya marcado `caducado`. El panel ya lo cuenta como caducado.
- **Estados:** `abierto` se marca la primera vez que el piloto carga la página tras el envío; `respondido` al enviar. No se puede responder dos veces.
- **Plantilla activa:** una sola en todo el sistema (índice único); es la que se usa al generar. No se activa una plantilla sin preguntas. La columna `temporada.plantilla_feedback_id` no se usa en v1.
- **Respuestas:** una fila por pregunta respondida (las opcionales vacías no crean fila). Escalas en `valor_num`, una opción y texto en `valor_texto`, varias opciones en `valor_opciones`.
- **Filtro por respuesta:** por pregunta concreta (por ejemplo, "nota menor que 7"), no por `v_feedback.nota_minima`, que mezcla escalas de 0-10 y de 1-5. Para texto y opciones, "contiene". La exportación (CSV o XLSX) respeta el filtro y lleva una columna por pregunta.
- **Mensajes de error de la base de datos:** el panel y el onboarding ya no cortan el texto por los dos puntos (antes "Esta plantilla ya se ha usado: duplícala…" llegaba como "duplícala…"); solo quitan un prefijo "error:".
- **Preguntas (regla 8):** la plantilla `v1` sigue vacía. Las preguntas las define John desde el editor del panel.

## Fase 6 · decisiones de implementación de la operación

- **Traslado:** la inscripción destino copia pedido, producto, precio y categoría; se mueven los pagos aplicados y los canjes de crédito. Con menos días de aviso de los de la temporada (14) hace falta motivo; lo exige la base de datos. Una inscripción de una ronda cancelada también se traslada: queda cancelada con resolución "traslado".
- **Cancelación:** cancelar una ronda (solo el propietario) pone sus inscripciones activas en "cancelada" con resolución pendiente, y "Hoy" avisa hasta que se resuelven. También se puede cancelar una inscripción suelta desde la ficha.
- **Crédito por cancelación:** se abona a quien pagó (y a quien canjeó crédito) por el importe cobrado en esa inscripción. Los pagos siguen aplicados a la inscripción cancelada, porque el dinero se cobró. Sin caducidad salvo que se indique (regla 3: abonos solo manuales).
- **Reembolsos:** primero se libera lo aplicado (lo de la inscripción indicada, luego lo que el pago tenga sin aplicar y, al final, lo de las rondas más lejanas). Los pagos de Stripe se devuelven por la API en tres pasos (preparar, pedir a Stripe con clave de idempotencia y guardar el resultado), así que repetirlo no devuelve dos veces. Si Stripe falla, el reembolso queda "fallido", lo aplicado ya liberado y aviso en "Hoy". Los pagos manuales quedan como registro: la devolución la hace John. Reembolsar es solo del propietario.
- **Tareas programadas (D7):** una sola llamada diaria a `/api/cron` (03:00 UTC, `CRON_SECRET`). Cada paso es independiente y deja su resultado o su error en `evento`; responde siempre 200 y no reintenta. A mano: `/api/cron?tareas=copia,neon`. Vercel solo ejecuta las tareas programadas en producción: en la versión de prueba se lanzan a mano.
- **Copia de seguridad:** todas las tablas a JSON generado por Postgres, gzip y AES-256-GCM con `RUKC_BACKUP_KEY` (distinta de `RUKC_DATA_KEY`), en el almacén privado de Blob. Se conservan 30 diarias y 12 mensuales. Se restaura con `npm run db:restaurar` en una rama nueva y vacía de Neon, con las migraciones aplicadas; se comparan los conteos por tabla.
- **Consumo de Neon:** con la API (`compute_time_seconds` del proyecto) y un límite de 100 CU-horas al mes (plan Free; `NEON_LIMITE_CU_HORAS`). "Hoy" avisa al pasar el 70 %. Necesita una clave de la API de Neon con acceso solo al proyecto.
- **Plazo de conservación (propuesta del diseño, a confirmar):** más de 12 meses sin actividad (inscripción, pago, mensaje, solicitud, firma o crédito) y nada pendiente. La lista solo propone; John confirma cada anonimización.
- **Anonimización:** vacía nombre, contacto, notas y textos libres; borra los datos sensibles y la foto; revoca los consentimientos; deja los importes y las firmas (las aceptaciones no se tocan). Las solicitudes web no descartadas exigen un contacto, así que se quedan con `anonimizada@rukc.invalid`. No se anonimiza a quien tiene inscripciones activas.
- **Exportación RGPD:** un JSON con todo lo de la persona, incluido su documento descifrado (es su dato). La descarga queda en `evento`. Solo el propietario.
- **Documentos:** la pantalla solo deja pegar el texto revisado, anotar la fecha del abogado y activar; activar cierra la versión anterior y pide volver a firmar si el documento es obligatorio (misma lógica que `npm run db:documentos`, ahora en `lib/documentos.js`).
- **Tests:** los de feedback y operación crean su propia temporada de prueba (en borrador) para no depender de los datos de desarrollo.
- **Restauración:** hay claves foráneas en ciclo (inscripción ↔ traslado, solicitud, pedido…), así que `db:restaurar` las quita dentro de la transacción y las vuelve a crear al final, como pg_restore; al recrearlas se comprueban todas las referencias. La rama de destino se crea desde `production` y se migra con `db:migrar`: una rama `schema-only` de Neon no conserva los dueños de las tablas y `rukc_migraciones` se queda sin permisos.
- **Descarga de copias:** el parámetro es `?copia=`, no `?ruta=`, porque la reescritura de `/api/admin/*` en vercel.json ya usa `ruta` y lo pisaba.
- **Clave de Neon:** de proyecto (solo ve RUKC). `NEON_PROJECT_ID` es el id del proyecto (`broad-salad-…`), no el de la organización (`org-…`).

## Fase 7 · decisiones del paso a producción

- **Región de las funciones:** `fra1` (Fráncfort) en vercel.json, junto a Neon, como pide el diseño ("fijar región UE"). Antes corrían en `iad1` (Washington): cada consulta cruzaba el Atlántico (la tarea diaria bajó de unos 1000 ms a unos 40 ms por consulta) y los datos se trataban fuera de la UE.
- **Comprobación previa:** `npm run db:comprobar` lee `.env.produccion` y solo hace lecturas. La lista y el plan están en docs/base-datos/paso-a-produccion.md.
- **Blob de producción:** un almacén nuevo, `rukc-produccion`, conectado solo a Production, para que no se mezcle con las fotos y copias de prueba.
- **Aviso de borradores:** John da por bueno el texto provisional, revisado por el abogado el 4-11-2026. Se carga como `aviso_borradores` versión `aviso-v1` (`db/documento-aviso-borradores.mjs`), en desarrollo y en producción.
- **Plazas al publicar (provisionales hasta el D4):** las reservas antiguas de la T2 aún no están importadas, así que John fija las plazas que quedan libres de verdad. Por categoría: R2 20, R3 30, R4 29, R5 28, R6 27, R7 26 y R8 25, todas abiertas; la R1 sigue cerrada.
- **D4, reservas de Stripe (5-11-2026):** se leen de la API de Stripe, sin CSV (`db/importar-stripe.mjs`), con el mismo flujo que el webhook: 11 reservas, 330 €, todas de la R2. Antes se ensayó en una rama copia de producción. No se crean consentimientos ni aceptaciones: Stripe no guarda qué casillas marcó cada uno. Las plazas de la R2 subieron en lo importado con categoría (Ligeros 2, Pesados 3) para no descontarlas dos veces, y quedan 22 y 23.
- **D4, Bizum (5-11-2026):** John confirma que las 8 altas manuales del 5-11 pagaron 30 € por Bizum. Una ya estaba anotada; las otras 7 se anotan como Nueva venta: carrera suelta de la R2, sin categoría, Bizum confirmado (`T2-R2-0014` a `0020`). La ronda es una suposición: todas las reservas conocidas son de la R2. Si alguna es de otra, se corrige con Trasladar.
- **Sin categoría no ocupa plaza:** quien entra sin categoría (14 reservas) no cuenta en el cupo hasta que su ficha se la asigne. Entonces bajan las plazas libres de la R2.
- **Los 4 pagos sin terminar de Stripe** no se importan como leads hasta que lo valore el abogado.
- **Sesión del panel (7-11-2026), cambia el diseño:** John pide no entrar cada día. La sesión pasa de 12 horas a 30 días y se renueva una vez al día mientras se use; la cookie sigue siendo HttpOnly, Secure y SameSite=Strict. En Ajustes hay un botón "Cerrar sesión en todos los dispositivos" (`revoke-sessions` de Better Auth), por si se pierde un móvil o un portátil.
- **Seguimiento de la ficha (7-11-2026, migración 0009):** `onboarding.envios` cuenta los WhatsApp preparados con el enlace; se rellenó con los ya anotados en la línea de tiempo. `v_onboarding.seguimiento` vale `sin_enviar`, `enviada`, `empezada`, `sin_respuesta` o `completada`. Es `sin_respuesta` cuando la ficha no está completa y lleva 3 días o más sin movimiento: ni envío ni autoguardado del piloto (`actualizado_en`). El primer envío lleva el mensaje de bienvenida y los siguientes, el de recordatorio. En Hoy hay dos cajas: "Fichas sin respuesta" y "Fichas por enviar".
- **Grupo de WhatsApp (7-11-2026), cambia el diseño:** al terminar la ficha, el acceso al grupo queda aprobado y el piloto ve el enlace en ese momento. Pide entrar en WhatsApp y John lo admite allí, con la aprobación de nuevos participantes del grupo activada. El panel sigue ofreciendo "Enviar enlace" y "Ya está dentro".

## Cobros en el circuito (28-11-2026, migración 0018)

Sección Cobros del panel (`/admin/cobros`, `lib/panel/cobros.js`, cálculo en `lib/cobros/calculo.js`). Sustituye a registrar los cobros del día de carrera pidiéndoselo a Claude; el "Cobro en circuito" de Rondas sigue igual.

- **Sin tablas nuevas:** los cobros son filas de `pago` aplicadas a la inscripción con `aplicacion_pago`, como el resto. Los pagos de Stripe ya están ahí (los crea el webhook) y salen solos como pagados.
- **Estado en pantalla:** sale del saldo (precio − pagado − crédito), no de `inscripcion.estado`, porque en `asistio` y `no_presentado` ese campo deja de recalcularse. Pagado si el saldo es 0; parcial si hay algo pagado; pendiente si no.
- **Pase de temporada:** la ronda sale "Cubierta" solo si su parte del pase está pagada. Si no, se ve lo que falta de esa ronda y, en la hoja, lo que debe del pase en total.
- **Métodos del circuito:** efectivo, Bizum (`bizum_manual`), tarjeta del datáfono (`tarjeta_tpv`, nuevo), transferencia y otro (`otro`, nuevo). La transferencia queda por verificar y se confirma en Hoy; el resto, confirmado al momento.
- **Quién paga:** el cobro va a nombre de quien paga el pedido (el tutor, en un menor), no del piloto.
- **Idempotencia:** `pago.clave_idempotencia` (uuid único). La genera el móvil al abrir la hoja de cobro y la reutiliza al reintentar. El servidor bloquea la inscripción y después busca la clave, así que dos peticiones iguales a la vez dan un solo cobro. La misma clave con otro importe o método da 409.
- **Anular, no borrar:** estado `anulado` (desde confirmado o por verificar), con `anulado_por`, `anulado_en` y `motivo_anulacion` obligatorios. Deja de contar en saldo, caja y resúmenes. Un pago de Stripe no se anula: se reembolsa. El operador solo anula cobros del circuito (`ronda_id`); el resto, el propietario. Corregir un cobro = anularlo y registrar otro.
- **Nota del cobro:** opcional, 300 caracteres; se rechaza si parece un número de tarjeta o una cuenta.
- **Alta rápida:** persona nueva o existente (aviso por teléfono repetido), pedido manual e inscripción de carrera suelta con el precio vigente de la tarifa (nada de precios en el código). Un menor lleva tutor, que queda en `tutela` y paga el pedido. Atribución con canal `circuito`.
- **CSV:** inscritos y cobros de la ronda, con `;` y BOM, y las celdas que empiezan por `=`, `+`, `-` o `@` con apóstrofo delante para que Excel no las tome por fórmulas.
- **Vuelta atrás:** `node --env-file=.env db/revertir/aplicar.mjs 0018_cobros.sql`. Se niega si ya hay pagos anulados o con los métodos nuevos.

## Pendiente de confirmar

- Tipo de `evento.entidad_id`: `text` en la migración 0000 (el diseño no lo fija).

- **Caché de `/_astro/` (8-11-2026):** 10 minutos en vez de un año con `immutable`. Vercel aplica esa cabecera también a los 404, y un 404 durante una publicación dejó el panel sin estilos en el navegador hasta forzar la recarga. Pasados los 10 minutos el navegador revalida el archivo.

- **Dorsales de la R1 (8-11-2026):** la R1 solo está en la hoja, así que la ficha no veía sus dorsales y se repitieron 15. Los 35 publicados quedan reservados en `src/config/dorsales-r1.js`: solo los puede elegir la persona cuyo nombre incluye el nombre publicado; a un piloto con apodo se le atiende por WhatsApp.
