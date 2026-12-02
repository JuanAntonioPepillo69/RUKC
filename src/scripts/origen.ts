// Atribución (decisión D1): guarda en el navegador de dónde llegó la visita para registrarlo con la reserva.
// - rukc_origen_primero: la primera llegada con origen conocido (no se vuelve a tocar).
// - rukc_origen: la última (se actualiza solo si la visita trae UTM o fbclid nuevos, o llega desde otra web).
// Solo se guardan parámetros de campaña, la página de llegada y la web de procedencia; nada personal.
// Además, los enlaces a /inscripcion llevan los UTM de la llegada en la URL, para que no se pierdan si el navegador
// (por ejemplo, el de Instagram o Facebook) no conserva el almacenamiento local.
// La misma lógica está en línea en src/landing/landing.html.
const CLAVES = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'] as const;
export const CLAVES_UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const;

const leer = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };

/** UTM de la visita: los de la URL actual o, si no trae, los de la última llegada guardada. */
export function utmActuales(): Record<string, string> {
  const url = new URL(location.href);
  const deUrl: Record<string, string> = {};
  for (const k of CLAVES_UTM) { const v = url.searchParams.get(k); if (v) deUrl[k] = v.slice(0, 300); }
  if (Object.keys(deUrl).length) return deUrl;
  const guardado = leer('rukc_origen') || {};
  const out: Record<string, string> = {};
  for (const k of CLAVES_UTM) if (typeof guardado[k] === 'string' && guardado[k]) out[k] = guardado[k];
  return out;
}

/** Añade los UTM de la visita a un enlace interno (sin pisar los que ya lleve). */
export function conUtm(href: string) {
  const utm = utmActuales();
  if (!Object.keys(utm).length) return href;
  const u = new URL(href, location.origin);
  for (const [k, v] of Object.entries(utm)) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  return u.origin === location.origin ? u.pathname + u.search + u.hash : u.href;
}

try {
  const url = new URL(location.href);
  const datos: Record<string, string> = {};
  for (const k of CLAVES) {
    const v = url.searchParams.get(k);
    if (v) datos[k] = v.slice(0, 300);
  }
  let externa = '';
  try { externa = document.referrer && new URL(document.referrer).host !== location.host ? new URL(document.referrer).origin : ''; } catch {}
  const conCampana = Object.keys(datos).length > 0;
  const tiene = (k: string) => { try { return !!localStorage.getItem(k); } catch { return true; } };
  // Los UTM que pasamos nosotros de una página a otra no son una llegada nueva: no se pisa la página de llegada.
  const previo = leer('rukc_origen');
  const mismaCampana = conCampana && !externa && previo && !datos.fbclid
    && CLAVES_UTM.every((k) => (datos[k] ?? '') === (previo[k] ?? ''));
  if (!mismaCampana && (conCampana || externa || !tiene('rukc_origen'))) {
    const origen = JSON.stringify({ ...datos, landing_path: location.pathname, referrer: externa || undefined, capturada_en: new Date().toISOString() });
    localStorage.setItem('rukc_origen', origen);
    if (!tiene('rukc_origen_primero')) localStorage.setItem('rukc_origen_primero', origen);
  }
} catch {}

try {
  document.querySelectorAll<HTMLAnchorElement>('a[href^="/inscripcion"]').forEach((a) => { a.href = conUtm(a.getAttribute('href')!); });
} catch {}
