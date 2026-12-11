// Evolución del campeonato. Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evolucion, separarEtiquetas } from '../src/lib/season/evolucion.ts';
import type { Resultado, Ronda, Temporada } from '../src/lib/season/types.ts';

const ronda = (n: number, estado: Ronda['estado'] = 'disputada') =>
  ({ ronda: n, fecha: `2026-1${n}-01`, circuito: 'Mijas', estado, carrera: 'completa', nota: '', fotos: '', videos: [] }) as Ronda;
const res = (ronda: number, dorsal: number, posicion: number): Resultado => ({
  ronda, categoria: 'Ligeros', dorsal, posicion, finaliza: true, pole: false, vueltaRapida: false,
  constancia: false, pierdeBonus: false, dsq: false, salida: null, mejorVuelta: '',
});
const temporada = (rondas: Ronda[], resultados: Resultado[]) => ({
  config: { descarte: 'no', aviso: '' }, rondas, resultados,
  pilotos: [{ dorsal: 1, nombre: 'Ana', categoria: 'Ligeros' }, { dorsal: 2, nombre: 'Luis', categoria: 'Ligeros' }],
  sanciones: [], menciones: [], media: [], demo: true,
}) as Temporada;

test('evolución: puntos acumulados por ronda, en el orden de la clasificación', () => {
  const t = temporada([ronda(1), ronda(2), ronda(3, 'programada')], [res(1, 1, 1), res(1, 2, 2), res(2, 2, 1)]);
  const e = evolucion(t, 'Ligeros');
  assert.ok(e);
  assert.deepEqual(e.rondas, [1, 2]);
  assert.deepEqual(e.series.map((s) => [s.dorsal, s.acumulado]), [[2, [20, 45]], [1, [25, 25]]]);
  assert.equal(e.max, 45);
});

test('evolución: con una sola ronda disputada no hay gráfico', () => {
  const t = temporada([ronda(1), ronda(2, 'programada')], [res(1, 1, 1)]);
  assert.equal(evolucion(t, 'Ligeros'), null);
});

test('etiquetas: se separan sin cambiar el orden y sin salirse', () => {
  assert.deepEqual(separarEtiquetas([10, 12, 50], 14, 0, 100), [10, 24, 50]);
  assert.deepEqual(separarEtiquetas([98, 99], 14, 0, 100), [86, 100]);
  assert.deepEqual(separarEtiquetas([40, 30], 14, 0, 100), [44, 30]);
});
