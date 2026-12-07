// TEMPORAL: Mensajes post-R2 (se borra con la sección, docs/post-r2.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enlaceWhatsapp, faltan, generar, nombrePila } from '../lib/post-r2/textos.js';
import { sancionDe } from '../lib/post-r2/sanciones.js';
import { fila } from '../lib/post-r2/panel.js';

const g = { fecha_cierre: 'jueves 10', plazas: 10 };
const base = { nombre: 'Abraham', menor: false, tutor_nombre: null, destino_telefono: '+34600000000', sancion: 'limpio',
  texto_sancion: null, linea_personal: null, pagado: false, precio_final_cent: 8900, resto_cent: null, resto_final_cent: null };

test('no pagado limpio: el texto de John tal cual, con 89 €, cierre y plazas', () => {
  const m = generar(base, g)!;
  assert.match(m, /^Hola Abraham, soy John de RaceUp\.\n\nTe debía este mensaje/);
  assert.match(m, /Además, corriste la R2 sin ninguna sanción\.\nEse es el piloto que quiero en la parrilla\.\nPor eso tienes 10 € de descuento en la R3: te sale a 89 €\./);
  assert.match(m, /Las inscripciones cierran el jueves 10 y quedan 10 plazas\.\n\n¿Te guardo una\?$/);
  assert.ok(!m.includes('\n\n\n'), 'sin líneas en blanco dobles cuando no hay línea personal');
});

test('línea personal va justo después del bloque de sanción', () => {
  const m = generar({ ...base, linea_personal: 'Me encantó tu remontada.' }, g)!;
  assert.match(m, /te sale a 89 €\.\nMe encantó tu remontada\.\n\nR3:/);
});

test('sancionado no pagado', () => {
  const m = generar({ ...base, sancion: 'sancionado', texto_sancion: 'una sanción de 10 segundos' }, g)!;
  assert.match(m, /Sé que tuviste una sanción de 10 segundos\. Si crees que no fue justa, cuéntamelo antes del jueves y la reviso yo personalmente\.\nY por cómo fue la R2, tienes 10 € de descuento en la R3: te sale a 89 €\./);
  assert.ok(!m.includes('corriste la R2 sin ninguna sanción'));
});

test('pagado (reserva): se le cobran 10 € menos en el circuito, no se le "devuelve"', () => {
  const p = { ...base, pagado: true, resto_cent: 6900, resto_final_cent: 5900 };
  const m = generar(p, g)!;
  assert.match(m, /Gracias por apuntarte a la R3 de todas formas\. Lo valoro de verdad\./);
  assert.match(m, /Por eso el sábado en el circuito te cobro 10 € menos: pagas 59 € en vez de 69 €\./);
  assert.match(m, /Nos vemos el sábado 12 en Kart&Fun Málaga\.\nLlegada a las 11:00, salimos a las 12:00\.$/);
  assert.ok(!/devuelv/.test(m));
  assert.ok(!m.includes('¿Te guardo una?'));
});

test('menor: va al tutor y en tercera persona', () => {
  const m = generar({ ...base, menor: true, tutor_nombre: 'Laura', nombre: 'Gonzalo' }, g)!;
  assert.match(m, /^Hola Laura, soy John de RaceUp\./);
  assert.match(m, /Además, Gonzalo corrió la R2 sin ninguna sanción\./);
  assert.match(m, /Por eso tiene 10 € de descuento en la R3: le sale a 89 €\./);
  assert.match(m, /¿Le guardo una\?$/);
  const pag = generar({ ...base, menor: true, tutor_nombre: 'Laura', nombre: 'Adam', pagado: true, resto_cent: 6900, resto_final_cent: 5900 }, g)!;
  assert.match(pag, /Gracias por apuntar a Adam a la R3 de todas formas\./);
});

test('si falta un dato no hay mensaje', () => {
  assert.deepEqual(faltan({ ...base, destino_telefono: null }), ['teléfono']);
  assert.equal(generar({ ...base, destino_telefono: null }, g), null);
  assert.deepEqual(faltan({ ...base, menor: true, destino_telefono: null }), ['teléfono del tutor', 'nombre del tutor']);
  assert.deepEqual(faltan({ ...base, sancion: 'por_revisar' }), ['decidir si tuvo sanción']);
  assert.deepEqual(faltan({ ...base, sancion: 'sancionado', texto_sancion: ' ' }), ['texto de la sanción']);
  assert.deepEqual(faltan({ ...base, precio_final_cent: null }), ['precio']);
  assert.equal(faltan({ ...base, pagado: true, resto_cent: 0 }).length, 1);
  assert.equal(generar(base, { fecha_cierre: 'jueves 10', plazas: null }), null);
});

test('nombre de pila y enlace de WhatsApp', () => {
  assert.equal(nombrePila('Alejandro Gabriel'), 'Alejandro');
  assert.equal(nombrePila('joakim'), 'Joakim');
  assert.equal(nombrePila('MIGUEL ÁNGEL'), 'Miguel Ángel');
  assert.equal(nombrePila('Juan Carlos'), 'Juan Carlos');
  assert.equal(enlaceWhatsapp('+34 600 00 00 00', 'Hola ¿qué tal?'), 'https://wa.me/34600000000?text=Hola%20%C2%BFqu%C3%A9%20tal%3F');
});

test('sanciones de la hoja cruzadas por nombre', () => {
  assert.equal(sancionDe('Felix doña rivas')?.sancion, 'sancionado');
  assert.equal(sancionDe('Sebastian Quirós Pérez')?.sancion, 'sancionado');
  assert.equal(sancionDe('Antonio Jesus Ríos Pacheco')?.sancion, 'sancionado');
  assert.equal(sancionDe('Álvaro Cobos Robles')?.sancion, 'por_revisar');
  assert.equal(sancionDe('Frailin brito')?.sancion, 'por_revisar');
  assert.equal(sancionDe('Gustav Fischer'), null);
  assert.equal(sancionDe('Álvaro Gómez'), null);
});

test('fila: segmento, precio y descuento ya aplicado sin restar dos veces', () => {
  const d = { persona_id: 'x', p_nombre: 'Pavel', apellidos: 'S', telefono: '+34600000001', edad: 39, tutor_nombre: null,
    tutor_telefono: null, tiene_tutela: false, sancion: 'limpio', texto_sancion: null, linea_personal: null, nota: null,
    mensaje_editado: null, enviado_en: null, descuento_aplicado_en: null, descuento_inscripcion_id: null,
    r3_id: 'i3', r3_estado: 'reservada', r3_precio: 9900, r3_saldo: 6900, r3_codigo: 'T2-R3-0001', r2_estado: 'asistio', tarifa: 9900 };
  const f = fila(d, g);
  assert.equal(f.pagado, true);
  assert.equal(f.resto_final_cent, 5900);
  const aplicada = fila({ ...d, r3_precio: 8900, r3_saldo: 5900, descuento_aplicado_en: '2026-12-07', descuento_inscripcion_id: 'i3' }, g);
  assert.equal(aplicada.resto_final_cent, 5900);
  assert.match(aplicada.mensaje!, /pagas 59 € en vez de 69 €/);
  const noPagado = fila({ ...d, r3_id: null, r3_estado: null, r3_precio: null, r3_saldo: null }, g);
  assert.equal(noPagado.pagado, false);
  assert.equal(noPagado.precio_final_cent, 8900);
  const menor = fila({ ...d, edad: 15, tutor_nombre: 'Ana María', tutor_telefono: '+34600000002', tiene_tutela: true }, g);
  assert.equal(menor.menor, true);
  assert.match(menor.enlace!, /^https:\/\/wa\.me\/34600000002\?text=Hola%20Ana/);
});
