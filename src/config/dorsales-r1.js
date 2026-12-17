// Dorsales con los que se corrió la R1 de la T2, tal como salen publicados en /season-2. Están reservados toda la
// temporada: en la ficha solo puede elegirlos su piloto. JavaScript (no TypeScript) para que lo pueda importar lib/.
// Sebastián está corregido: en la hoja pone "Sebsatian" y no coincidiría con su nombre real. Gustav va solo con el nombre:
// en la R1 salió como "Gustav Anders" y en la web está como Gustav Fischer (es la misma persona, confirmado por John).
// Un dorsal puede repetirse entre categorías (17/12): el 13 es de Samuel Ortega (Ligeros) y de Rafa Lozano (Pesados), que
// llevaba el 29 hasta entonces. El 29 queda libre. Un dorsal compartido lleva la lista de sus dos pilotos.

export const TEMPORADA_DORSALES_R1 = 'T2';

export const DORSALES_R1 = {
  1: 'Carlos Salva', 3: 'Andres Savcenko', 7: 'Alvaro Cobos', 8: 'Fabian Gonzales', 9: 'Sergio Lopez', 13: ['Samuel Ortega', 'Rafa Lozano'],
  14: 'Franz Matheis', 17: 'Sebastian', 18: 'Moises', 19: 'Alejandro Merino', 22: 'Manuel Merino', 23: 'Gustav',
  24: 'Patricio Castro', 25: 'Juan Carlos', 26: 'Joaquín', 27: 'Jose Manuel', 30: 'Joakim', 31: 'Abraham',
  32: 'Alvaro Moreno', 34: 'Cristobal Jimenez', 35: 'David Vivar', 37: 'Cesar Carrasco', 38: 'Juan Amador', 39: 'Rafa Amador',
  40: 'Dzmitry', 45: 'Manuel Mañero', 47: 'Artem', 48: 'Miguel Angel', 69: 'Felix Doña', 73: 'Favian Castro', 91: 'Alvaro Gomez',
  95: 'Pablo Matheis', 98: 'Rodrigo Gomez', 99: 'Jose Antonio',
};

// Dorsales asignados al azar en la R2 (Campillos) a quien corrió sin dorsal (exportaciones/R2-campillos). También quedan
// reservados toda la temporada. null = apodo de cronometraje sin identificar: bloqueado para todos hasta que se sepa quién
// es; entonces se pone aquí su nombre y en la hoja el nombre de verdad.
// Regla de la organización (17/12): se queda el dorsal quien lo eligió antes. El sorteo de la R2 (29/11) había repetido
// números que ya estaban en fichas anteriores (6, 43, 65, 74, 90 y 96); esas fichas los conservan y los pilotos de la R2
// pasan a 355, 552, 548, 761 y 248. Farfán ya tenía el 90 en su ficha desde el 22/11.
export const DORSALES_R2 = {
  355: 'Guille Larios', 90: 'Alejandro Farfán', 63: 'Vito Crescimanno', 552: 'Rebeca Quiros', 70: 'Ivan Navarro Ulloa',
  84: 'Julio Benítez', 548: 'Antonio Vargas Partida', 92: 'Luis Iglesias',
  55: null /* HELIOT */, 56: null /* MITSUOKE */, 57: null /* CONEJOOO */, 58: null /* PORTA */, 59: null /* MIGUEL 67 */,
  60: null /* sin identificar, 33.º de Pesados */, 64: null /* PACO 82 */, 67: null /* MYSTR LA CH */, 68: null /* MELLI25 */,
  761: null /* JOSE1002 */, 75: null /* MANFLUSCHA */, 76: null /* MATHEIS */, 77: null /* FERRET */, 78: null /* MARQUESITO */,
  79: null /* DYGY */, 82: null /* MINIDRIVER */, 83: null /* MCQUEEN_01 */, 248: null /* FRAY */, 97: null /* ADRIANOVII */,
};

// R3 (Kart&Fun Málaga): quien corrió sin dorsal, al azar entre los libres (comprobados contra todas las fichas de T2, la hoja
// y las reservas). Los "KART N" son pilotos sin identificar: null. El KART 21 de Ligeros resultó ser Joakim (#30, ya
// reservado desde la R1): su resultado pasa a su dorsal y el 847 queda libre.
export const DORSALES_R3 = {
  907: 'Victor Liedbeck', 145: 'Rodrigo Méndez',
  863: null /* KART 4, Pesados */, 643: null /* KART 8, Pesados */, 970: null /* KART 7, Pesados */,
};

const RESERVADOS = { ...DORSALES_R1, ...DORSALES_R2, ...DORSALES_R3 };

/** Reserva de un dorsal: ronda en la que se asignó y nombre de su piloto (null si aún no se sabe quién es; una lista si
 * lo comparten un piloto de Ligeros y otro de Pesados), o undefined. */
export const reservaDe = (dorsal) =>
  dorsal in RESERVADOS ? { ronda: dorsal in DORSALES_R1 ? 1 : dorsal in DORSALES_R2 ? 2 : 3, nombre: RESERVADOS[dorsal] } : undefined;

const palabras = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);

/** ¿Es esta persona el piloto del dorsal reservado? Todas las palabras del nombre publicado tienen que estar en su nombre completo.
 * Con un dorsal compartido (lista de nombres), basta con que sea uno de ellos. */
export function esSuPiloto(nombrePublicado, nombreCompleto) {
  if (Array.isArray(nombrePublicado)) return nombrePublicado.some((n) => esSuPiloto(n, nombreCompleto));
  const suyas = new Set(palabras(nombreCompleto));
  const publicadas = palabras(nombrePublicado);
  return publicadas.length > 0 && publicadas.every((p) => suyas.has(p));
}

/** Dorsales reservados (R1 y R2) que esta persona no puede elegir: todos menos el suyo, si tiene uno. */
export const dorsalesBloqueados = (nombreCompleto) =>
  Object.entries(RESERVADOS).filter(([, nombre]) => !nombre || !esSuPiloto(nombre, nombreCompleto)).map(([dorsal]) => Number(dorsal));
