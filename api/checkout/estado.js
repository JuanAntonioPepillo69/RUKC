// GET /api/checkout/estado · lo consulta la página de éxito (/inscripcion/confirmada) con el token del borrador
// (Authorization: Bearer <token>). Devuelve el estado de la solicitud y, solo si está pagada, el enlace al onboarding.
// El enlace se genera en el momento (token nuevo; en la base de datos solo queda su hash) y solo mientras el
// administrador no haya enviado ya otro por WhatsApp. Diseño: F1 paso 8.
// Con la solicitud pagada devuelve también el pago con tarjeta (id e importe) para el evento Purchase del píxel: el id
// es el mismo event_id que manda el webhook por la API de conversiones, y Meta cuenta la compra una sola vez.
import { conTransaccion } from '../../lib/db.js';
import { ipCliente, json, origenWeb } from '../../lib/http.js';
import { hashToken, nuevoToken, tokenDeCabecera } from '../../lib/tokens.js';

export async function GET(request) {
  const token = tokenDeCabecera(request);
  if (!token) return json({ error: 'Falta el token.' }, 401);
  try {
    const r = await conTransaccion(async (c) => {
      const { rows: [s] } = await c.query(
        `SELECT s.id, s.codigo, s.estado, s.pedido_id, s.temporada_id, s.stripe_checkout_session_id FROM solicitud_inscripcion s
         WHERE s.borrador_token_hash = $1`, [hashToken(token)]);
      if (!s) return null;
      if (s.estado !== 'pagada') return { estado: s.estado, codigo: s.codigo };
      const { rows: [pago] } = s.stripe_checkout_session_id ? await c.query(
        `SELECT id, importe_cent FROM pago WHERE stripe_checkout_session_id = $1 AND estado = 'confirmado'
         ORDER BY creado_en LIMIT 1`, [s.stripe_checkout_session_id]) : { rows: [] };
      const compra = pago ? { pago_id: pago.id, importe_cent: Number(pago.importe_cent) } : { pago_id: null, importe_cent: null };
      const { rows: [o] } = await c.query(
        `SELECT o.id, o.estado, o.enlace_enviado_en FROM inscripcion i
         JOIN onboarding o ON o.persona_id = i.piloto_persona_id AND o.temporada_id = $2
         WHERE i.pedido_id = $1 ORDER BY i.creado_en LIMIT 1 FOR UPDATE OF o`, [s.pedido_id, s.temporada_id]);
      if (!o || o.estado === 'completado' || o.enlace_enviado_en) {
        return { estado: s.estado, codigo: s.codigo, ...compra, onboarding: o?.estado ?? null, onboarding_url: null };
      }
      const nuevo = nuevoToken();
      await c.query('UPDATE onboarding SET token_hash = $2 WHERE id = $1', [o.id, hashToken(nuevo)]);
      return { estado: s.estado, codigo: s.codigo, ...compra, onboarding: o.estado, onboarding_url: `${origenWeb(request)}/onboarding/${nuevo}` };
    }, { actor: 'publico', ip: ipCliente(request) });
    if (!r) return json({ error: 'No encontramos la solicitud.' }, 404);
    return json(r);
  } catch (e) {
    console.error('checkout/estado', e.message);
    return json({ error: 'No se ha podido consultar el pago.' }, 500);
  }
}
