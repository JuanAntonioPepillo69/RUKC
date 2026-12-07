// TEMPORAL (diciembre 2026): pantalla Mensajes post-R2 (src/pages/admin/post-r2.astro). Se quita con la sección:
// docs/post-r2.md.
import { accion, api, aviso, euros, fechaHora, h } from './api';

type Fila = {
  persona_id: string; nombre: string; nombre_pila: string; edad: number | null; menor: boolean; tutor: string | null;
  pagado: boolean; r2_estado: string; r3: { codigo: string; estado: string; precio_cent: number; saldo_cent: number } | null;
  precio_final_cent: number | null; resto_final_cent: number | null;
  sancion: 'limpio' | 'sancionado' | 'por_revisar'; texto_sancion: string | null; linea_personal: string | null; nota: string | null;
  faltan: string[]; mensaje: string | null; generado: string | null; editado: boolean; enlace: string | null;
  enviado_en: string | null; descuento_aplicado_en: string | null;
};
type Datos = { ajustes: { fecha_cierre: string; plazas: number | null; plazas_manual: number | null; plazas_calculadas: number | null };
  filas: Fila[]; resumen: Record<string, number> };

let datos: Datos | null = null;
let estado = 'pendientes';
const lista = document.getElementById('pr2-lista')!;
const selSeg = document.getElementById('pr2-segmento') as HTMLSelectElement;
const form = document.getElementById('pr2-ajustes') as HTMLFormElement;

async function cargar() {
  try { datos = await api<Datos>('post-r2'); } catch (e) { lista.replaceChildren(h('li', { class: 'err' }, (e as Error).message)); return; }
  const a = datos.ajustes;
  (form.elements.namedItem('fecha_cierre') as HTMLInputElement).value = a.fecha_cierre;
  const plazas = form.elements.namedItem('plazas') as HTMLInputElement;
  plazas.value = a.plazas_manual == null ? '' : String(a.plazas_manual);
  plazas.placeholder = a.plazas_calculadas == null ? '' : String(a.plazas_calculadas);
  document.getElementById('pr2-plazas-nota')!.textContent = a.plazas_calculadas == null
    ? 'No puedo calcular las plazas: escríbelas a mano.'
    : `Según la base quedan ${a.plazas_calculadas} (las mismas que enseña la web). Déjalo vacío para usar ese número.`;
  pintar();
}

function pasaFiltro(f: Fila) {
  if (estado === 'pendientes' && f.enviado_en) return false;
  if (estado === 'enviados' && !f.enviado_en) return false;
  switch (selSeg.value) {
    case 'pagado': return f.pagado;
    case 'no_pagado': return !f.pagado;
    case 'limpio': case 'sancionado': case 'por_revisar': return f.sancion === selSeg.value;
    case 'menor': return f.menor;
    case 'faltan': return f.faltan.length > 0;
    default: return true;
  }
}

function pintar() {
  if (!datos) return;
  const r = datos.resumen;
  document.getElementById('pr2-resumen')!.textContent =
    `${r.total} pilotos · ${r.no_pagado} no pagado · ${r.pagado} pagado · ${r.limpio} limpio · ${r.sancionado} sancionado` +
    `${r.por_revisar ? ` · ${r.por_revisar} sanción por revisar` : ''} · ${r.menor} menores · ${r.con_faltas} con datos que faltan · ` +
    `${r.enviados} enviados`;
  const visibles = datos.filas.filter(pasaFiltro);
  lista.replaceChildren(...(visibles.length ? visibles.map(tarjeta) : [h('li', { class: 'vacio' }, 'Nada con estos filtros.')]));
}

function reemplazar(f: Fila) {
  if (!datos) return;
  const i = datos.filas.findIndex((x) => x.persona_id === f.persona_id);
  if (i >= 0) datos.filas[i] = f;
  // El resumen se recalcula al recargar; aquí solo cambian enviados.
  datos.resumen.enviados = datos.filas.filter((x) => x.enviado_en).length;
  pintar();
}

const guardar = (f: Fila, cambios: Record<string, unknown>, ok = 'Guardado.') =>
  accion(() => api<{ fila: Fila }>(`post-r2/${f.persona_id}`, cambios), ok).then((r) => { if (r) reemplazar(r.fila); });

function tarjeta(f: Fila) {
  const chips = [
    [f.pagado ? 'Pagado R3' : 'No pagado R3', f.pagado ? 'oro' : ''],
    [f.sancion === 'limpio' ? 'Limpio' : f.sancion === 'sancionado' ? 'Sancionado' : 'Sanción por revisar', f.sancion === 'limpio' ? '' : 'rojo'],
    f.menor ? [`Menor${f.edad != null ? ` (${f.edad})` : ''} · va al tutor${f.tutor ? `: ${f.tutor}` : ''}`, 'oro'] : null,
    f.r2_estado && f.r2_estado !== 'asistio' ? [`R2: ${f.r2_estado.replace(/_/g, ' ')}`, 'rojo'] : null,
    f.pagado && f.resto_final_cent != null ? [`En el circuito paga ${euros(f.resto_final_cent)}`, ''] : null,
    !f.pagado && f.precio_final_cent != null ? [`R3 a ${euros(f.precio_final_cent)}`, ''] : null,
    f.descuento_aplicado_en ? ['Descuento aplicado', 'oro'] : null,
  ].filter(Boolean) as [string, string][];

  const linea = h('input', { class: 'ctrl', value: f.linea_personal ?? '', maxlength: 500, placeholder: 'Opcional: una frase tuya para este piloto' }) as HTMLInputElement;
  linea.addEventListener('change', () => guardar(f, { linea_personal: linea.value }, 'Línea personal guardada.'));

  const msg = h('textarea', { class: 'ctrl pr2-msg', maxlength: 3000 }) as HTMLTextAreaElement;
  msg.value = f.mensaje ?? '';

  const selSan = h('select', { class: 'ctrl' },
    ...[['limpio', 'Limpio'], ['sancionado', 'Sancionado'], ['por_revisar', 'Por revisar']].map(([v, t]) =>
      h('option', { value: v, selected: v === f.sancion }, t))) as HTMLSelectElement;
  const txtSan = h('input', { class: 'ctrl', value: f.texto_sancion ?? '', maxlength: 300, placeholder: 'una sanción de 5 segundos por…' }) as HTMLInputElement;

  const enviado = h('input', { type: 'checkbox', checked: !!f.enviado_en, disabled: !f.mensaje && !f.enviado_en }) as HTMLInputElement;
  enviado.addEventListener('change', async () => {
    const r = await accion(() => api<{ fila: Fila }>(`post-r2/${f.persona_id}/enviado`, { enviado: enviado.checked }),
      enviado.checked ? 'Marcado como enviado. Descuento ofrecido.' : 'Desmarcado.');
    if (r) reemplazar(r.fila); else enviado.checked = !enviado.checked;
  });

  const abrir = h('a', { class: 'b b--oro', href: f.enlace ?? '#', target: '_blank', rel: 'noopener noreferrer',
    'aria-disabled': f.enlace ? undefined : 'true' }, f.menor ? 'Abrir en WhatsApp (tutor)' : 'Abrir en WhatsApp') as HTMLAnchorElement;
  abrir.addEventListener('click', (e) => {
    if (!f.enlace) { e.preventDefault(); return; }
    if (msg.value.trim() !== (f.mensaje ?? '').trim()) {
      e.preventDefault();
      aviso('Has cambiado el texto: pulsa "Guardar texto" antes de abrir WhatsApp.', true);
    }
  });

  return h('li', { class: `pr2-tarjeta${f.faltan.length ? ' pr2-tarjeta--falta' : ''}${f.enviado_en ? ' pr2-tarjeta--enviado' : ''}` },
    h('div', { class: 'pr2-cab' },
      h('span', { class: 'pr2-nombre' }, f.nombre),
      f.enviado_en ? h('span', { class: 'sub' }, `Enviado ${fechaHora(f.enviado_en)}`) : null),
    h('div', { class: 'pr2-chips' }, ...chips.map(([t, c]) => h('span', { class: `pr2-chip${c ? ` pr2-chip--${c}` : ''}` }, t))),
    f.nota ? h('p', { class: 'sub' }, f.nota) : null,
    f.faltan.length ? h('p', { class: 'pr2-faltan' }, `Falta: ${f.faltan.join(' · ')}. No genero su mensaje hasta que lo completes.`) : null,
    f.mensaje != null ? msg : null,
    f.editado ? h('p', { class: 'sub' }, 'Texto editado a mano: la línea personal y la sanción ya no lo cambian. ',
      h('button', { class: 'b b--peq', type: 'button', onclick: () => guardar(f, { mensaje_editado: null }, 'Vuelve al texto generado.') }, 'Volver al generado')) : null,
    h('label', { class: 'campo' }, 'Línea personal', linea),
    h('div', { class: 'pr2-acciones' },
      f.mensaje != null ? h('button', { class: 'b', type: 'button', onclick: () => {
        const v = msg.value.trim();
        guardar(f, { mensaje_editado: v === (f.generado ?? '').trim() ? null : v }, 'Texto guardado.');
      } }, 'Guardar texto') : null,
      f.enlace ? abrir : null,
      h('label', { class: 'pr2-enviado' }, enviado, 'Enviado')),
    h('details', {},
      h('summary', {}, 'Sanción en la R2'),
      h('label', { class: 'campo' }, 'Estado', selSan),
      h('label', { class: 'campo' }, 'Qué sanción tuvo (va tras "Sé que tuviste…")', txtSan),
      h('button', { class: 'b b--peq', type: 'button', onclick: () => guardar(f, { sancion: selSan.value, texto_sancion: txtSan.value }, 'Sanción guardada.') }, 'Guardar sanción')));
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  const ok = await accion(() => api('post-r2/ajustes', { fecha_cierre: String(fd.get('fecha_cierre') ?? ''), plazas: String(fd.get('plazas') ?? '').trim() || null }), 'Datos guardados.');
  if (ok) cargar();
});
document.getElementById('pr2-estado')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  estado = b.dataset.estado!;
  document.querySelectorAll('#pr2-estado button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  pintar();
});
selSeg.addEventListener('change', pintar);
cargar();
