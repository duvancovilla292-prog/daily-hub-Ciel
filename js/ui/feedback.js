/** Pantalla táctil (celular o tableta): ahí no se pone el cursor solo en un campo, para que no salga el teclado sin pedirlo. */
const isTouch = () => matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches;
/* ===== js/ui/feedback.js — Toasts y modales =====
   Script clásico: comparte el ámbito global con los demás archivos de /js (ver el orden en index.html). */
'use strict';

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  if (type === 'error') el.setAttribute('role', 'alert');
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 320); };
  el.addEventListener('click', close);             // tocar el aviso lo cierra
  $('#toasts').appendChild(el);
  setTimeout(close, type === 'error' ? 5000 : 2600);
}

/* ===== Selector de varios (chips + "Agregar…") =====
   kind: 'persons' (personas y fechas) | 'people' (solo personas) | 'notes' | 'tasks'. El valor vive en un input oculto (ids separados por coma). */
function pickerOptions(kind, exclude) {
  if (kind === 'notes') return Object.entries(state.notes).flatMap(([k, a]) => a.map(n => [k, n])).sort((x, y) => y[0].localeCompare(x[0]))
    .filter(([, n]) => n.id !== exclude).map(([k, n]) => ({ value: n.id, label: `${n.type === 'list' ? '☑' : '📝'} ${noteLabel(n)} · ${D.short(k)}`, find: noteText(n) + ' ' + D.long(k) }));
  if (kind === 'tasks') return state.tasks.slice().sort((x, y) => (taskStatus(x) === 'done') - (taskStatus(y) === 'done') || x.date.localeCompare(y.date))
    .map(t => ({ value: t.id, label: `${taskStatus(t) === 'done' ? '✓ ' : ''}${t.title} · ${D.short(t.date)}`, find: t.title + ' ' + (t.tags || []).join(' ') }));
  return state.birthdays.filter(b => b.id !== exclude && (kind !== 'people' || kindOf(b) === 'birthday'))
    .sort((a, b) => norm(a.name).localeCompare(norm(b.name)))
    .map(b => ({ value: b.id, label: `${kindIcon(b)} ${dateName(b)}`, sub: [b.relation, b.nick ? `“${b.nick}”` : '', catName(b.category)].filter(Boolean).join(' · '),
      find: bdayFind(b) }));
}
function pickerInner(kind, name, selected, exclude) {
  const opts = pickerOptions(kind, exclude), byId = new Map(opts.map(o => [o.value, o.label]));
  const sel = (selected || []).filter(v => byId.has(v));
  const ph = { persons: '+ Agregar persona o fecha…', people: '+ Agregar persona…', notes: '+ Vincular nota…', tasks: '+ Vincular tarea…' }[kind];
  return `<input type="hidden" name="${name}" value="${esc(sel.join(','))}">
    ${sel.length ? `<div class="picker-chips">${sel.map(v => `<span class="pchip">${esc(byId.get(v))}<button type="button" data-action="picker-del" data-v="${esc(v)}" aria-label="Quitar ${esc(byId.get(v))}">✕</button></span>`).join('')}</div>` : ''}
    ${comboHtml(kind, 'picker', ph)}`;
}
function pickerHtml(kind, name, selected, exclude) {
  return `<div class="picker" data-picker="${kind}" data-name="${name}" ${exclude ? `data-exclude="${esc(exclude)}"` : ''}>${pickerInner(kind, name, selected, exclude)}</div>`;
}
/** Dibuja (o vuelve a dibujar) un selector que ya está en la página. */
function fillPicker(el, selected) { el.innerHTML = pickerInner(el.dataset.picker, el.dataset.name, selected, el.dataset.exclude); }
const pickerValues = el => (el.querySelector('input[type=hidden]').value || '').split(',').filter(Boolean);
/** Cambió un selector: si es del editor de notas, actualiza el editor. */
function pickerChanged(el) {
  const fm = el.closest('#fm'); if (fm) fm.dataset.dirty = '1';
  if (el.closest('#noteForm')) { ui.editor[el.dataset.name] = pickerValues(el); markDirty(); }
  if (sheet && el.closest('#sheetRoot')) sheet.dirty = true;
}

/* ===== Buscador con sugerencias =====
   Un campo donde se escribe y aparecen las coincidencias (sin importar tildes ni mayúsculas; busca en nombre, apodo,
   parentesco, categoría y etiqueta). Se elige tocando, o con ↑ ↓ y Enter. `target` dice qué hacer al elegir:
   'picker' (agrega un chip), 'li' (agrega la persona como ítem de la lista), 'sub' (la agrega como subtarea). */
const comboHtml = (kind, target, ph) => `<div class="combo" data-kind="${kind}" data-target="${target}">
  <input type="search" class="combo-input" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" enterkeyhint="done" aria-expanded="false">
  <ul class="combo-list" role="listbox" hidden></ul></div>`;
function comboOptions(box) {
  const p = box.closest('.picker'), taken = p ? pickerValues(p) : [];
  const q = norm(box.querySelector('.combo-input').value.trim());
  const all = pickerOptions(box.dataset.kind, p ? p.dataset.exclude : '').filter(o => !taken.includes(o.value));
  const words = q.split(/\s+/).filter(Boolean);
  const found = words.length ? all.filter(o => { const t = norm(o.find || o.label); return words.every(w => t.includes(w)); }) : all;
  // primero los que empiezan por lo escrito
  if (q) found.sort((a, b) => (norm(b.label).replace(/^\W+/, '').startsWith(q) ? 1 : 0) - (norm(a.label).replace(/^\W+/, '').startsWith(q) ? 1 : 0));
  return { list: found.slice(0, 8), total: found.length, q };
}
function renderCombo(box) {
  const ul = box.querySelector('.combo-list'), inp = box.querySelector('.combo-input');
  const { list, total, q } = comboOptions(box);
  box.dataset.active = '0';
  ul.innerHTML = list.length
    ? list.map((o, i) => `<li><button type="button" role="option" class="${i === 0 ? 'on' : ''}" data-action="combo-pick" data-v="${esc(o.value)}"><span>${esc(o.label)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button></li>`).join('') +
      (total > list.length ? `<li class="combo-more">${total - list.length} más… sigue escribiendo para afinar</li>` : '')
    : `<li class="combo-more">${q ? 'Sin coincidencias' : 'No hay nada para elegir'}</li>`;
  ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
  placeDrop(ul, inp);
}
/** Coloca una lista desplegable donde quepa: hacia abajo, o hacia arriba si abajo no hay espacio, y con un alto
    que no se salga de la ventana (o de la pantalla). Así nunca queda cortada ni obliga a mover la página. */
function placeDrop(ul, inp) {
  ul.classList.remove('up'); ul.style.maxHeight = '';
  const box = ul.closest('.sheet-body, .fm-body, .modal, .admin-modal');
  const lim = box ? box.getBoundingClientRect() : { top: 0, bottom: innerHeight };
  const r = inp.getBoundingClientRect(), want = Math.min(ul.scrollHeight, parseFloat(getComputedStyle(ul).maxHeight) || 280);
  const below = Math.min(lim.bottom, innerHeight) - r.bottom - 10, above = r.top - Math.max(lim.top, 0) - 10;
  if (want > below && above > below) { ul.classList.add('up'); ul.style.maxHeight = Math.max(120, Math.min(want, above)) + 'px'; }
  else ul.style.maxHeight = Math.max(120, Math.min(want, below)) + 'px';
}
function closeCombos(except) {
  $$('.combo').forEach(b => { if (b !== except) { const ul = b.querySelector('.combo-list'); if (ul) ul.hidden = true; b.querySelector('.combo-input')?.setAttribute('aria-expanded', 'false'); } });
}
/** Se eligió una opción del buscador. */
function comboPick(box, value) {
  const target = box.dataset.target;
  if (target === 'picker') {
    const p = box.closest('.picker');
    fillPicker(p, [...pickerValues(p), value]);
    pickerChanged(p);
    const again = p.querySelector('.combo-input');
    if (again && !isTouch()) { again.dataset.quiet = '1'; again.focus(); delete again.dataset.quiet; }   // listo para seguir escribiendo, sin tapar el resto
    return;
  }
  const b = state.birthdays.find(x => x.id === value); if (!b) return;
  if (target === 'sub') {
    const ta = box.closest('form').elements.subtasks;
    ta.value = (ta.value.trim() ? ta.value.replace(/\s*$/, '') + '\n' : '') + dateName(b);
    if (sheet && box.closest('#sheetRoot')) sheet.dirty = true;
  } else if (target === 'li') {
    const e = ui.editor;
    e.items = e.items.filter(i => i.text.trim());                         // quita el renglón vacío si lo hay
    e.items.push({ id: uid(), text: dateName(b), done: false, person: b.id });
    markDirty(); renderListEditor(); updateCount();
  }
  const inp = box.querySelector('.combo-input'); inp.value = ''; closeCombos(); if (!isTouch()) { inp.dataset.quiet = '1'; inp.focus(); delete inp.dataset.quiet; }   // en celular se cierra el teclado tras elegir
}
document.addEventListener('input', e => { const box = e.target.closest && e.target.closest('.combo'); if (box && e.target.classList.contains('combo-input')) renderCombo(box); });
/* ===== Sugerencias para un campo de texto libre (ej. Parentesco) =====
   Lista corta y propia (en vez de la del navegador, que en computador sale gigante): filtra mientras se escribe,
   se elige tocando o con flechas y Enter, y siempre se puede escribir algo que no esté en la lista. */
const SUGGEST = { relation: () => RELATIONS };
function renderSuggest(inp) {
  const ul = inp.parentElement.querySelector('.combo-list'), q = norm(inp.value.trim());
  const all = SUGGEST[inp.dataset.suggest] ? SUGGEST[inp.dataset.suggest]() : [];
  const found = all.filter(x => !q || norm(x).includes(q)).sort((a, b) => (norm(b).startsWith(q) ? 1 : 0) - (norm(a).startsWith(q) ? 1 : 0));
  if (!found.length || (found.length === 1 && norm(found[0]) === q)) { ul.hidden = true; return; }   // nada que sugerir
  ul.innerHTML = found.map((x, i) => `<li><button type="button" role="option" class="${i === 0 && q ? 'on' : ''}" data-v="${esc(x)}">${esc(x)}</button></li>`).join('');
  ul.hidden = false;
  placeDrop(ul, inp);
}
function pickSuggest(inp, v) {
  inp.value = v; inp.parentElement.querySelector('.combo-list').hidden = true;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  if (sheet && inp.closest('#sheetRoot')) sheet.dirty = true;
}
const closeSuggests = () => $$('.suggest .combo-list').forEach(ul => { ul.hidden = true; });
document.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.suggest) { closeSuggests(); renderSuggest(e.target); } });
document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.suggest) renderSuggest(e.target); });
document.addEventListener('pointerdown', e => {
  const opt = e.target.closest && e.target.closest('.suggest .combo-list button');
  if (opt) { e.preventDefault(); pickSuggest(opt.closest('.suggest').querySelector('input'), opt.dataset.v); return; }
  if (!(e.target.closest && e.target.closest('.suggest'))) closeSuggests();
}, true);
document.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.suggest) setTimeout(() => { if (document.activeElement !== e.target) closeSuggests(); }, 120); });
document.addEventListener('keydown', e => {
  const inp = e.target; if (!inp.dataset || !inp.dataset.suggest) return;
  const ul = inp.parentElement.querySelector('.combo-list'); if (ul.hidden) return;
  const btns = [...ul.querySelectorAll('button')]; let i = btns.findIndex(b => b.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
    btns.forEach((b, j) => b.classList.toggle('on', j === i)); btns[i].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); pickSuggest(inp, btns[i].dataset.v); }
  else if (e.key === 'Escape') { e.stopPropagation(); ul.hidden = true; }
}, true);

document.addEventListener('focusin', e => { const box = e.target.closest && e.target.closest('.combo'); if (box && e.target.classList.contains('combo-input') && !e.target.dataset.quiet) { closeCombos(box); renderCombo(box); } });
document.addEventListener('pointerdown', e => { if (!(e.target.closest && e.target.closest('.combo'))) closeCombos(); }, true);
document.addEventListener('keydown', e => {
  const inp = e.target; if (!inp.classList || !inp.classList.contains('combo-input')) return;
  const box = inp.closest('.combo'), btns = $$('.combo-list button', box);
  let i = +box.dataset.active || 0;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); if (box.querySelector('.combo-list').hidden) renderCombo(box);
    i = Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    btns.forEach((b, j) => b.classList.toggle('on', j === i)); box.dataset.active = String(i); btns[i]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault(); e.stopPropagation();                  // no enviar el formulario
    if (btns[i]) comboPick(box, btns[i].dataset.v);
  } else if (e.key === 'Escape' && !box.querySelector('.combo-list').hidden) {
    e.preventDefault(); e.stopPropagation(); closeCombos();
  }
}, true);

/* ===== Menú ⋮ de una fila (Editar / Eliminar…) =====
   items: [{ label, action, id, icon, cls }] → botones con data-action, que se atienden como cualquier otro clic. */
let menuBtn = null, menuAt = 0;
function openMenu(btn, items) {
  const again = menuBtn === btn;
  closeMenu();
  if (again) return;                                       // tocar ⋮ otra vez lo cierra
  const m = document.createElement('div');
  m.className = 'pop-menu';
  m.setAttribute('role', 'menu');
  m.innerHTML = items.map(i => `<button type="button" role="menuitem" class="${i.cls || ''}" data-action="${i.action}" data-id="${esc(i.id)}">${i.icon || ''}<span>${esc(i.label)}</span></button>`).join('');
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  let top = r.bottom + 4;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 4);
  m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  m.style.top = top + 'px';
  btn.setAttribute('aria-expanded', 'true');
  menuBtn = btn;
  menuAt = Date.now();
  m.querySelector('button')?.focus({ preventScroll: true });
}
function closeMenu() {
  document.querySelector('.pop-menu')?.remove();
  if (menuBtn) { menuBtn.setAttribute('aria-expanded', 'false'); menuBtn = null; }
}
document.addEventListener('pointerdown', e => { if (menuBtn && !e.target.closest('.pop-menu') && e.target.closest('[data-action$="-menu"]') !== menuBtn) closeMenu(); }, true);
window.addEventListener('resize', () => closeMenu());
window.addEventListener('scroll', () => { if (menuBtn && Date.now() - menuAt > 300) closeMenu(); }, true);
document.addEventListener('wheel', e => {   // la rueda sobre el menú ⋮ no mueve la página de atrás
  const m = e.target.closest && e.target.closest('.pop-menu');
  if (m && (m.scrollHeight <= m.clientHeight || (e.deltaY > 0 && m.scrollTop + m.clientHeight >= m.scrollHeight - 1) || (e.deltaY < 0 && m.scrollTop <= 0))) e.preventDefault();
}, { passive: false });   // al desplazar la página (no al abrirlo)

/* ===== Foco en las ventanas =====
   Al cerrar una ventana, el foco vuelve al botón que la abrió (si todavía existe). En celular no se le
   devuelve a un campo de texto, para que no salga el teclado. Tab no se escapa de la ventana de arriba. */
function rememberFocus() {
  const el = document.activeElement;
  return () => {
    if (!el || el === document.body || !el.isConnected || typeof el.focus !== 'function') return;
    if (isTouch() && el.matches('input:not([type=checkbox]):not([type=radio]), textarea, select')) return;
    if (document.querySelector('#modalRoot .overlay, #sheetRoot .overlay, .confirm-layer') && !el.closest('#modalRoot, #sheetRoot, .confirm-layer')) return;   // otra ventana sigue abierta encima
    el.focus({ preventScroll: true });
  };
}
function topDialog() {
  const layers = $$('.confirm-layer');
  if (layers.length) return layers[layers.length - 1];
  return $('#modalRoot .overlay') || $('#sheetRoot .overlay') || (!$('#adminPanel').hidden ? $('#adminPanel') : null);
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const d = topDialog(); if (!d) return;
  const f = $$('button, [href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])', d)
    .filter(x => !x.disabled && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden');
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1], inside = d.contains(document.activeElement);
  if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
});

/* ===== Ventana emergente para crear o editar =====
   Puede mover dentro un formulario que ya existe en la página (#formStore: conserva sus ids y eventos)
   o mostrar uno armado al momento. Si se escribió algo y se intenta cerrar, pregunta antes de descartarlo.
   Los formularios que se guardan bien (sus funciones devuelven true) cierran la ventana solos. */
let sheet = null;
function openSheet({ title, node, html, wide, isDirty, onCancel, onClose, focus = true }) {
  closeSheetNow();
  const root = $('#sheetRoot');
  root.innerHTML = `<div class="overlay sheet-overlay"><div class="modal form-sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <button type="button" class="icon-btn sheet-x" data-action="sheet-close" aria-label="Cerrar">✕</button><h3>${esc(title)}</h3><div class="sheet-body"></div></div></div>`;
  const body = $('.sheet-body', root);
  let home = null;
  if (node) { home = { parent: node.parentNode, next: node.nextSibling }; body.appendChild(node); }
  else body.innerHTML = html;
  sheet = { node, home, dirty: false, isDirty, onCancel, onClose, back: rememberFocus() };
  $('.overlay', root).addEventListener('mousedown', e => { if (e.target.classList.contains('overlay')) requestCloseSheet(); });
  const dlg = $('.form-sheet', root); dlg.tabIndex = -1;
  if (focus && !isTouch()) setTimeout(() => { if (!body.contains(document.activeElement)) body.querySelector('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not(.combo-input), textarea')?.focus(); }, 30);   // no quita el cursor si ya se tocó otro campo
  else if (!dlg.contains(document.activeElement)) dlg.focus({ preventScroll: true });   // celular: el foco entra a la ventana sin abrir el teclado
  return body;
}
const sheetOpen = () => !!sheet;
function closeSheetNow() {
  if (!sheet) return;
  const { node, home, onClose, back } = sheet;
  sheet = null;
  if (node && home) home.parent.insertBefore(node, home.next);
  $('#sheetRoot').innerHTML = '';
  if (onClose) onClose();
  if (!sheet && !document.activeElement?.closest?.('#modalRoot, #sheetRoot')) back();
}
/** Cerrar por ✕, Cancelar, Esc o tocando fuera: si hay algo escrito, pregunta. */
async function requestCloseSheet() {
  if (!sheet) return;
  const dirty = sheet.isDirty ? sheet.isDirty() : sheet.dirty;
  if (dirty) {
    const ok = await modal({ title: 'Descartar', body: 'Escribiste algo que no se ha guardado. ¿Quieres descartarlo?', actions: [{ label: 'Seguir editando', value: false }, { label: 'Descartar', value: true, cls: 'btn-danger' }] });
    if (!ok || !sheet) return;
  }
  if (sheet.node && sheet.node.tagName === 'FORM') sheet.node.reset();
  if (sheet.onCancel) sheet.onCancel();
  closeSheetNow();
}

/** Aviso con un botón de acción (ej. "Deshacer"). Dura más que un aviso normal. */
function toastAction(msg, label, fn, ms = 7000) {
  const el = document.createElement('div');
  el.className = 'toast has-action';
  el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="toast-btn">${esc(label)}</button>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 320); };
  const timer = setTimeout(close, ms);
  el.querySelector('button').addEventListener('click', () => { clearTimeout(timer); close(); fn(); });
  $('#toasts').appendChild(el);
}

/** Toma una foto de los datos antes de borrar algo y, después de borrarlo, ofrece "Deshacer". */
const snapshot = () => ({ data: clone(state), seq: commitSeq });
function offerUndo(snap, msg) {
  const seq = commitSeq, mine = localSeq;                // cambios justo después de borrar (todos / solo de este dispositivo)
  toastAction(msg, 'Deshacer', () => {
    if (localSeq !== mine) return toast('Ya hiciste otros cambios después: no se puede deshacer', 'error');
    flushScratch();
    ui.editor = newEditor(ui.active);
    // Sin cambios de nadie: se vuelve exactamente a como estaba. Si llegaron cambios de otro dispositivo,
    // se devuelve solo lo que se borró (con sus vínculos) y se respeta lo que llegó.
    replaceState(commitSeq === seq ? snap.data : restoreMissing(snap.data, state));
    commit();
    toast('Restaurado', 'ok');
  });
}
/** Devuelve a `cur` lo que existía en `old` y ya no está (por id), y los vínculos que apuntaban a eso. */
function restoreMissing(old, cur) {
  const out = clone(cur), back = new Set();
  const addMissing = (list, from) => { const have = new Set(list.map(x => x.id)); from.forEach(x => { if (!have.has(x.id)) { list.push(clone(x)); back.add(x.id); } }); };
  addMissing(out.tasks, old.tasks);
  addMissing(out.birthdays, old.birthdays);
  addMissing(out.birthdayCategories, old.birthdayCategories);
  addMissing(out.schedules, old.schedules);
  out.schedules.forEach(s => { const o = old.schedules.find(x => x.id === s.id); if (o) { const have = new Set(s.items.map(i => i.id)); o.items.forEach(i => { if (!have.has(i.id)) { s.items.push(clone(i)); back.add(i.id); } }); } });
  const noteIds = new Set(Object.values(out.notes).flat().map(n => n.id));
  Object.entries(old.notes).forEach(([k, arr]) => arr.forEach(n => { if (!noteIds.has(n.id)) { (out.notes[k] = out.notes[k] || []).push(clone(n)); back.add(n.id); } }));
  // Vínculos hacia lo devuelto (personas, notas, actividad del horario, categoría)
  const relink = (x, o) => {
    if (!o) return;
    ['persons', 'notes'].forEach(f => { (o[f] || []).forEach(id => { if (back.has(id) && !(x[f] || []).includes(id)) x[f] = [...(x[f] || []), id]; }); });
    if (o.link && !x.link && (back.has(o.link.sid) || back.has(o.link.iid))) { x.link = clone(o.link); if (o.mode === 'repeat') { x.mode = 'repeat'; x.due = o.due; x.doneDates = o.doneDates.slice(); x.subDone = clone(o.subDone || {}); x.date = o.date; x.completed = o.completed; } }
    if (o.category && !x.category && back.has(o.category)) x.category = o.category;
  };
  out.tasks.forEach(t => relink(t, old.tasks.find(o => o.id === t.id)));
  out.birthdays.forEach(bd => relink(bd, old.birthdays.find(o => o.id === bd.id)));
  const oldNotes = Object.values(old.notes).flat();
  Object.values(out.notes).flat().forEach(n => relink(n, oldNotes.find(o => o.id === n.id)));
  return out;
}

function modal({ title, body, actions }) {
  return new Promise(resolve => {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="overlay" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal"><h3>${esc(title)}</h3><p>${body}</p><div class="modal-actions">${actions.map((a, i) => `<button class="btn ${a.cls || 'btn-ghost'}" data-m="${i}">${esc(a.label)}</button>`).join('')}</div></div></div>`;
    const back = rememberFocus();
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); back(); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    root.querySelector('.overlay').addEventListener('click', e => {
      const b = e.target.closest('[data-m]');
      if (b) close(actions[+b.dataset.m].value);
      else if (e.target.classList.contains('overlay')) close(null);
    });
    const btns = $$('[data-m]', root);
    // Si la opción final borra o descarta, el foco va a la segura: Enter no elimina sin querer
    (btns[btns.length - 1].classList.contains('btn-danger') ? btns.find(b => !b.classList.contains('btn-danger')) || btns[0] : btns[btns.length - 1]).focus();
  });
}

/** Confirmación "¿descartar cambios?" encima de una ventana de editar (no la reemplaza). */
function askDiscard() {
  return new Promise(res => {
    const el = document.createElement('div');
    el.className = 'overlay confirm-layer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="modal"><h3>Descartar cambios</h3><p>Cambiaste algo que no se ha guardado. ¿Quieres descartarlo?</p>
      <div class="modal-actions"><button class="btn btn-ghost" data-v="0">Seguir editando</button><button class="btn btn-danger" data-v="1">Descartar</button></div></div>`;
    const back = rememberFocus();
    const done = v => { el.remove(); document.removeEventListener('keydown', key, true); back(); res(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
    el.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) done(b.dataset.v === '1'); else if (e.target === el) done(false); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(el);
    el.querySelector('[data-v="0"]').focus();
  });
}

/** Modal con formulario. check(form) devuelve true para aceptar o un texto de error. Resuelve el <form> o null. */
function formModal({ title, desc, fields, submit, check }) {
  return new Promise(resolve => {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="overlay" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <form class="modal" id="fm" autocomplete="off"><h3>${esc(title)}</h3><p>${desc}</p>
        <div class="stack fm-body">${fields}<p class="err" id="fmErr" hidden></p></div>
        <div class="modal-actions"><button type="button" class="btn btn-ghost" data-c>Cancelar</button><button class="btn btn-primary">${esc(submit)}</button></div>
      </form></div>`;
    const f = $('#fm', root), err = $('#fmErr', root);
    let dirty = false, asking = false;
    const back = rememberFocus();
    const close = v => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); back(); resolve(v); };
    // Cancelar, Esc o tocar fuera: si se cambió algo, se pregunta antes de perderlo (como al crear)
    const cancel = async () => {
      if (asking) return;
      if (dirty || f.dataset.dirty) { asking = true; const ok = await askDiscard(); asking = false; if (!ok) return; }
      close(null);
    };
    const onKey = e => { if (e.key === 'Escape' && !asking && !e.defaultPrevented) cancel(); };
    document.addEventListener('keydown', onKey);
    f.addEventListener('input', () => { dirty = true; });
    f.addEventListener('change', () => { dirty = true; });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const r = check(f);
      if (r === true) close(f); else { err.hidden = false; err.textContent = r; err.scrollIntoView({ block: 'nearest' }); }
    });
    $('[data-c]', root).addEventListener('click', cancel);
    $('.overlay', root).addEventListener('mousedown', e => { if (e.target.classList.contains('overlay')) cancel(); });
    const first = !isTouch() && f.querySelector('input:not([type=checkbox]):not([type=radio]):not(.combo-input),textarea');
    if (first) first.focus(); else { f.tabIndex = -1; f.focus({ preventScroll: true }); }
  });
}
