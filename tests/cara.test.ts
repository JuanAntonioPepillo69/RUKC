// Cara a cara entre pilotos. Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caraACara, lineasCategoria } from '../src/lib/season/cara.ts';
import type { Resultado, Ronda, Temporada } from '../src/lib/season/types.ts';

const ronda = (n: number) => ({ ronda: n, fecha: `2026-1${n}-01`, circuito: `C${n}`, estado: 'disputada', carrera: 'completa', nota: '', fotos: '', videos: [] }) as Ronda;
const res = (ronda: number, dorsal: number, posicion: number | null, mejorVuelta = '', extra: Partial<Resultado> = {}): Resultado => ({
  ronda, categoria: 'Ligeros', dorsal, posicion, finaliza: posicion !== null, pole: false, vueltaRapida: false,
  constancia: false, pierdeBonus: false, dsq: false, salida: null, mejorVuelta, ...extra,
});

const t = {
  config: { descarte: 'no', aviso: '' },
  rondas: [ronda(1), ronda(2), ronda(3)],
  resultados: [
    res(1, 1, 1, '58.100'), res(1, 2, 2, '58.000'),
    res(2, 1, 3, '1:24.500'), res(2, 2, 1, '1:24.900'), res(2, 3, 2),
    res(3, 1, null), res(3, 3, 1),
  ],
  pilotos: [1, 2, 3].map((d) => ({ dorsal: d, nombre: `P${d}`, categoria: 'Ligeros' })),
  sanciones: [], menciones: [], media: [], demo: false,
} as unknown as Temporada;

test('líneas de la categoría: una por piloto con sus rondas', () => {
  const l = lineasCategoria(t, 'Ligeros');
  assert.deepEqual(l.map((x) => x.dorsal), [1, 2, 3]);
  assert.deepEqual(Object.keys(l[0].rondas), ['1', '2', '3']);
  assert.equal(l[0].rondas[1].puntos, 25);
});

test('cara a cara: rondas en común, quién quedó delante y quién hizo mejor vuelta', () => {
  const [p1, p2, p3] = lineasCategoria(t, 'Ligeros');
  const c = caraACara(p1, p2);
  assert.equal(c.comunes, 2);
  assert.deepEqual([c.delanteA, c.delanteB], [1, 1]);
  assert.deepEqual([c.vueltaA, c.vueltaB], [1, 1]);
  assert.equal(c.puntosA, 25 + 16);
  // Quien no se clasifica queda detrás; sin tiempos no hay vuelta más rápida
  const d = caraACara(p1, p3);
  assert.deepEqual(d.filas.map((f) => [f.ronda, f.delante, f.vueltaMasRapida]), [[2, 'b', null], [3, 'b', null]]);
});
