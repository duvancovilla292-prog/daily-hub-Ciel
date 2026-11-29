/* ===== js/views/today.js — Vista "Hoy": la agenda del día activo =====
   Junta en una sola pantalla las actividades de todos los horarios, las tareas (con y sin hora), las atrasadas,
   las notas y los cumpleaños. Script clásico: comparte el ámbito global con los demás archivos de /js. */
'use strict';

/* Piezas compartidas con el detalle del día del calendario (mismo orden, nombres y estilo) */
const taskOrder = k => (x, y) => (doneOn(x, k) - doneOn(y, k)) || (x.time || '99').localeCompare(y.time || '99') || (PRIO[y.priority].rank - PRIO[x.priority].rank);
const noteChip = (n, k) => `<button class="note-chip" data-action="open-note" data-key="${esc(k)}" data-id="${esc(n.id)}">${n.pinned ? '📌 ' : ''}${n.type === 'list' ? '☑' : '📝'} ${esc(noteLabel(n))}</button>`;
const personLi = x => `<li class="person-link" data-action="open-person" data-id="${esc(x.b.id)}" role="button" tabindex="0">${kindIcon(x.b)} <b>${esc(dateName(x.b))}</b>${x.age ? ` — ${yearsText(x.b, x.age, true)}` : ''} ${bdayTags(x.b)}</li>`;
/** Horarios que ese día no aplican (festivo o día saltado), con el motivo. */
const skippedHtml = k => state.schedules.filter(s => skipReason(s, k) && s.items.some(it => occursBase(s, it, k)))
  .map(s => `<p class="off-msg">🚫 <b>${esc(s.name)}</b>: no aplica este día (${esc(skipReason(s, k))}).</p>`).join('');
/** ¿La tarea ya se ve dentro de una actividad de ese día? (está vinculada a ella) */
const insideActivity = (t, k) => { const f = t.link && findItem(t.link); return !!(f && occurs(f.s, f.it, k)); };

/** Aviso de fechas arriba de Hoy: las del día (con su nombre para abrir la ficha) y las de los próximos 7 días. */
function renderAlerts() {
  const k = ui.active, rel = D.rel(k), fromToday = k === ui.today;
  const here = Cal.birthdaysOn(k), up = [];
  for (let i = 1; i <= 7; i++) { const kk = D.add(k, i); Cal.birthdaysOn(kk).forEach(x => up.push({ ...x, i, key: kk })); }
  let html = '';
  if (here.length) {
    const one = x => `<button class="link-btn" data-action="open-person" data-id="${esc(x.b.id)}">${kindOf(x.b) === 'birthday' ? '' : kindIcon(x.b) + ' '}${esc(dateName(x.b))}</button>` +
      (kindOf(x.b) === 'birthday' ? (x.age ? ` cumple ${x.age} años` : ' está de cumpleaños') : (x.age ? ` (${yearsText(x.b, x.age, true)})` : ''));
    html += `<div class="alert"><span class="em">${kindIcon(here[0].b)}</span><div><b>${rel ? rel + ': ' : ''}${here.map(one).join(' · ')}</b></div></div>`;
  }
  if (up.length) {
    const when = i => i === 1 ? (fromToday ? 'mañana' : 'al día siguiente') : `en ${i} días`;
    html += `<div class="alert soft"><span class="em">🎈</span><div><b>Próximos 7 días${fromToday ? '' : ' (desde el día que estás viendo)'}</b><div class="small muted">${up.map(x => `${kindOf(x.b) === 'birthday' ? '' : kindIcon(x.b) + ' '}${esc(dateName(x.b))} — ${when(x.i)} (${D.short(x.key)})${x.age ? ', ' + yearsText(x.b, x.age, false) : ''}`).join('<br>')}</div></div></div>`;
  }
  $('#bdayAlerts0').innerHTML = html;
}

/** Hoy con algo escrito en el buscador: lo que coincide en toda la app, arriba de la agenda. */
function todaySearch(q) {
  const tasks = state.tasks.filter(t => hit(t.title, q) || hit((t.tags || []).map(g => g + ' #' + g).join(' '), q) || hit((t.subtasks || []).map(x => x.text).join(' '), q) || hit((t.persons || []).map(personName).join(' '), q)).slice(0, 8);
  const notes = Object.entries(state.notes).flatMap(([k, a]) => a.map(n => [k, n])).filter(([, n]) => hit(noteText(n), q)).slice(0, 8);
  const people = state.birthdays.filter(b => hit([b.name, b.nick, b.relation, b.tag, catName(b.category)].filter(Boolean).join(' '), q)).slice(0, 8);
  const acts = state.schedules.flatMap(s => s.items.filter(it => hit(it.title, q) || hit(s.name, q)).map(it => ({ s, it }))).slice(0, 8);
  const n = tasks.length + notes.length + people.length + acts.length;
  if (!n) return `<div class="card search-results"><p class="empty-note">Nada coincide con “${esc(ui.queryRaw)}”.</p></div>`;
  return `<div class="card search-results"><h3 class="sub">Resultados para “${esc(ui.queryRaw)}”</h3>
    ${tasks.length ? `<h4 class="sub">Tareas</h4><ul class="tasks">${tasks.map(t => taskRow(t)).join('')}</ul>` : ''}
    ${notes.length ? `<h4 class="sub">Notas</h4><div class="mini-list">${notes.map(([k, x]) => noteChip(x, k)).join('')}</div>` : ''}
    ${people.length ? `<h4 class="sub">Fechas</h4><ul class="mini-list">${people.map(b => personLi({ b, age: 0 })).join('')}</ul>` : ''}
    ${acts.length ? `<h4 class="sub">Horarios</h4><div class="it-list">${acts.map(x => `<span class="it-chip" style="--c:${x.s.color}"><b>${esc(x.it.title)}</b> · ${esc(x.s.name)} · ${esc(itemWhen(x.s, x.it))}</span>`).join('')}</div>` : ''}</div>`;
}

function renderToday() {
  const k = ui.active, rel = D.rel(k), hol = holidayName(k), isToday = k === ui.today;
  renderAlerts();

  $('#todayHead').innerHTML = `<h2>${esc(cap(D.long(k)))}${rel ? `<span class="pill">${rel}</span>` : ''}</h2>
    ${hol ? `<span class="hol-badge" title="Festivo en Colombia">🇨🇴 Festivo: ${esc(hol)}</span>` : ''}` + (ui.query ? todaySearch(ui.query) : '');

  /* --- Agenda: actividades de todos los horarios + tareas con hora --- */
  const ents = [], allDay = [];
  state.schedules.forEach(s => s.items.forEach(it => {
    if (!occurs(s, it, k)) return;
    if (it.start) ents.push({ kind: 's', s, it, title: it.title, start: it.start, end: it.end, color: s.color, sub: s.name });
    else allDay.push({ s, it });
  }));
  const dayTasks = Cal.tasksOn(k);
  dayTasks.forEach(t => { if (t.time && t.mode !== 'span' && !insideActivity(t, k)) ents.push({ kind: 't', t, title: t.title, start: t.time, end: '', color: 'var(--task)', sub: 'Tarea' }); });

  let agenda = '';
  if (allDay.length) agenda += `<div class="today-allday">${allDay.map(x => `<span class="it-chip" style="--c:${x.s.color}"><b>${esc(x.it.title)}</b> · ${esc(x.s.name)} · todo el día</span>`).join('')}</div>`;
  if (ents.length) {
    const list = ents.map(e => ({ e, s0: toMin(e.start), e0: Math.min(1440, e.end && e.end > e.start ? toMin(e.end) : e.end && e.end < e.start ? 1440 : toMin(e.start) + 30) }))
      .map(x => ({ ...x, e0: Math.min(1440, Math.max(x.e0, x.s0 + Math.ceil(24 * 60 / HOUR_PX))) }))
      .sort((x, y) => x.s0 - y.s0 || y.e0 - x.e0);
    const a = Math.floor(Math.min(...list.map(x => x.s0)) / 60);
    const b = Math.min(24, Math.max(a + 1, Math.ceil(Math.max(...list.map(x => x.e0)) / 60)));
    laneLayout(list);
    let lines = '';
    for (let h = a; h <= b; h++) lines += `<div class="tl-line" style="top:${(h - a) * HOUR_PX}px"><span class="hl">${hourLabel(h % 24)}</span></div>`;
    const blocks = list.map(x => {
      const top = (x.s0 - a * 60) * HOUR_PX / 60 + 1, h = Math.max((x.e0 - x.s0) * HOUR_PX / 60, 24), e = x.e;
      const clash = x.n > 1 ? '<span class="clash" title="Se cruza con otra actividad o tarea">⚠</span>' : '';
      const time = e.kind === 't' ? fmtT(e.start) : timeLabel(e.it);
      const done = e.kind === 't' && doneOn(e.t, k);
      const check = e.kind === 't' ? `<label class="check mini-check"><input type="checkbox" data-change="toggle-task" data-id="${esc(e.t.id)}" data-key="${esc(k)}" ${done ? 'checked' : ''} aria-label="Completar"><span class="box"></span></label>` : '';
      const name = `<b>${e.kind === 't' ? '⏰ ' : ''}${esc(e.title)}</b>`;
      const body = h - 13 < 40
        ? `<span class="act-head">${check}${name}<small>${time}</small>${clash}</span>`
        : `<span class="act-head">${check}${name}${clash}</span><small>${time} · ${esc(e.sub)}</small>`;
      return `<div class="act tl-act ${e.kind === 't' ? 'task-act' : ''} ${done ? 'done' : ''} ${h - 13 < 40 ? 'mid' : ''}" style="--c:${e.color};top:${top}px;height:${h - 3}px;left:calc(${x.c} * 100% / ${x.n});width:calc(100% / ${x.n} - 4px)" title="${esc(e.title)} · ${esc(time)}">${body}</div>`;
    }).join('');
    agenda += `<div class="tl" style="height:${(b - a) * HOUR_PX}px">${lines}<div class="tl-acts">${blocks}</div></div>`;
  }
  agenda += skippedHtml(k);
  if (!agenda) agenda = `<p class="empty-note">Sin actividades programadas${state.schedules.length ? '' : '. Crea un horario en la pestaña Horario'}. Las tareas de un día con hora también aparecen aquí.</p>`;
  $('#todayTimeline').innerHTML = agenda;

  /* --- Al lado: tareas, atrasadas, notas y cumpleaños --- */
  const overdue = state.tasks.filter(t => isOverdue(t) && !taskOn(t, k));        // incluye las que se repetían y no se cumplieron
  const notes = Cal.notesOn(k);
  let side = '', late = '';
  if (overdue.length) {                                         // las 5 más antiguas; el resto, en Tareas → Atrasadas (va primero: es lo más urgente)
    const first = overdue.sort((x, y) => (x.mode === 'span' ? x.due : x.date).localeCompare(y.mode === 'span' ? y.due : y.date)).slice(0, 5);
    late = `<div class="panel" style="--c:var(--danger)"><span class="ptitle">Atrasadas</span><ul class="tasks">${first.map(t => t.mode === 'repeat' ? repeatRow(t) : taskRow(t)).join('')}</ul>
      ${overdue.length > 5 ? `<button class="btn btn-ghost" data-action="show-overdue">Ver las ${overdue.length} atrasadas</button>` : ''}</div>`;
  }
  side += late;
  side += `<div class="panel" style="--c:var(--accent)"><span class="ptitle">Tareas</span>${dayTasks.length ? `<ul class="tasks">${dayTasks.sort(taskOrder(k)).map(t => taskRow(t, k)).join('')}</ul>` : '<p class="empty-note">Sin tareas para este día.</p>'}
    <button class="btn btn-ghost" data-action="new-task" data-key="${esc(k)}">+ Nueva tarea</button></div>`;
  const soon = state.tasks.filter(t => dueSoon(t) && !dayTasks.includes(t)).sort((x, y) => hoursToDue(x) - hoursToDue(y));   // la que ya sale en Tareas no se repite
  if (soon.length) side += `<div class="panel" style="--c:var(--task)"><span class="ptitle">⏰ Por vencer</span><p class="muted small">Prioridad alta, vencen en menos de 48 horas.</p><ul class="tasks">${soon.map(t => taskRow(t)).join('')}</ul></div>`;
  side += `<div class="panel" style="--c:var(--mint)"><span class="ptitle">Notas</span>${notes.length ? notes.map(n => noteChip(n, k)).join('') : '<p class="empty-note">No hay notas este día.</p>'}
    <button class="btn btn-ghost" data-action="open-note" data-key="${esc(k)}">+ Nueva nota</button></div>`;
  $('#todaySide').innerHTML = side;
}
