// Tarjeta para compartir los resultados de cada ronda disputada: /og/season-2/r1-karting-mijas.png
import type { APIRoute, GetStaticPaths } from 'astro';
import { tarjetaOg } from '../../../../lib/og/tarjeta.js';
import { cargarTemporada } from '../../../lib/season/load';
import { clasificacionRonda } from '../../../lib/season/points';
import { CATEGORIAS } from '../../../lib/season/types';
import { fechaLarga, urlRonda } from '../../../lib/season/format';

export const getStaticPaths: GetStaticPaths = async () => {
  const t = await cargarTemporada();
  return t.rondas
    .filter((r) => r.estado === 'disputada')
    .map((r) => ({ params: { ronda: urlRonda(r).split('/').pop() }, props: { numero: r.ronda } }));
};

export const GET: APIRoute = async ({ props }) => {
  const t = await cargarTemporada();
  const r = t.rondas.find((x) => x.ronda === props.numero)!;
  const filas = CATEGORIAS.flatMap((c) => {
    const g = clasificacionRonda(t, r.ronda, c).find((f) => f.pos === 1);
    return g ? [{ etiqueta: `Ganador ${c}`, valor: `#${g.dorsal} ${g.nombre}`, acento: c === 'Pesados' ? 'rojo' : 'oro' }] : [];
  });
  const png = await tarjetaOg({
    antetitulo: `Temporada 2 · Ronda ${r.ronda} de ${t.rondas.length}`,
    titulo: r.circuito,
    subtitulo: `${fechaLarga(r.fecha)} · Resultados`,
    filas,
  });
  return new Response(png, { headers: { 'Content-Type': 'image/png' } });
};
