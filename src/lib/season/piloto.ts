// Ficha pública de cada piloto: su temporada en una página que puede compartir.
// Solo usa lo que ya es público en la clasificación (dorsal, nombre público, resultados y tiempos).
import type { Categoria, Ronda, Temporada } from './types.ts';
import { CATEGORIAS } from './types.ts';
import { campeonato, clasificacionRonda, pilotoDe, rondasPuntuables, type FilaRonda } from './points.ts';
import { slug } from './format.ts';

export const esProvisional = (nombre: string) => /\(provisional\)/i.test(nombre);
/** Nombre sin la marca "(provisional)" que pone la hoja a quien aún no ha rellenado su ficha. */
export const nombreLimpio = (nombre: string) => nombre.replace(/\s*\(provisional\)\s*/i, '').trim();

/** /season-2/pilotos/44-gonzalo-vergara */
export const urlPiloto = (p: { dorsal: number; nombre: string }) => {
  const s = slug(nombreLimpio(p.nombre));
  return `/season-2/pilotos/${p.dorsal}${s ? `-${s}` : ''}`;
};

export interface RondaPiloto { ronda: Ronda; fila: FilaRonda | null }

export interface TemporadaCategoria {
  categoria: Categoria;
  /** Puesto en el campeonato y si lo comparte por sorteo. */
  pos: number;
  sorteo: boolean;
  pilotosEnCategoria: number;
  puntos: number;
  /** Puntos que le separan del líder y del de delante (0 si es el líder). */
  aLider: number;
  aDelante: number;
  victorias: number;
  podios: number;
  poles: number;
  vueltasRapidas: number;
  /** Mejor posición final en una ronda. */
  mejorPos: number | null;
  rondas: RondaPiloto[];
}

export interface FichaPiloto {
  dorsal: number;
  /** Categoría del piloto en la hoja: distingue a los dos pilotos de un dorsal compartido. */
  categoriaPiloto: Categoria | 'Ambas';
  nombre: string;
  provisional: boolean;
  categorias: TemporadaCategoria[];
  rondasCorridas: number;
}

const redondeo = (n: number) => Math.round(n * 100) / 100;

/** Ficha de un piloto, o null si aún no ha corrido ninguna ronda puntuable. Con un dorsal compartido, la categoría dice cuál. */
export function fichaPiloto(t: Temporada, dorsal: number, categoria?: Categoria | 'Ambas' | null): FichaPiloto | null {
  const piloto = pilotoDe(t, dorsal, categoria === 'Ambas' ? null : categoria);
  if (!piloto) return null;
  // Si el dorsal lo lleva también un piloto de la otra categoría, esta ficha solo mira la suya
  const compartido = t.pilotos.filter((p) => p.dorsal === dorsal).length > 1;
  const rondas = rondasPuntuables(t);
  const categorias: TemporadaCategoria[] = [];
  const corridas = new Set<number>();
  for (const categoria of CATEGORIAS) {
    if (compartido && piloto.categoria !== categoria) continue;
    const camp = campeonato(t, categoria);
    const idx = camp.filas.findIndex((f) => f.dorsal === dorsal);
    if (idx < 0) continue;
    const yo = camp.filas[idx];
    const total = (f: typeof yo) => (camp.descarte ? f.neto : f.bruto);
    const porRonda: RondaPiloto[] = rondas.map((r) => ({ ronda: r, fila: clasificacionRonda(t, r.ronda, categoria).find((f) => f.dorsal === dorsal) ?? null }));
    const corridasCat = porRonda.filter((x) => x.fila);
    if (!corridasCat.length) continue;
    corridasCat.forEach((x) => corridas.add(x.ronda.ronda));
    const posiciones = corridasCat.map((x) => x.fila!.pos).filter((p): p is number => p !== null);
    // El de delante: el primero con más puntos (en un empate, el de arriba en la tabla no cuenta como "delante")
    const delante = [...camp.filas.slice(0, idx)].reverse().find((f) => total(f) > total(yo));
    categorias.push({
      categoria,
      pos: yo.pos,
      sorteo: yo.sorteo,
      pilotosEnCategoria: camp.filas.length,
      puntos: total(yo),
      aLider: redondeo(total(camp.filas[0]) - total(yo)),
      aDelante: delante ? redondeo(total(delante) - total(yo)) : 0,
      victorias: yo.victorias,
      podios: posiciones.filter((p) => p <= 3).length,
      poles: yo.poles,
      vueltasRapidas: yo.vueltasRapidas,
      mejorPos: posiciones.length ? Math.min(...posiciones) : null,
      rondas: porRonda,
    });
  }
  if (!categorias.length) return null;
  return { dorsal, categoriaPiloto: piloto.categoria, nombre: nombreLimpio(piloto.nombre), provisional: esProvisional(piloto.nombre), categorias, rondasCorridas: corridas.size };
}

/** Todas las fichas con al menos una ronda corrida, por dorsal. */
export const fichasPilotos = (t: Temporada): FichaPiloto[] =>
  t.pilotos.map((p) => fichaPiloto(t, p.dorsal, p.categoria)).filter((f): f is FichaPiloto => f !== null)
    .sort((a, b) => a.dorsal - b.dorsal || a.categoriaPiloto.localeCompare(b.categoriaPiloto));

/** "1.º", "2.º"... */
export const ordinal = (n: number) => `${n}.º`;
