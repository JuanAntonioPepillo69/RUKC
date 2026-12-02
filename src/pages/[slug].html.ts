// Publica la landing de anuncios (src/landing/landing.html) en /<slug>.
// No sale en el sitemap, ni en la navegación, ni enlazada desde ninguna página, y lleva noindex.
// La ronda y las plazas que se ponen aquí son solo los valores de partida: al cargar, la página las pide a /api/landing.
import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LANDING } from '../config/landing';
import { RESERVA } from '../config/reserva.js';
import { CIRCUITOS, RONDAS } from '../data/calendario';
// @ts-expect-error: módulo JavaScript sin tipos
import { datosLanding, rondaLanding } from '../../lib/landing.js';

export function getStaticPaths() {
  return [{ params: { slug: LANDING.slug } }];
}

const html = (v: unknown) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const mayuscula = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** Próxima ronda del calendario (o la última, si la temporada ya ha acabado), con las plazas por defecto. */
function rondaDePartida(ahora = new Date()) {
  const rondas = RONDAS.map((r) => ({ numero: r.ronda, fecha: r.fecha, circuito: CIRCUITOS[r.circuito].nombre }));
  const r = rondaLanding(rondas, ahora) ?? rondas[rondas.length - 1];
  return datosLanding({ ...r, plazas: LANDING.plazasPorDefecto, libres: LANDING.plazasPorDefecto });
}

export const GET: APIRoute = async () => {
  const ronda = rondaDePartida();
  const pagina = (await fs.readFile(path.join(process.cwd(), 'src', 'landing', 'landing.html'), 'utf8'))
    .replaceAll('%%PIXEL_ID%%', LANDING.pixelId)
    .replaceAll('%%WHATSAPP%%', LANDING.whatsapp)
    .replaceAll('%%RESERVA%%', String(RESERVA.importe))
    .replaceAll('%%RESTO%%', String(RESERVA.precioCarrera - RESERVA.importe))
    .replaceAll('%%RONDA_JSON%%', JSON.stringify(ronda).replaceAll('<', '\u003c'))
    .replace(/%%R:(\w+)%%/g, (_, k: string) => {
      const v = String(ronda[k.toLowerCase()] ?? '');
      return html(k.charAt(0) !== k.charAt(0).toLowerCase() ? mayuscula(v) : v);
    })
    .replace(/%%P:(\w+)%%/g, (_, k: string) => html(ronda.plazas[k]));
  return new Response(pagina, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};
