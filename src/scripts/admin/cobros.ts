// Pantalla Cobros (src/pages/admin/cobros.astro). Pensada para una mano y a pleno sol:
// - lista de inscritos con estado, búsqueda instantánea (nombre, teléfono, dorsal) y filtros por estado y categoría;
// - hoja de cobro: importe ya puesto con lo que falta y un botón grande por método (tocarlo registra el cobro);
// - cada intento de cobro lleva una clave de idempotencia: repetir (doble toque, red lenta) nunca crea dos cobros;
// - el cobro solo se da por hecho cuando el servidor responde bien; si no, se ve el error y no cambia nada.
import { ErrorApi, api, aviso, euros, formulario, h } from './api';
import { aCentimos, coincide, nombreMetodo, pareceDatoBancario } from '../../../lib/cobros/calculo.js';

type Fila = Record<string, any>;
type Datos = { ronda: Fila; categorias: { codigo: string; nombre: string }[]; metodos: { id: string; nombre: string }[]; inscritos: Fila[]; cobros: Fila[]; totales: Fila };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const selRonda = $<HTMLSelectElement>('cob-ronda');
const buscar = $<HTMLInputElement>('cob-buscar');
const lista = $('cob-lista');
const hoja = $<HTMLDialogElement>('cob-hoja');
const hojaAlta = $<HTMLDialogElement>('cob-alta');
const ESTADOS: [string, string][] = [['todos', 'Todos'], ['pendiente', 'Pendientes'], ['parcial', 'Parciales'], ['pagado', 'Pagados']];
const ETIQUETA: Record<string, string> = { pagado: 'Pagado', parcial: 'Parcial', pendiente: 'Pendiente' };
const ESPERA_MS = 15000;

let datos: Datos | null = null;
let filtroEstado = 'todos';
let filtroCat = 'todas';
let abierta: string | null = null;   // inscripción con la hoja abierta (para repintarla tras recargar)

// ---------- Llamadas con tiempo máximo ----------

/** POST con espera máxima: si la red no contesta, se avisa (la clave de idempotencia hace seguro reintentar). */
function enviar<T = any>(ruta: string, cuerpo: unknown): Promise<T> {
  return new Promise((ok, mal) => {
    const t = window.setTimeout(() => mal(new ErrorApi(0, 'La red no responde. No sé si se ha guardado: vuelve a tocar el mismo botón para comprobarlo (no se duplica).')), ESPERA_MS);
    api<T>(ruta, cuerpo).then(ok, (e) => mal(e instanceof ErrorApi ? e
      : new ErrorApi(0, 'Sin conexión: no se ha guardado. Vuelve a tocar el mismo botón cuando haya red (no se duplica).')))
      .finally(() => window.clearTimeout(t));
  });
}

// ---------- Carga ----------

async function cargarRondas() {
  const r = await api('cobros/rondas');
  const guardada = sessionStorage.getItem('cobros:ronda');
  const elegida = r.rondas.some((x: Fila) => x.id === guardada) ? guardada : r.por_defecto;
  selRonda.replaceChildren(...r.rondas.map((x: Fila) => h('option', { value: x.id, selected: x.id === elegida },
    `R${x.numero} · ${x.circuito} · ${new Date(`${x.fecha}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} (${x.inscritos})`)));
  if (!r.rondas.length) { lista.replaceChildren(h('li', { class: 'vacio' }, 'No hay rondas en la temporada abierta.')); return; }
  await cargar();
}

async function cargar() {
  const id = selRonda.value;
  if (!id) return;
  sessionStorage.setItem('cobros:ronda', id);
  try {
    datos = await api<Datos>(`cobros/ronda/${id}`);
  } catch (e) {
    lista.replaceChildren(h('li', { class: 'vacio' }, `No se ha podido cargar la ronda: ${(e as Error).message}`));
    return;
  }
  $<HTMLAnchorElement>('cob-csv-inscritos').href = `/api/admin/cobros/ronda/${id}/exportar?tipo=inscritos`;
  $<HTMLAnchorElement>('cob-csv-cobros').href = `/api/admin/cobros/ronda/${id}/exportar?tipo=cobros`;
  pintarFiltros();
  pintarLista();
  pintarMetodos();
  if (abierta && hoja.open) {
    const f = datos.inscritos.find((x) => x.id === abierta);
    if (f) pintarHoja(f);
  }
}

// ---------- Cabecera: contadores que filtran ----------

function pintarFiltros() {
  if (!datos) return;
  const t = datos.totales;
  const n: Record<string, number> = { todos: t.inscritos, pendiente: t.pendientes, parcial: t.parciales, pagado: t.pagados };
  $('cob-estados').replaceChildren(...ESTADOS.map(([k, txt]) => h('button', {
    type: 'button', class: `cob-est cob-est--${k}`, 'aria-pressed': String(filtroEstado === k),
    onclick: () => { filtroEstado = k; pintarFiltros(); pintarLista(); },
  }, h('strong', {}, String(n[k])), h('span', {}, txt))));
  const cats = [['todas', 'Todas'], ...datos.categorias.map((c) => [c.codigo, c.nombre]), ['sin', 'Sin categoría']]
    .filter(([k]) => k !== 'sin' || datos!.inscritos.some((i) => !i.categoria));
  $('cob-cats').replaceChildren(...cats.map(([k, txt]) => h('button', {
    type: 'button', class: 'cob-cat', 'aria-pressed': String(filtroCat === k),
    onclick: () => { filtroCat = k; pintarFiltros(); pintarLista(); },
  }, txt)));
  $('cob-dinero').replaceChildren(
    h('span', {}, 'Cobrado ', h('strong', {}, euros(t.cobrado_cent))),
    h('span', {}, 'Falta ', h('strong', {}, euros(t.falta_cent))),
    t.por_verificar_cent ? h('span', {}, 'Por verificar ', h('strong', {}, euros(t.por_verificar_cent))) : null);
}

function visibles() {
  if (!datos) return [];
  const q = buscar.value;
  return datos.inscritos.filter((f) => (filtroEstado === 'todos' || f.estado === filtroEstado)
    && (filtroCat === 'todas' || (filtroCat === 'sin' ? !f.categoria : f.categoria === filtroCat))
    && coincide(f, q));
}

function pintarLista() {
  const v = visibles();
  if (!v.length) {
    lista.replaceChildren(h('li', { class: 'vacio cob-vacio' }, buscar.value ? `Nadie coincide con «${buscar.value}».` : 'Nadie en este filtro.',
      buscar.value ? h('button', { class: 'b', type: 'button', onclick: () => abrirAlta(buscar.value) }, 'Dar de alta') : null));
    return;
  }
  lista.replaceChildren(...v.map((f) => h('li', {}, h('button', { type: 'button', class: `cob-item cob-item--${f.estado}`, onclick: () => abrirHoja(f) },
    h('span', { class: 'cob-dorsal' }, f.dorsal ? `#${f.dorsal}` : '—'),
    h('span', { class: 'cob-quien' },
      h('span', { class: 'cob-nombre' }, f.piloto),
      h('span', { class: 'cob-sub' }, [f.categoria ?? 'Sin categoría', f.por_pase ? 'Temporada' : null, f.paga_otra_persona ? `Paga ${f.pagador.split(' ')[0]}` : null,
        f.por_verificar_cent ? 'Por verificar' : null, f.descuento_r2 ? 'Dto. R2' : null].filter(Boolean).join(' · '))),
    h('span', { class: 'cob-cuanto' },
      h('span', { class: `cob-pill cob-pill--${f.estado}` }, f.estado === 'pagado' && f.por_pase ? 'Cubierta' : ETIQUETA[f.estado]),
      h('span', { class: 'cob-saldo' }, f.saldo_cent > 0 ? euros(f.saldo_cent) : euros(f.precio_cent)))))));
}

function pintarMetodos() {
  if (!datos) return;
  const pm = datos.totales.por_metodo as Record<string, number>;
  const claves = Object.keys(pm);
  $('cob-metodos').replaceChildren(...(claves.length
    ? claves.map((m) => h('div', { class: 'fila' }, h('span', {}, nombreMetodo(m)), h('strong', { class: 'cob-num' }, euros(pm[m]))))
    : [h('p', { class: 'vacio' }, 'Todavía no hay cobros en esta ronda.')]));
}

// ---------- Hoja de cobro ----------

let clave = '';
let enCurso = false;

function abrirHoja(f: Fila) {
  abierta = f.id;
  clave = crypto.randomUUID();
  pintarHoja(f);
  if (!hoja.open) hoja.showModal();
}

function pintarHoja(f: Fila) {
  const cobros = (datos?.cobros ?? []).filter((c) => c.inscripcion_id === f.id);
  const err = h('p', { class: 'cob-err', role: 'alert' });
  const importe = h('input', { class: 'ctrl cob-importe', id: 'cob-importe', inputmode: 'decimal', autocomplete: 'off',
    value: f.cobrable_cent > 0 ? (f.cobrable_cent / 100).toFixed(2).replace('.', ',') : '' }) as HTMLInputElement;
  const nota = h('input', { class: 'ctrl', id: 'cob-nota', maxlength: 300, autocomplete: 'off', placeholder: 'Opcional' }) as HTMLInputElement;
  const botones: HTMLButtonElement[] = [];

  const cobrar = async (metodo: string, nombre: string) => {
    if (enCurso) return;   // doble toque: el segundo no hace nada mientras el primero está en vuelo
    err.textContent = '';
    const cent = aCentimos(importe.value);
    if (!cent) { err.textContent = 'Escribe el importe (por ejemplo 69 o 34,50).'; importe.focus(); return; }
    if (cent > f.cobrable_cent) { err.textContent = `Como mucho ${euros(f.cobrable_cent)}.`; importe.focus(); return; }
    if (pareceDatoBancario(nota.value)) { err.textContent = 'No apuntes números de tarjeta ni de cuenta en la nota.'; return; }
    enCurso = true;
    botones.forEach((b) => { b.disabled = true; });
    const boton = botones.find((b) => b.dataset.metodo === metodo);
    const textoBoton = boton?.textContent ?? '';
    if (boton) boton.textContent = 'Guardando…';
    try {
      const r = await enviar(`cobros/ronda/${f.ronda_id ?? datos!.ronda.id}/cobro`, {
        inscripcion_id: f.id, importe_cent: cent, metodo, nota: nota.value.trim() || undefined, clave,
      });
      clave = crypto.randomUUID();
      hoja.close();
      const pendiente = r.pago.estado === 'pendiente_verificacion';
      toast(`${r.repetido ? 'Ya estaba registrado: ' : ''}${euros(cent)} en ${nombre.toLowerCase()} · ${f.piloto}${pendiente ? ' (por verificar)' : ''}`,
        r.repetido ? null : () => deshacer(r.pago.id));
      await cargar();
    } catch (e) {
      err.textContent = (e as Error).message;
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    } finally {
      enCurso = false;
      botones.forEach((b) => { b.disabled = false; });
      if (boton) boton.textContent = textoBoton;
    }
  };

  const pase = f.por_pase && f.pase_saldo_cent > f.saldo_cent ? `El pase de temporada debe ${euros(f.pase_saldo_cent)} en total.` : null;
  hoja.replaceChildren(h('div', { class: 'cob-hoja-in' },
    h('div', { class: 'cob-hoja-cab' },
      h('div', {},
        h('h2', { id: 'cob-hoja-titulo' }, f.piloto),
        h('p', { class: 'cob-sub' }, [f.dorsal ? `#${f.dorsal}` : null, f.categoria ?? 'Sin categoría', f.codigo].filter(Boolean).join(' · ')),
        f.paga_otra_persona ? h('p', { class: 'cob-sub' }, `Paga: ${f.pagador}${f.pagador_telefono ? ` · ${f.pagador_telefono}` : ''}`) : null),
      h('button', { class: 'b cob-cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: () => hoja.close() }, 'Cerrar')),
    h('div', { class: 'cob-cifras' },
      h('div', {}, h('span', {}, 'Precio'), h('strong', {}, euros(f.precio_cent))),
      h('div', {}, h('span', {}, 'Pagado'), h('strong', {}, euros(f.pagado_cent + f.credito_cent))),
      h('div', { class: `cob-falta cob-falta--${f.estado}` }, h('span', {}, 'Falta'), h('strong', {}, euros(f.saldo_cent)))),
    f.online_cent ? h('p', { class: 'cob-nota-info' }, `${euros(f.online_cent)} pagados online (Stripe).`) : null,
    f.por_verificar_cent ? h('p', { class: 'cob-nota-info' }, `${euros(f.por_verificar_cent)} por verificar (Bizum o transferencia sin confirmar).`) : null,
    f.estado === 'pagado' && f.por_pase ? h('p', { class: 'cob-ok' }, 'Ronda cubierta por el pase de temporada.') : null,
    f.estado === 'pagado' && !f.por_pase ? h('p', { class: 'cob-ok' }, 'Pagado. No falta nada.') : null,
    pase ? h('p', { class: 'cob-nota-info' }, pase) : null,
    f.descuento_r2 ? h('p', { class: 'cob-nota-info' }, f.descuento_r2) : null,   // TEMPORAL post-R2 (docs/post-r2.md)
    f.cobrable_cent > 0 ? h('div', { class: 'cob-cobro' },
      h('label', { class: 'campo', for: 'cob-importe' }, 'Importe (€)'), importe,
      h('p', { class: 'cob-sub' }, 'Toca el método y queda registrado:'),
      h('div', { class: 'cob-metodo-rej' }, ...(datos?.metodos ?? []).map((m) => {
        const b = h('button', { type: 'button', class: `b cob-metodo${m.id === 'efectivo' ? ' b--oro' : ''}`, 'data-metodo': m.id,
          onclick: () => cobrar(m.id, m.nombre) }, m.nombre) as HTMLButtonElement;
        botones.push(b);
        return b;
      })),
      h('details', { class: 'cob-det-nota' }, h('summary', {}, 'Añadir nota'), h('label', { class: 'campo', for: 'cob-nota' }, 'Nota'), nota),
      err) : err,
    cobros.length ? h('div', { class: 'cob-historial' }, h('h3', {}, 'Cobros de esta inscripción'),
      ...cobros.map((c) => h('div', { class: `fila cob-mov${c.estado === 'anulado' ? ' cob-mov--anulado' : ''}` },
        h('div', { class: 'txt' },
          h('span', {}, `${nombreMetodo(c.metodo)} · ${euros(c.aplicado_cent)}${c.estado === 'anulado' ? ' · ANULADO' : c.estado === 'pendiente_verificacion' ? ' · por verificar' : ''}`),
          h('span', { class: 'sub' }, `${new Date(c.fecha).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${c.registrado_por}${c.nota ? ` · ${c.nota}` : ''}`),
          c.estado === 'anulado' ? h('span', { class: 'sub' }, `Anulado por ${c.anulado_por ?? '—'}: ${c.motivo_anulacion}`) : null),
        !c.metodo.startsWith('stripe_') && ['confirmado', 'pendiente_verificacion'].includes(c.estado)
          ? h('button', { class: 'b b--peq b--peligro', type: 'button', onclick: () => anular(c) }, 'Anular') : null))) : null));
}

async function anular(c: Fila) {
  const v = await formulario(`Anular ${c.codigo}`, [{ nombre: 'motivo', etiqueta: 'Motivo (obligatorio)', tipo: 'textarea', requerido: true }],
    'Anular el cobro', `${nombreMetodo(c.metodo)} · ${euros(c.importe_cent)}. No se borra: deja de contar y queda quién lo anuló y por qué.`);
  if (!v) return;
  if (v.motivo.length < 3) { aviso('Escribe el motivo (3 letras o más).', true); return; }
  try {
    await enviar(`cobros/pagos/${c.id}/anular`, { motivo: v.motivo });
    aviso(`${c.codigo} anulado.`);
    await cargar();
  } catch (e) { aviso((e as Error).message, true); }
}

async function deshacer(pagoId: string) {
  try {
    await enviar(`cobros/pagos/${pagoId}/anular`, { motivo: 'Deshecho justo después de registrarlo' });
    aviso('Cobro deshecho (queda anulado en el historial).');
    await cargar();
  } catch (e) { aviso((e as Error).message, true); }
}

// ---------- Aviso con "Deshacer" ----------

let tToast: number | undefined;
function toast(texto: string, alDeshacer: (() => void) | null) {
  const el = $('cob-toast');
  el.replaceChildren(h('span', {}, texto), alDeshacer ? h('button', { class: 'b b--peq', type: 'button', onclick: () => { el.hidden = true; alDeshacer(); } }, 'Deshacer') : null);
  el.hidden = false;
  window.clearTimeout(tToast);
  tToast = window.setTimeout(() => { el.hidden = true; }, 8000);
}

// ---------- Alta rápida ----------

function abrirAlta(inicial = '') {
  if (!datos) return;
  const r = datos.ronda;
  const err = h('p', { class: 'cob-err', role: 'alert' });
  const digitos = /^[\d\s+]+$/.test(inicial) ? inicial : '';
  const tel = h('input', { class: 'ctrl', id: 'alta-tel', type: 'tel', inputmode: 'tel', autocomplete: 'off', required: true, value: digitos }) as HTMLInputElement;
  const nombre = h('input', { class: 'ctrl', id: 'alta-nombre', autocomplete: 'off', autocapitalize: 'words', required: true, value: digitos ? '' : inicial }) as HTMLInputElement;
  const aviso2 = h('div', { class: 'cob-dup' });
  let personaId: string | null = null;
  let categoria: string | null = null;
  const cats = h('div', { class: 'cob-cats', role: 'group', 'aria-label': 'Categoría' });
  const pintarCats = () => cats.replaceChildren(...[...datos!.categorias.map((c) => [c.codigo, c.nombre]), ['', 'No sé']].map(([k, t]) => h('button', {
    type: 'button', class: 'cob-cat', 'aria-pressed': String((categoria ?? '') === k), onclick: () => { categoria = k || null; pintarCats(); } }, t)));
  pintarCats();
  const menor = h('input', { type: 'checkbox', id: 'alta-menor' }) as HTMLInputElement;
  const tutorNombre = h('input', { class: 'ctrl', id: 'alta-tutor-nombre', autocomplete: 'off', autocapitalize: 'words' }) as HTMLInputElement;
  const tutorTel = h('input', { class: 'ctrl', id: 'alta-tutor-tel', type: 'tel', inputmode: 'tel', autocomplete: 'off' }) as HTMLInputElement;
  const relacion = h('select', { class: 'ctrl', id: 'alta-relacion' }, ...[['madre', 'Madre'], ['padre', 'Padre'], ['tutor_legal', 'Tutor legal']].map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
  const tutor = h('div', { class: 'form', hidden: true },
    h('label', { class: 'campo', for: 'alta-tutor-nombre' }, 'Nombre del tutor'), tutorNombre,
    h('label', { class: 'campo', for: 'alta-tutor-tel' }, 'Teléfono del tutor'), tutorTel,
    h('label', { class: 'campo', for: 'alta-relacion' }, 'Relación'), relacion);
  menor.addEventListener('change', () => { tutor.hidden = !menor.checked; });

  // Detección de duplicados por teléfono, en cuanto hay un número válido.
  let ultimo = '';
  const comprobar = async () => {
    const t = tel.value.replace(/\s/g, '');
    if (t.replace(/\D/g, '').length < 9 || t === ultimo) return;
    ultimo = t;
    try {
      const res = await api(`cobros/ronda/${r.id}/telefono`, { telefono: t });
      personaId = null;
      if (!res.persona) { aviso2.replaceChildren(); return; }
      const p = res.persona;
      if (p.inscripcion_id) {
        aviso2.replaceChildren(h('p', {}, `${p.nombre} ya está inscrito en esta ronda.`),
          h('button', { class: 'b b--oro', type: 'button', onclick: () => { hojaAlta.close(); const f = datos!.inscritos.find((x) => x.id === p.inscripcion_id); if (f) abrirHoja(f); } }, 'Abrir para cobrar'));
      } else {
        aviso2.replaceChildren(h('p', {}, `Ese teléfono ya es de ${p.nombre}.`),
          h('button', { class: 'b b--oro', type: 'button', onclick: () => { personaId = p.id; nombre.value = p.nombre; nombre.disabled = true; aviso2.replaceChildren(h('p', {}, `Se inscribe a ${p.nombre} (ya existía).`)); } }, `Usar a ${p.nombre}`));
      }
    } catch (e) { err.textContent = (e as Error).message; }
  };
  tel.addEventListener('blur', comprobar);
  tel.addEventListener('input', () => { if (tel.value.replace(/\D/g, '').length >= 9) comprobar(); });

  let enviando = false;
  const enviarAlta = async (ev: Event) => {
    ev.preventDefault();
    if (enviando) return;
    err.textContent = '';
    const cuerpo: Fila = personaId ? { persona_id: personaId } : { nombre: nombre.value.trim(), telefono: tel.value.trim() };
    cuerpo.categoria = categoria;
    if (menor.checked) cuerpo.tutor = { nombre: tutorNombre.value.trim(), telefono: tutorTel.value.trim(), relacion: relacion.value };
    enviando = true;
    boton.disabled = true;
    try {
      const res = await enviar(`cobros/ronda/${r.id}/alta`, cuerpo);
      hojaAlta.close();
      aviso(`Inscrito (${res.codigo}). Precio ${euros(res.precio_cent)}.${res.sobrecupo ? ' Ojo: la categoría estaba llena (sobrecupo).' : ''}`);
      buscar.value = '';
      await cargar();
      const f = datos?.inscritos.find((x) => x.id === res.inscripcion_id);
      if (f) abrirHoja(f);
    } catch (e) {
      const ea = e as ErrorApi;
      err.textContent = ea.message;
      if (ea.status === 409 && (ea.datos as any)?.duplicado) { ultimo = ''; comprobar(); }
    } finally { enviando = false; boton.disabled = false; }
  };
  const boton = h('button', { class: 'b b--oro cob-grande', type: 'submit' }, 'Inscribir y cobrar') as HTMLButtonElement;
  hojaAlta.replaceChildren(h('form', { class: 'cob-hoja-in form', onsubmit: enviarAlta },
    h('div', { class: 'cob-hoja-cab' }, h('h2', { id: 'cob-alta-titulo' }, `Alta en la R${r.numero}`),
      h('button', { class: 'b cob-cerrar', type: 'button', onclick: () => hojaAlta.close() }, 'Cerrar')),
    h('p', { class: 'cob-sub' }, 'Para quien no se inscribió online. Precio: el de carrera suelta de la tarifa vigente.'),
    h('label', { class: 'campo', for: 'alta-tel' }, 'Teléfono del piloto'), tel, aviso2,
    h('label', { class: 'campo', for: 'alta-nombre' }, 'Nombre y apellidos'), nombre,
    h('span', { class: 'campo' }, 'Categoría'), cats,
    h('label', { class: 'cob-check', for: 'alta-menor' }, menor, 'Es menor: lo inscribe y paga su tutor'), tutor,
    err, boton));
  hojaAlta.showModal();
  (digitos ? nombre : tel).focus();
}

// ---------- Modo sol (alto contraste claro), recordado en este dispositivo ----------

function aplicarSol(activo: boolean) {
  document.body.classList.toggle('cob-sol', activo);
  $('cob-sol').setAttribute('aria-pressed', String(activo));
  localStorage.setItem('cobros:sol', activo ? '1' : '0');
}

// ---------- Arranque ----------

// La barra de búsqueda queda fija justo debajo de la cabecera del panel.
const cab = document.querySelector<HTMLElement>('.adm-cab');
const altoCab = () => document.documentElement.style.setProperty('--cob-cab', `${cab?.offsetHeight ?? 0}px`);
altoCab();
window.addEventListener('resize', altoCab);

selRonda.addEventListener('change', () => { filtroEstado = 'todos'; filtroCat = 'todas'; buscar.value = ''; cargar(); });
buscar.addEventListener('input', pintarLista);
buscar.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const v = visibles();
  if (v.length === 1) abrirHoja(v[0]);   // buscar y pulsar Intro con un solo resultado abre su hoja
});
$('cob-actualizar').addEventListener('click', () => cargar());
$('cob-alta-abrir').addEventListener('click', () => abrirAlta(buscar.value.trim()));
$('cob-sol').addEventListener('click', () => aplicarSol(!document.body.classList.contains('cob-sol')));
hoja.addEventListener('close', () => { abierta = null; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !hoja.open && !hojaAlta.open) cargar(); });
aplicarSol(localStorage.getItem('cobros:sol') === '1');
cargarRondas().catch((e) => lista.replaceChildren(h('li', { class: 'vacio' }, `No se ha podido cargar: ${(e as Error).message}`)));
