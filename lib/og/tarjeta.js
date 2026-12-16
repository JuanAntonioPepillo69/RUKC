// Tarjeta para compartir (Open Graph, 1200x630, PNG): la imagen que sale al pegar un enlace de la web en WhatsApp,
// Instagram, Telegram o X. Misma marca que la imagen de inscritos (lib/inscritos/imagen.js): negro y oro, Archivo e
// Inter, la foto de la parrilla en duotono y el escudo. Satori (árbol de nodos → SVG) + resvg (SVG → PNG).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

export const OG_W = 1200;
export const OG_H = 630;
const P = 64;

// Junto a este archivo o, cuando Astro lo empaqueta al generar la web, desde la raíz del proyecto
const RECURSOS = [fileURLToPath(new URL('../inscritos/recursos/', import.meta.url)), join(process.cwd(), 'lib/inscritos/recursos/')];
const recurso = (nombre) => readFileSync(join(RECURSOS.find((d) => existsSync(join(d, nombre))) ?? RECURSOS[1], nombre));
const C = { ink: '#0a0a0b', paper: '#f6f3ec', muted: '#a6a39c', gold: '#d4a62a', goldLo: '#a9781a', goldHi: '#f4d97e', red: '#d10007' };
const ORO = `linear-gradient(180deg, ${C.goldHi} 0%, ${C.gold} 45%, ${C.goldLo} 100%)`;

let _recursos;
function recursos() {
  if (_recursos) return _recursos;
  const fuentes = [];
  const reg = (name, base, weight) => {
    for (const sub of ['latin', 'latin-ext']) fuentes.push({ name, data: recurso(`fuentes/${base}-${sub}.ttf`), weight, style: 'normal' });
  };
  reg('ArchivoBlack', 'Archivo-Black', 900);
  reg('ArchivoCond', 'Archivo-CondXBold', 800);
  reg('Inter', 'Inter-Medium', 500);
  reg('Inter', 'Inter-Bold', 700);
  _recursos = {
    fuentes,
    escudo: `data:image/png;base64,${recurso('escudo.png').toString('base64')}`,
    foto: `data:image/jpeg;base64,${recurso('foto-parrilla.jpg').toString('base64')}`,
  };
  return _recursos;
}

const limpiar = (hijos) => hijos.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== '');
const div = (style, ...hijos) => {
  const c = limpiar(hijos);
  return { type: 'div', props: { style: { display: 'flex', ...style }, children: c.length === 1 ? c[0] : c } };
};
const img = (src, w, h, style = {}) => ({ type: 'img', props: { src, width: w, height: h, style } });

/** Tamaño del título según su largo: los cortos, grandes; los largos, sin salirse de dos líneas. */
export function tamanoTitulo(titulo) {
  const n = [...titulo].length;
  if (n <= 14) return 104;
  if (n <= 22) return 88;
  if (n <= 32) return 72;
  if (n <= 44) return 60;
  return 50;
}

/**
 * Árbol de nodos de la tarjeta.
 * d = { antetitulo, titulo, subtitulo?, filas?: [{ etiqueta, valor, acento?: 'oro'|'rojo' }], pie? }
 */
export function nodoTarjeta(d) {
  const r = recursos();
  const filas = (d.filas ?? []).slice(0, 3);
  return div(
    { width: OG_W, height: OG_H, position: 'relative', backgroundColor: C.ink, color: C.paper, fontFamily: 'Inter' },
    img(r.foto, OG_W, OG_H, { position: 'absolute', top: 0, left: 0, width: OG_W, height: OG_H, objectFit: 'cover', opacity: 0.42, filter: 'grayscale(1)' }),
    div({ position: 'absolute', top: 0, left: 0, width: OG_W, height: OG_H, backgroundImage: `linear-gradient(90deg, ${C.ink} 0%, rgba(10,10,11,0.92) 48%, rgba(10,10,11,0.55) 100%)` }),
    div({ position: 'absolute', top: 0, left: 0, width: 12, height: OG_H, backgroundImage: ORO }),
    div(
      { position: 'absolute', top: P, left: P + 12, right: P, bottom: P, flexDirection: 'column', justifyContent: 'space-between' },
      div(
        { alignItems: 'center', gap: 20 },
        img(r.escudo, 72, 72, { width: 72, height: 72 }),
        div({ fontFamily: 'ArchivoCond', fontSize: 26, letterSpacing: '0.18em', color: C.gold, textTransform: 'uppercase' }, d.antetitulo),
      ),
      div(
        { flexDirection: 'column', gap: 14 },
        div({ fontFamily: 'ArchivoBlack', fontSize: tamanoTitulo(d.titulo), lineHeight: 1.0, letterSpacing: '-0.02em', maxWidth: 1000 }, d.titulo),
        d.subtitulo ? div({ fontSize: 30, color: C.muted, fontWeight: 500 }, d.subtitulo) : null,
      ),
      filas.length
        ? div(
          { gap: 18 },
          filas.map((f) => div(
            { flexDirection: 'column', padding: '16px 22px', borderRadius: 14, border: '1px solid rgba(246,243,236,0.16)', backgroundColor: 'rgba(10,10,11,0.6)', minWidth: 230, maxWidth: 520 },
            div({ fontFamily: 'ArchivoCond', fontSize: 20, letterSpacing: '0.14em', textTransform: 'uppercase', color: f.acento === 'rojo' ? '#ff4b52' : C.gold }, f.etiqueta),
            div({ fontSize: 30, fontWeight: 700, marginTop: 6 }, f.valor),
          )),
        )
        : null,
      div({ justifyContent: 'space-between', fontSize: 22, color: C.muted }, div({}, d.pie ?? 'RaceUp Karting Championship'), div({ fontWeight: 700, color: C.paper }, 'raceupkc.com')),
    ),
  );
}

/** PNG de la tarjeta. */
export async function tarjetaOg(d) {
  const svg = await satori(nodoTarjeta(d), { width: OG_W, height: OG_H, fonts: recursos().fuentes });
  return new Resvg(svg, { fitTo: { mode: 'width', value: OG_W } }).render().asPng();
}
