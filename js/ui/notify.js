/* ===== js/ui/notify.js — Notificaciones (dentro de la web, sin permisos del navegador) =====
   La campana 🔔 de la barra junta lo que viene: primero MAÑANA (para prepararse con tiempo) y luego HOY.
   No se guardan los avisos: se calculan con los datos. Lo único que se guarda (y se sincroniza) es cuáles
   ya se vieron (`state.seen`, ids del tipo "t:<id>@2026-12-05").
   Script clásico: comparte el ámbito global con los demás archivos de /js (ver el orden en index.html). */
'use strict';

/** Avisos de un día: fechas, tareas pendientes y horarios con actividades (uno por horario, no por actividad). */
function dayNotifs(k) {
  const tomorrow = k !== ui.today, out = [];
  const when = tomorrow ? 'Mañana' : 'Hoy';
  Cal.birthdaysOn(k).forEach(x => out.push({
    id: `b:${x.b.id}@${k}`, kind: 'bday', ref: x.b.id, key: k, icon: kindIcon(x.b),
    title: kindOf(x.b) === 'birthday' ? `${when} cumple años ${dateName(x.b)}` : `${when}: ${dateName(x.b)}`,
    sub: [x.b.relation, kindOf(x.b) === 'birthday' && x.age ? `cumple ${x.age}` : ''].filter(Boolean).join(' · ')
  }));
  Cal.tasksOn(k).filter(t => !doneOn(t, k))
    .filter(t => t.mode !== 'span' || k === t.due || k === t.date)          // las de periodo: solo cuando empiezan o vencen
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || PRIO[b.priority].rank - PRIO[a.priority].rank)
    .forEach(t => {
      const lk = linkLabel(t.link);
      out.push({
        id: `t:${t.id}@${k}`, kind: 'task', ref: t.id, key: k, icon: t.mode === 'repeat' ? '🔁' : t.mode === 'span' ? '⏳' : (t.tags || []).includes('regalo') ? '🎁' : '☑',
        title: t.title, task: t,
        sub: [t.time ? fmtT(t.time) : '', t.mode === 'span' ? (k === t.due ? 'vence ' + when.toLowerCase() : 'empieza ' + when.toLowerCase()) : '', lk ? '🔗 ' + lk : '', t.priority === 'high' ? 'prioridad alta' : ''].filter(Boolean).join(' · ')
      });
    });
  const groups = new Map();
  Cal.scheduleOn(k).forEach(x => { if (!groups.has(x.s)) groups.set(x.s, []); groups.get(x.s).push(x.item); });
  groups.forEach((items, s) => {
    const first = items.slice().sort(byStart).find(i => i.start);
    out.push({
      id: `s:${s.id}@${k}`, kind: 'sched', ref: s.id, key: k, icon: '🗓', color: s.color,
      title: `${s.name}: ${plural(items.length, 'actividad', 'actividades')}`,
      sub: (first ? `desde ${fmtT(first.start)} · ` : '') + items.slice(0, 3).map(i => i.title).join(', ') + (items.length > 3 ? '…' : '')
    });
  });
  return out;
}
/** Todas las secciones. Las atrasadas van en Hoy (una línea que lleva a la lista). */
function notifSections() {
  const tmr = D.add(ui.today, 1);
  const today = dayNotifs(ui.today);
  const late = state.tasks.filter(t => isOverdue(t) && !taskOn(t, ui.today));
  if (late.length) today.unshift({ id: `late:${late.length}@${ui.today}`, kind: 'late', key: ui.today, icon: '⚠️', title: `${plural(late.length, 'tarea atrasada', 'tareas atrasadas')}`, sub: late.slice(0, 3).map(t => t.title).join(', ') + (late.length > 3 ? '…' : ''), danger: true });
  return [
    { key: tmr, title: 'Mañana', date: cap(D.long(tmr)), items: dayNotifs(tmr) },
    { key: ui.today, title: 'Hoy', date: cap(D.long(ui.today)), items: today }
  ];
}
const seenSet = () => new Set(state.seen || []);
function unseenCount() {
  const seen = seenSet();
  return notifSections().reduce((n, s) => n + s.items.filter(x => !seen.has(x.id)).length, 0);
}

/** Campana de la barra: número de avisos sin ver. */
function renderBell() {
  const n = unseenCount(), badge = $('#bellBadge');
  badge.hidden = !n; badge.textContent = n > 99 ? '99+' : n;
  $('#bellBtn').setAttribute('aria-label', n ? `Notificaciones: ${n} sin ver` : 'Notificaciones');
  $('#bellBtn').classList.toggle('has-new', !!n);
}

function notifHtml() {
  const seen = seenSet(), secs = notifSections();
  const total = secs.reduce((n, s) => n + s.items.length, 0), unseen = secs.reduce((n, s) => n + s.items.filter(x => !seen.has(x.id)).length, 0);
  const item = x => {
    const isSeen = seen.has(x.id), t = x.task;
    const check = t ? `<label class="check"><input type="checkbox" data-change="toggle-task" data-id="${esc(t.id)}" data-key="${esc(x.key)}" aria-label="${t.mode === 'repeat' ? 'Hecha ese día' : 'Completar'}"><span class="box"></span></label>` : `<span class="n-ico" aria-hidden="true">${x.icon}</span>`;
    return `<li class="notif ${isSeen ? 'seen' : 'new'} ${x.danger ? 'danger' : ''} n-${x.kind}" ${x.color ? `style="--c:${x.color}"` : ''}>
      ${check}
      <button class="n-main" data-action="notif-open" data-kind="${x.kind}" data-ref="${esc(x.ref || '')}" data-key="${esc(x.key)}" data-nid="${esc(x.id)}">
        <b>${t ? x.icon + ' ' : ''}${esc(x.title)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>
      <button class="icon-btn n-seen" data-action="notif-seen" data-nid="${esc(x.id)}" aria-label="${isSeen ? 'Marcar como no vista' : 'Marcar como vista'}" title="${isSeen ? 'Marcar como no vista' : 'Marcar como vista'}">${isSeen ? '↺' : '✓'}</button>
    </li>`;
  };
  return `<div class="notif-panel">
    <div class="notif-top"><span class="muted small">${unseen ? plural(unseen, 'aviso sin ver', 'avisos sin ver') : total ? 'Todo visto ✓' : ''}</span>
      ${unseen ? '<button class="btn btn-ghost btn-xs" data-action="notif-all-seen">Marcar todo como visto</button>' : ''}</div>
    ${secs.map(s => `<section class="notif-sec ${s.title === 'Mañana' ? 'tomorrow' : ''}"><h4>${s.title} <small class="muted">${esc(s.date)}</small></h4>
      ${s.items.length ? `<ul class="notif-list">${s.items.map(item).join('')}</ul>` : `<p class="empty-note">${s.title === 'Mañana' ? 'Nada programado para mañana.' : 'Nada pendiente para hoy.'}</p>`}</section>`).join('')}
    <p class="muted small notif-help">Los avisos se calculan con tus tareas, fechas y horarios. Al marcar una tarea como hecha, su aviso desaparece.</p>
  </div>`;
}
function openNotifs() {
  ui.notifOpen = true;
  openSheet({ title: '🔔 Notificaciones', html: notifHtml(), focus: false, onClose: () => { ui.notifOpen = false; } });
}
/** Si el panel está abierto, se vuelve a dibujar (al marcar algo, al cambiar datos o llegar cambios de otro dispositivo). */
function refreshNotifSheet() {
  if (!ui.notifOpen || !sheetOpen()) return;
  const body = $('#sheetRoot .sheet-body'); if (!body || !body.querySelector('.notif-panel')) return;
  const y = body.scrollTop; body.innerHTML = notifHtml(); body.scrollTop = y;
}
function setSeen(ids, on) {
  const s = seenSet();
  ids.forEach(id => { if (on) s.add(id); else s.delete(id); });
  state.seen = [...s]; commit(); renderBell(); refreshNotifSheet();
}

Object.assign(actions, {
  'bell': () => openNotifs(),
  'notif-seen': el => { const id = el.dataset.nid; setSeen([id], !seenSet().has(id)); },
  'notif-all-seen': () => setSeen(notifSections().flatMap(s => s.items.map(x => x.id)), true),
  'notif-open': el => {
    const { kind, ref, key, nid } = el.dataset;
    setSeen([nid], true);
    closeSheetNow();
    if (kind === 'bday') return openPersonSheet(ref);
    if (kind === 'late') { setActiveSilent(ui.today); return actions['show-overdue'](); }
    setActiveSilent(key);
    goTab(kind === 'sched' ? 'schedule' : 'today');
  }
});
