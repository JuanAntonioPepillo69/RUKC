// Datos estructurados de la temporada (schema.org). Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventoRonda, grafoPortada, grafoTemporada } from '../src/lib/season/jsonld.ts';
import type { Ronda, Temporada } from '../src/lib/season/types.ts';

const ronda = (n: number, fecha: string, extra: Partial<Ronda> = {}): Ronda => ({
  ronda: n, fecha, circuito: 'Kart&Fun Málaga', estado: 'programada', carrera: 'completa', nota: '', fotos: '', videos: [], ...extra,
} as Ronda);
const t = (rondas: Ronda[]): Temporada => ({
  config: { descarte: 'no', aviso: '' }, rondas, resultados: [], pilotos: [], sanciones: [], menciones: [], media: [], demo: false,
} as Temporada);

test('ronda programada: SportsEvent con la oferta de reserva a 99 € y la localidad del circuito', () => {
  const r = ronda(3, '2026-12-12');
  const e = eventoRonda(t([r]), r, '2026-12-01') as any;
  assert.equal(e['@type'], 'SportsEvent');
  assert.equal(e.startDate, '2026-12-12');
  assert.equal(e.location.address.addressLocality, 'Málaga');
  assert.equal(e.offers.price, 99);
  assert.equal(e.offers.url, 'https://raceupkc.com/inscripcion');
});

test('ronda disputada: enlaza sus resultados y su imagen, sin oferta', () => {
  const r = ronda(2, '2026-11-22', { estado: 'disputada', circuito: 'Karting Campillos' });
  const e = eventoRonda(t([r]), r, '2026-12-01') as any;
  assert.equal(e.url, 'https://raceupkc.com/season-2/r2-karting-campillos');
  assert.equal(e.image, 'https://raceupkc.com/og/season-2/r2-karting-campillos.png');
  assert.equal(e.offers, undefined);
});

test('ronda cancelada o aplazada: estado del evento de schema.org', () => {
  assert.match((eventoRonda(t([]), ronda(4, '2027-02-06', { estado: 'cancelada' })) as any).eventStatus, /EventCancelled$/);
  assert.match((eventoRonda(t([]), ronda(4, '2027-02-06', { estado: 'aplazada' })) as any).eventStatus, /EventPostponed$/);
});

test('portada: organización, web y solo las rondas que aún se pueden reservar', () => {
  const rs = [ronda(1, '2026-10-17', { estado: 'disputada' }), ronda(3, '2026-12-12'), ronda(4, '2027-02-06')];
  const g = grafoPortada(t(rs), '2026-12-13') as any;
  const eventos = g['@graph'].filter((x: any) => x['@type'] === 'SportsEvent');
  assert.deepEqual(eventos.map((x: any) => x.startDate), ['2027-02-06']);
  assert.ok(g['@graph'].some((x: any) => x['@type'] === 'SportsOrganization'));
  assert.equal(grafoTemporada(t(rs), '2026-12-13')['@graph'].length, 4);
});
