// /api/wa/pendientes · cada 15 minutos de día (Vercel Cron; ver vercel.json y lib/ventana-cron.js). Cuando termina el tiempo en que la
// conversación estaba en manos de John (3 h desde su último mensaje, o un escalado), el bot contesta lo que el
// contacto escribió y nadie contestó, sin esperar a que vuelva a escribir. También manda el recordatorio de Bizum
// a las 24 h (B4, lib/bot/bizum.js) y el seguimiento de las reservas con tarjeta abandonadas (C1,
// lib/whatsapp/comercial.js) y el enlace de la ficha de piloto a las 24 h a quien no la ha empezado ni lo ha recibido
// (lib/whatsapp/ficha.js). Protegido con CRON_SECRET.
import crypto from 'node:crypto';
import { json } from '../../lib/http.js';
import { responderPendientesVencidos } from '../../lib/whatsapp/entrante.js';
import { recordatoriosBizum } from '../../lib/bot/bizum.js';
import { seguimientosReserva } from '../../lib/whatsapp/comercial.js';
import { enviosAutomaticosFicha } from '../../lib/whatsapp/ficha.js';
import { fueraDeVentanaCron } from '../../lib/ventana-cron.js';

function autorizado(request) {
  const secreto = process.env.CRON_SECRET;
  const dado = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return Boolean(secreto) && dado.length === secreto.length && crypto.timingSafeEqual(Buffer.from(dado), Buffer.from(secreto));
}

export async function manejar(request, deps) {
  if (!autorizado(request)) return json({ error: 'No autorizado.' }, 401);
  // De noche sale sin consultar nada, para que Neon pueda suspenderse (lib/ventana-cron.js).
  if (fueraDeVentanaCron(deps?.ahora)) return json({ nota: 'fuera de horario' });
  const pendientes = await responderPendientesVencidos(deps);
  const bizum = await recordatoriosBizum(deps);
  const seguimientos = await seguimientosReserva(deps);
  const ficha = await enviosAutomaticosFicha(deps);
  return json({ ...pendientes, bizum, seguimientos, ficha });
}

export const GET = (request) => manejar(request);
