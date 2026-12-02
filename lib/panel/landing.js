// Landing de anuncios en el panel (Rondas): qué ronda anuncia ahora, con qué plazas, y adelantar el cambio a la
// siguiente (al momento o en una fecha concreta, por ejemplo el cierre de inscripción si se acaban las plazas).
import { ErrorPanel } from '../admin.js';
import { consulta } from '../db.js';
import { hoyMadrid, martesAnterior, quitadaDeLanding } from '../landing.js';
import { leerLanding, rondasConLanding } from '../landing-datos.js';
import * as V from '../validacion/panel.js';

/** ¿Está aplicada la migración 0019 (ronda.landing_hasta)? */
async function hayColumna() {
  try {
    await consulta('SELECT landing_hasta FROM ronda LIMIT 0');
    return true;
  } catch (e) {
    if (e.code === '42703') return false;
    throw e;
  }
}

const iso = (v) => (v instanceof Date ? v.toISOString() : v ?? null);

export async function estado() {
  const ahora = new Date();
  const hoy = hoyMadrid(ahora);
  const [migracion, actual, rondas] = await Promise.all([hayColumna(), leerLanding(consulta, ahora), rondasConLanding(consulta)]);
  return {
    migracion,
    actual: actual && { ...actual, landing_hasta: iso(actual.landing_hasta) },
    rondas: rondas
      .filter((r) => ['programada', 'aplazada'].includes(r.estado) && r.fecha >= hoy)
      .map((r) => ({
        id: r.id, numero: r.numero, fecha: r.fecha, circuito: r.circuito, estado: r.estado,
        cierre: martesAnterior(r.fecha),
        landing_hasta: iso(r.landing_hasta),
        quitada: quitadaDeLanding(r, ahora),
        en_landing: actual?.numero === r.numero,
      })),
  };
}

export async function programar({ params, body, tx }) {
  const d = V.validar(V.landingRonda, body, ErrorPanel);
  if (!(await hayColumna())) throw new ErrorPanel(409, 'Falta aplicar la migración 0019 en la base de datos.');
  const valor = d.cuando === 'ahora' ? 'now()' : d.cuando === 'quitar' ? 'NULL' : `($2::timestamp AT TIME ZONE 'Europe/Madrid')`;
  const r = await tx((c) => c.query(
    `UPDATE ronda SET landing_hasta = ${valor} WHERE id = $1 AND estado IN ('programada', 'aplazada')`,
    d.cuando === 'fecha' ? [params.id, d.fecha_hora.replace('T', ' ')] : [params.id]));
  if (!r.rowCount) throw new ErrorPanel(404, 'Esa ronda no existe o ya no está programada.');
  return { ok: true };
}
