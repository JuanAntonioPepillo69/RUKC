// Cálculo de la sección Cobros, sin base de datos ni dependencias: lo usan el servidor (lib/panel/cobros.js), la
// pantalla del panel (búsqueda y filtros) y los tests (tests/cobros.test.ts).
// Importes siempre en céntimos enteros. El estado que se enseña sale del saldo, no del campo inscripcion.estado
// (que en asistio / no_presentado deja de recalcularse).

/** Métodos que se registran en el circuito y cómo se llaman en pantalla. */
export const METODOS_CIRCUITO = {
  efectivo: 'Efectivo',
  bizum_manual: 'Bizum',
  tarjeta_tpv: 'Tarjeta',
  transferencia: 'Transferencia',
  otro: 'Otro',
};

/** Nombre legible de cualquier método de pago (también los de Stripe, que llegan solos por el webhook). */
export const nombreMetodo = (m) => METODOS_CIRCUITO[m]
  ?? { stripe_tarjeta: 'Stripe tarjeta', stripe_bizum: 'Stripe Bizum', stripe_otro: 'Stripe' }[m] ?? m;

/** La transferencia hecha en el circuito queda por verificar (se confirma en Hoy al verla en el banco). */
export const confirmaAlMomento = (metodo) => metodo !== 'transferencia';

/**
 * Estado de cobro de una inscripción.
 * fila: { precio_cent, pagado_cent (pagos confirmados), credito_cent (canjes), por_verificar_cent (pagos aún sin
 * confirmar), producto }.
 * Devuelve { estado: 'pagado' | 'parcial' | 'pendiente', saldo_cent, cobrable_cent, por_pase }.
 * - saldo: precio − pagado − crédito (lo que falta de verdad).
 * - cobrable: saldo − lo pendiente de verificar (lo que se puede cobrar ahora sin pasarse del precio).
 * - por_pase: la ronda es de un pase de temporada.
 */
export function estadoCobro(fila) {
  const precio = ent(fila.precio_cent);
  const pagado = ent(fila.pagado_cent);
  const credito = ent(fila.credito_cent);
  const porVerificar = ent(fila.por_verificar_cent);
  const saldo = precio - pagado - credito;
  const estado = saldo <= 0 ? 'pagado' : pagado + credito > 0 ? 'parcial' : 'pendiente';
  return {
    estado,
    saldo_cent: Math.max(0, saldo),
    cobrable_cent: Math.max(0, saldo - porVerificar),
    por_pase: Boolean(fila.producto) && fila.producto !== 'carrera_suelta',
  };
}

/** Contadores de la cabecera. filas: inscritos ya con estadoCobro aplicado (estado, saldo_cent, pagado_cent...). */
export function totales(filas) {
  const t = { inscritos: 0, pagados: 0, parciales: 0, pendientes: 0, cobrado_cent: 0, falta_cent: 0, por_verificar_cent: 0 };
  for (const f of filas) {
    t.inscritos += 1;
    if (f.estado === 'pagado') t.pagados += 1;
    else if (f.estado === 'parcial') t.parciales += 1;
    else t.pendientes += 1;
    t.cobrado_cent += ent(f.pagado_cent) + ent(f.credito_cent);
    t.falta_cent += ent(f.saldo_cent);
    t.por_verificar_cent += ent(f.por_verificar_cent);
  }
  return t;
}

/** Total por método de los cobros que cuentan (confirmados; los anulados y fallidos no). cobros: { metodo, estado, importe_cent }. */
export function totalPorMetodo(cobros) {
  const r = {};
  for (const c of cobros) {
    if (!CUENTAN.includes(c.estado)) continue;
    r[c.metodo] = (r[c.metodo] ?? 0) + ent(c.importe_cent);
  }
  return r;
}
const CUENTAN = ['confirmado', 'reembolsado_parcial', 'reembolsado'];

/**
 * Comprueba un importe a cobrar contra lo que se puede cobrar. Devuelve null si vale o el mensaje de error.
 */
export function errorImporte(importeCent, cobrableCent) {
  if (!Number.isInteger(importeCent) || importeCent <= 0) return 'Indica un importe mayor que 0.';
  if (cobrableCent <= 0) return 'No le queda nada por cobrar.';
  if (importeCent > cobrableCent) return `Como mucho se pueden cobrar ${euros(cobrableCent)}.`;
  return null;
}

/** "12,50" o "12.5" → 1250 céntimos; null si no es un importe. */
export function aCentimos(texto) {
  const t = String(texto ?? '').trim().replace(/\s|€/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Una nota no puede llevar números largos (tarjeta, cuenta, IBAN): no se guardan datos bancarios. */
export const pareceDatoBancario = (texto) => /(\d[\s-]?){12,}/.test(String(texto ?? '')) || /\bES\d{2}[\s\d]{10,}/i.test(String(texto ?? ''));

/** Texto para buscar sin acentos ni mayúsculas. */
export const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * ¿La fila coincide con lo buscado? Por nombre, nombre de competición, dorsal o teléfono (del piloto o de quien paga).
 * Con dígitos, compara también los últimos dígitos del teléfono ("600 11" encuentra +34600112233).
 */
export function coincide(fila, consulta) {
  const q = normalizar(consulta);
  if (!q) return true;
  const digitos = q.replace(/\D/g, '');
  if (digitos && digitos.length === q.replace(/[\s+]/g, '').length) {
    if (String(fila.dorsal ?? '') === digitos) return true;
    return [fila.telefono, fila.pagador_telefono].some((t) => String(t ?? '').replace(/\D/g, '').includes(digitos));
  }
  const texto = normalizar([fila.piloto, fila.nombre_competicion, fila.pagador].filter(Boolean).join(' '));
  return q.split(/\s+/).every((p) => texto.includes(p));
}

const ent = (n) => (n == null || n === '' ? 0 : Math.trunc(Number(n)) || 0);
const euros = (cent) => `${(cent / 100).toFixed(2).replace('.', ',')} €`;
