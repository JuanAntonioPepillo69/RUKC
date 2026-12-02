// Plazas que se enseñan al público (portada, landing de anuncios e /inscripcion).
// Regla de John: como mucho se enseña el 18 % del total de la parrilla (50 plazas → 9). Si las plazas libres de verdad
// suman menos, se enseñan las reales. Solo cuentan las categorías con la inscripción abierta.
// La misma lógica está en línea en src/landing/landing.html (la landing no carga módulos): si cambias esta, cambia aquella.

export const TOPE_VISIBLE = 0.18;

/**
 * categorias: [{ codigo, estado, plazas, libres }] tal como las da /api/catalogo para una ronda.
 * Devuelve { total, tope, quedan, porCategoria: { LIG: n, PES: n } }.
 * Al recortar al tope, el reparto es proporcional a las libres reales (resto mayor) y ninguna categoría con plazas
 * libres se queda en 0.
 */
export function plazasVisibles(categorias) {
  const cats = (categorias || []).map((c) => ({
    codigo: c.codigo,
    real: c.estado === 'abierta' ? Math.max(0, Math.floor(Number(c.libres) || 0)) : 0,
  }));
  const total = (categorias || []).reduce((s, c) => s + Math.max(0, Number(c.plazas) || 0), 0);
  const tope = Math.floor(total * TOPE_VISIBLE + 1e-9);
  const suma = cats.reduce((s, c) => s + c.real, 0);
  const porCategoria = Object.fromEntries(cats.map((c) => [c.codigo, c.real]));
  if (suma <= tope) return { total, tope, quedan: suma, porCategoria };

  // Primero una plaza a cada categoría con libres; el resto, en proporción a lo que le queda a cada una.
  const base = cats.map((c) => ({ ...c, n: Math.min(1, c.real, tope) }));
  let resto = tope - base.reduce((s, c) => s + c.n, 0);
  const pendiente = base.reduce((s, c) => s + (c.real - c.n), 0);
  if (resto > 0 && pendiente > 0) {
    const partes = base.map((c) => {
      const exacto = (resto * (c.real - c.n)) / pendiente;
      return { c, entero: Math.floor(exacto), fraccion: exacto - Math.floor(exacto) };
    });
    partes.forEach((p) => { p.c.n += p.entero; });
    resto -= partes.reduce((s, p) => s + p.entero, 0);
    partes.sort((a, b) => b.fraccion - a.fraccion || b.c.real - a.c.real);
    for (const p of partes) {
      if (resto <= 0) break;
      if (p.c.n < p.c.real) { p.c.n += 1; resto -= 1; }
    }
  }
  return { total, tope, quedan: base.reduce((s, c) => s + c.n, 0), porCategoria: Object.fromEntries(base.map((c) => [c.codigo, c.n])) };
}

/** "Quedan 4 en Ligeros · 5 en Pesados" (o "Ligeros completo" si no queda ninguna). */
export function textoPlazas({ porCategoria }) {
  const partes = [['LIG', 'Ligeros'], ['PES', 'Pesados']]
    .filter(([codigo]) => codigo in porCategoria)
    .map(([codigo, nombre]) => ({ n: porCategoria[codigo], nombre }));
  if (!partes.length) return '';
  if (partes.every((p) => p.n <= 0)) return 'Plazas completas: apúntate a la lista de espera';
  let dicho = false;
  return partes.map((p) => {
    if (p.n <= 0) return `${p.nombre} completo`;
    const t = `${dicho ? '' : 'Quedan '}${p.n} en ${p.nombre}`;
    dicho = true;
    return t;
  }).join(' · ');
}
