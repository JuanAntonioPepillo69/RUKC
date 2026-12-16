// /season-2/calendario.ics: todas las rondas para añadirlas al calendario del móvil.
import type { APIRoute } from 'astro';
import { cargarTemporada } from '../../lib/season/load';
import { icsTemporada } from '../../lib/season/ics';

export const GET: APIRoute = async () =>
  new Response(icsTemporada(await cargarTemporada()), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
