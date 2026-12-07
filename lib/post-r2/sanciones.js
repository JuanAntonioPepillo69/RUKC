// Sanciones de la R2 (Campillos, 22-11-2026) sacadas de la pestaña Sanciones de la hoja de temporada el 7-12-2026.
// Se cruzan por nombre (los dorsales de la base no siempre coinciden con los de la hoja). Solo se usan al crear la
// fila de cada piloto en mensaje_post_r2; después manda lo que John cambie en el panel. TEMPORAL: se borra con la sección.

export const SANCIONES_R2 = [
  { nombre: ['sebastian', 'quiros'], sancion: 'sancionado',
    texto: 'una sanción de 5 segundos por ganar ventaja con un contacto sin devolver la posición' },
  { nombre: ['antonio jesus', 'rios'], sancion: 'sancionado',
    texto: 'una sanción en los libres: dos avisos por adelantar con contacto' },
  { nombre: ['felix', 'doña'], sancion: 'sancionado',
    texto: 'una sanción de 10 segundos por sacar de pista a un rival en una curva' },
  { nombre: ['alvaro', 'cobos'], sancion: 'por_revisar',
    texto: 'una vuelta anulada en la clasificación por adelantar saliéndote de la pista',
    nota: 'Hoja: vuelta anulada en la clasificación, sin efecto en la parrilla ni en los puntos (0 PP). ¿Cuenta como sanción?' },
  { nombre: ['frailin', 'brito'], sancion: 'por_revisar',
    texto: 'una sanción de 5 segundos por un contacto leve en la curva 9, la segunda vez en la carrera',
    nota: 'Hoja: #96 "FRAY", sin identificar. ¿Es él?' },
];

const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Sanción de la hoja para un piloto (por nombre completo) o null si corrió limpio. */
export function sancionDe(nombreCompleto) {
  const n = normal(nombreCompleto);
  return SANCIONES_R2.find((s) => s.nombre.every((parte) => n.includes(normal(parte)))) ?? null;
}
