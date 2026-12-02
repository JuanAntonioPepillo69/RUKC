// GET /api/landing · Ronda que anuncia la landing de anuncios y sus plazas (total publicado y "quedan"). Lo pide la
// landing al cargar; caché de 60 s en Vercel, así que un cambio hecho en el panel tarda como mucho un minuto en verse.
import { consulta } from '../lib/db.js';
import { json } from '../lib/http.js';
import { leerLanding } from '../lib/landing-datos.js';

export async function GET() {
  try {
    const ronda = await leerLanding(consulta);
    return json({ ronda }, 200, { 'Cache-Control': 'public, max-age=60, s-maxage=60' });
  } catch (e) {
    console.error('landing', e.message);
    return json({ error: 'No se ha podido cargar la próxima ronda.' }, 503);
  }
}
