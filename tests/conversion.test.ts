// Conversión de la Ronda 3 (2-12-2026): plazas visibles con la regla del 18 %, cierre de inscripción, UTM hasta Stripe,
// "¿Cómo nos has conocido?" y textos que tienen que decir lo mismo en toda la web.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parametrosSesion } from '../api/checkout/index.js';
import { plazasVisibles, textoPlazas } from '../lib/plazas.js';
import { crearSolicitud } from '../lib/validacion/solicitud.js';
import { RONDAS, cierreDe, finDeCierre, miercolesAnterior, proximaRonda } from '../src/data/calendario.ts';

const cat = (codigo: string, plazas: number, libres: number, estado = 'abierta') => ({ codigo, plazas, libres, estado });

test('plazas: con 25 + 25 se enseñan como mucho 9 (18 %) repartidas por categoría', () => {
  const v = plazasVisibles([cat('LIG', 25, 20), cat('PES', 25, 16)]);
  assert.equal(v.total, 50);
  assert.equal(v.tope, 9);
  assert.equal(v.quedan, 9);
  assert.equal(v.porCategoria.LIG + v.porCategoria.PES, 9);
  assert.ok(v.porCategoria.LIG >= v.porCategoria.PES);
  assert.equal(textoPlazas(v), `Quedan ${v.porCategoria.LIG} en Ligeros · ${v.porCategoria.PES} en Pesados`);
});

test('plazas: si las libres reales suman menos del 18 %, se enseñan las reales', () => {
  const v = plazasVisibles([cat('LIG', 25, 3), cat('PES', 25, 4)]);
  assert.deepEqual(v.porCategoria, { LIG: 3, PES: 4 });
  assert.equal(textoPlazas(v), 'Quedan 3 en Ligeros · 4 en Pesados');
});

test('plazas: ninguna categoría con libres se queda en 0 al recortar, y una categoría cerrada cuenta como completa', () => {
  const v = plazasVisibles([cat('LIG', 25, 1), cat('PES', 25, 24)]);
  assert.deepEqual(v.porCategoria, { LIG: 1, PES: 8 });
  const c = plazasVisibles([cat('LIG', 25, 10, 'lista_espera'), cat('PES', 25, 2)]);
  assert.equal(textoPlazas(c), 'Ligeros completo · Quedan 2 en Pesados');
  assert.equal(textoPlazas(plazasVisibles([cat('LIG', 25, 0), cat('PES', 25, 0)])), 'Plazas completas: apúntate a la lista de espera');
});

test('plazas: la copia en línea de la landing da lo mismo que lib/plazas.js', () => {
  const html = fs.readFileSync('src/landing/landing.html', 'utf8');
  const fuente = html.slice(html.indexOf('  function plazasVisibles(cats){'), html.indexOf('  try{var ctl='));
  const ctx: Record<string, any> = {};
  vm.runInNewContext(`${fuente}; this.pv = plazasVisibles; this.tp = textoPlazas;`, ctx);
  const casos = [
    [cat('LIG', 25, 20), cat('PES', 25, 16)], [cat('LIG', 25, 3), cat('PES', 25, 4)], [cat('LIG', 25, 1), cat('PES', 25, 24)],
    [cat('LIG', 25, 10, 'lista_espera'), cat('PES', 25, 2)], [cat('LIG', 25, 0), cat('PES', 25, 0)], [cat('LIG', 30, 30), cat('PES', 20, 20)],
  ];
  for (const c of casos) {
    const a = plazasVisibles(c), b = ctx.pv(c);
    assert.deepEqual({ ...b.por }, a.porCategoria);
    assert.equal(ctx.tp(b), textoPlazas(a));
  }
});

test('cierre: la R3 cierra el jueves 10 de diciembre a las 23:59 de Madrid (ampliado por John); la regla general es el miércoles anterior', () => {
  const r3 = RONDAS.find((r) => r.ronda === 3)!;
  assert.equal(cierreDe(r3), '2026-12-10');
  assert.equal(finDeCierre(r3), '2026-12-10T23:59:59+01:00');
  assert.equal(miercolesAnterior('2027-02-06'), '2027-02-03');
  assert.equal(proximaRonda('2026-12-02')?.ronda, 3);
  assert.equal(proximaRonda('2026-12-10')?.ronda, 3);
  assert.equal(proximaRonda('2026-12-11')?.ronda, 4);
});

test('Stripe: los UTM de la llegada van en los metadatos de la sesión y del pago, sin datos personales', () => {
  const s = {
    id: '00000000-0000-4000-8000-000000000001', codigo: 'RK-AB23', pagador_email: 'carlos@mail.com', pagador_nombre: 'Carlos Martín',
    pagador_telefono: '+34600112233', importe_reserva_cent: 3000, ronda_numero: 3, circuito: 'Kart&Fun Málaga', ronda_fecha: '2026-12-12',
    utm_source: 'facebook', utm_medium: 'paid', utm_campaign: 'r3-diciembre', utm_content: null,
  };
  const p = parametrosSesion(s, 'https://raceupkc.com');
  assert.equal(p.get('metadata[utm_source]'), 'facebook');
  assert.equal(p.get('payment_intent_data[metadata][utm_campaign]'), 'r3-diciembre');
  assert.equal(p.get('metadata[utm_content]'), null);
  assert.equal(p.get('metadata[solicitud_id]'), s.id);
});

test('formulario: "¿Cómo nos has conocido?" acepta las cuatro opciones o nada', () => {
  for (const v of ['instagram_facebook', 'amigo', 'whatsapp', 'otro', null]) {
    assert.equal(crearSolicitud.safeParse({ campos: { pagador_telefono: '600112233', como_nos_conocio: v } }).success, true);
  }
  assert.equal(crearSolicitud.safeParse({ campos: { pagador_telefono: '600112233', como_nos_conocio: 'tiktok' } }).success, false);
});

test('textos: sin "desde 99 €", sin "Texto provisional" y sin cierre en martes en la web', () => {
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const archivos = [...walk('src/components'), ...walk('src/pages'), 'src/landing/landing.html', 'src/config/preguntas.js'];
  for (const f of archivos) {
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /desde\s*(<[^>]+>)?\s*99/i, f);
    assert.doesNotMatch(t, /Texto provisional/, f);
    assert.doesNotMatch(t, /martes (anterior|8)/i, f);
  }
});
