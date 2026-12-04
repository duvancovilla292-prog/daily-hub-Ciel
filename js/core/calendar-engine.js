/* ===== js/core/calendar-engine.js — CalendarEngine: ocurrencias de horarios, días del mes y vínculos =====
   Script clásico: comparte el ámbito global con los demás archivos de /js (ver el orden en index.html). */
'use strict';

const inRange = (s, key) => (!s.startDate || key >= s.startDate) && (!s.endDate || key <= s.endDate);

/** ¿La actividad `it` del horario `s` ocurre en la fecha `key`? */
function occurs(s, it, key) { return !skipReason(s, key) && occursBase(s, it, key); }
/** Igual que occurs pero sin tener en cuenta festivos ni días saltados. */
function occursBase(s, it, key) {
  if (!inRange(s, key)) return false;
  const d = D.parse(key), wd = D.wd(d);
  if (s.type === 'daily') return s.weekdays.includes(wd);
  if (s.type === 'weekly') return it.days.includes(wd);
  const dim = D.daysIn(d.getFullYear(), d.getMonth() + 1);
  return it.day === d.getDate() || (it.day > dim && d.getDate() === dim);
}
/** ¿Por qué un horario no aplica ese día? ('' = sí aplica) */
function skipReason(s, key) {
  if (s.skipDates && s.skipDates.includes(key)) return 'Día saltado';
  if (s.skipHolidays) { const h = holidayName(key); if (h) return 'Festivo: ' + h; }
  return '';
}
/** Actividades del mismo horario que se cruzan en hora y día con `it`. */
function itemConflicts(s, it) {
  if (!it.start) return [];
  const toM = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const span = x => [toM(x.start), x.end && x.end > x.start ? toM(x.end) : toM(x.start) + 30];
  const [a0, a1] = span(it);
  // Mensual: el día 29, 30 o 31 cae en el último día de los meses cortos, así que también puede chocar con el 28–31
  const sameDay = o => s.type === 'weekly' ? o.days.some(d => it.days.includes(d)) : s.type === 'monthly' ? (o.day === it.day || (o.day >= 28 && it.day >= 28)) : true;
  return s.items.filter(o => o.id !== it.id && o.start && sameDay(o) && (() => { const [b0, b1] = span(o); return a0 < b1 && b0 < a1; })());
}
const byStart = (a, b) => (a.start || '').localeCompare(b.start || '');
const noteText = n => [n.title, n.content, ...n.items.map(i => i.text)].join(' ');
// Una lista sin título se nombra por su primer ítem ("Leche y 3 más"), no repitiendo todos sus ítems
const noteLabel = n => n.title || (n.type === 'list'
  ? (n.items.filter(i => i.text.trim()).length ? firstLine(n.items.find(i => i.text.trim()).text) + (n.items.filter(i => i.text.trim()).length > 1 ? ` y ${n.items.filter(i => i.text.trim()).length - 1} más` : '') : '')
  : firstLine(n.content)) || 'Nota sin título';

const Cal = {
  /** Celdas del mes (lunes primero). null = hueco fuera del mes. */
  monthCells(y, m) {
    const lead = D.wd(new Date(y, m, 1));
    const n = new Date(y, m + 1, 0).getDate();
    const cells = Array(lead).fill(null);
    for (let d = 1; d <= n; d++) cells.push(D.key(new Date(y, m, d)));
    while (cells.length % 7) cells.push(null);
    return cells;
  },
  tasksOn: key => state.tasks.filter(t => taskOn(t, key)),
  notesOn: key => state.notes[key] || [],
  birthdaysOn(key) {
    // fechas importantes que ocurren ese día (cumpleaños y otras fechas que se repiten cada año, mes o semana)
    const out = [];
    state.birthdays.forEach(b => { const o = occurrenceOn(b, key); if (o) out.push({ b, age: o.n > 0 ? o.n : null }); });
    return out;
  },
  scheduleOn(key) {
    const out = [];
    state.schedules.forEach(s => s.items.forEach(item => { if (occurs(s, item, key)) out.push({ s, item }); }));
    return out.sort((a, b) => byStart(a.item, b.item));
  },
  dayInfo(key, q) {
    return {
      tasks: Cal.tasksOn(key).filter(t => hit(t.title, q)),
      notes: Cal.notesOn(key).filter(n => hit(noteText(n), q)),
      bdays: Cal.birthdaysOn(key).filter(x => hit(x.b.name, q)),
      sched: Cal.scheduleOn(key).filter(x => hit(x.item.title, q) || hit(x.s.name, q))
    };
  }
};

const activeFilters = () => new Set(state.settings.filters);

/* Vínculos tarea/nota ↔ actividad del horario */
const findItem = l => { if (!l) return null; const s = state.schedules.find(x => x.id === l.sid); const it = s && s.items.find(i => i.id === l.iid); return it ? { s, it } : null; };
const linkLabel = l => { const f = findItem(l); return f ? `${f.s.name} · ${f.it.title}` : ''; };
function itemWhen(s, it) {
  const t = timeLabel(it);
  if (s.type === 'weekly') return `${it.days.slice().sort().map(d => WD_SHORT[d]).join(', ')} · ${t}`;
  if (s.type === 'monthly') return `día ${it.day} · ${t}`;
  return t;
}
function linkOptions() {
  const arr = [];
  state.schedules.forEach(s => s.items.slice().sort(byStart).forEach(it => arr.push({ value: s.id + '|' + it.id, label: `${s.name} · ${it.title} (${itemWhen(s, it)})`, s, it })));
  return arr;
}
/** Lista para vincular: cada horario es un grupo (con su color y tipo) y debajo se ve a cuál quedó vinculada. */
function fillLinkSelect(sel, current) {
  const opts = linkOptions(), sig = opts.map(o => o.value + o.label + o.s.color).join('\n');
  if (sel.dataset.sig !== sig) {
    sel.innerHTML = '<option value="">Sin vincular</option>' + state.schedules.filter(s => s.items.length).map(s =>
      `<optgroup label="${esc(`${colorEmoji(s.color)} ${s.name} · ${SCHED_TYPES[s.type]}`)}">${opts.filter(o => o.s === s).map(o => `<option value="${o.value}">${esc(`${o.it.title} · ${itemWhen(s, o.it)}`)}</option>`).join('')}</optgroup>`).join('');
    sel.dataset.sig = sig;
  }
  if (current !== undefined) sel.value = current || '';
  if (!sel.dataset.prev) { sel.dataset.prev = '1'; sel.addEventListener('change', () => linkPreview(sel)); }
  linkPreview(sel);
}
function linkPreview(sel) {
  let p = sel.parentElement.querySelector('.link-preview');
  if (!p) { p = document.createElement('span'); p.className = 'link-preview'; sel.insertAdjacentElement('afterend', p); }
  const o = linkOptions().find(x => x.value === sel.value);
  p.hidden = !o;
  if (o) { p.style.setProperty('--c', o.s.color); p.innerHTML = `<i class="dot"></i><b>${esc(o.s.name)}</b> · ${esc(o.it.title)} <span class="muted">· ${esc(itemWhen(o.s, o.it))}</span>`; }
}
function linkedOn(sid, key, iid) {
  const m = l => l && l.sid === sid && (!iid || l.iid === iid);
  return { tasks: Cal.tasksOn(key).filter(t => m(t.link)), notes: Cal.notesOn(key).filter(n => m(n.link)) };
}
function linkTags(sid, iid, key) { return linkTagList(sid, iid, key).join(''); }
/** Etiquetas (una por nota o tarea vinculada a la actividad ese día), como lista. */
function linkTagList(sid, iid, key) {
  const { tasks, notes } = linkedOn(sid, key, iid);
  return notes.map(n => `<button class="lk n" data-action="open-note" data-key="${esc(key)}" data-id="${esc(n.id)}" title="Nota vinculada">📝 ${esc(noteLabel(n))}</button>`).concat(
    tasks.map(t => { const d = doneOn(t, key); return `<span class="lk t ${d ? 'done' : ''}" title="Tarea vinculada">${d ? '✓' : t.mode === 'repeat' ? '🔁' : '○'} ${esc(t.title)}</span>`; }));
}
/** Cuántas tareas y notas dependen de una actividad (o de todo el horario si no hay iid). */
function linkedTo(sid, iid) {
  const m = l => l && l.sid === sid && (!iid || l.iid === iid);
  return { tasks: state.tasks.filter(t => m(t.link)), notes: Object.values(state.notes).flat().filter(n => m(n.link)) };
}
function cleanLinks(sid, iid) {
  const m = l => l && l.sid === sid && (!iid || l.iid === iid);
  state.tasks.forEach(t => {
    if (!m(t.link)) return;
    if (t.mode === 'repeat') {
      // Sin actividad ya no puede repetirse: pasa a ser de un solo día SIN perder lo hecho ni quedar atrasada de golpe.
      // Si se hizo algún día → queda hecha (en el último día que se hizo). Si no, y aún seguía vigente → queda para hoy.
      const end = repeatEnd(t), today = D.todayKey();
      if (t.doneDates.length) { t.date = t.doneDates[t.doneDates.length - 1]; t.completed = true; t.doneAt = t.doneAt || new Date().toISOString(); }
      else { t.date = end && end < today ? end : (t.date > today ? t.date : today); t.completed = false; }
      const last = t.subDone && t.subDone[t.date];          // las subtareas quedan como estaban ese día
      (t.subtasks || []).forEach(x => { x.done = t.completed && !!last && last.includes(x.id); });
      t.mode = 'once'; t.due = ''; t.doneDates = []; t.subDone = {};
    }
    t.link = null;
  });
  Object.values(state.notes).forEach(arr => arr.forEach(n => { if (m(n.link)) n.link = null; }));
}

/* ===== Tipos de tarea =====
   once   = un solo día (date)
   span   = con fecha límite: abarca del date al due y se marca hecha una sola vez
   repeat = se repite con la actividad vinculada: aparece cada día que ocurre la actividad (desde date hasta due,
            o hasta que termine el horario) y se marca hecha cada día por separado (doneDates) */
const TASK_MODES = { once: 'Un solo día', span: 'Con fecha límite (abarca un periodo)', repeat: 'Se repite con la actividad vinculada' };

/** Último día de una tarea que se repite: su fecha límite o, si no tiene, el final del horario ('' = sin final). */
function repeatEnd(t) { if (t.due) return t.due; const f = findItem(t.link); return (f && f.s.endDate) || ''; }

/** ¿La tarea aparece en la fecha `key`? */
function taskOn(t, key) {
  if (t.mode === 'span') return t.date <= key && key <= t.due;
  if (t.mode === 'repeat') {
    const f = findItem(t.link);
    if (!f || key < t.date) return false;
    const end = repeatEnd(t);
    if (end && key > end) return false;
    return occurs(f.s, f.it, key);
  }
  return t.date === key;
}
/** ¿Está hecha ese día? (las que se repiten se marcan día por día) */
const doneOn = (t, key) => t.mode === 'repeat' ? t.doneDates.includes(key) : t.completed;
/** Subtareas: en las que se repiten se marcan por día (cada día empiezan sin marcar); en las demás, una sola vez.
    `key` = día que se muestra; sin día, las repetidas usan hoy si les toca (si no, no se pueden marcar). */
const subKey = (t, key) => t.mode !== 'repeat' ? null : key || (taskOn(t, ui.today) ? ui.today : '');
const subDoneOn = (t, x, key) => t.mode === 'repeat' ? !!key && ((t.subDone || {})[key] || []).includes(x.id) : !!x.done;

/** Estado general: 'done' | 'pending' | 'missed' (se repetía, ya terminó y no se hizo ningún día). */
function taskStatus(t) {
  if (t.mode !== 'repeat') return t.completed ? 'done' : 'pending';
  const end = repeatEnd(t);
  if (end && D.todayKey() > end) return t.doneDates.length ? 'done' : 'missed';
  return 'pending';
}
function isOverdue(t) {
  if (t.mode === 'repeat') return taskStatus(t) === 'missed';
  return !t.completed && (t.mode === 'span' ? t.due : t.date) < D.todayKey();
}
/** Dónde y cómo se cuenta cada tarea (lo usan la vista Tareas, sus números y el número de la pestaña):
    - una de un día o periodo: en su fecha; hecha o pendiente.
    - una que se repite y ocurre en la fecha `key`: en ese día, hecha o no ESE día.
    - una que se repite y no ocurre ese día: en "Se repiten"; pendiente si sigue vigente o no se cumplió (missed). */
function taskEntry(t, key) {
  if (t.mode === 'repeat') {
    if (taskOn(t, key)) return { t, key, done: doneOn(t, key) };
    const st = taskStatus(t);
    return { t, key: null, done: st === 'done', missed: st === 'missed' };
  }
  return { t, key: t.date, done: !!t.completed };
}
/** Número de la pestaña Tareas: lo mismo que dice "Pendientes" en la vista (con la fecha de hoy y sin filtros). */
function pendingCount() {
  const today = D.todayKey();
  return state.tasks.filter(t => !taskEntry(t, today).done).length;
}
/** Cuántas veces aparece una tarea que se repite entre dos fechas y cuántas de ellas se hicieron. */
function repeatProgress(t, from, to) {
  let n = 0, d = 0;
  for (let k = from; k <= to; k = D.add(k, 1)) if (taskOn(t, k)) { n++; if (t.doneDates.includes(k)) d++; }
  return { n, d };
}
/** Texto corto que explica la tarea (periodo o repetición). */
function taskMeta(t) {
  if (t.mode === 'span') return `⏳ Del ${D.full(t.date)} al ${D.full(t.due)}`;
  if (t.mode === 'repeat') {
    const end = repeatEnd(t), st = taskStatus(t);
    return `🔁 Se repite desde el ${D.full(t.date)}${end ? ' hasta el ' + D.full(end) : ''} · ${plural(t.doneDates.length, 'día hecho', 'días hechos')}` +
      (st === 'missed' ? ' · no cumplida' : st === 'done' ? ' · terminada' : '');
  }
  return '';
}

/* ===== Por vencer: tareas de prioridad Alta que vencen en las próximas 48 horas =====
   Una de un día vence a su hora (o al final del día si no tiene); una de periodo, al final de su fecha límite. */
function hoursToDue(t) {
  if (t.mode === 'repeat' || t.completed) return null;
  const d = D.parse(t.mode === 'span' ? t.due : t.date);
  if (t.mode !== 'span' && t.time) d.setHours(+t.time.slice(0, 2), +t.time.slice(3, 5)); else d.setHours(23, 59, 59);
  return (d - Date.now()) / 3600000;
}
const dueSoon = t => { if (t.priority !== 'high') return false; const h = hoursToDue(t); return h !== null && h > 0 && h <= 48; };
const dueLabel = t => { const h = hoursToDue(t); return h < 1 ? 'vence en menos de 1 h' : `vence en ${Math.round(h)} h`; };
