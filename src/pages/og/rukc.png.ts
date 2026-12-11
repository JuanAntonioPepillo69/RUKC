// Tarjeta general para compartir la web (og:image por defecto).
import type { APIRoute } from 'astro';
import { tarjetaOg } from '../../../lib/og/tarjeta.js';
import { cargarTemporada } from '../../lib/season/load';

export const GET: APIRoute = async () => {
  const t = await cargarTemporada();
  const png = await tarjetaOg({
    antetitulo: 'RaceUp Karting Championship',
    titulo: 'La liga de karting de alquiler de la Costa del Sol',
    filas: [
      { etiqueta: 'Temporada 2', valor: `${t.rondas.length} rondas` },
      { etiqueta: 'Por carrera', valor: '99 €' },
      { etiqueta: 'Categorías', valor: 'Ligeros y Pesados' },
    ],
  });
  return new Response(png, { headers: { 'Content-Type': 'image/png' } });
};
