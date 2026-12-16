// Datos estructurados (schema.org, JSON-LD) para que Google entienda la liga y sus rondas:
// la organización en la portada y cada ronda como SportsEvent (fecha, circuito, precio y enlace de reserva).
import type { Ronda, Temporada } from './types.ts';
import { urlRonda } from './format.ts';

export const SITIO = 'https://raceupkc.com';
export const PRECIO_RONDA = 99;

/** Localidad de cada circuito (para la dirección del evento). Si no está, solo se pone la provincia. */
const LOCALIDAD: Record<string, string> = {
  'karting mijas': 'Mijas',
  'karting campillos': 'Campillos',
  'kart&fun malaga': 'Málaga',
  'kart&fun estepona': 'Estepona',
  'karting del sol': 'Vélez-Málaga',
};
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const organizacion = () => ({
  '@type': 'SportsOrganization',
  '@id': `${SITIO}/#organizacion`,
  name: 'RaceUp Karting Championship',
  alternateName: 'RUKC',
  url: `${SITIO}/`,
  logo: `${SITIO}/apple-touch-icon.png`,
  sport: 'Karting',
  areaServed: 'Costa del Sol, Málaga',
  sameAs: ['https://www.instagram.com/rukc2026/'],
});

const ESTADO_EVENTO: Record<Ronda['estado'], string> = {
  programada: 'https://schema.org/EventScheduled',
  disputada: 'https://schema.org/EventScheduled',
  aplazada: 'https://schema.org/EventPostponed',
  cancelada: 'https://schema.org/EventCancelled',
};

/** Una ronda como SportsEvent. Las que aún no se han corrido llevan la oferta de reserva. */
export function eventoRonda(t: Temporada, r: Ronda, hoy = new Date().toISOString().slice(0, 10)) {
  const localidad = LOCALIDAD[sinTildes(r.circuito)];
  const abierta = r.estado === 'programada' && r.fecha >= hoy;
  return {
    '@type': 'SportsEvent',
    name: `RUKC Temporada 2 · Ronda ${r.ronda} · ${r.circuito}`,
    description: `Ronda ${r.ronda} de ${t.rondas.length} de la Temporada 2 de RUKC, liga de karting de alquiler con categorías Ligeros y Pesados.`,
    sport: 'Karting',
    startDate: r.fecha,
    eventStatus: ESTADO_EVENTO[r.estado],
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: r.estado === 'disputada' ? `${SITIO}${urlRonda(r)}` : `${SITIO}/season-2#calendario`,
    image: r.estado === 'disputada' ? `${SITIO}/og${urlRonda(r)}.png` : `${SITIO}/og/rukc.png`,
    location: {
      '@type': 'Place',
      name: r.circuito,
      address: { '@type': 'PostalAddress', ...(localidad ? { addressLocality: localidad } : {}), addressRegion: 'Málaga', addressCountry: 'ES' },
    },
    organizer: { '@id': `${SITIO}/#organizacion` },
    ...(abierta
      ? { offers: { '@type': 'Offer', price: PRECIO_RONDA, priceCurrency: 'EUR', url: `${SITIO}/inscripcion`, availability: 'https://schema.org/InStock', validThrough: r.fecha } }
      : {}),
  };
}

/** Grafo de la página de la temporada: la organización y las rondas. */
export const grafoTemporada = (t: Temporada, hoy?: string) => ({
  '@context': 'https://schema.org',
  '@graph': [organizacion(), ...t.rondas.map((r) => eventoRonda(t, r, hoy))],
});

/** Grafo de la portada: la organización y las rondas que aún se pueden reservar. */
export const grafoPortada = (t: Temporada, hoy = new Date().toISOString().slice(0, 10)) => ({
  '@context': 'https://schema.org',
  '@graph': [
    organizacion(),
    { '@type': 'WebSite', '@id': `${SITIO}/#web`, url: `${SITIO}/`, name: 'RUKC', inLanguage: 'es-ES', publisher: { '@id': `${SITIO}/#organizacion` } },
    ...t.rondas.filter((r) => r.estado === 'programada' && r.fecha >= hoy).map((r) => eventoRonda(t, r, hoy)),
  ],
});
