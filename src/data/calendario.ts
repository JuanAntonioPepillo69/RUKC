// Calendario oficial de la Temporada 2 (reglamento v1.1, Art. 70, con la R5 y la R7 corregidas).
// Lo usa el hero. La página de la temporada leerá los resultados desde Google Sheets.
export const CIRCUITOS = {
  mijas: { nombre: 'Karting Mijas', corto: 'Mijas' },
  campillos: { nombre: 'Karting Campillos', corto: 'Campillos' },
  kfmalaga: { nombre: 'Kart&Fun Málaga', corto: 'K&F Málaga' },
  delsol: { nombre: 'Karting del Sol', corto: 'Karting del Sol' },
  kfestepona: { nombre: 'Kart&Fun Estepona', corto: 'K&F Estepona' },
} as const;

export type CircuitoId = keyof typeof CIRCUITOS;

// hora: hora de la carrera, solo cuando está confirmada. cierre: último día de inscripción (hasta las 23:59 de Madrid);
// si no se indica, es el miércoles anterior a la carrera (regla general, ver cierreDe).
export type RondaCalendario = { ronda: number; fecha: string; circuito: CircuitoId; nota?: string; hora?: string; cierre?: string };

export const RONDAS: RondaCalendario[] = [
  { ronda: 1, fecha: '2026-10-17', circuito: 'mijas' },
  { ronda: 2, fecha: '2026-11-22', circuito: 'campillos' },
  { ronda: 3, fecha: '2026-12-12', circuito: 'kfmalaga', hora: '12:00', cierre: '2026-12-10' },
  { ronda: 4, fecha: '2027-02-06', circuito: 'delsol' },
  { ronda: 5, fecha: '2027-03-13', circuito: 'kfmalaga' },
  { ronda: 6, fecha: '2027-04-24', circuito: 'kfestepona' },
  { ronda: 7, fecha: '2027-06-05', circuito: 'mijas' },
  { ronda: 8, fecha: '2027-07-03', circuito: 'campillos', nota: 'Final y gala' },
];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaCorta = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES[m - 1]}`;
};

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const utc = (iso: string) => new Date(`${iso}T12:00:00Z`);

/** Miércoles anterior a una fecha "YYYY-MM-DD" (regla general de cierre de inscripción). */
export function miercolesAnterior(iso: string) {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() - (((d.getUTCDay() - 3 + 7) % 7) || 7));
  return d.toISOString().slice(0, 10);
}

/** Último día de inscripción de una ronda (se cierra a las 23:59, hora de Madrid). */
export const cierreDe = (r: RondaCalendario) => r.cierre ?? miercolesAnterior(r.fecha);

/** Instante del cierre: 23:59:59 de Madrid del día de cierre (diciembre a marzo +01:00, abril a octubre +02:00). */
export function finDeCierre(r: RondaCalendario) {
  const dia = cierreDe(r);
  const mes = Number(dia.slice(5, 7));
  return `${dia}T23:59:59${mes >= 4 && mes <= 10 ? '+02:00' : '+01:00'}`;
}

/** Próxima ronda cuya inscripción no ha cerrado a la fecha dada ("YYYY-MM-DD", por defecto hoy en Madrid). */
export function proximaRonda(hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })) {
  return RONDAS.find((r) => cierreDe(r) >= hoy) ?? null;
}

/** "2026-12-12" → { dia: 'sábado', num: 12, mes: 'diciembre', corto: 'sáb 12 dic' } */
export function partesFecha(iso: string) {
  const d = utc(iso);
  return { dia: DIAS[d.getUTCDay()], num: d.getUTCDate(), mes: MESES_LARGOS[d.getUTCMonth()], corto: `${DIAS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}` };
}
