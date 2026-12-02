// Landing de anuncios: qué ronda anuncia (por fecha y con el cambio adelantado desde el panel) y qué plazas enseña.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error: módulo JavaScript sin tipos
import * as L from '../lib/landing.js';

const RONDAS = [
  { numero: 2, fecha: '2026-11-22', estado: 'celebrada', circuito: 'Karting Campillos' },
  { numero: 3, fecha: '2026-12-12', estado: 'programada', circuito: 'Kart&Fun Málaga' },
  { numero: 4, fecha: '2027-02-06', estado: 'programada', circuito: 'Karting del Sol' },
  { numero: 5, fecha: '2027-03-13', estado: 'programada', circuito: 'Kart&Fun Málaga' },
];
const madrid = (fechaHora: string) => new Date(`${fechaHora}+01:00`); // diciembre-marzo: hora de invierno (UTC+1)
const num = (r: { numero: number } | null) => r?.numero ?? null;

test('ronda: la primera programada cuya fecha no ha pasado', () => {
  assert.equal(num(L.rondaLanding(RONDAS, madrid('2026-12-02T10:00'))), 3);
});

test('ronda: el día de la carrera todavía sale; al día siguiente pasa sola a la siguiente', () => {
  assert.equal(num(L.rondaLanding(RONDAS, madrid('2026-12-12T23:59'))), 3);
  assert.equal(num(L.rondaLanding(RONDAS, madrid('2026-12-13T00:00'))), 4);
});

test('ronda: con el cambio adelantado, sale la siguiente desde ese momento', () => {
  const rondas = RONDAS.map((r) => (r.numero === 3 ? { ...r, landing_hasta: madrid('2026-12-08T23:59').toISOString() } : r));
  assert.equal(num(L.rondaLanding(rondas, madrid('2026-12-08T23:58'))), 3);
  assert.equal(num(L.rondaLanding(rondas, madrid('2026-12-08T23:59'))), 4);
});

test('ronda: canceladas y celebradas no salen; aplazadas sí, por su fecha nueva', () => {
  const rondas = [
    { numero: 3, fecha: '2026-12-12', estado: 'cancelada' },
    { numero: 4, fecha: '2027-02-20', estado: 'aplazada' },
    { numero: 5, fecha: '2027-03-13', estado: 'programada' },
  ];
  assert.equal(num(L.rondaLanding(rondas, madrid('2026-12-02T10:00'))), 4);
});

test('ronda: si no queda ninguna, null', () => {
  assert.equal(L.rondaLanding(RONDAS, madrid('2027-04-01T10:00')), null);
});

test('plazas: quedan las libres reales con un tope del 18 % del total', () => {
  assert.deepEqual(L.plazasVisibles(100, 60), { total: 100, libres: 60, quedan: 18, ocupadas: 82 });
  assert.equal(L.plazasVisibles(50, 40).quedan, 9);
  assert.equal(L.plazasVisibles(60, 60).quedan, 11);
});

test('plazas: si quedan menos libres que el tope, enseña las reales; nunca negativas ni más que el total', () => {
  assert.equal(L.plazasVisibles(100, 5).quedan, 5);
  assert.deepEqual(L.plazasVisibles(60, -3), { total: 60, libres: 0, quedan: 0, ocupadas: 60 });
  assert.equal(L.plazasVisibles(10, 50).libres, 10);
  assert.deepEqual(L.plazasVisibles(0, 0), { total: 0, libres: 0, quedan: 0, ocupadas: 0 });
});

test('textos: fecha, cierre (martes anterior) y nombre corto del circuito', () => {
  const d = L.datosLanding({ numero: 3, fecha: '2026-12-12', circuito: 'Kart&Fun Málaga', plazas: 60, libres: 30 });
  assert.equal(d.codigo, 'R3');
  assert.equal(d.fecha_larga, 'sábado 12 de diciembre');
  assert.equal(d.fecha_corta, 'sáb 12 dic');
  assert.equal(d.cierre, '2026-12-08');
  assert.equal(d.cierre_largo, 'martes 8 de diciembre');
  assert.equal(d.cierre_corto, 'martes 8 dic');
  assert.equal(d.circuito_corto, 'K&F Málaga');
  assert.equal(L.circuitoCorto('Karting Campillos'), 'Campillos');
  assert.equal(L.circuitoCorto('Karting del Sol'), 'Karting del Sol');
});

test('cierre: si la carrera es martes, el martes de la semana anterior', () => {
  assert.equal(L.martesAnterior('2026-12-15'), '2026-12-08');
});
