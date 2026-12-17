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

test('dorsales reservados: se bloquean los 34 de la R1 y los 27 de la R2 salvo el propio', () => {
  assert.equal(Object.keys(DORSALES_R1).length, 34);
  assert.equal(Object.keys(DORSALES_R2).length, 27);
  assert.equal(dorsalesBloqueados('Persona Nueva').length, 61 + Object.keys(DORSALES_R3).length);
  const moises = dorsalesBloqueados('Moises Sepúlveda Merchán');
  assert.equal(moises.length, 60 + Object.keys(DORSALES_R3).length);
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
  assert.ok(!dorsalesBloqueados('Rebeca Quirós Sánchez').includes(552));
  // MATHEIS (76) puede ser Franz o Pablo: hasta saberlo no lo coge ninguno
  assert.ok(dorsalesBloqueados('Franz Matheis').includes(76));
  assert.ok(dorsalesBloqueados('Pablo Matheis').includes(76));
  assert.equal(reservaDe(96), undefined); // vuelve a ser de la ficha de Samuel Wainwright
  assert.deepEqual(reservaDe(248), { ronda: 2, nombre: null }); // FRAY
  assert.deepEqual(reservaDe(38), { ronda: 1, nombre: 'Juan Amador' });
  assert.equal(reservaDe(2), undefined);
});

test('dorsales de la R3: no pisan los de la R1 ni la R2, y cada nombre puede coger el suyo', () => {
  for (const d of Object.keys(DORSALES_R3)) assert.ok(!(d in DORSALES_R1) && !(d in DORSALES_R2), `el ${d} ya estaba reservado`);
  // Se queda el dorsal quien lo eligió antes: 6, 43, 65, 74 y 96 vuelven a ser de sus fichas y no están reservados
  for (const d of [6, 43, 65, 74, 96]) assert.equal(reservaDe(d), undefined, `el ${d} no debe estar reservado`);
  assert.ok(!dorsalesBloqueados('Maria Esther Valle Casado').includes(74));
  assert.ok(dorsalesBloqueados('Persona Nueva').includes(761)); // JOSE1002: bloqueado para todos
  assert.ok(!dorsalesBloqueados('Alejandro Farfán').includes(90));
  assert.ok(dorsalesBloqueados('Antonio Vargas Partida').includes(90));
  assert.ok(!dorsalesBloqueados('Antonio Vargas Partida').includes(548));
  assert.ok(dorsalesBloqueados('Victor Liedbeck').includes(863)); // KART 4: bloqueado para todos
  assert.equal(reservaDe(847), undefined); // el KART 21 era Joakim (#30): el 847 queda libre
  assert.ok(!dorsalesBloqueados('Joakim').includes(30));
  assert.deepEqual(reservaDe(907), { ronda: 3, nombre: 'Victor Liedbeck' });
});

test('el 13 lo comparten Samuel Ortega (Ligeros) y Rafa Lozano (Pesados); el 29 queda libre', () => {
  assert.deepEqual(reservaDe(13), { ronda: 1, nombre: ['Samuel Ortega', 'Rafa Lozano'] });
  assert.ok(esSuPiloto(reservaDe(13)!.nombre, 'Rafa Lozano'));
  assert.ok(esSuPiloto(reservaDe(13)!.nombre, 'Samuel Ortega Ruiz'));
  assert.ok(!dorsalesBloqueados('Rafa Lozano').includes(13));
  assert.ok(!dorsalesBloqueados('Samuel Ortega').includes(13));
  assert.ok(dorsalesBloqueados('Persona Nueva').includes(13));
  assert.equal(reservaDe(29), undefined);
  assert.ok(!dorsalesBloqueados('Persona Nueva').includes(29));
});
