// Sección Cobros del panel: el día de carrera en el circuito, desde el móvil.
// - Inscritos de una ronda con su estado de cobro (pagado, parcial, pendiente), precio, pagado y saldo.
// - Registrar un cobro (efectivo, Bizum, tarjeta del datáfono, transferencia u otro) con clave de idempotencia.
// - Anular un cobro manual con motivo (no se borra nada).
// - Alta rápida de un piloto que no se inscribió online, con detección de duplicados por teléfono.
// - CSV de inscritos y de cobros de la ronda.
// Reglas de dinero: las de la base de datos (lo aplicado nunca supera el precio, el estado de cobro se recalcula solo).
// Los pagos de Stripe ya están en `pago` (los crea el webhook): salen solos como pagados.
import { ErrorPanel } from '../admin.js';
import { estadoCobro, totales, totalPorMetodo, confirmaAlMomento, errorImporte, pareceDatoBancario, nombreMetodo, METODOS_CIRCUITO } from '../cobros/calculo.js';
import { buscarOCrearPersona } from '../flujos.js';
import * as V from '../validacion/panel.js';
import { aplicarPago, insertarPago, trasCobro } from './ventas.js';
import { csv } from './listas.js';
import { aplicarDescuentos, marcarDescuentosR2 } from '../post-r2/panel.js';   // TEMPORAL post-R2 (docs/post-r2.md)

const val = (esquema, datos) => V.validar(esquema, datos, ErrorPanel);
const uno = async (c, t, p) => (await c.query(t, p)).rows[0];
const filas = async (c, t, p) => (await c.query(t, p)).rows;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CUENTAN = `('confirmado', 'reembolsado_parcial', 'reembolsado')`;
const ACTIVAS = `('pendiente_pago', 'reservada', 'pagada', 'asistio', 'no_presentado')`;

function idValido(id, que = 'ronda') {
  if (!UUID.test(id || '')) throw new ErrorPanel(400, `Falta la ${que}.`);
  return id;
}

/** Rondas de la temporada vigente (menos las canceladas) y cuál abrir por defecto: la de hoy o la próxima. */
export async function rondas({ tx }) {
  return tx(async (c) => {
    const lista = await filas(c, `SELECT r.id, r.numero, r.fecha::text AS fecha, r.estado, ci.nombre AS circuito,
        (SELECT count(*)::int FROM inscripcion i WHERE i.ronda_id = r.id AND i.estado IN ${ACTIVAS}) AS inscritos
      FROM ronda r JOIN circuito ci ON ci.id = r.circuito_id
      WHERE r.temporada_id = (SELECT id FROM temporada WHERE estado IN ('abierta', 'en_curso') ORDER BY inicio DESC NULLS LAST LIMIT 1)
        AND r.estado <> 'cancelada'
      ORDER BY r.fecha`);
    const { hoy } = await uno(c, `SELECT (now() AT TIME ZONE 'Europe/Madrid')::date::text AS hoy`);
    const porDefecto = lista.find((r) => r.fecha >= hoy) ?? lista[lista.length - 1] ?? null;
    return { rondas: lista, por_defecto: porDefecto?.id ?? null, hoy };
  });
}

/** Inscritos de la ronda con todo lo que hace falta para cobrar, en una sola consulta (sin funciones por fila). */
async function inscritosDe(c, rondaId) {
  const r = await filas(c, `
    WITH ins AS (
      SELECT i.* FROM inscripcion i WHERE i.ronda_id = $1 AND i.estado IN ${ACTIVAS}
    ), ap AS (
      SELECT a.inscripcion_id,
             coalesce(sum(a.importe_cent) FILTER (WHERE p.estado IN ${CUENTAN}), 0)::int AS pagado_cent,
             coalesce(sum(a.importe_cent) FILTER (WHERE p.estado = 'pendiente_verificacion'), 0)::int AS por_verificar_cent,
             coalesce(sum(a.importe_cent) FILTER (WHERE p.estado IN ${CUENTAN} AND p.metodo LIKE 'stripe\\_%'), 0)::int AS online_cent
      FROM aplicacion_pago a JOIN pago p ON p.id = a.pago_id
      WHERE a.inscripcion_id IN (SELECT id FROM ins) GROUP BY 1
    ), cr AS (
      SELECT inscripcion_id, coalesce(-sum(importe_cent), 0)::int AS credito_cent FROM movimiento_credito
      WHERE tipo = 'canje' AND inscripcion_id IN (SELECT id FROM ins) GROUP BY 1
    )
    SELECT i.id, i.codigo, i.estado AS estado_inscripcion, i.plaza_confirmada, i.precio_cent, i.pedido_id,
           i.piloto_persona_id AS persona_id,
           btrim(p.nombre || ' ' || coalesce(p.apellidos, '')) AS piloto, pp.nombre_competicion, p.telefono,
           ped.pagador_persona_id <> i.piloto_persona_id AS paga_otra_persona,
           btrim(pag.nombre || ' ' || coalesce(pag.apellidos, '')) AS pagador, pag.telefono AS pagador_telefono,
           cat.codigo AS categoria, pr.codigo AS producto, d.dorsal,
           coalesce(ap.pagado_cent, 0) AS pagado_cent, coalesce(ap.por_verificar_cent, 0) AS por_verificar_cent,
           coalesce(ap.online_cent, 0) AS online_cent, coalesce(cr.credito_cent, 0) AS credito_cent,
           CASE WHEN pr.codigo <> 'carrera_suelta' THEN (
             SELECT coalesce(sum(inscripcion_saldo_cent(o.id)), 0)::int FROM inscripcion o
             WHERE o.pedido_id = i.pedido_id AND o.estado IN ${ACTIVAS}) END AS pase_saldo_cent
    FROM ins i
    JOIN ronda r ON r.id = i.ronda_id
    JOIN persona p ON p.id = i.piloto_persona_id
    JOIN pedido ped ON ped.id = i.pedido_id
    JOIN persona pag ON pag.id = ped.pagador_persona_id
    JOIN producto pr ON pr.id = i.producto_id
    LEFT JOIN categoria cat ON cat.id = i.categoria_id
    LEFT JOIN perfil_piloto pp ON pp.persona_id = i.piloto_persona_id
    LEFT JOIN dorsal_temporada d ON d.persona_id = i.piloto_persona_id AND d.temporada_id = r.temporada_id
    LEFT JOIN ap ON ap.inscripcion_id = i.id
    LEFT JOIN cr ON cr.inscripcion_id = i.id
    ORDER BY lower(btrim(p.nombre || ' ' || coalesce(p.apellidos, '')))`, [rondaId]);
  return r.map((f) => ({ ...f, ...estadoCobro(f) }));
}

/** Cobros (pagos) aplicados a inscripciones de la ronda, con quién los registró o anuló. */
async function cobrosDe(c, rondaId) {
  return filas(c, `
    SELECT pg.id, pg.codigo, pg.metodo, pg.estado, pg.importe_cent, a.importe_cent AS aplicado_cent, a.inscripcion_id,
           coalesce(pg.recibido_en, pg.creado_en) AS fecha, pg.nota, pg.cobrado_por, pg.referencia_externa,
           pg.ronda_id = $1 AS en_circuito,
           CASE WHEN pg.metodo LIKE 'stripe\\_%' THEN 'Online (Stripe)'
                WHEN pg.creado_por LIKE 'admin:%' THEN coalesce(ac.nombre, 'Panel')
                WHEN pg.creado_por = 'publico' THEN 'Web' ELSE 'Sistema' END AS registrado_por,
           pg.anulado_en, pg.motivo_anulacion, an.nombre AS anulado_por,
           btrim(pe.nombre || ' ' || coalesce(pe.apellidos, '')) AS piloto, i.codigo AS inscripcion
    FROM aplicacion_pago a
    JOIN pago pg ON pg.id = a.pago_id
    JOIN inscripcion i ON i.id = a.inscripcion_id
    JOIN persona pe ON pe.id = i.piloto_persona_id
    LEFT JOIN admin ac ON 'admin:' || ac.id = pg.creado_por
    LEFT JOIN admin an ON 'admin:' || an.id = pg.anulado_por
    WHERE i.ronda_id = $1
    ORDER BY coalesce(pg.recibido_en, pg.creado_en) DESC`, [rondaId]);
}

async function rondaDe(c, rondaId) {
  const r = await uno(c, `SELECT r.id, r.numero, r.fecha::text AS fecha, r.estado, r.temporada_id, ci.nombre AS circuito, t.codigo AS temporada
    FROM ronda r JOIN circuito ci ON ci.id = r.circuito_id JOIN temporada t ON t.id = r.temporada_id WHERE r.id = $1`, [rondaId]);
  if (!r) throw new ErrorPanel(404, 'No existe esa ronda.');
  return r;
}

/** GET cobros/ronda/:id · Día de carrera: inscritos, cobros, contadores y totales por método. */
export async function ronda({ params, tx }) {
  idValido(params.id);
  return tx(async (c) => {
    const r = await rondaDe(c, params.id);
    await aplicarDescuentos(c);   // TEMPORAL post-R2 (docs/post-r2.md): −10 € a quien se le ofreció y ya se inscribió
    const inscritos = await inscritosDe(c, r.id);
    await marcarDescuentosR2(c, inscritos);   // TEMPORAL post-R2
    const cobros = await cobrosDe(c, r.id);
    const categorias = await filas(c, 'SELECT codigo, nombre FROM categoria WHERE temporada_id = $1 ORDER BY orden', [r.temporada_id]);
    // Por método: lo aplicado a esta ronda (también lo que se pagó online antes), sin anulados ni fallidos.
    const porMetodo = totalPorMetodo(cobros.map((x) => ({ metodo: x.metodo, estado: x.estado, importe_cent: x.aplicado_cent })));
    return {
      ronda: { id: r.id, numero: r.numero, fecha: r.fecha, estado: r.estado, circuito: r.circuito, temporada: r.temporada },
      categorias,
      metodos: Object.entries(METODOS_CIRCUITO).map(([id, nombre]) => ({ id, nombre })),
      inscritos,
      cobros,
      totales: { ...totales(inscritos), por_metodo: porMetodo },
    };
  });
}

/**
 * POST cobros/ronda/:id/cobro · Registra un cobro de una inscripción de la ronda.
 * Idempotente por `clave`: repetir la petición (doble toque, recarga, red que se corta) devuelve el mismo cobro.
 * Orden: primero se bloquea la inscripción (dos móviles no cobran a la vez la misma) y después se mira la clave, así
 * una petición repetida que esperaba el bloqueo ve el cobro que ya se guardó.
 */
export async function cobrar({ params, body, tx, admin, actor }) {
  idValido(params.id);
  const d = val(V.cobroCircuito, body);
  if (pareceDatoBancario(d.nota)) throw new ErrorPanel(400, 'No apuntes números de tarjeta ni de cuenta en la nota.');
  const resultado = await tx(async (c) => {
    const i = await uno(c, `SELECT i.id, i.estado, i.ronda_id, i.precio_cent, ped.pagador_persona_id, r.temporada_id
      FROM inscripcion i JOIN pedido ped ON ped.id = i.pedido_id JOIN ronda r ON r.id = i.ronda_id
      WHERE i.id = $1 FOR UPDATE OF i`, [d.inscripcion_id]);
    if (!i || i.ronda_id !== params.id) throw new ErrorPanel(404, 'Esa inscripción no es de esta ronda.');

    const ya = await uno(c, `SELECT p.id, p.codigo, p.importe_cent, p.metodo, p.estado, a.inscripcion_id
      FROM pago p LEFT JOIN aplicacion_pago a ON a.pago_id = p.id WHERE p.clave_idempotencia = $1`, [d.clave]);
    if (ya) {
      if (ya.inscripcion_id !== d.inscripcion_id || ya.importe_cent !== d.importe_cent || ya.metodo !== d.metodo) {
        throw new ErrorPanel(409, 'Ese intento de cobro ya se usó con otros datos. Recarga la lista y vuelve a intentarlo.');
      }
      return { repetido: true, pago: { id: ya.id, codigo: ya.codigo, estado: ya.estado } };
    }

    if (!['pendiente_pago', 'reservada', 'pagada', 'asistio', 'no_presentado'].includes(i.estado)) {
      throw new ErrorPanel(400, `Esta inscripción está ${i.estado.replace('_', ' ')}: no se cobra.`);
    }
    const { comprometido } = await uno(c, 'SELECT inscripcion_comprometido_cent($1) AS comprometido', [i.id]);
    const error = errorImporte(d.importe_cent, i.precio_cent - comprometido);
    if (error) throw new ErrorPanel(400, error);

    const entidad = (await uno(c, 'SELECT id FROM entidad_cobradora WHERE activa_hasta IS NULL'))?.id;
    if (!entidad) throw new ErrorPanel(409, 'No hay entidad cobradora activa (Ajustes).');
    const confirmado = confirmaAlMomento(d.metodo);
    const pg = await insertarPago(c, {
      pagador: i.pagador_persona_id, entidad, actor, rondaId: i.ronda_id,
      p: { metodo: d.metodo, importe_cent: d.importe_cent, verificado: confirmado, cobrado_por: admin.nombre,
        referencia: 'Cobro en circuito', clave: d.clave, nota: d.nota },
    });
    const aplicado = await aplicarPago(c, pg.id, d.importe_cent, [i.id], actor);
    if (aplicado !== d.importe_cent) throw new ErrorPanel(409, 'El importe ya no cabe en el saldo (¿lo ha cobrado otra persona?). Recarga la lista.');
    if (confirmado) await trasCobro(c, i.pagador_persona_id, i.temporada_id);
    return { repetido: false, pago: { id: pg.id, codigo: pg.codigo, estado: confirmado ? 'confirmado' : 'pendiente_verificacion' } };
  });
  return resultado;
}

/** POST cobros/pagos/:id/anular · Anula un cobro manual con motivo. No se borra: deja de contar y queda quién y por qué. */
export async function anular({ params, body, tx, admin, actor }) {
  idValido(params.id, 'cobro');
  const d = val(V.anularCobro, body);
  return tx(async (c) => {
    const p = await uno(c, 'SELECT id, codigo, metodo, estado, pagador_persona_id, importe_cent, ronda_id FROM pago WHERE id = $1 FOR UPDATE', [params.id]);
    if (!p) throw new ErrorPanel(404, 'No existe ese cobro.');
    if (p.estado === 'anulado') return { ok: true, ya_anulado: true };
    // El operador solo anula cobros hechos en el circuito; los demás pagos manuales (Bizum o transferencias confirmadas
    // desde Ventas) los anula el propietario.
    if (admin.rol !== 'propietario' && !p.ronda_id) throw new ErrorPanel(403, 'Solo el propietario anula pagos que no se cobraron en el circuito.');
    if (p.metodo.startsWith('stripe_')) throw new ErrorPanel(400, 'Un pago de Stripe no se anula: se reembolsa desde Ventas y pagos.');
    if (!['confirmado', 'pendiente_verificacion'].includes(p.estado)) throw new ErrorPanel(400, `Ese cobro está ${p.estado.replace('_', ' ')}: no se anula.`);
    await c.query(`UPDATE pago SET estado = 'anulado', anulado_por = $2, motivo_anulacion = $3 WHERE id = $1`, [p.id, actor, d.motivo]);
    await c.query(`INSERT INTO interaccion (persona_id, tipo, resumen, ocurrida_en, admin_id, creado_por) VALUES ($1, 'nota', $2, now(), $3, $4)`,
      [p.pagador_persona_id, `Cobro ${p.codigo} (${nombreMetodo(p.metodo)}, ${(p.importe_cent / 100).toFixed(2)} €) anulado: ${d.motivo}`, admin.id, actor]);
    return { ok: true };
  });
}

/** POST cobros/ronda/:id/telefono · ¿Ya existe alguien con ese teléfono? ¿Está inscrito en esta ronda? */
export async function buscarTelefono({ params, body, tx }) {
  idValido(params.id);
  const { telefono } = val(V.buscarTelefono, body);
  return tx(async (c) => {
    const p = await uno(c, `SELECT p.id, btrim(p.nombre || ' ' || coalesce(p.apellidos, '')) AS nombre,
        (SELECT i.id FROM inscripcion i WHERE i.piloto_persona_id = p.id AND i.ronda_id = $2 AND i.estado IN ${ACTIVAS} LIMIT 1) AS inscripcion_id
      FROM persona p WHERE p.telefono = $1 AND p.estado = 'activa'`, [telefono, params.id]);
    return { telefono, persona: p ?? null };
  });
}

/**
 * POST cobros/ronda/:id/alta · Alta rápida en el circuito: persona (nueva o existente), pedido manual e inscripción de
 * carrera suelta con el precio vigente de la tarifa. Si es menor, paga su tutor (queda la tutela).
 * Duplicados: si el teléfono ya existe y no se indica persona_id, responde 409 con esa persona para usarla.
 */
export async function alta({ params, body, tx, actor }) {
  idValido(params.id);
  const d = val(V.altaCircuito, body);
  return tx(async (c) => {
    const r = await rondaDe(c, params.id);
    if (r.estado === 'cancelada') throw new ErrorPanel(400, 'La ronda está cancelada.');

    let piloto;
    if (d.persona_id) {
      piloto = (await uno(c, `SELECT id FROM persona WHERE id = $1 AND estado = 'activa'`, [d.persona_id]))?.id;
      if (!piloto) throw new ErrorPanel(404, 'No existe esa persona.');
    } else {
      const existe = await uno(c, `SELECT id, btrim(nombre || ' ' || coalesce(apellidos, '')) AS nombre FROM persona WHERE telefono = $1`, [d.telefono]);
      if (existe) throw new ErrorPanel(409, `Ese teléfono ya es de ${existe.nombre}.`, { duplicado: existe });
      piloto = (await buscarOCrearPersona(c, { nombreCompleto: d.nombre, telefono: d.telefono, origen: 'alta_manual', creadoPor: actor })).id;
      await c.query(`INSERT INTO atribucion (persona_id, canal, creado_por) VALUES ($1, 'circuito', $2)`, [piloto, actor]);
    }
    const yaInscrita = await uno(c, `SELECT id FROM inscripcion WHERE piloto_persona_id = $1 AND ronda_id = $2 AND estado IN ${ACTIVAS} LIMIT 1`, [piloto, r.id]);
    if (yaInscrita) throw new ErrorPanel(409, 'Ya está inscrito en esta ronda.', { inscripcion_id: yaInscrita.id });

    let pagador = piloto;
    if (d.tutor) {
      pagador = d.tutor.persona_id
        ? (await uno(c, `SELECT id FROM persona WHERE id = $1 AND estado = 'activa'`, [d.tutor.persona_id]))?.id
        : (await buscarOCrearPersona(c, { nombreCompleto: d.tutor.nombre, telefono: d.tutor.telefono, origen: 'alta_manual', creadoPor: actor })).id;
      if (!pagador) throw new ErrorPanel(404, 'No existe el tutor indicado.');
      if (pagador === piloto) throw new ErrorPanel(400, 'El tutor tiene que ser otra persona.');
      await c.query(`INSERT INTO tutela (menor_persona_id, tutor_persona_id, relacion, creado_por) VALUES ($1, $2, $3, $4)
        ON CONFLICT (menor_persona_id, tutor_persona_id) DO NOTHING`, [piloto, pagador, d.tutor.relacion, actor]);
    }

    const producto = await uno(c, `SELECT id, precio_vigente_cent(id) AS precio FROM producto WHERE temporada_id = $1 AND codigo = 'carrera_suelta' AND activo`, [r.temporada_id]);
    if (!producto?.precio) throw new ErrorPanel(409, 'No hay precio vigente de carrera suelta en la tarifa.');
    let categoriaId = null;
    if (d.categoria) {
      categoriaId = (await uno(c, 'SELECT id FROM categoria WHERE temporada_id = $1 AND codigo = $2', [r.temporada_id, d.categoria]))?.id;
      if (!categoriaId) throw new ErrorPanel(400, 'Esa categoría no existe en la temporada.');
    }
    const pedido = await uno(c, `INSERT INTO pedido (temporada_id, pagador_persona_id, origen, subtotal_cent, total_cent, creado_por)
      VALUES ($1, $2, 'manual', $3, $3, $4) RETURNING id`, [r.temporada_id, pagador, producto.precio, actor]);
    const insc = await uno(c, `INSERT INTO inscripcion (pedido_id, piloto_persona_id, ronda_id, producto_id, precio_cent, categoria_id, categoria_origen, creado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, codigo, sobrecupo`,
    [pedido.id, piloto, r.id, producto.id, producto.precio, categoriaId, categoriaId ? 'por_peso' : 'pendiente', actor]);
    return { inscripcion_id: insc.id, codigo: insc.codigo, precio_cent: producto.precio, sobrecupo: insc.sobrecupo };
  });
}

const ESTADO = { pagado: 'Pagado', parcial: 'Parcial', pendiente: 'Pendiente' };
const eur = (cent) => (Number(cent || 0) / 100).toFixed(2).replace('.', ',');
// Celda de CSV sin fórmulas: un texto que empieza por = + - @ (un nombre escrito en el formulario, por ejemplo) se
// abriría en Excel como fórmula; se le antepone un apóstrofo.
const FORMULA = /^[=+\-@\t\r]/;
const celda = (v) => { const t = String(v ?? ''); return csv(FORMULA.test(t) ? `'${t}` : t); };
const madrid = (v) => (v ? new Date(v).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }) : '');

/** GET cobros/ronda/:id/exportar?tipo=inscritos|cobros · CSV (separador ;, con BOM para Excel). */
export async function exportar({ params, url, tx }) {
  idValido(params.id);
  const tipo = url.searchParams.get('tipo') === 'cobros' ? 'cobros' : 'inscritos';
  const { r, datos } = await tx(async (c) => {
    const r = await rondaDe(c, params.id);
    return { r, datos: tipo === 'cobros' ? await cobrosDe(c, r.id) : await inscritosDe(c, r.id) };
  });
  const [cab, fila] = tipo === 'cobros'
    ? [['Código', 'Fecha', 'Piloto', 'Inscripción', 'Método', 'Estado', 'Importe del pago (€)', 'Aplicado a esta ronda (€)', 'En el circuito', 'Registrado por', 'Cobrado por', 'Nota', 'Anulado por', 'Motivo de anulación'],
      (x) => [x.codigo, madrid(x.fecha), x.piloto, x.inscripcion, nombreMetodo(x.metodo), x.estado.replace(/_/g, ' '), eur(x.importe_cent), eur(x.aplicado_cent),
        x.en_circuito ? 'sí' : 'no', x.registrado_por, x.cobrado_por, x.nota, x.anulado_por, x.motivo_anulacion]]
    : [['Inscripción', 'Dorsal', 'Piloto', 'Teléfono', 'Paga', 'Teléfono de quien paga', 'Categoría', 'Producto', 'Estado', 'Precio (€)', 'Pagado (€)', 'Crédito (€)', 'Por verificar (€)', 'Saldo (€)'],
      (x) => [x.codigo, x.dorsal, x.piloto, x.telefono, x.paga_otra_persona ? x.pagador : '', x.paga_otra_persona ? x.pagador_telefono : '', x.categoria, x.producto,
        ESTADO[x.estado], eur(x.precio_cent), eur(x.pagado_cent), eur(x.credito_cent), eur(x.por_verificar_cent), eur(x.saldo_cent)]];
  const lineas = [cab.map(celda).join(';'), ...datos.map((x) => fila(x).map(celda).join(';'))];
  const nombre = `rukc-${r.temporada}-r${r.numero}-${tipo}-${new Date().toISOString().slice(0, 10)}`;
  return new Response(`﻿${lineas.join('\r\n')}\r\n`, { headers: {
    'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}.csv"`, 'Cache-Control': 'no-store' } });
}
