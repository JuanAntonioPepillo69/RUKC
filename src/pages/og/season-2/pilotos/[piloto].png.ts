// Tarjeta para compartir la ficha de cada piloto: /og/season-2/pilotos/44-gonzalo-vergara.png
import type { APIRoute, GetStaticPaths } from 'astro';
import { tarjetaOg } from '../../../../../lib/og/tarjeta.js';
import { cargarTemporada } from '../../../../lib/season/load';
import { fichaPiloto, fichasPilotos, ordinal, urlPiloto } from '../../../../lib/season/piloto';
import { pts } from '../../../../lib/season/format';

export const getStaticPaths: GetStaticPaths = async () => {
  const t = await cargarTemporada();
  return fichasPilotos(t).map((f) => ({ params: { piloto: urlPiloto(f).split('/').pop() }, props: { dorsal: f.dorsal, categoria: f.categoriaPiloto } }));
};

export const GET: APIRoute = async ({ props }) => {
  const t = await cargarTemporada();
  const f = fichaPiloto(t, props.dorsal, props.categoria)!;
  const filas = f.categorias.slice(0, 2).map((c) => ({
    etiqueta: `${c.categoria}`,
    valor: `${ordinal(c.pos)} · ${pts(c.puntos)} pts`,
    acento: c.categoria === 'Pesados' ? 'rojo' : 'oro',
  }));
  const c = f.categorias[0];
  const extra = c.victorias ? `${c.victorias} ${c.victorias === 1 ? 'victoria' : 'victorias'}` : c.podios ? `${c.podios} ${c.podios === 1 ? 'podio' : 'podios'}` : `${f.rondasCorridas} ${f.rondasCorridas === 1 ? 'ronda' : 'rondas'}`;
  if (filas.length < 3) filas.push({ etiqueta: 'Temporada', valor: extra, acento: 'oro' });
  const png = await tarjetaOg({
    antetitulo: 'Temporada 2 · Ficha de piloto',
    titulo: `#${f.dorsal} ${f.nombre}`,
    filas,
  });
  return new Response(png, { headers: { 'Content-Type': 'image/png' } });
};
