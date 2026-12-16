// Calendario de la temporada en formato iCalendar (.ics): el piloto lo añade una vez a Google Calendar,
// al calendario del iPhone o a Outlook y le salen todas las rondas. Si se suscribe al enlace, se actualiza solo.
import type { Temporada } from './types.ts';
import { urlRonda } from './format.ts';

const SITIO = 'https://raceupkc.com';

/** Escapa el texto según RFC 5545 (barra, punto y coma, coma y saltos de línea). */
export const escaparIcs = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Corta las líneas de más de 75 octetos (RFC 5545 §3.1) sin partir caracteres. */
export function plegar(linea: string): string {
  const out: string[] = [];
  let actual = '', bytes = 0;
  for (const ch of linea) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(actual); actual = ''; bytes = 0; }
    actual += ch; bytes += b;
  }
  out.push(actual);
  return out.join('\r\n ');
}

const fechaIcs = (iso: string) => iso.replace(/-/g, '');
const diaSiguiente = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);

export function icsTemporada(t: Temporada, ahora = new Date()): string {
  const sello = ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RUKC//Temporada 2//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:RUKC · Temporada 2',
    'X-WR-TIMEZONE:Europe/Madrid',
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
  ];
  for (const r of t.rondas) {
    const final = r.ronda === t.rondas.length;
    const url = r.estado === 'disputada' ? `${SITIO}${urlRonda(r)}` : `${SITIO}/season-2#calendario`;
    const desc = r.estado === 'disputada'
      ? `Resultados: ${url}`
      : `Ronda ${r.ronda} de ${t.rondas.length} de la Temporada 2 de RUKC. La hora exacta llega por WhatsApp. Reserva tu plaza: ${SITIO}/inscripcion`;
    lineas.push(
      'BEGIN:VEVENT',
      `UID:rukc-t2-r${r.ronda}@raceupkc.com`,
      `DTSTAMP:${sello}`,
      `DTSTART;VALUE=DATE:${fechaIcs(r.fecha)}`,
      `DTEND;VALUE=DATE:${fechaIcs(diaSiguiente(r.fecha))}`,
      `SUMMARY:${escaparIcs(`RUKC R${r.ronda} · ${r.circuito}${final ? ' · Final y gala' : ''}`)}`,
      `LOCATION:${escaparIcs(r.circuito)}`,
      `DESCRIPTION:${escaparIcs(desc)}`,
      `URL:${url}`,
      `STATUS:${r.estado === 'cancelada' ? 'CANCELLED' : 'CONFIRMED'}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n') + '\r\n';
}
