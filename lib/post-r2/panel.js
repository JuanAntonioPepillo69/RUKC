// Sección TEMPORAL del panel "Mensajes post-R2" (diciembre 2026): /api/admin/post-r2/*.
// Una fila por piloto que corrió la R2, con su segmento, el mensaje ya generado (editable), la línea personal de John,
// el enlace de WhatsApp (al tutor si es menor) y la casilla Enviado. Marcar Enviado = se le ofreció el descuento de
// 10 € en la R3; en cuanto el piloto tiene inscripción en la R3, su precio baja 10 € (99 → 89) y en el circuito paga
// 10 € menos (Cobros lo enseña solo, porque mira el saldo de la inscripción).
// Nada se envía desde aquí: John abre WhatsApp en su móvil y pulsa enviar.
// Para quitar la sección: ver docs/post-r2.md.
import { ErrorPanel } from '../admin.js';
import { leerCatalogo } from '../catalogo.js';
import { plazasVisibles } from '../plazas.js';
import { DESCUENTO_CENT, enlaceWhatsapp, faltan, generar, nombrePila } from './textos.js';
import { sancionDe } from './sanciones.js';

const uno = async (c, t, p) => (await c.query(t, p)).rows[0];
const filas = async (c, t, p) => (await c.query(t, p)).rows;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ACTIVAS_R3 = `('pendiente_pago', 'reservada', 'pagada', 'asistio')`;
const PAGADAS_R3 = ['reservada', 'pagada', 'asistio'];
const FECHA_R3 = '2026-12-12';

/** Rondas 2 y 3 de la temporada vigente. */
async function rondas(c) {
  const r = await filas(c, `SELECT r.id, r.numero, r.temporada_id FROM ronda r
    WHERE r.temporada_id = (SELECT id FROM temporada WHERE estado IN ('abierta', 'en_curso') ORDER BY inicio DESC NULLS LAST LIMIT 1)
      AND r.numero IN (2, 3)`);
  const r2 = r.find((x) => x.numero === 2);
  const r3 = r.find((x) => x.numero === 3);
  if (!r2 || !r3) throw new ErrorPanel(404, 'No encuentro la R2 o la R3 de la temporada vigente.');
  return { r2, r3 };
}

/** Crea la fila de cada piloto que corrió la R2 (asistió, o figura pendiente de pago: corrió según la hoja). Idempotente. */
async function sembrar(c, r2) {
  const nuevos = await filas(c, `SELECT DISTINCT p.id, btrim(p.nombre || ' ' || coalesce(p.apellidos, '')) AS nombre
    FROM inscripcion i JOIN persona p ON p.id = i.piloto_persona_id
    WHERE i.ronda_id = $1 AND i.estado IN ('asistio', 'pendiente_pago') AND p.estado = 'activa'
      AND NOT EXISTS (SELECT 1 FROM mensaje_post_r2 m WHERE m.persona_id = p.id)`, [r2.id]);
  for (const n of nuevos) {
    const s = sancionDe(n.nombre);
    await c.query(`INSERT INTO mensaje_post_r2 (persona_id, sancion, texto_sancion, nota) VALUES ($1, $2, $3, $4)
      ON CONFLICT (persona_id) DO NOTHING`, [n.id, s?.sancion ?? 'limpio', s?.texto ?? null, s?.nota ?? null]);
  }
}

/**
 * Aplica el descuento a quien ya se le ofreció (mensaje enviado) y tiene inscripción activa en la R3 sin él.
 * Baja el precio de esa inscripción 10 €. Si ya está pagada entera (el precio no puede bajar de lo pagado), no la
 * toca y la deja marcada para devolver 10 € en el circuito. Devuelve cuántas aplicó.
 */
const hayTabla = async (c) => (await uno(c, `SELECT to_regclass('mensaje_post_r2') IS NOT NULL AS hay`))?.hay === true;

export async function aplicarDescuentos(c) {
  // Desde Cobros no puede fallar: sin la tabla (migración sin aplicar) o sin R3, no hace nada. Un error de SQL dentro
  // de la transacción la abortaría entera, por eso se comprueba antes en vez de capturar.
  if (!(await hayTabla(c))) return 0;
  const r3 = await uno(c, `SELECT r.id FROM ronda r WHERE r.numero = 3
    AND r.temporada_id = (SELECT id FROM temporada WHERE estado IN ('abierta', 'en_curso') ORDER BY inicio DESC NULLS LAST LIMIT 1)`);
  if (!r3) return 0;
  const pend = await filas(c, `
    SELECT m.persona_id, i.id AS inscripcion_id, i.precio_cent, inscripcion_comprometido_cent(i.id) AS comprometido
    FROM mensaje_post_r2 m
    JOIN inscripcion i ON i.piloto_persona_id = m.persona_id AND i.ronda_id = $1 AND i.estado IN ${ACTIVAS_R3}
    WHERE m.enviado_en IS NOT NULL AND m.descuento_aplicado_en IS NULL
    FOR UPDATE OF m`, [r3.id]);
  let aplicados = 0;
  for (const f of pend) {
    if (f.precio_cent - DESCUENTO_CENT < f.comprometido) {
      await c.query(`UPDATE mensaje_post_r2 SET nota = 'Ya pagó la R3 entera: devolverle 10 € en el circuito.'
        WHERE persona_id = $1 AND (nota IS DISTINCT FROM 'Ya pagó la R3 entera: devolverle 10 € en el circuito.')`, [f.persona_id]);
      continue;
    }
    // El cambio de precio queda en el historial (evento de inscripcion, con el admin que lo hizo).
    await c.query('UPDATE inscripcion SET precio_cent = precio_cent - $2 WHERE id = $1', [f.inscripcion_id, DESCUENTO_CENT]);
    await c.query('UPDATE mensaje_post_r2 SET descuento_inscripcion_id = $2, descuento_aplicado_en = now() WHERE persona_id = $1',
      [f.persona_id, f.inscripcion_id]);
    aplicados += 1;
  }
  return aplicados;
}

async function ajustes(c, r3) {
  const a = await uno(c, 'SELECT fecha_cierre, plazas FROM mensaje_post_r2_ajuste WHERE id');
  const cat = await leerCatalogo((t, p) => c.query(t, p).then((r) => r.rows)).catch(() => null);
  const ronda = cat?.rondas?.find((r) => r.numero === r3.numero);
  const calculadas = ronda ? plazasVisibles(ronda.categorias).quedan : null;
  return { fecha_cierre: a?.fecha_cierre ?? 'jueves 10', plazas_manual: a?.plazas ?? null, plazas_calculadas: calculadas,
    plazas: a?.plazas ?? calculadas };
}

async function datosPilotos(c, r2, r3, personaId = null) {
  return filas(c, `
    SELECT m.*, p.nombre AS p_nombre, p.apellidos, p.telefono,
      date_part('year', age(date '${FECHA_R3}', s.fecha_nacimiento))::int AS edad,
      tu.nombre AS tutor_nombre, tu.telefono AS tutor_telefono, (tu.id IS NOT NULL) AS tiene_tutela,
      i3.id AS r3_id, i3.estado AS r3_estado, i3.precio_cent AS r3_precio, i3.codigo AS r3_codigo,
      CASE WHEN i3.id IS NOT NULL THEN inscripcion_saldo_cent(i3.id) END AS r3_saldo,
      (SELECT string_agg(DISTINCT x.estado, ',') FROM inscripcion x WHERE x.piloto_persona_id = p.id AND x.ronda_id = $1) AS r2_estado,
      (SELECT precio_vigente_cent(pr.id) FROM producto pr WHERE pr.temporada_id = $3 AND pr.codigo = 'carrera_suelta') AS tarifa
    FROM mensaje_post_r2 m
    JOIN persona p ON p.id = m.persona_id
    LEFT JOIN datos_sensibles_piloto s ON s.persona_id = p.id
    LEFT JOIN LATERAL (SELECT tp.id, tp.nombre, tp.telefono FROM tutela t JOIN persona tp ON tp.id = t.tutor_persona_id
      WHERE t.menor_persona_id = p.id ORDER BY (tp.telefono IS NULL), t.creado_en LIMIT 1) tu ON true
    LEFT JOIN LATERAL (SELECT * FROM inscripcion x WHERE x.piloto_persona_id = p.id AND x.ronda_id = $2 AND x.estado IN ${ACTIVAS_R3}
      ORDER BY x.creado_en DESC LIMIT 1) i3 ON true
    WHERE ($4::uuid IS NULL OR m.persona_id = $4)
    ORDER BY lower(p.nombre), lower(coalesce(p.apellidos, ''))`, [r2.id, r3.id, r3.temporada_id, personaId]);
}

/** Convierte la fila de la base en lo que ve la pantalla: segmento, datos que faltan y mensaje final. */
export function fila(d, g) {
  const menor = d.edad != null ? d.edad < 18 : !!d.tiene_tutela;
  const pagado = PAGADAS_R3.includes(d.r3_estado);
  const aplicado = !!d.descuento_aplicado_en && d.descuento_inscripcion_id === d.r3_id;
  const precioBase = d.r3_estado === 'pendiente_pago' ? d.r3_precio : d.tarifa;
  const p = {
    nombre: nombrePila(d.p_nombre),
    menor,
    tutor_nombre: menor ? nombrePila(d.tutor_nombre) : null,
    destino_telefono: menor ? d.tutor_telefono : d.telefono,
    sancion: d.sancion,
    texto_sancion: d.texto_sancion,
    linea_personal: d.linea_personal,
    pagado,
    precio_final_cent: precioBase == null ? null : (aplicado ? precioBase : precioBase - DESCUENTO_CENT),
    resto_cent: pagado && d.r3_saldo != null ? (aplicado ? d.r3_saldo + DESCUENTO_CENT : d.r3_saldo) : null,
    resto_final_cent: pagado && d.r3_saldo != null ? (aplicado ? d.r3_saldo : d.r3_saldo - DESCUENTO_CENT) : null,
  };
  const falta = faltan(p);
  const generado = generar(p, g);
  const mensaje = falta.length ? null : (d.mensaje_editado ?? generado);
  return {
    persona_id: d.persona_id,
    nombre: `${d.p_nombre} ${d.apellidos ?? ''}`.trim(),
    nombre_pila: p.nombre,
    edad: d.edad,
    menor,
    tutor: menor ? `${d.tutor_nombre ?? ''}`.trim() || null : null,
    destino: menor ? 'tutor' : 'piloto',
    pagado,
    r2_estado: d.r2_estado,
    r3: d.r3_id ? { codigo: d.r3_codigo, estado: d.r3_estado, precio_cent: d.r3_precio, saldo_cent: d.r3_saldo } : null,
    precio_final_cent: p.precio_final_cent,
    resto_final_cent: p.resto_final_cent,
    sancion: d.sancion,
    texto_sancion: d.texto_sancion,
    linea_personal: d.linea_personal,
    nota: d.nota,
    faltan: falta,
    mensaje,
    generado,
    editado: d.mensaje_editado != null,
    enlace: mensaje && p.destino_telefono ? enlaceWhatsapp(p.destino_telefono, mensaje) : null,
    enviado_en: d.enviado_en,
    descuento_aplicado_en: d.descuento_aplicado_en,
  };
}

/** GET post-r2 · Todas las filas, los datos globales y el recuento por segmento. */
export async function listar({ tx }) {
  return tx(async (c) => {
    const { r2, r3 } = await rondas(c);
    await sembrar(c, r2);
    await aplicarDescuentos(c);
    const g = await ajustes(c, r3);
    const lista = (await datosPilotos(c, r2, r3)).map((d) => fila(d, g));
    const cuenta = (f) => lista.filter(f).length;
    return {
      ajustes: g,
      filas: lista,
      resumen: {
        total: lista.length,
        pagado: cuenta((f) => f.pagado), no_pagado: cuenta((f) => !f.pagado),
        limpio: cuenta((f) => f.sancion === 'limpio'), sancionado: cuenta((f) => f.sancion === 'sancionado'),
        por_revisar: cuenta((f) => f.sancion === 'por_revisar'), menor: cuenta((f) => f.menor),
        con_faltas: cuenta((f) => f.faltan.length > 0), enviados: cuenta((f) => f.enviado_en),
      },
    };
  });
}

const texto = (v, max, campo) => {
  if (v == null) return null;
  if (typeof v !== 'string') throw new ErrorPanel(400, `${campo}: tiene que ser texto.`);
  const t = v.trim();
  if (t.length > max) throw new ErrorPanel(400, `${campo}: como mucho ${max} caracteres.`);
  return t || null;
};

/** POST post-r2/ajustes · { fecha_cierre, plazas (número o null = las de la base) } */
export async function guardarAjustes({ body, tx }) {
  const fecha = texto(body.fecha_cierre, 40, 'Fecha de cierre');
  if (!fecha) throw new ErrorPanel(400, 'Falta la fecha de cierre.');
  let plazas = body.plazas;
  if (plazas === '' || plazas == null) plazas = null;
  else if (!Number.isInteger(Number(plazas)) || Number(plazas) < 0 || Number(plazas) > 200) throw new ErrorPanel(400, 'Plazas: un número de 0 a 200.');
  return tx(async (c) => {
    await c.query('UPDATE mensaje_post_r2_ajuste SET fecha_cierre = $1, plazas = $2 WHERE id', [fecha, plazas == null ? null : Number(plazas)]);
    return { ok: true };
  });
}

async function devolverFila(c, personaId) {
  const { r2, r3 } = await rondas(c);
  const g = await ajustes(c, r3);
  const [d] = await datosPilotos(c, r2, r3, personaId);
  return { fila: fila(d, g) };
}

/** POST post-r2/:id · Cambia sanción, texto de la sanción, línea personal o el mensaje editado a mano
 *  (mensaje_editado: null o '' vuelve al generado). */
export async function editar({ params, body, tx }) {
  if (!UUID.test(params.id || '')) throw new ErrorPanel(400, 'Falta el piloto.');
  const cambios = [];
  const valores = [params.id];
  const pon = (col, v) => { valores.push(v); cambios.push(`${col} = $${valores.length}`); };
  if ('sancion' in body) {
    if (!['limpio', 'sancionado', 'por_revisar'].includes(body.sancion)) throw new ErrorPanel(400, 'Sanción no válida.');
    pon('sancion', body.sancion);
  }
  if ('texto_sancion' in body) pon('texto_sancion', texto(body.texto_sancion, 300, 'Texto de la sanción'));
  if ('linea_personal' in body) pon('linea_personal', texto(body.linea_personal, 500, 'Línea personal'));
  if ('mensaje_editado' in body) pon('mensaje_editado', texto(body.mensaje_editado, 3000, 'Mensaje'));
  if (!cambios.length) throw new ErrorPanel(400, 'No hay nada que cambiar.');
  return tx(async (c) => {
    const ya = await uno(c, 'SELECT sancion, texto_sancion FROM mensaje_post_r2 WHERE persona_id = $1 FOR UPDATE', [params.id]);
    if (!ya) throw new ErrorPanel(404, 'Ese piloto no está en la lista.');
    const sancionFinal = 'sancion' in body ? body.sancion : ya.sancion;
    const textoFinal = 'texto_sancion' in body ? texto(body.texto_sancion, 300, 'Texto') : ya.texto_sancion;
    if (sancionFinal === 'sancionado' && !textoFinal) throw new ErrorPanel(400, 'Escribe primero qué sanción tuvo.');
    await c.query(`UPDATE mensaje_post_r2 SET ${cambios.join(', ')} WHERE persona_id = $1`, valores);
    return devolverFila(c, params.id);
  });
}

/** POST post-r2/:id/enviado · { enviado: true|false }. Marcarlo ofrece el descuento (y lo aplica si ya está inscrito
 *  en la R3). Desmarcar solo se puede mientras el descuento no se haya aplicado. */
export async function marcarEnviado({ params, body, tx }) {
  if (!UUID.test(params.id || '')) throw new ErrorPanel(400, 'Falta el piloto.');
  const enviado = body.enviado === true;
  return tx(async (c) => {
    const ya = await uno(c, 'SELECT descuento_aplicado_en FROM mensaje_post_r2 WHERE persona_id = $1 FOR UPDATE', [params.id]);
    if (!ya) throw new ErrorPanel(404, 'Ese piloto no está en la lista.');
    if (!enviado && ya.descuento_aplicado_en) {
      throw new ErrorPanel(409, 'El descuento ya está aplicado a su inscripción de la R3: no se puede desmarcar.');
    }
    await c.query(`UPDATE mensaje_post_r2 SET enviado_en = CASE WHEN $2 THEN coalesce(enviado_en, now()) END WHERE persona_id = $1`,
      [params.id, enviado]);
    if (enviado) await aplicarDescuentos(c);
    return devolverFila(c, params.id);
  });
}

/** Para la ficha del piloto: texto corto del descuento post-R2 de una persona, o null. */
export async function resumenDescuento(c, personaId) {
  if (!(await hayTabla(c))) return null;
  const d = await uno(c, 'SELECT enviado_en, descuento_aplicado_en, nota FROM mensaje_post_r2 WHERE persona_id = $1', [personaId]);
  if (!d?.enviado_en) return null;
  return textoDescuento(d);
}

export const textoDescuento = (d) => (d.descuento_aplicado_en
  ? 'Descuento R2 aplicado: −10 € en la R3'
  : d.nota?.startsWith('Ya pagó') ? `Descuento R2: ${d.nota}` : 'Descuento R2 ofrecido: −10 € en la R3 (se aplica al inscribirse)');

/** Para Cobros: añade descuento_r2 (texto) a cada inscrito al que se le ofreció el descuento. */
export async function marcarDescuentosR2(c, inscritos) {
  if (!inscritos.length || !(await hayTabla(c))) return;
  const ofrecidos = await filas(c, `SELECT persona_id, enviado_en, descuento_aplicado_en, descuento_inscripcion_id, nota
    FROM mensaje_post_r2 WHERE enviado_en IS NOT NULL AND persona_id = ANY($1::uuid[])`, [inscritos.map((i) => i.persona_id)]);
  const por = new Map(ofrecidos.map((o) => [o.persona_id, o]));
  for (const i of inscritos) {
    const o = por.get(i.persona_id);
    if (!o) continue;
    if (o.descuento_aplicado_en && o.descuento_inscripcion_id !== i.id) continue;   // el descuento fue a otra inscripción
    i.descuento_r2 = textoDescuento(o);
  }
}
