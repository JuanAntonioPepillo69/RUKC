// Lee la temporada desde Google Sheets (o desde los datos DEMO si no hay hoja conectada) y la valida.
// La hoja debe estar compartida como "Cualquier persona con el enlace: lector" (se descarga como Excel).
// Su ID va en la variable de entorno RUKC_SHEET_ID (en Vercel: Settings > Environment Variables).
import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import path from 'node:path';
import type { Carrera, Categoria, Config, EstadoRonda, Media, Mencion, Piloto, Resultado, Ronda, Sancion, Temporada, VideoYoutube } from './types.ts';

export const PESTANAS = ['Config', 'Rondas', 'Pilotos', 'Resultados', 'Sanciones', 'Menciones'] as const;
/** Pestañas que pueden no existir: Media la crea y rellena el botón Publicar web. */
export const OPCIONALES = ['Media'] as const;
type Pestana = (typeof PESTANAS)[number] | (typeof OPCIONALES)[number];
const TODAS: Pestana[] = [...PESTANAS, ...OPCIONALES];
const esOpcional = (t: string) => (OPCIONALES as readonly string[]).includes(t);
type Fila = Record<string, string>;

// ---------- CSV ----------
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
// "Vuelta rápida" -> "vuelta_rapida"
const clave = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function aFilas(rows: string[][]): Fila[] {
  const [head = [], ...body] = rows;
  const keys = head.map(clave);
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

// ---------- lectura ----------
// Datos DEMO: un CSV por pestaña en data/demo
async function leerDemo(tab: Pestana): Promise<Fila[]> {
  const file = path.join(process.cwd(), 'data', 'demo', `${tab.toLowerCase()}.csv`);
  try {
    return aFilas(parseCsv(await fs.readFile(file, 'utf8')));
  } catch (err) {
    if (esOpcional(tab)) return [];
    throw err;
  }
}

// ---------- enlaces de fotos y vídeos ----------
/** ID de una carpeta de Drive a partir de su enlace (https://drive.google.com/drive/folders/ID...). */
export function carpetaDrive(url: string): string | null {
  return url.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/)?.[1] ?? null;
}
/** Vídeo o lista de YouTube a partir de cualquier enlace habitual (watch, youtu.be, shorts, live, playlist). */
export function youtube(url: string): VideoYoutube | null {
  const video = url.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/)?.[1];
  if (video) return { tipo: 'video', id: video };
  const lista = url.match(/[?&]list=([\w-]{10,})/)?.[1];
  if (lista) return { tipo: 'lista', id: lista };
  return null;
}

// Hoja real: se descarga entera como Excel en una sola petición. Así no hay que publicar cada pestaña
// y las fechas y números llegan tal cual (la exportación CSV de Google adivina tipos y puede vaciar celdas).
const texto = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return String(v.text);
    if ('result' in v) return texto(v.result as ExcelJS.CellValue);
    return '';
  }
  return String(v);
};
async function leerHoja(sheetId: string): Promise<Record<Pestana, Fila[]>> {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`);
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || type.includes('text/html')) {
    throw new Error(`No se pudo descargar la hoja de la temporada (HTTP ${res.status}). Compártela como "Cualquier persona con el enlace: lector" y revisa RUKC_SHEET_ID.`);
  }
  return leerLibro(await res.arrayBuffer());
}

/** Convierte el Excel de la hoja en filas por pestaña. */
/**
 * Quita del Excel las "tablas" (Insertar tabla / Dar formato como tabla en Google Sheets o Excel).
 * Solo son formato, no datos, y exceljs falla al leer las que exporta Google.
 */
async function sinTablas(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(buf);
  const tablas = Object.keys(zip.files).filter((n) => /^xl\/tables\//.test(n));
  if (!tablas.length) return buf;
  for (const n of tablas) zip.remove(n);
  for (const n of Object.keys(zip.files)) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/.test(n)) {
      const x = await zip.file(n)!.async('string');
      zip.file(n, x.replace(/<tableParts[\s\S]*?<\/tableParts>|<tableParts[^>]*\/>/g, ''));
    } else if (/^xl\/worksheets\/_rels\/.*\.rels$/.test(n)) {
      const x = await zip.file(n)!.async('string');
      zip.file(n, x.replace(/<Relationship [^>]*Target="[^"]*tables\/[^"]*"[^>]*\/>/g, ''));
    } else if (n === '[Content_Types].xml') {
      const x = await zip.file(n)!.async('string');
      zip.file(n, x.replace(/<Override [^>]*PartName="\/xl\/tables\/[^"]*"[^>]*\/>/g, ''));
    }
  }
  return zip.generateAsync({ type: 'arraybuffer' });
}

export async function leerLibro(buf: ArrayBuffer): Promise<Record<Pestana, Fila[]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await sinTablas(buf));
  const out = {} as Record<Pestana, Fila[]>;
  for (const tab of TODAS) {
    const ws = wb.getWorksheet(tab);
    if (!ws && esOpcional(tab)) { out[tab] = []; continue; }
    if (!ws) throw new Error(`Falta la pestaña "${tab}" en la hoja (el nombre tiene que ser exactamente ese).`);
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) cells.push(texto(row.getCell(c).value).trim());
      if (cells.some((x) => x)) rows.push(cells);
    });
    out[tab] = aFilas(rows);
  }
  return out;
}

// ---------- conversión y validación ----------
class Errores {
  list: string[] = [];
  add(tab: string, fila: number, msg: string) { this.list.push(`${tab}, fila ${fila + 2}: ${msg}`); }
}
const SI = new Set(['x', 'si', 'sí', 's', 'true', 'verdadero', '1', 'yes']);
const bool = (v: string | undefined) => SI.has((v ?? '').trim().toLowerCase());
const int = (v: string | undefined): number | null => {
  const s = (v ?? '').trim();
  if (!s) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
/** Acepta 2026-10-17, 17/10/2026 y 17/10/26. */
function fecha(v: string | undefined): string | null {
  const s = (v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
const categoria = (v: string | undefined): Categoria | null => {
  const s = clave(v ?? '');
  return s.startsWith('lig') ? 'Ligeros' : s.startsWith('pes') ? 'Pesados' : null;
};
// Pilotos: además de Ligeros o Pesados, "Ambas" o "Ligeros y Pesados" para quien compite en las dos
const categoriaPiloto = (v: string | undefined): Piloto['categoria'] | null => {
  const s = clave(v ?? '');
  if (s.startsWith('amb') || (s.includes('lig') && s.includes('pes'))) return 'Ambas';
  return categoria(v);
};

export function construirTemporada(tabs: Record<Pestana, Fila[]>, demo: boolean): Temporada {
  const e = new Errores();

  const cfg = Object.fromEntries(tabs.Config.map((f) => [clave(f.clave ?? ''), f.valor ?? '']));
  const descarte = clave(cfg.descarte ?? 'auto');
  const config: Config = {
    descarte: descarte === 'si' ? 'si' : descarte === 'no' ? 'no' : 'auto',
    aviso: cfg.aviso ?? '',
  };

  const conResultados = new Set(tabs.Resultados.map((f) => int(f.ronda)));
  const rondas: Ronda[] = [];
  tabs.Rondas.forEach((f, i) => {
    const n = int(f.ronda), d = fecha(f.fecha);
    if (!n || Number.isNaN(n)) return e.add('Rondas', i, `"ronda" debe ser un número (está "${f.ronda}")`);
    if (!d) return e.add('Rondas', i, `fecha no válida "${f.fecha}" (usa 17/10/2026)`);
    if (!f.circuito) e.add('Rondas', i, 'falta el circuito');
    let estado = clave(f.estado) as EstadoRonda;
    if (!estado) estado = conResultados.has(n) ? 'disputada' : 'programada';
    if (!['programada', 'disputada', 'aplazada', 'cancelada'].includes(estado)) e.add('Rondas', i, `estado "${f.estado}" no válido (programada, disputada, aplazada o cancelada)`);
    const carrera = (clave(f.carrera) || 'completa') as Carrera;
    if (!['completa', 'mitad', 'nula'].includes(carrera)) e.add('Rondas', i, `carrera "${f.carrera}" no válida (completa, mitad o nula)`);
    if (rondas.some((r) => r.ronda === n)) e.add('Rondas', i, `la ronda ${n} está repetida`);
    const fotos = (f.fotos ?? '').trim();
    if (fotos && !carpetaDrive(fotos)) e.add('Rondas', i, `"fotos" tiene que ser el enlace a una carpeta de Google Drive (está "${fotos}")`);
    const videos: VideoYoutube[] = [];
    for (const enlace of (f.videos ?? '').split(/[\s,;]+/).filter(Boolean)) {
      const v = youtube(enlace);
      if (v) videos.push(v); else e.add('Rondas', i, `"${enlace}" no es un enlace de YouTube válido`);
    }
    rondas.push({ ronda: n, fecha: d, circuito: f.circuito, estado, carrera, nota: f.nota ?? '', fotos, videos });
  });
  rondas.sort((a, b) => a.ronda - b.ronda);

  const pilotos: Piloto[] = [];
  tabs.Pilotos.forEach((f, i) => {
    const d = int(f.dorsal), c = categoriaPiloto(f.categoria);
    if (!d || Number.isNaN(d)) return e.add('Pilotos', i, `dorsal no válido "${f.dorsal}"`);
    if (!f.nombre) e.add('Pilotos', i, `falta el nombre del dorsal ${d}`);
    if (!c) e.add('Pilotos', i, `categoría "${f.categoria}" no válida (Ligeros, Pesados o Ambas)`);
    // El mismo dorsal puede llevarlo un piloto de Ligeros y otro de Pesados; nada más (Art. 18 bis: no se mezclan)
    const mismo = pilotos.filter((p) => p.dorsal === d);
    if (mismo.length > 1 || (mismo.length === 1 && (c === 'Ambas' || mismo[0].categoria === 'Ambas' || mismo[0].categoria === c)))
      e.add('Pilotos', i, `el dorsal ${d} está repetido (solo puede repetirse una vez: un piloto en Ligeros y otro en Pesados)`);
    pilotos.push({ dorsal: d, nombre: f.nombre, categoria: c ?? 'Ligeros' });
  });

  const resultados: Resultado[] = [];
  tabs.Resultados.forEach((f, i) => {
    const r = int(f.ronda), d = int(f.dorsal), pos = int(f.posicion), salida = int(f.salida);
    const conDorsal = pilotos.filter((p) => p.dorsal === d);
    // Dorsal compartido (Ligeros y Pesados): la categoría de la fila dice de quién es el resultado
    const catFila = f.categoria ? categoria(f.categoria) : null;
    if (conDorsal.length > 1 && !catFila) return e.add('Resultados', i, `el dorsal ${d} lo llevan dos pilotos (Ligeros y Pesados): indica la categoría de este resultado`);
    const piloto = conDorsal.length > 1 ? conDorsal.find((p) => p.categoria === catFila) : conDorsal[0];
    if (!r || !rondas.some((x) => x.ronda === r)) return e.add('Resultados', i, `la ronda "${f.ronda}" no está en la pestaña Rondas`);
    if (!d || !piloto) return e.add('Resultados', i, `el dorsal "${f.dorsal}" no está en la pestaña Pilotos`);
    if (Number.isNaN(pos) || (pos !== null && pos < 1)) e.add('Resultados', i, `posición no válida "${f.posicion}"`);
    if (Number.isNaN(salida)) e.add('Resultados', i, `salida no válida "${f.salida}"`);
    // La categoría de la fila manda; si está vacía, la del piloto (los puntos no pasan de una categoría a otra, Art. 18 bis)
    // Quien compite en las dos categorías puede tener una fila en cada una por ronda; ahí la categoría es obligatoria
    const cat = f.categoria ? categoria(f.categoria) : piloto.categoria === 'Ambas' ? null : piloto.categoria;
    if (!cat) e.add('Resultados', i, f.categoria ? `categoría "${f.categoria}" no válida` : `el dorsal ${d} compite en las dos categorías: indica en qué categoría es este resultado`);
    if (cat && resultados.some((x) => x.ronda === r && x.dorsal === d && x.categoria === cat)) e.add('Resultados', i, `el dorsal ${d} aparece dos veces en ${cat} en la ronda ${r}`);
    resultados.push({
      ronda: r, categoria: cat ?? 'Ligeros', dorsal: d, posicion: Number.isNaN(pos) ? null : pos,
      finaliza: f.finaliza === undefined || f.finaliza === '' ? pos !== null : bool(f.finaliza),
      pole: bool(f.pole), vueltaRapida: bool(f.vuelta_rapida), constancia: bool(f.constancia),
      pierdeBonus: bool(f.pierde_bonus), dsq: bool(f.dsq),
      salida: Number.isNaN(salida) ? null : salida, mejorVuelta: f.mejor_vuelta ?? '',
    });
  });
  // Pole y vuelta rápida: una por ronda y categoría
  for (const r of rondas) for (const c of ['Ligeros', 'Pesados'] as Categoria[]) {
    const rs = resultados.filter((x) => x.ronda === r.ronda && x.categoria === c);
    if (rs.filter((x) => x.pole).length > 1) e.list.push(`Resultados: más de una pole en la ronda ${r.ronda} (${c})`);
    if (rs.filter((x) => x.vueltaRapida).length > 1) e.list.push(`Resultados: más de una vuelta rápida en la ronda ${r.ronda} (${c})`);
    const pos = rs.map((x) => x.posicion).filter((p) => p !== null);
    if (new Set(pos).size !== pos.length) e.list.push(`Resultados: posiciones repetidas en la ronda ${r.ronda} (${c})`);
  }

  // Sanciones y menciones solo traen el dorsal. Si lo llevan dos pilotos, se decide por la columna "categoria"
  // (opcional en la hoja), por el título ("Pole Pesados") o, si solo uno de los dos corrió esa ronda, por él.
  const categoriaDe = (d: number, f: Fila, r: number | null, titulo = ''): Categoria | null | undefined => {
    const conDorsal = pilotos.filter((p) => p.dorsal === d);
    if (conDorsal.length < 2) return null;
    const t = clave(titulo).split('_');
    const explicita = (f.categoria ? categoria(f.categoria) : null) ?? (t.includes('ligeros') ? 'Ligeros' : t.includes('pesados') ? 'Pesados' : null);
    if (explicita) return explicita;
    const corrieron = conDorsal.filter((p) => resultados.some((x) => x.ronda === r && x.dorsal === d && x.categoria === p.categoria));
    return corrieron.length === 1 ? (corrieron[0].categoria as Categoria) : undefined;
  };
  const ambiguo = (d: number) => `el dorsal ${d} lo llevan dos pilotos (Ligeros y Pesados): añade una columna "categoria" con la del piloto`;

  const sanciones: Sancion[] = [];
  tabs.Sanciones.forEach((f, i) => {
    const d = int(f.dorsal), pp = int(f.pp), r = int(f.ronda);
    const fr = fecha(f.fecha) ?? rondas.find((x) => x.ronda === r)?.fecha ?? null;
    if (!d || !pilotos.some((p) => p.dorsal === d)) return e.add('Sanciones', i, `el dorsal "${f.dorsal}" no está en Pilotos`);
    if (pp === null || Number.isNaN(pp)) return e.add('Sanciones', i, `"pp" debe ser un número`);
    if (!fr) return e.add('Sanciones', i, 'falta la fecha o una ronda válida');
    const cat = categoriaDe(d, f, r);
    if (cat === undefined) return e.add('Sanciones', i, ambiguo(d));
    sanciones.push({ fecha: fr, ronda: r && !Number.isNaN(r) ? r : null, dorsal: d, categoria: cat, pp, motivo: f.motivo ?? '' });
  });

  const menciones: Mencion[] = [];
  tabs.Menciones.forEach((f, i) => {
    const r = int(f.ronda), d = int(f.dorsal);
    if (!r || !rondas.some((x) => x.ronda === r)) return e.add('Menciones', i, `la ronda "${f.ronda}" no está en Rondas`);
    if (!f.titulo) return e.add('Menciones', i, 'falta el título');
    if (d !== null && (Number.isNaN(d) || !pilotos.some((p) => p.dorsal === d))) return e.add('Menciones', i, `el dorsal "${f.dorsal}" no está en Pilotos`);
    const cat = d !== null ? categoriaDe(d, f, r, f.titulo) : null;
    if (cat === undefined) return e.add('Menciones', i, ambiguo(d!));
    menciones.push({ ronda: r, titulo: f.titulo, dorsal: d, categoria: cat, texto: f.texto ?? '' });
  });

  // Pestaña Media: la escribe el botón Publicar web leyendo la carpeta de Drive de cada ronda
  const media: Media[] = [];
  (tabs.Media ?? []).forEach((f, i) => {
    const r = int(f.ronda);
    if (!f.id) return;
    if (!r || !rondas.some((x) => x.ronda === r)) return e.add('Media', i, `la ronda "${f.ronda}" no está en Rondas`);
    media.push({ ronda: r, id: f.id, nombre: f.nombre ?? '', tipo: clave(f.tipo ?? '').startsWith('vid') ? 'video' : 'foto' });
  });

  if (e.list.length) throw new Error(`La hoja de la temporada tiene errores:\n- ${e.list.join('\n- ')}`);
  return { config, rondas, pilotos, resultados, sanciones, menciones, media, demo };
}

// ---------- calendario desde la base de datos (decisión D2) ----------
/** Ronda tal como está en la base de datos: número, fecha (YYYY-MM-DD), circuito y estado. */
export type RondaBd = { numero: number; fecha: string; circuito: string; estado: 'programada' | 'aplazada' | 'celebrada' | 'cancelada' };

/**
 * Fecha y circuito de cada ronda salen de la base de datos; fotos, vídeos, bandera roja y resultados siguen en la hoja.
 * Si la hoja y la base de datos no coinciden (otra fecha, otro circuito o rondas de más o de menos), la publicación
 * falla con la lista de diferencias, salvo con datos DEMO, donde manda la base de datos sin avisar.
 * Una ronda aplazada o cancelada en la base de datos se muestra así aunque la hoja no lo diga (salvo si ya está disputada).
 */
export function cotejarCalendario(t: Temporada, bd: RondaBd[]): Temporada {
  const normal = (s: string) => s.normalize('NFC').trim().toLowerCase();
  const errores: string[] = [];
  for (const r of t.rondas) {
    const b = bd.find((x) => x.numero === r.ronda);
    if (!b) { errores.push(`R${r.ronda} está en la hoja pero no en la base de datos`); continue; }
    if (b.fecha !== r.fecha) errores.push(`R${r.ronda}: fecha ${r.fecha} en la hoja y ${b.fecha} en la base de datos`);
    if (normal(b.circuito) !== normal(r.circuito)) errores.push(`R${r.ronda}: circuito "${r.circuito}" en la hoja y "${b.circuito}" en la base de datos`);
  }
  for (const b of bd) if (!t.rondas.some((r) => r.ronda === b.numero)) errores.push(`R${b.numero} está en la base de datos pero no en la hoja`);
  if (errores.length && !t.demo) {
    throw new Error(`La hoja de la temporada y la base de datos no coinciden (pestaña Rondas):\n- ${errores.join('\n- ')}`);
  }
  const rondas = t.rondas
    .filter((r) => bd.some((b) => b.numero === r.ronda))
    .map((r) => {
      const b = bd.find((x) => x.numero === r.ronda)!;
      const estado: EstadoRonda = r.estado !== 'disputada' && (b.estado === 'aplazada' || b.estado === 'cancelada') ? b.estado : r.estado;
      return { ...r, fecha: b.fecha, circuito: b.circuito, estado };
    });
  return { ...t, rondas };
}

/** Rondas de la temporada abierta en la base de datos, o null si no hay base de datos configurada. */
async function leerRondasBd(): Promise<RondaBd[] | null> {
  const url = (import.meta.env?.DATABASE_URL as string | undefined) || process.env.DATABASE_URL;
  if (!url) return null;
  process.env.DATABASE_URL ??= url;
  const { consulta } = await import('../../../lib/db.js');
  const filas = await consulta(
    `SELECT r.numero, r.fecha::text AS fecha, c.nombre AS circuito, r.estado
     FROM ronda r JOIN circuito c ON c.id = r.circuito_id
     WHERE r.temporada_id = (SELECT id FROM temporada WHERE estado IN ('abierta', 'en_curso') ORDER BY inicio DESC NULLS LAST LIMIT 1)
     ORDER BY r.numero`);
  return filas as RondaBd[];
}

let cache: Promise<Temporada> | null = null;
/** Una sola lectura por compilación, compartida por todas las páginas. */
export function cargarTemporada(): Promise<Temporada> {
  cache ??= (async () => {
    const sheetId = (import.meta.env?.RUKC_SHEET_ID as string | undefined) || process.env.RUKC_SHEET_ID || undefined;
    const tabs = sheetId
      ? await leerHoja(sheetId)
      : (Object.fromEntries(await Promise.all(TODAS.map(async (t) => [t, await leerDemo(t)]))) as Record<Pestana, Fila[]>);
    const temporada = construirTemporada(tabs, !sheetId);
    const bd = await leerRondasBd();
    return bd ? cotejarCalendario(temporada, bd) : temporada;
  })();
  return cache;
}
