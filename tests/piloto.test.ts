// Fichas públicas de piloto. Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichaPiloto, fichasPilotos, nombreLimpio, urlPiloto } from '../src/lib/season/piloto.ts';
import type { Piloto, Resultado, Ronda, Temporada } from '../src/lib/season/types.ts';

const ronda = (n: number, extra: Partial<Ronda> = {}): Ronda =>
  ({ ronda: n, fecha: `2026-1${n}-01`, circuito: `Circuito ${n}`, estado: 'disputada', carrera: 'completa', nota: '', fotos: '', videos: [], ...extra }) as Ronda;
const res = (ronda: number, dorsal: number, posicion: number | null, extra: Partial<Resultado> = {}): Resultado => ({
  ronda, categoria: 'Ligeros', dorsal, posicion, finaliza: posicion !== null, pole: false, vueltaRapida: false,
  constancia: false, pierdeBonus: false, dsq: false, salida: null, mejorVuelta: '', ...extra,
});
const temporada = (rondas: Ronda[], resultados: Resultado[], pilotos: Piloto[]): Temporada =>
  ({ config: { descarte: 'no', aviso: '' }, rondas, resultados, pilotos, sanciones: [], menciones: [], media: [], demo: false }) as Temporada;

const pilotos: Piloto[] = [
  { dorsal: 1, nombre: 'Ana Pérez', categoria: 'Ligeros' },
  { dorsal: 2, nombre: 'Luis', categoria: 'Ligeros' },
  { dorsal: 3, nombre: 'KART99 (provisional)', categoria: 'Ligeros' },
  { dorsal: 4, nombre: 'Sin carreras', categoria: 'Ligeros' },
  { dorsal: 5, nombre: 'Doble', categoria: 'Ambas' },
];

test('url de la ficha: dorsal y nombre sin tildes ni la marca de provisional', () => {
  assert.equal(urlPiloto({ dorsal: 44, nombre: 'Gonzalo Vergara' }), '/season-2/pilotos/44-gonzalo-vergara');
  assert.equal(urlPiloto({ dorsal: 89, nombre: 'Álvaro Antonio Medina Valdez' }), '/season-2/pilotos/89-alvaro-antonio-medina-valdez');
  assert.equal(urlPiloto({ dorsal: 74, nombre: 'JOSE1002 (provisional)' }), '/season-2/pilotos/74-jose1002');
  assert.equal(nombreLimpio('KART99 (provisional)'), 'KART99');
});

test('ficha: puesto, puntos, distancia al líder y al de delante, victorias, podios y mejor posición', () => {
  const t = temporada([ronda(1), ronda(2)], [
    res(1, 1, 1, { pole: true }), res(1, 2, 2), res(1, 3, 3),
    res(2, 2, 1, { vueltaRapida: true }), res(2, 1, 3), res(2, 3, 2),
  ], pilotos);
  // R1: 1→25+2, 2→20, 3→16 · R2: 2→25+2, 3→20, 1→16 · Totales: 2=47, 1=43, 3=36
  const f = fichaPiloto(t, 1)!;
  const c = f.categorias[0];
  assert.equal(c.categoria, 'Ligeros');
  assert.equal(c.pos, 2);
  assert.equal(c.puntos, 43);
  assert.equal(c.aLider, 4);
  assert.equal(c.aDelante, 4);
  assert.equal(c.victorias, 1);
  assert.equal(c.podios, 2);
  assert.equal(c.poles, 1);
  assert.equal(c.mejorPos, 1);
  assert.equal(c.rondas.length, 2);
  assert.equal(f.rondasCorridas, 2);
  assert.equal(fichaPiloto(t, 2)!.categorias[0].aLider, 0);
});

test('provisional: se marca y el nombre sale limpio; sin carreras no hay ficha', () => {
  const t = temporada([ronda(1)], [res(1, 3, 1)], pilotos);
  const f = fichaPiloto(t, 3)!;
  assert.equal(f.provisional, true);
  assert.equal(f.nombre, 'KART99');
  assert.equal(fichaPiloto(t, 4), null);
  assert.equal(fichaPiloto(t, 999), null);
});

test('quien corre en las dos categorías tiene un bloque por categoría; las rondas no corridas quedan vacías', () => {
  const t = temporada([ronda(1), ronda(2)], [
    res(1, 5, 1, { categoria: 'Ligeros' }), res(1, 5, 2, { categoria: 'Pesados' }), res(1, 1, 1, { categoria: 'Pesados' }),
  ], pilotos);
  const f = fichaPiloto(t, 5)!;
  assert.deepEqual(f.categorias.map((c) => c.categoria), ['Ligeros', 'Pesados']);
  assert.equal(f.categorias[1].pos, 2);
  assert.equal(f.categorias[0].rondas[1].fila, null);
  assert.equal(f.rondasCorridas, 1);
  assert.deepEqual(fichasPilotos(t).map((x) => x.dorsal), [1, 5]);
});
