import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error: módulo JavaScript sin tipos
import { DORSALES_R1, DORSALES_R2, DORSALES_R3, dorsalesBloqueados, esSuPiloto, reservaDe } from '../src/config/dorsales-r1.js';

test('dorsales de la R1: el piloto se reconoce sin acentos ni mayúsculas y con apellidos de más', () => {
  assert.ok(esSuPiloto('Moises', 'Moisés Sepúlveda Merchán'));
  assert.ok(esSuPiloto('Cristobal Jimenez', 'CRISTÓBAL JIMÉNEZ Aragon'));
  assert.ok(esSuPiloto('Felix Doña', 'Félix Doña Ruiz'));
});

test('dorsales de la R1: otra persona no pasa aunque comparta nombre o apellido', () => {
  assert.equal(esSuPiloto('Alvaro Cobos', 'Álvaro Medina'), false);
  assert.equal(esSuPiloto('Manuel Merino', 'Alejandro Merino'), false);
  assert.equal(esSuPiloto('', 'Cualquiera'), false);
});

test('dorsales reservados: se bloquean los 35 de la R1 y los 27 de la R2 salvo el propio', () => {
  assert.equal(Object.keys(DORSALES_R1).length, 35);
  assert.equal(Object.keys(DORSALES_R2).length, 27);
  assert.equal(dorsalesBloqueados('Persona Nueva').length, 62 + Object.keys(DORSALES_R3).length);
  const moises = dorsalesBloqueados('Moises Sepúlveda Merchán');
  assert.equal(moises.length, 61 + Object.keys(DORSALES_R3).length);
  assert.ok(!moises.includes(18));
  assert.ok(moises.includes(7));
});

test('dorsales de la R1: Gustav Fischer es el Gustav Anders de la R1 y puede coger el 23', () => {
  assert.ok(esSuPiloto(DORSALES_R1[23], 'Gustav Fischer'));
  assert.ok(!dorsalesBloqueados('Gustav Fischer').includes(23));
  assert.ok(dorsalesBloqueados('Luis Iglesias').includes(23));
});

test('dorsales de la R2: no pisan ninguno de la R1', () => {
  for (const d of Object.keys(DORSALES_R2)) assert.ok(!(d in DORSALES_R1), `el ${d} está en las dos rondas`);
});

test('dorsales de la R2: el piloto con nombre puede coger el suyo; los apodos quedan bloqueados para todos', () => {
  assert.ok(!dorsalesBloqueados('Vito Crescimanno').includes(63));
  assert.ok(dorsalesBloqueados('Luis Iglesias').includes(63));
  assert.ok(!dorsalesBloqueados('Rebeca Quirós Sánchez').includes(65));
  // MATHEIS (76) puede ser Franz o Pablo: hasta saberlo no lo coge ninguno
  assert.ok(dorsalesBloqueados('Franz Matheis').includes(76));
  assert.ok(dorsalesBloqueados('Pablo Matheis').includes(76));
  assert.deepEqual(reservaDe(96), { ronda: 2, nombre: null });
  assert.deepEqual(reservaDe(38), { ronda: 1, nombre: 'Juan Amador' });
  assert.equal(reservaDe(2), undefined);
});

test('dorsales de la R3: no pisan los de la R1 ni la R2, y cada nombre puede coger el suyo', () => {
  for (const d of Object.keys(DORSALES_R3)) assert.ok(!(d in DORSALES_R1) && !(d in DORSALES_R2), `el ${d} ya estaba reservado`);
  assert.ok(!dorsalesBloqueados('Maria Esther Valle Casado').includes(53));
  assert.ok(dorsalesBloqueados('Maria Esther Valle Casado').includes(74)); // el 74 sigue siendo de JOSE1002 (R2)
  assert.ok(!dorsalesBloqueados('Carlos Calatayud').includes(61));
  assert.ok(dorsalesBloqueados('Victor Liedbeck').includes(847)); // KART 21: bloqueado para todos
  assert.deepEqual(reservaDe(907), { ronda: 3, nombre: 'Victor Liedbeck' });
});
