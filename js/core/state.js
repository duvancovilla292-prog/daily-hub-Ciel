/* ===== js/core/state.js — Estado de la aplicación y de la interfaz =====
   Script clásico: comparte el ámbito global con los demás archivos de /js (ver el orden en index.html). */
'use strict';

let state = Store.load();
const t0 = D.today();

const newEditor = date => ({ id: null, date, title: '', type: 'text', content: '', items: [], link: '', persons: [], tasks: [], dirty: false, reading: false, pinned: false });
const linkValue = l => l ? l.sid + '|' + l.iid : '';
const parseLink = v => { if (!v) return null; const [sid, iid] = String(v).split('|'); return sid && iid ? { sid, iid } : null; };
// Una nota guardada se abre en modo lectura: solo se edita con el botón "Editar"
const editorFrom = (n, date) => ({ id: n.id, date, title: n.title, type: n.type, content: n.content, items: clone(n.items), link: linkValue(n.link), persons: (n.persons || []).slice(), tasks: state.tasks.filter(t => (t.notes || []).includes(n.id)).map(t => t.id), dirty: false, reading: true, pinned: !!n.pinned });

const ui = {
  tab: 'today',                                       // la app abre en "Hoy"
  taskTag: '',                                        // filtro de etiqueta en Tareas
  openSubs: new Set(),                                // tareas con las subtareas desplegadas
  today: D.key(t0),
  active: D.key(t0),
  cal: { y: t0.getFullYear(), m: t0.getMonth() },     // mes visible del calendario
  sheet: false,                                       // ventana de detalle del día
  query: '', queryRaw: '',
  taskStatus: 'all', taskScope: 'all',
  notesMode: 'day', noteScope: 'all',
  editor: null,
  scratchStatus: 'saved',
  schedFilter: 'all',
  openForms: new Set(),
  openOpts: new Set(),                                // horarios con "Festivos y días sin actividades" abierto
  anchors: {},                                        // fecha que muestra cada horario
  panelMode: {},                                      // apartados de Tareas/Notas de cada horario: 'all' | 'linked'
  bdayCat: 'all',
  bdayKind: 'all',
  bdayQ: '',                                          // búsqueda dentro de Fechas                                    // filtro por tipo de fecha
  personOpen: null,
  personTab: 'todo',                                  // pestaña de la ficha: 'todo' (pendientes y regalos) | 'notes' (historial)                                   // ficha de persona abierta (id del cumpleaños)                                     // filtro de categoría en Cumpleaños
  adminOpen: false,
  dashTab: 'summary',                                 // pestaña del panel de administración
  admin: false,                                       // true con sesión de Google iniciada
  adminEmail: ''
};
ui.editor = newEditor(ui.active);

let commitSeq = 0;                                     // sube con cada cambio (para saber si aún se puede deshacer)
const hooks = { onCommit: null, onExternal: null };     // la sincronización con la nube se engancha aquí
let localSeq = 0;                                      // cambios hechos en ESTE dispositivo (para "Deshacer")

function commit() {
  commitSeq++; localSeq++;
  const ok = Store.save(state);
  if (hooks.onCommit) hooks.onCommit();
  if (!ok && !commit.warned) {
    commit.warned = true;
    toast('No se puede usar el almacenamiento del navegador: los datos se perderán al cerrar. Usa Admin → «Descargar respaldo» para guardarlos.', 'error');
  }
}

/** Reemplaza todos los datos (al deshacer o al llegar datos de la nube) y vuelve a dibujar. */
function replaceState(next, { save = true } = {}) {
  state = next;
  commitSeq++;
  if (save) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin almacenamiento */ } }
  const e = ui.editor;
  if (e.id && !e.dirty) {                                // la nota abierta se refresca (o se cierra si ya no existe)
    const f = Object.entries(state.notes).flatMap(([k, a]) => a.map(n => [k, n])).find(([, n]) => n.id === e.id);
    ui.editor = f ? editorFrom(f[1], f[0]) : newEditor(ui.active);
    if (f && !e.reading) ui.editor.reading = false;
  }
  applyTheme(); applyFont(); render();
}

/* Otra pestaña de Daily Hub guardó cambios: se toman aquí para que esta no los pise al guardar después */
window.addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  let next;
  try { next = Store.normalize(JSON.parse(e.newValue), false, { keepLinks: true }); } catch (err) { return; }
  next.settings = { ...next.settings, theme: state.settings.theme };
  replaceState(next, { save: false });
  if (hooks.onExternal) hooks.onExternal();
});
