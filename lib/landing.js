// Ronda que anuncia la landing de anuncios y plazas que enseña. Funciones puras (sin base de datos): las usan
// api/landing.js (datos en vivo), el panel (Rondas) y la generación de la página (valores de partida).
//
// Qué ronda sale: la primera programada o aplazada cuya fecha no ha pasado (el día de la carrera todavía sale; al día
// siguiente pasa sola a la siguiente) y que no se ha quitado a mano. Desde el panel se puede adelantar el cambio
// (ronda.landing_hasta): al momento o en una fecha concreta, por ejemplo el cierre de inscripción si se acaban las plazas.

/** "Quedan X": las libres reales, pero como mucho este porcentaje del total publicado (100 → 18, 50 → 9). */
export const PROPORCION_QUEDAN = 0.18;

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const fechaIso = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const dia = (iso) => new Date(`${fechaIso(iso)}T12:00:00Z`);

/** Fecha de hoy en Madrid, "AAAA-MM-DD". */
export function hoyMadrid(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}

/** Martes anterior a la ronda: cierre de inscripción (la misma regla que usa el bot). */
export function martesAnterior(iso) {
  const d = dia(iso);
  d.setUTCDate(d.getUTCDate() - (((d.getUTCDay() - 2 + 7) % 7) || 7));
  return d.toISOString().slice(0, 10);
}

/** "2026-12-12" → "sábado 12 de diciembre" */
export function fechaLarga(iso) {
  const d = dia(iso);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/** "2026-12-12" → "sáb 12 dic" */
export function fechaCorta(iso) {
  const d = dia(iso);
  return `${DIAS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MESES[d.getUTCMonth()].slice(0, 3)}`;
}

/** "Kart&Fun Málaga" → "K&F Málaga"; "Karting Campillos" → "Campillos"; "Karting del Sol" se queda igual. */
export const circuitoCorto = (nombre) => String(nombre).replace(/^Kart&Fun /, 'K&F ').replace(/^Karting (?!del )/, '');

const activa = (r) => ['programada', 'aplazada'].includes(r.estado ?? 'programada');
/** Se ha quitado de la landing a mano (landing_hasta ya cumplido). */
export const quitadaDeLanding = (r, ahora = new Date()) => Boolean(r.landing_hasta) && new Date(r.landing_hasta) <= ahora;

/**
 * Ronda que anuncia la landing. `rondas`: [{ numero, fecha, estado?, landing_hasta? }] (fecha "AAAA-MM-DD").
 * Devuelve la ronda elegida o null si no queda ninguna.
 */
export function rondaLanding(rondas, ahora = new Date()) {
  const hoy = hoyMadrid(ahora);
  return rondas
    .filter((r) => activa(r) && fechaIso(r.fecha) >= hoy && !quitadaDeLanding(r, ahora))
    .sort((a, b) => fechaIso(a.fecha).localeCompare(fechaIso(b.fecha)) || a.numero - b.numero)[0] ?? null;
}

/** Plazas que enseña la landing: el total publicado y "quedan" (libres reales con el tope de PROPORCION_QUEDAN). */
export function plazasVisibles(plazas, libres) {
  const total = Math.max(0, Math.round(Number(plazas) || 0));
  const reales = Math.min(total, Math.max(0, Math.round(Number(libres) || 0)));
  const tope = total ? Math.max(1, Math.round(total * PROPORCION_QUEDAN)) : 0;
  const quedan = Math.min(reales, tope);
  return { total, libres: reales, quedan, ocupadas: total - quedan };
}

/** Todo lo que la landing necesita de una ronda: textos y plazas. */
export function datosLanding({ numero, fecha, circuito, plazas, libres }) {
  const iso = fechaIso(fecha);
  const cierre = martesAnterior(iso);
  return {
    numero,
    codigo: `R${numero}`,
    fecha: iso,
    fecha_larga: fechaLarga(iso),
    fecha_corta: fechaCorta(iso),
    circuito,
    circuito_corto: circuitoCorto(circuito),
    cierre,
    cierre_largo: fechaLarga(cierre),
    cierre_corto: fechaCorta(cierre).replace(/^(\S+)/, DIAS[dia(cierre).getUTCDay()]),
    plazas: plazasVisibles(plazas, libres),
  };
}
