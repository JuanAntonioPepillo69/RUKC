// Calendario .ics de la temporada. Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escaparIcs, icsTemporada, plegar } from '../src/lib/season/ics.ts';
import type { Ronda, Temporada } from '../src/lib/season/types.ts';

const ronda = (n: number, fecha: string, circuito: string, estado: Ronda['estado'] = 'programada') =>
  ({ ronda: n, fecha, circuito, estado, carrera: 'completa', nota: '', fotos: '', videos: [] }) as Ronda;
const t = (rondas: Ronda[]) => ({ config: { descarte: 'no', aviso: '' }, rondas, resultados: [], pilotos: [], sanciones: [], menciones: [], media: [], demo: false }) as Temporada;

test('un evento de día completo por ronda, con UID estable y fin al día siguiente', () => {
  const ics = icsTemporada(t([ronda(1, '2026-10-17', 'Karting Mijas', 'disputada'), ronda(2, '2026-12-31', 'Kart&Fun Málaga')]), new Date('2026-12-12T03:00:00Z'));
  assert.equal(ics.match(/BEGIN:VEVENT/g)!.length, 2);
  assert.match(ics, /UID:rukc-t2-r1@raceupkc\.com/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(ics, /DTSTAMP:20261212T030000Z/);
  assert.match(ics, /URL:https:\/\/raceupkc\.com\/season-2\/r1-karting-mijas/);
  assert.match(ics, /SUMMARY:RUKC R2 · Kart&Fun Málaga · Final y gala/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'todas las líneas terminan en CRLF');
});

test('escapa comas y punto y coma, y pliega las líneas largas sin pasar de 75 octetos', () => {
  assert.equal(escaparIcs('a,b;c\nd'), 'a\\,b\\;c\\nd');
  const larga = 'DESCRIPTION:' + 'ñ'.repeat(80);
  const plegada = plegar(larga);
  for (const l of plegada.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
  assert.equal(plegada.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join(''), larga);
});

test('una ronda cancelada sale como CANCELLED', () => {
  assert.match(icsTemporada(t([ronda(4, '2027-02-06', 'Karting del Sol', 'cancelada')])), /STATUS:CANCELLED/);
});
