// Evolución del campeonato: puntos acumulados ronda a ronda de los primeros clasificados de una categoría.
import { campeonato } from './points.ts';
import type { Categoria, Temporada } from './types.ts';

export interface SerieEvolucion {
  dorsal: number;
  nombre: string;
  pos: number;
  /** Puntos acumulados (sin descarte) tras cada ronda puntuable. */
  acumulado: number[];
}

export interface Evolucion {
  rondas: number[];
  series: SerieEvolucion[];
  max: number;
}

const redondeo = (n: number) => Math.round(n * 100) / 100;

/** null si aún no hay al menos dos rondas puntuables (con una sola no hay evolución que enseñar). */
export function evolucion(t: Temporada, categoria: Categoria, cuantos = 5): Evolucion | null {
  const { rondas, filas } = campeonato(t, categoria);
  if (rondas.length < 2 || filas.length === 0) return null;
  const series = filas.slice(0, cuantos).map((f) => {
    let suma = 0;
    return { dorsal: f.dorsal, nombre: f.nombre, pos: f.pos, acumulado: f.porRonda.map((p) => (suma = redondeo(suma + (p ?? 0)))) };
  });
  const max = Math.max(1, ...series.flatMap((s) => s.acumulado));
  return { rondas: rondas.map((r) => r.ronda), series, max };
}

/** Reparte etiquetas verticales para que no se pisen: cada una al menos `sep` de la anterior, dentro de [min, max]. */
export function separarEtiquetas(ys: number[], sep: number, min: number, max: number): number[] {
  const orden = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = orden.map((o) => o.y);
  for (let k = 0; k < out.length; k++) out[k] = Math.max(out[k], k ? out[k - 1] + sep : min);
  // Si se salen por abajo, se empujan hacia arriba desde el final.
  for (let k = out.length - 1; k >= 0; k--) out[k] = Math.min(out[k], k < out.length - 1 ? out[k + 1] - sep : max);
  const res = new Array<number>(ys.length);
  orden.forEach((o, k) => (res[o.i] = out[k]));
  return res;
}
