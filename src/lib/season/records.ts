// Récords de vuelta: la vuelta más rápida de la temporada en cada circuito, con quién y en qué ronda.
import type { Categoria, Temporada } from './types.ts';
import { nombreDe } from './points.ts';

/** "1:23.993" o "58.023" → milisegundos. null si no es un tiempo. */
export function tiempoMs(s: string): number | null {
  const m = s.trim().replace(',', '.').match(/^(?:(\d+):)?(\d{1,2})\.(\d{1,3})$/);
  if (!m) return null;
  const [, min, seg, frac] = m;
  return (Number(min ?? 0) * 60 + Number(seg)) * 1000 + Number(frac.padEnd(3, '0'));
}

export interface RecordVuelta { circuito: string; tiempo: string; ms: number; dorsal: number; nombre: string; ronda: number; categoria: Categoria }

/** Mejor vuelta de la temporada por circuito, en cualquier categoría. Cuenta también la de una final nula: el crono es el crono. */
export function recordsCircuito(t: Temporada): RecordVuelta[] {
  const mejores = new Map<string, RecordVuelta>();
  for (const x of t.resultados) {
    const ms = tiempoMs(x.mejorVuelta ?? '');
    const r = t.rondas.find((y) => y.ronda === x.ronda);
    if (ms === null || !r || r.estado !== 'disputada' || x.dsq) continue;
    const actual = mejores.get(r.circuito);
    if (!actual || ms < actual.ms || (ms === actual.ms && r.ronda < actual.ronda)) {
      mejores.set(r.circuito, { circuito: r.circuito, tiempo: x.mejorVuelta.trim(), ms, dorsal: x.dorsal, nombre: nombreDe(t, x.dorsal, x.categoria), ronda: r.ronda, categoria: x.categoria });
    }
  }
  return [...mejores.values()].sort((a, b) => a.ronda - b.ronda);
}
