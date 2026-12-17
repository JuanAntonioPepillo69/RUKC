// Dorsales con los que se corrió la R1 de la T2, tal como salen publicados en /season-2. Están reservados toda la
// temporada: en la ficha solo puede elegirlos su piloto. JavaScript (no TypeScript) para que lo pueda importar lib/.
// Sebastián está corregido: en la hoja pone "Sebsatian" y no coincidiría con su nombre real. Gustav va solo con el nombre:
// en la R1 salió como "Gustav Anders" y en la web está como Gustav Fischer (es la misma persona, confirmado por John).

export const TEMPORADA_DORSALES_R1 = 'T2';

export const DORSALES_R1 = {
  1: 'Carlos Salva', 3: 'Andres Savcenko', 7: 'Alvaro Cobos', 8: 'Fabian Gonzales', 9: 'Sergio Lopez', 13: 'Samuel Ortega',
  14: 'Franz Matheis', 17: 'Sebastian', 18: 'Moises', 19: 'Alejandro Merino', 22: 'Manuel Merino', 23: 'Gustav',
  24: 'Patricio Castro', 25: 'Juan Carlos', 26: 'Joaquín', 27: 'Jose Manuel', 29: 'Rafa Lozano', 30: 'Joakim', 31: 'Abraham',
  32: 'Alvaro Moreno', 34: 'Cristobal Jimenez', 35: 'David Vivar', 37: 'Cesar Carrasco', 38: 'Juan Amador', 39: 'Rafa Amador',
  40: 'Dzmitry', 45: 'Manuel Mañero', 47: 'Artem', 48: 'Miguel Angel', 69: 'Felix Doña', 73: 'Favian Castro', 91: 'Alvaro Gomez',
  95: 'Pablo Matheis', 98: 'Rodrigo Gomez', 99: 'Jose Antonio',
};

// Dorsales asignados al azar en la R2 (Campillos) a quien corrió sin dorsal (exportaciones/R2-campillos). También quedan
// reservados toda la temporada. null = apodo de cronometraje sin identificar: bloqueado para todos hasta que se sepa quién
// es; entonces se pone aquí su nombre y en la hoja el nombre de verdad.
export const DORSALES_R2 = {
  6: 'Guille Larios', 43: 'Alejandro Farfán', 63: 'Vito Crescimanno', 65: 'Rebeca Quiros', 70: 'Ivan Navarro Ulloa',
  84: 'Julio Benítez', 90: 'Antonio Vargas Partida', 92: 'Luis Iglesias',
  55: null /* HELIOT */, 56: null /* MITSUOKE */, 57: null /* CONEJOOO */, 58: null /* PORTA */, 59: null /* MIGUEL 67 */,
  60: null /* sin identificar, 33.º de Pesados */, 64: null /* PACO 82 */, 67: null /* MYSTR LA CH */, 68: null /* MELLI25 */,
  74: null /* JOSE1002 */, 75: null /* MANFLUSCHA */, 76: null /* MATHEIS */, 77: null /* FERRET */, 78: null /* MARQUESITO */,
  79: null /* DYGY */, 82: null /* MINIDRIVER */, 83: null /* MCQUEEN_01 */, 96: null /* FRAY */, 97: null /* ADRIANOVII */,
};

// R3 (Kart&Fun Málaga). Al azar entre los libres, comprobados contra todas las fichas de T2, la hoja y las reservas anteriores:
// - quien corrió la R3 sin dorsal (los "KART N" son pilotos sin identificar: null);
// - las cinco fichas cuyo dorsal ya había corrido la R2 con otra persona (6, 43, 65, 74 y 96): mantiene el número quien
//   corrió primero con él y a estas personas se les da uno nuevo, reservado aquí a su nombre.
export const DORSALES_R3 = {
  907: 'Victor Liedbeck', 145: 'Rodrigo Méndez',
  847: null /* KART 21, Ligeros */, 863: null /* KART 4, Pesados */, 643: null /* KART 8, Pesados */, 970: null /* KART 7, Pesados */,
  52: 'Laura Bejar Gil', 71: 'Adolfo Meca', 61: 'Carlos Calatayud', 53: 'Maria Esther Valle Casado', 404: 'Samuel Wainwright',
};

const RESERVADOS = { ...DORSALES_R1, ...DORSALES_R2, ...DORSALES_R3 };

/** Reserva de un dorsal: ronda en la que se asignó y nombre de su piloto (null si aún no se sabe quién es), o undefined. */
export const reservaDe = (dorsal) =>
  dorsal in RESERVADOS ? { ronda: dorsal in DORSALES_R1 ? 1 : dorsal in DORSALES_R2 ? 2 : 3, nombre: RESERVADOS[dorsal] } : undefined;

const palabras = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);

/** ¿Es esta persona el piloto del dorsal reservado? Todas las palabras del nombre publicado tienen que estar en su nombre completo. */
export function esSuPiloto(nombrePublicado, nombreCompleto) {
  const suyas = new Set(palabras(nombreCompleto));
  const publicadas = palabras(nombrePublicado);
  return publicadas.length > 0 && publicadas.every((p) => suyas.has(p));
}

/** Dorsales reservados (R1 y R2) que esta persona no puede elegir: todos menos el suyo, si tiene uno. */
export const dorsalesBloqueados = (nombreCompleto) =>
  Object.entries(RESERVADOS).filter(([, nombre]) => !nombre || !esSuPiloto(nombre, nombreCompleto)).map(([dorsal]) => Number(dorsal));
