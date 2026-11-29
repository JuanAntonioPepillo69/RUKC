// Cálculo de la sección Cobros: estado y saldo de cada inscripción, contadores, totales por método, importes y búsqueda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error: módulo JavaScript sin tipos
import * as C from '../lib/cobros/calculo.js';

const fila = (precio_cent: number, pagado_cent = 0, extra: Record<string, unknown> = {}) => ({ precio_cent, pagado_cent, credito_cent: 0, por_verificar_cent: 0, producto: 'carrera_suelta', ...extra });

test('saldo: sin pagos, pendiente con todo el precio', () => {
  assert.deepEqual(C.estadoCobro(fila(9900)), { estado: 'pendiente', saldo_cent: 9900, cobrable_cent: 9900, por_pase: false });
});

test('saldo: reserva online de 30 € → parcial, faltan 69 €', () => {
  assert.deepEqual(C.estadoCobro(fila(9900, 3000)), { estado: 'parcial', saldo_cent: 6900, cobrable_cent: 6900, por_pase: false });
});

test('saldo: varios pagos parciales que completan el precio → pagado, saldo 0', () => {
  const r = C.estadoCobro(fila(9900, 3000 + 4000 + 2900));
  assert.equal(r.estado, 'pagado');
  assert.equal(r.saldo_cent, 0);
  assert.equal(r.cobrable_cent, 0);
});

test('saldo: el crédito canjeado cuenta como pagado', () => {
  assert.equal(C.estadoCobro(fila(9900, 0, { credito_cent: 9900 })).estado, 'pagado');
  assert.deepEqual(C.estadoCobro(fila(9900, 0, { credito_cent: 2000 })), { estado: 'parcial', saldo_cent: 7900, cobrable_cent: 7900, por_pase: false });
});

test('saldo: lo pendiente de verificar no cuenta como pagado pero no se puede volver a cobrar', () => {
  const r = C.estadoCobro(fila(9900, 3000, { por_verificar_cent: 6900 }));
  assert.equal(r.estado, 'parcial');
  assert.equal(r.saldo_cent, 6900);
  assert.equal(r.cobrable_cent, 0);
});

test('saldo: nunca negativo aunque haya más pagado que precio (precio rebajado después)', () => {
  assert.deepEqual(C.estadoCobro(fila(5000, 9900)), { estado: 'pagado', saldo_cent: 0, cobrable_cent: 0, por_pase: false });
});

test('saldo: precio 0 (invitación) sale como pagado', () => {
  assert.equal(C.estadoCobro(fila(0)).estado, 'pagado');
});

test('pase de temporada: la ronda pagada sale como del pase; una sin pagar, pendiente', () => {
  assert.deepEqual(C.estadoCobro(fila(9000, 9000, { producto: 'temporada_completa' })), { estado: 'pagado', saldo_cent: 0, cobrable_cent: 0, por_pase: true });
  assert.equal(C.estadoCobro(fila(9000, 0, { producto: 'temporada_resto' })).estado, 'pendiente');
});

test('importes de la base llegan como texto o nulos y se tratan como enteros', () => {
  assert.deepEqual(C.estadoCobro({ precio_cent: '9900', pagado_cent: '3000', credito_cent: null, por_verificar_cent: undefined }),
    { estado: 'parcial', saldo_cent: 6900, cobrable_cent: 6900, por_pase: false });
});

test('contadores: pagados, parciales, pendientes, cobrado y lo que falta', () => {
  const filas = [fila(9900), fila(9900, 3000), fila(9900, 9900), fila(9000, 9000, { producto: 'temporada_completa' }), fila(9900, 0, { credito_cent: 1000 })]
    .map((f) => ({ ...f, ...C.estadoCobro(f) }));
  assert.deepEqual(C.totales(filas), {
    inscritos: 5, pagados: 2, parciales: 2, pendientes: 1,
    cobrado_cent: 3000 + 9900 + 9000 + 1000, falta_cent: 9900 + 6900 + 8900, por_verificar_cent: 0,
  });
});

test('total por método: solo cuentan los cobros confirmados (ni anulados, ni fallidos, ni por verificar)', () => {
  const r = C.totalPorMetodo([
    { metodo: 'efectivo', estado: 'confirmado', importe_cent: 6900 },
    { metodo: 'efectivo', estado: 'confirmado', importe_cent: 3000 },
    { metodo: 'efectivo', estado: 'anulado', importe_cent: 6900 },
    { metodo: 'bizum_manual', estado: 'confirmado', importe_cent: 9900 },
    { metodo: 'transferencia', estado: 'pendiente_verificacion', importe_cent: 9900 },
    { metodo: 'stripe_tarjeta', estado: 'reembolsado_parcial', importe_cent: 3000 },
    { metodo: 'tarjeta_tpv', estado: 'fallido', importe_cent: 9900 },
  ]);
  assert.deepEqual(r, { efectivo: 9900, bizum_manual: 9900, stripe_tarjeta: 3000 });
});

test('importe a cobrar: dentro de lo que se puede cobrar', () => {
  assert.equal(C.errorImporte(6900, 6900), null);
  assert.equal(C.errorImporte(1000, 6900), null);
  assert.match(C.errorImporte(7000, 6900), /Como mucho/);
  assert.match(C.errorImporte(0, 6900), /mayor que 0/);
  assert.match(C.errorImporte(10.5, 6900), /mayor que 0/);
  assert.match(C.errorImporte(100, 0), /nada por cobrar/);
});

test('aCentimos: coma o punto, sin redondeos raros', () => {
  assert.equal(C.aCentimos('69'), 6900);
  assert.equal(C.aCentimos('34,50'), 3450);
  assert.equal(C.aCentimos('0.1'), 10);
  assert.equal(C.aCentimos('19,99 €'), 1999);
  assert.equal(C.aCentimos('1,234'), null);
  assert.equal(C.aCentimos('-5'), null);
  assert.equal(C.aCentimos('abc'), null);
});

test('métodos: la transferencia del circuito queda por verificar; el resto se confirma al momento', () => {
  assert.equal(C.confirmaAlMomento('transferencia'), false);
  for (const m of ['efectivo', 'bizum_manual', 'tarjeta_tpv', 'otro']) assert.equal(C.confirmaAlMomento(m), true);
  assert.deepEqual(Object.keys(C.METODOS_CIRCUITO).sort(), ['bizum_manual', 'efectivo', 'otro', 'tarjeta_tpv', 'transferencia']);
});

test('nota: rechaza lo que parece un número de tarjeta o una cuenta', () => {
  assert.equal(C.pareceDatoBancario('Pagó su padre'), false);
  assert.equal(C.pareceDatoBancario('Ticket 4521'), false);
  assert.equal(C.pareceDatoBancario('4242 4242 4242 4242'), true);
  assert.equal(C.pareceDatoBancario('ES91 2100 0418 4502 0005 1332'), true);
});

test('búsqueda: nombre sin acentos, varias palabras, dorsal y últimos dígitos del teléfono (también de quien paga)', () => {
  const f = { piloto: 'José Ángel Martín', nombre_competicion: 'José M.', dorsal: 23, telefono: '+34600112233', pagador: 'Lucía Martín', pagador_telefono: '+34611223344' };
  assert.ok(C.coincide(f, 'jose'));
  assert.ok(C.coincide(f, 'angel martin'));
  assert.ok(C.coincide(f, 'lucia'));
  assert.ok(C.coincide(f, '23'));
  assert.ok(C.coincide(f, '600 11'));
  assert.ok(C.coincide(f, '3344'));
  assert.ok(C.coincide(f, ''));
  assert.ok(!C.coincide(f, 'pedro'));
  assert.ok(!C.coincide(f, '999'));
});
