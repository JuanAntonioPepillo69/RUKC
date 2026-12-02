// Landing de anuncios (oculta): solo se llega por la URL directa que pones en Meta Ads.
// Para cambiar el slug: cámbialo aquí Y en vercel.json (cabecera X-Robots-Tag). `npm test` avisa si no coinciden.
// La ronda que anuncia y sus plazas salen de la base de datos (/api/landing) y se gestionan en el panel: Rondas →
// Landing de anuncios. Al generar la página se pone la próxima ronda del calendario con `plazasPorDefecto`, que solo
// se ven si /api/landing no responde.
import { SITE } from './site';

export const LANDING = {
  slug: 'acceso-t2-c7e594',
  pixelId: '1960101698031451',
  whatsapp: SITE.whatsapp.number,
  plazasPorDefecto: 60,
};
