// Píxel de Meta en /inscripcion y /inscripcion/confirmada.
// Solo se carga con el mismo criterio que ya usaba la API de conversiones (consentimiento de medición): quien aceptó las
// cookies en la página de campaña, o quien llegó desde ella (tiene la cookie _fbp) y no las rechazó.
// El resto de la web sigue sin píxel ni cookies de terceros (ver /cookies).
import { LANDING } from '../config/landing';

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; push?: unknown; loaded?: boolean; version?: string };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

const ls = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const cookie = (n: string) => document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]+)`))?.[1] ?? null;

/** Consentimiento de medición: el mismo que se guarda con la solicitud y usa la API de conversiones. */
export function medicionPermitida() {
  const consentimiento = ls('rukc_consent');
  return consentimiento !== 'no' && Boolean(cookie('_fbp') || consentimiento === 'yes');
}

let cargado = false;
/** Carga el píxel (una vez) y registra la visita. Devuelve false si no hay consentimiento de medición. */
export function cargarPixel() {
  if (!medicionPermitida()) return false;
  if (cargado) return true;
  cargado = true;
  if (!window.fbq) {
    const n: Fbq = function (...args: unknown[]) { n.callMethod ? n.callMethod(...args) : n.queue!.push(args); } as Fbq;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    window.fbq = n;
    if (!window._fbq) window._fbq = n;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.append(s);
  }
  window.fbq('init', LANDING.pixelId);
  window.fbq('track', 'PageView');
  return true;
}

/** Evento estándar del píxel. Sin consentimiento de medición no hace nada. */
export function evento(nombre: string, datos: Record<string, unknown>, eventID?: string) {
  if (!cargarPixel()) return;
  try { window.fbq!('track', nombre, datos, eventID ? { eventID } : undefined); } catch {}
}
