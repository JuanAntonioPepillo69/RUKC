// Sección Cobros contra Neon desarrollo: estado de cobro con la reserva ya pagada, idempotencia (repetir la misma
// petición, dos a la vez, misma clave con otros datos), límites del importe, transferencia por verificar, anulación con
// motivo y su rastro, un pago de Stripe que no se anula, alta rápida con duplicados por teléfono, menor con tutor que
// paga y CSV sin fórmulas. Crea sus datos y los borra al terminar.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Pool } from '@neondatabase/serverless';
import { adminConSesion } from './ayuda-panel.mjs';

for (const v of ['DATABASE_URL', 'BETTER_AUTH_SECRET', 'BETTER_AUTH_URL']) if (!process.env[v]) throw new Error(`Falta ${v}`);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const q = async (t, p) => (await pool.query(t, p)).rows;
const tel = () => `+3469${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;

let admin;
let ronda;
let insc;          // inscripción de prueba (carrera suelta con reserva de 30 € pagada)
let precio;
const personas = [];

before(async () => {
  admin = await adminConSesion();
  const cat = await admin.panel('catalogo-venta');
  ronda = cat.rondas[0];
  precio = cat.productos.find((p) => p.codigo === 'carrera_suelta').precio_cent;
  const venta = await admin.panel('ventas', {
    pagador: { nombre: 'Cobros Prueba', telefono: tel() },
    lineas: [{ piloto: 'pagador', producto: 'carrera_suelta', ronda_id: ronda.id, categoria: 'LIG' }],
    pagos: [{ metodo: 'bizum_manual', importe_cent: 3000, verificado: true }],
  });
  insc = venta.inscripciones[0].id;
  const [ped] = await q('SELECT pagador_persona_id FROM pedido WHERE id = $1', [venta.pedido_id]);
  personas.push(ped.pagador_persona_id);
});

after(async () => {
  const pedidos = (await q('SELECT id FROM pedido WHERE pagador_persona_id = ANY($1::uuid[])', [personas])).map((r) => r.id);
  const ins = (await q('SELECT id FROM inscripcion WHERE pedido_id = ANY($1::uuid[]) OR piloto_persona_id = ANY($2::uuid[])', [pedidos, personas])).map((r) => r.id);
  const pagos = (await q('SELECT id FROM pago WHERE pagador_persona_id = ANY($1::uuid[])', [personas])).map((r) => r.id);
  await q('DELETE FROM aplicacion_pago WHERE pago_id = ANY($1::uuid[]) OR inscripcion_id = ANY($2::uuid[])', [pagos, ins]);
  await q('DELETE FROM pago WHERE id = ANY($1::uuid[])', [pagos]);
  await q('DELETE FROM inscripcion WHERE id = ANY($1::uuid[])', [ins]);
  await q('DELETE FROM pedido WHERE id = ANY($1::uuid[])', [pedidos]);
  await q('DELETE FROM tutela WHERE menor_persona_id = ANY($1::uuid[]) OR tutor_persona_id = ANY($1::uuid[])', [personas]);
  for (const t of ['onboarding', 'consentimiento', 'interaccion', 'oportunidad', 'atribucion']) await q(`DELETE FROM ${t} WHERE persona_id = ANY($1::uuid[])`, [personas]);
  await q('DELETE FROM persona WHERE id = ANY($1::uuid[])', [personas]);
  const [u] = await q('SELECT id FROM auth_usuario WHERE email = $1', [admin.email]);
  if (u) await q('DELETE FROM auth_usuario WHERE id = $1', [u.id]);
  await q('UPDATE admin SET activo = false WHERE email = $1', [admin.email]);
  await pool.end();
});

const fila = async (id = insc) => (await admin.panel(`cobros/ronda/${ronda.id}`)).inscritos.find((i) => i.id === id);
const cobrar = (cuerpo) => admin.panel(`cobros/ronda/${ronda.id}/cobro`, { inscripcion_id: insc, metodo: 'efectivo', clave: crypto.randomUUID(), ...cuerpo });

test('día de carrera: la reserva pagada sale como parcial con el saldo correcto', async () => {
  const rs = await admin.panel('cobros/rondas');
  assert.ok(rs.rondas.some((r) => r.id === ronda.id));
  const f = await fila();
  assert.deepEqual({ estado: f.estado, pagado: f.pagado_cent, saldo: f.saldo_cent, cobrable: f.cobrable_cent },
    { estado: 'parcial', pagado: 3000, saldo: precio - 3000, cobrable: precio - 3000 });
});

test('idempotencia: repetir la misma petición devuelve el mismo cobro y no crea otro', async () => {
  const clave = crypto.randomUUID();
  const a = await cobrar({ importe_cent: 1000, clave });
  const b = await cobrar({ importe_cent: 1000, clave });
  assert.equal(a.repetido, false);
  assert.equal(b.repetido, true);
  assert.equal(b.pago.id, a.pago.id);
  const [n] = await q('SELECT count(*)::int AS n FROM pago WHERE clave_idempotencia = $1', [clave]);
  assert.equal(n.n, 1);
  assert.equal((await fila()).pagado_cent, 4000);
});

test('idempotencia: dos peticiones iguales a la vez (doble toque) crean un solo cobro', async () => {
  const clave = crypto.randomUUID();
  const r = await Promise.all([cobrar({ importe_cent: 500, clave }), cobrar({ importe_cent: 500, clave })]);
  assert.equal(r.filter((x) => !x.repetido).length, 1);
  assert.equal(r[0].pago.id, r[1].pago.id);
  const [n] = await q('SELECT count(*)::int AS n FROM pago WHERE clave_idempotencia = $1', [clave]);
  assert.equal(n.n, 1);
  assert.equal((await fila()).pagado_cent, 4500);
});

test('idempotencia: la misma clave con otro importe o método se rechaza (409)', async () => {
  const clave = crypto.randomUUID();
  await cobrar({ importe_cent: 100, clave });
  await assert.rejects(cobrar({ importe_cent: 200, clave }), (e) => e.status === 409);
  await assert.rejects(cobrar({ importe_cent: 100, clave, metodo: 'bizum_manual' }), (e) => e.status === 409);
  assert.equal((await fila()).pagado_cent, 4600);
});

test('importe y método se validan en el servidor', async () => {
  const f = await fila();
  await assert.rejects(cobrar({ importe_cent: f.cobrable_cent + 1 }), (e) => e.status === 400 && /Como mucho/.test(e.message));
  await assert.rejects(cobrar({ importe_cent: 0 }), (e) => e.status === 400);
  await assert.rejects(cobrar({ importe_cent: 10.5 }), (e) => e.status === 400);
  await assert.rejects(cobrar({ importe_cent: 100, metodo: 'stripe_tarjeta' }), (e) => e.status === 400);
  await assert.rejects(cobrar({ importe_cent: 100, nota: 'Tarjeta 4242 4242 4242 4242' }), (e) => e.status === 400);
  await assert.rejects(cobrar({ importe_cent: 100, clave: 'no-es-uuid' }), (e) => e.status === 400);
  assert.equal((await fila()).pagado_cent, 4600, 'Ningún intento fallido ha registrado nada');
});

test('transferencia en el circuito: queda por verificar, no cuenta como pagada y no se puede volver a cobrar', async () => {
  const f = await fila();
  const r = await cobrar({ importe_cent: f.cobrable_cent, metodo: 'transferencia', nota: 'Dice que la ha hecho ahora' });
  assert.equal(r.pago.estado, 'pendiente_verificacion');
  const g = await fila();
  assert.deepEqual({ estado: g.estado, cobrable: g.cobrable_cent, por_verificar: g.por_verificar_cent }, { estado: 'parcial', cobrable: 0, por_verificar: f.cobrable_cent });
  await assert.rejects(cobrar({ importe_cent: 100 }), (e) => e.status === 400);
});

test('anular: exige motivo, deja de contar y queda quién y por qué (no se borra)', async () => {
  const d = await admin.panel(`cobros/ronda/${ronda.id}`);
  const transf = d.cobros.find((c) => c.inscripcion_id === insc && c.metodo === 'transferencia');
  await assert.rejects(admin.panel(`cobros/pagos/${transf.id}/anular`, {}), (e) => e.status === 400);
  await admin.panel(`cobros/pagos/${transf.id}/anular`, { motivo: 'No llegó la transferencia' });
  const [p] = await q('SELECT estado, motivo_anulacion, anulado_por, anulado_en IS NOT NULL AS con_fecha FROM pago WHERE id = $1', [transf.id]);
  const [a] = await q(`SELECT id FROM admin WHERE email = $1`, [admin.email]);
  assert.deepEqual(p, { estado: 'anulado', motivo_anulacion: 'No llegó la transferencia', anulado_por: `admin:${a.id}`, con_fecha: true });
  const [ev] = await q(`SELECT actor, antes->>'estado' AS antes, despues->>'estado' AS despues FROM evento WHERE entidad = 'pago' AND entidad_id = $1 ORDER BY id DESC LIMIT 1`, [transf.id]);
  assert.deepEqual(ev, { actor: `admin:${a.id}`, antes: 'pendiente_verificacion', despues: 'anulado' });
  const g = await fila();
  assert.equal(g.por_verificar_cent, 0);
  assert.equal(g.cobrable_cent, precio - 4600);
  const d2 = await admin.panel(`cobros/ronda/${ronda.id}`);
  const visto = d2.cobros.find((c) => c.id === transf.id);
  assert.equal(visto.estado, 'anulado');
  assert.equal(visto.anulado_por, 'Prueba Panel');
  // Volver a anular no falla (doble toque) y no cambia nada.
  assert.equal((await admin.panel(`cobros/pagos/${transf.id}/anular`, { motivo: 'otra vez' })).ya_anulado, true);
});

test('un pago de Stripe no se anula (ni desde el panel ni directamente en la base de datos)', async () => {
  const [ent] = await q('SELECT id FROM entidad_cobradora WHERE activa_hasta IS NULL');
  const [p] = await q(`INSERT INTO pago (pagador_persona_id, entidad_cobradora_id, metodo, importe_cent, estado, confirmado_por, stripe_payment_intent_id)
    VALUES ($1, $2, 'stripe_tarjeta', 100, 'confirmado', 'stripe', $3) RETURNING id`, [personas[0], ent.id, `pi_prueba_${crypto.randomBytes(6).toString('hex')}`]);
  await assert.rejects(admin.panel(`cobros/pagos/${p.id}/anular`, { motivo: 'prueba' }), (e) => e.status === 400);
  await assert.rejects(q(`UPDATE pago SET estado = 'anulado', anulado_por = 'admin:00000000-0000-0000-0000-000000000000', motivo_anulacion = 'x' WHERE id = $1`, [p.id]),
    /Stripe no se anula/);
});

test('cobro final con el datáfono: la inscripción pasa a pagada y cuenta en el total por método', async () => {
  const f = await fila();
  await cobrar({ importe_cent: f.cobrable_cent, metodo: 'tarjeta_tpv' });
  const g = await fila();
  assert.deepEqual({ estado: g.estado, saldo: g.saldo_cent }, { estado: 'pagado', saldo: 0 });
  const [i] = await q('SELECT estado FROM inscripcion WHERE id = $1', [insc]);
  assert.equal(i.estado, 'pagada');
  const d = await admin.panel(`cobros/ronda/${ronda.id}`);
  assert.ok(d.totales.por_metodo.tarjeta_tpv >= f.cobrable_cent);
  await assert.rejects(cobrar({ importe_cent: 100 }), (e) => e.status === 400 && /nada por cobrar/.test(e.message));
});

test('alta rápida: crea la inscripción con el precio de la tarifa y detecta el teléfono repetido', async () => {
  const t = tel();
  const a = await admin.panel(`cobros/ronda/${ronda.id}/alta`, { nombre: 'Alta Circuito', telefono: t, categoria: 'PES' });
  const [ins] = await q('SELECT i.piloto_persona_id, i.precio_cent, cat.codigo AS categoria FROM inscripcion i LEFT JOIN categoria cat ON cat.id = i.categoria_id WHERE i.id = $1', [a.inscripcion_id]);
  personas.push(ins.piloto_persona_id);
  assert.deepEqual({ precio: ins.precio_cent, categoria: ins.categoria }, { precio, categoria: 'PES' });
  const f = await fila(a.inscripcion_id);
  assert.equal(f.estado, 'pendiente');

  const buscar = await admin.panel(`cobros/ronda/${ronda.id}/telefono`, { telefono: t.replace('+34', '') });
  assert.deepEqual({ id: buscar.persona.id, insc: buscar.persona.inscripcion_id }, { id: ins.piloto_persona_id, insc: a.inscripcion_id });
  await assert.rejects(admin.panel(`cobros/ronda/${ronda.id}/alta`, { nombre: 'Otro Nombre', telefono: t }),
    (e) => e.status === 409 && e.datos.duplicado.id === ins.piloto_persona_id);
  await assert.rejects(admin.panel(`cobros/ronda/${ronda.id}/alta`, { persona_id: ins.piloto_persona_id }),
    (e) => e.status === 409 && e.datos.inscripcion_id === a.inscripcion_id);
  const [n] = await q('SELECT count(*)::int AS n FROM persona WHERE telefono = $1', [t]);
  assert.equal(n.n, 1, 'No se ha duplicado la persona');
});

test('alta rápida de un menor: paga su tutor (queda la tutela) y el cobro va a nombre del tutor', async () => {
  const a = await admin.panel(`cobros/ronda/${ronda.id}/alta`, {
    nombre: 'Menor Circuito', telefono: tel(), tutor: { nombre: 'Madre Circuito', telefono: tel(), relacion: 'madre' },
  });
  const [x] = await q(`SELECT i.piloto_persona_id AS menor, pe.pagador_persona_id AS tutor FROM inscripcion i JOIN pedido pe ON pe.id = i.pedido_id WHERE i.id = $1`, [a.inscripcion_id]);
  personas.push(x.menor, x.tutor);
  assert.notEqual(x.menor, x.tutor);
  const [tu] = await q('SELECT relacion FROM tutela WHERE menor_persona_id = $1 AND tutor_persona_id = $2', [x.menor, x.tutor]);
  assert.equal(tu.relacion, 'madre');
  const f = await fila(a.inscripcion_id);
  assert.equal(f.paga_otra_persona, true);
  const r = await admin.panel(`cobros/ronda/${ronda.id}/cobro`, { inscripcion_id: a.inscripcion_id, importe_cent: 2000, metodo: 'bizum_manual', clave: crypto.randomUUID() });
  const [p] = await q('SELECT pagador_persona_id, ronda_id, cobrado_por FROM pago WHERE id = $1', [r.pago.id]);
  assert.deepEqual(p, { pagador_persona_id: x.tutor, ronda_id: ronda.id, cobrado_por: 'Prueba Panel' });
});

test('operador: anula cobros del circuito, pero no un Bizum confirmado desde Ventas (eso es del propietario)', async () => {
  const [bizumVentas] = await q(`SELECT p.id FROM pago p JOIN aplicacion_pago a ON a.pago_id = p.id
    WHERE a.inscripcion_id = $1 AND p.metodo = 'bizum_manual' AND p.ronda_id IS NULL`, [insc]);
  const circuito = await cobrar({ importe_cent: 100 }).catch(() => null);   // la inscripción ya está pagada: no cabe
  assert.equal(circuito, null);
  await q(`UPDATE admin SET rol = 'operador' WHERE email = $1`, [admin.email]);
  try {
    await assert.rejects(admin.panel(`cobros/pagos/${bizumVentas.id}/anular`, { motivo: 'prueba operador' }), (e) => e.status === 403);
    const [p] = await q('SELECT estado FROM pago WHERE id = $1', [bizumVentas.id]);
    assert.equal(p.estado, 'confirmado');
    const [tpv] = await q(`SELECT p.id FROM pago p JOIN aplicacion_pago a ON a.pago_id = p.id WHERE a.inscripcion_id = $1 AND p.metodo = 'tarjeta_tpv'`, [insc]);
    await admin.panel(`cobros/pagos/${tpv.id}/anular`, { motivo: 'prueba operador en circuito' });
    const [t] = await q('SELECT estado FROM pago WHERE id = $1', [tpv.id]);
    assert.equal(t.estado, 'anulado');
  } finally {
    await q(`UPDATE admin SET rol = 'propietario' WHERE email = $1`, [admin.email]);
  }
});

test('CSV de inscritos y de cobros: cabeceras, filas de la prueba y sin fórmulas', async () => {
  const a = await admin.panel(`cobros/ronda/${ronda.id}/alta`, { nombre: '=HYPERLINK("http://x")', telefono: tel() });
  const [ins] = await q('SELECT piloto_persona_id FROM inscripcion WHERE id = $1', [a.inscripcion_id]);
  personas.push(ins.piloto_persona_id);
  const inscritos = Buffer.from(await admin.panel(`cobros/ronda/${ronda.id}/exportar?tipo=inscritos`)).toString('utf8');
  assert.match(inscritos, /^﻿Inscripción;Dorsal;Piloto;Teléfono/);
  assert.match(inscritos, /Cobros Prueba/);
  assert.match(inscritos, /'=HYPERLINK/);
  assert.doesNotMatch(inscritos, /;=HYPERLINK/);
  const cobros = Buffer.from(await admin.panel(`cobros/ronda/${ronda.id}/exportar?tipo=cobros`)).toString('utf8');
  assert.match(cobros, /^﻿Código;Fecha;Piloto/);
  assert.match(cobros, /No llegó la transferencia/);
  assert.match(cobros, /Tarjeta/);
});
