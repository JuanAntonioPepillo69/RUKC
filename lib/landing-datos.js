// Lee de la base de datos la ronda de la landing de anuncios y sus plazas. Lo usan api/landing.js y el panel.
import { datosLanding, rondaLanding } from './landing.js';

const RONDAS = (conLanding) => `SELECT r.id, r.numero, r.fecha::text AS fecha, r.estado, c.nombre AS circuito,
       ${conLanding ? 'r.landing_hasta' : 'NULL::timestamptz AS landing_hasta'}
  FROM ronda r JOIN circuito c ON c.id = r.circuito_id
  WHERE r.temporada_id = (SELECT id FROM temporada WHERE estado IN ('abierta', 'en_curso') ORDER BY inicio DESC NULLS LAST LIMIT 1)
  ORDER BY r.fecha, r.numero`;

/** Rondas de la temporada vigente con landing_hasta (null si la migración 0019 aún no está aplicada). */
export async function rondasConLanding(q) {
  try {
    return await q(RONDAS(true));
  } catch (e) {
    if (e.code !== '42703') throw e; // columna inexistente: se despliega el código antes que la migración
    return q(RONDAS(false));
  }
}

/** Plazas de una ronda: total publicado (todas las categorías) y libres (solo en categorías con la inscripción abierta). */
export async function plazasRonda(q, rondaId) {
  const cupos = await q(`SELECT plazas, libres, estado_cupo FROM v_parrilla WHERE ronda_id = $1`, [rondaId]);
  return {
    plazas: cupos.reduce((s, c) => s + Number(c.plazas), 0),
    libres: cupos.reduce((s, c) => s + (c.estado_cupo === 'abierta' ? Math.max(0, Number(c.libres)) : 0), 0),
  };
}

/** Datos de la ronda que anuncia la landing ahora mismo, o null si no queda ninguna. `q(texto, params) → filas`. */
export async function leerLanding(q, ahora = new Date()) {
  const r = rondaLanding(await rondasConLanding(q), ahora);
  if (!r) return null;
  return { ...datosLanding({ ...r, ...(await plazasRonda(q, r.id)) }), landing_hasta: r.landing_hasta ?? null };
}
