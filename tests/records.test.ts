// Récords de vuelta por circuito. Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsCircuito, tiempoMs } from '../src/lib/season/records.ts';
import type { Resultado, Ronda, Temporada } from '../src/lib/season/types.ts';

const ronda = (n: number, circuito: string, estado: Ronda['estado'] = 'disputada') =>
  ({ ronda: n, fecha: `2026-1${n}-01`, circuito, estado, carrera: 'completa', nota: '', fotos: '', videos: [] }) as Ronda;
const res = (ronda: number, dorsal: number, mejorVuelta: string, extra: Partial<Resultado> = {}): Resultado => ({
  ronda, categoria: 'Ligeros', dorsal, posicion: 1, finaliza: true, pole: false, vueltaRapida: false,
  constancia: false, pierdeBonus: false, dsq: false, salida: null, mejorVuelta, ...extra,
});

test('tiempos de vuelta: con y sin minutos, con coma; lo que no es un tiempo da null', () => {
  assert.equal(tiempoMs('1:23.993'), 83993);
  assert.equal(tiempoMs('58.023'), 58023);
  assert.equal(tiempoMs('58,5'), 58500);
  assert.equal(tiempoMs(''), null);
  assert.equal(tiempoMs('NC'), null);
});

test('récord por circuito: la vuelta más rápida entre todas las rondas y categorías; sin DSQ', () => {
  const t = {
    config: { descarte: 'no', aviso: '' },
    rondas: [ronda(1, 'Mijas'), ronda(2, 'Campillos'), ronda(3, 'Mijas')],
    resultados: [
      res(1, 1, '58.023'), res(1, 2, '57.990', { dsq: true }), res(1, 3, '58.837', { categoria: 'Pesados' }),
      res(2, 1, '1:24.000'), res(2, 3, '1:23.849', { categoria: 'Pesados' }),
      res(3, 2, '57.999'),
    ],
    pilotos: [{ dorsal: 1, nombre: 'Uno', categoria: 'Ligeros' }, { dorsal: 2, nombre: 'Dos', categoria: 'Ligeros' }, { dorsal: 3, nombre: 'Tres', categoria: 'Pesados' }],
    sanciones: [], menciones: [], media: [], demo: false,
  } as unknown as Temporada;
  const r = recordsCircuito(t);
  assert.deepEqual(r.map((x) => [x.circuito, x.tiempo, x.dorsal, x.ronda]), [['Campillos', '1:23.849', 3, 2], ['Mijas', '57.999', 2, 3]]);
  assert.equal(r[0].categoria, 'Pesados');
});
