// Mensajes post-R2 (TEMPORAL, diciembre 2026): texto de cada piloto que corrió la R2 en Campillos, con los textos de
// John tal cual. Sin base de datos: recibe los datos del piloto y los globales y devuelve el mensaje o lo que falta.
// Se borra con la sección (lib/post-r2, src/pages/admin/post-r2.astro, src/scripts/admin/post-r2.ts).
//
// Segmentos:
// - pagado: tiene inscripción activa en la R3 (también si solo pagó la reserva). En el circuito paga 10 € menos.
// - no pagado: precio que pagaría − 10 € (por defecto 99 → 89).
// - limpio / sancionado: lo decide John (la hoja de temporada es la fuente; ver db/post-r2-sembrar.mjs).
// - menor: el mensaje va al tutor, en tercera persona ("Adam corrió", "¿Le guardo una?").

export const DESCUENTO_CENT = 1000;

const euros = (cent) => {
  const e = cent / 100;
  return Number.isInteger(e) ? String(e) : e.toFixed(2).replace('.', ',');
};

const COMPUESTOS = new Set(['juan', 'josé', 'jose', 'maría', 'maria', 'miguel']);
const capitaliza = (s) => s.toLocaleLowerCase('es').replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('es'));

/** Nombre de pila para el saludo: la primera palabra ("Alejandro Gabriel" → "Alejandro"), salvo los compuestos
 *  habituales ("Juan Carlos", "José Manuel", "Miguel Ángel"). Siempre con mayúscula inicial. */
export function nombrePila(nombre) {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  const n = partes.length > 1 && COMPUESTOS.has(partes[0].toLocaleLowerCase('es')) ? partes.slice(0, 2) : partes.slice(0, 1);
  return capitaliza(n.join(' '));
}

const INTRO = [
  'Te debía este mensaje desde la R2 en Campillos, y quería escribírtelo yo personalmente.',
  'Te lo digo claro: no estuvimos al nivel.',
  'El arbitraje y la organización fallaron, y eso no es lo que quiero para RUKC.',
].join('\n');

const MEDIDAS = [
  'Para el sábado:',
  '- Briefing obligatorio antes de correr: formato, lastre, conducta y cómo se sanciona.',
  '- Comisarios formados antes de la carrera, con criterios claros.',
  '- Todas las sanciones las reviso y las decido yo, con el mismo criterio para todos.',
].join('\n');

function bloqueSancion(p) {
  const menor = p.menor;
  const n = p.nombre;
  const linea1 = p.sancion === 'sancionado'
    ? (menor ? `Sé que ${n} tuvo ${p.texto_sancion}.` : `Sé que tuviste ${p.texto_sancion}.`)
      + ' Si crees que no fue justa, cuéntamelo antes del jueves y la reviso yo personalmente.'
    : null;
  const limpio = menor
    ? [`Además, ${n} corrió la R2 sin ninguna sanción.`, 'Ese es el piloto que quiero en la parrilla.']
    : ['Además, corriste la R2 sin ninguna sanción.', 'Ese es el piloto que quiero en la parrilla.'];

  if (!p.pagado) {
    const desc = menor
      ? `tiene 10 € de descuento en la R3: le sale a ${euros(p.precio_final_cent)} €.`
      : `tienes 10 € de descuento en la R3: te sale a ${euros(p.precio_final_cent)} €.`;
    return p.sancion === 'sancionado'
      ? `${linea1}\nY por cómo fue la R2, ${desc}`
      : `${limpio.join('\n')}\nPor eso ${desc}`;
  }
  const cobro = `el sábado en el circuito te cobro 10 € menos: pagas ${euros(p.resto_final_cent)} € en vez de ${euros(p.resto_cent)} €.`;
  return p.sancion === 'sancionado'
    ? `${linea1}\nY por cómo fue la R2, ${cobro}`
    : `${limpio.join('\n')}\nPor eso ${cobro}`;
}

/**
 * Lo que falta para poder generar el mensaje de un piloto (vacío = se puede generar).
 * p: { destino_telefono, menor, tutor_nombre, sancion, texto_sancion, pagado, precio_final_cent, resto_cent }
 */
export function faltan(p) {
  const f = [];
  if (!p.destino_telefono) f.push(p.menor ? 'teléfono del tutor' : 'teléfono');
  if (p.menor && !p.tutor_nombre) f.push('nombre del tutor');
  if (p.sancion === 'por_revisar') f.push('decidir si tuvo sanción');
  if (p.sancion === 'sancionado' && !String(p.texto_sancion || '').trim()) f.push('texto de la sanción');
  if (!p.pagado && !(p.precio_final_cent > 0)) f.push('precio');
  if (p.pagado && !(p.resto_cent >= DESCUENTO_CENT)) f.push('ya pagó la R3 entera: decidir cómo se le descuentan los 10 €');
  return f;
}

/**
 * Mensaje generado (sin la edición a mano de John). null si falta algún dato.
 * p: datos del piloto (ver faltan) + nombre (de pila del piloto), linea_personal.
 * g: { fecha_cierre, plazas }
 */
export function generar(p, g) {
  if (faltan(p).length) return null;
  if (!p.pagado && (!g?.fecha_cierre || g?.plazas == null)) return null;
  const saludo = `Hola ${p.menor ? p.tutor_nombre : p.nombre}, soy John de RaceUp.`;
  const bloque = [bloqueSancion(p), String(p.linea_personal || '').trim()].filter(Boolean).join('\n');
  const partes = [saludo, INTRO];
  if (p.pagado) {
    partes.push(p.menor
      ? `Gracias por apuntar a ${p.nombre} a la R3 de todas formas. Lo valoro de verdad.`
      : 'Gracias por apuntarte a la R3 de todas formas. Lo valoro de verdad.');
    partes.push(MEDIDAS, bloque, 'Nos vemos el sábado 12 en Kart&Fun Málaga.\nLlegada a las 11:00, salimos a las 12:00.');
  } else {
    partes.push(MEDIDAS, bloque,
      `R3: este sábado 12, Kart&Fun Málaga, 12:00.\nLas inscripciones cierran el ${g.fecha_cierre} y quedan ${g.plazas} plazas.`,
      p.menor ? '¿Le guardo una?' : '¿Te guardo una?');
  }
  return partes.join('\n\n');
}

/** Enlace de WhatsApp con el texto ya escrito. Teléfono E.164 (+34…). */
export const enlaceWhatsapp = (telefono, texto) =>
  `https://wa.me/${String(telefono).replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;
