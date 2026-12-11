// Cara a cara entre dos pilotos de la misma categoría: quién quedó delante en las rondas que corrieron los dos.
// Funciones puras: la ficha de piloto las usa en el navegador con los datos de su categoría ya calculados.
import type { Categoria, Temporada } from './types.ts';
import { clasificacionRonda, rondasPuntuables } from './points.ts';
import { tiempoMs } from './records.ts';

export interface RondaLinea { pos: number | null; puntos: number; vuelta: string }
export interface LineaPiloto { dorsal: number; nombre: string; rondas: Record<number, RondaLinea> }

/** Una línea por piloto de la categoría, con su resultado en cada ronda puntuable. */
export function lineasCategoria(t: Temporada, categoria: Categoria): LineaPiloto[] {
  const lineas = new Map<number, LineaPiloto>();
  for (const r of rondasPuntuables(t)) {
    for (const f of clasificacionRonda(t, r.ronda, categoria)) {
      const l = lineas.get(f.dorsal) ?? { dorsal: f.dorsal, nombre: f.nombre, rondas: {} };
      l.rondas[r.ronda] = { pos: f.pos, puntos: f.puntos, vuelta: f.mejorVuelta };
      lineas.set(f.dorsal, l);
    }
  }
  return [...lineas.values()].sort((a, b) => a.dorsal - b.dorsal);
}

export interface FilaCara { ronda: number; a: RondaLinea; b: RondaLinea; delante: 'a' | 'b' | null; vueltaMasRapida: 'a' | 'b' | null }
export interface Cara { comunes: number; delanteA: number; delanteB: number; vueltaA: number; vueltaB: number; puntosA: number; puntosB: number; filas: FilaCara[] }

const quienDelante = (a: RondaLinea, b: RondaLinea): 'a' | 'b' | null => {
  if (a.pos === null && b.pos === null) return null;
  if (a.pos === null) return 'b';
  if (b.pos === null) return 'a';
  return a.pos < b.pos ? 'a' : b.pos < a.pos ? 'b' : null;
};
const quienVuelta = (a: RondaLinea, b: RondaLinea): 'a' | 'b' | null => {
  const ta = tiempoMs(a.vuelta ?? ''), tb = tiempoMs(b.vuelta ?? '');
  if (ta === null || tb === null || ta === tb) return null;
  return ta < tb ? 'a' : 'b';
};
const suma = (l: LineaPiloto) => Math.round(Object.values(l.rondas).reduce((s, r) => s + r.puntos, 0) * 100) / 100;

export function caraACara(a: LineaPiloto, b: LineaPiloto): Cara {
  const filas: FilaCara[] = Object.keys(a.rondas).map(Number).filter((n) => b.rondas[n]).sort((x, y) => x - y)
    .map((n) => ({ ronda: n, a: a.rondas[n], b: b.rondas[n], delante: quienDelante(a.rondas[n], b.rondas[n]), vueltaMasRapida: quienVuelta(a.rondas[n], b.rondas[n]) }));
  const cuenta = (k: 'delante' | 'vueltaMasRapida', q: 'a' | 'b') => filas.filter((f) => f[k] === q).length;
  return {
    comunes: filas.length,
    delanteA: cuenta('delante', 'a'), delanteB: cuenta('delante', 'b'),
    vueltaA: cuenta('vueltaMasRapida', 'a'), vueltaB: cuenta('vueltaMasRapida', 'b'),
    puntosA: suma(a), puntosB: suma(b),
    filas,
  };
}
