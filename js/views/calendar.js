/* ===== js/views/calendar.js — Vista: calendario =====
   Script clásico: comparte el ámbito global con los demás archivos de /js (ver el orden en index.html). */
'use strict';

function renderCalendar() {
  const { y, m } = ui.cal;
  $('#calTitle').textContent = `${cap(MONTHS[m])} ${y}`;
  { const n = D.today(); $('[data-action=cal-today]').hidden = n.getFullYear() === y && n.getMonth() === m; }   // solo si se está en otro mes

  const f = activeFilters(), q = ui.query, allOn = f.size === TYPES.length;
  $('#calFilters').innerHTML =
    `<button class="chip ${allOn ? 'on' : ''}" data-action="filter-all">Todo</button>` +
    TYPES.map(k => `<button class="chip ${!allOn && f.has(k) ? 'on' : ''}" data-action="toggle-filter" data-type="${k}" aria-pressed="${!allOn && f.has(k)}">${TYPE_LABEL[k]}</button>`).join('');

  // Leyenda de horarios: cada uno con su color; tocarlo lo oculta o lo muestra en el calendario
  const hide = new Set(state.settings.calHide || []), withItems = state.schedules.filter(s => s.items.length);
  const leg = $('#calSchedLegend');
  leg.hidden = !f.has('schedules') || !withItems.length;
  leg.innerHTML = withItems.map(s => `<button class="chip sched-chip ${hide.has(s.id) ? 'off' : 'on'}" style="--c:${s.color}" data-action="cal-sched" data-id="${esc(s.id)}" aria-pressed="${!hide.has(s.id)}" title="${hide.has(s.id) ? 'Mostrar' : 'Ocultar'} en el calendario"><i class="dot"></i>${esc(s.name)}</button>`).join('');

  $('#calDows').innerHTML = WD_LONG.map((n, i) => `<div class="cal-dow"><span class="l">${n}</span><span class="s">${WD_SHORT[i].toLowerCase()}</span></div>`).join('');

  let html = '', matchDays = 0;
  Cal.monthCells(y, m).forEach(key => {
    if (!key) { html += '<div class="cal-cell empty" aria-hidden="true"></div>'; return; }
    const info = Cal.dayInfo(key, q);
    const chips = [], dots = [];
    if (f.has('birthdays') && info.bdays.length) {
      dots.push('<i class="d b"></i>');
      info.bdays.forEach(x => chips.push({ c: 'b', txt: kindIcon(x.b) + ' ' + dateName(x.b) }));
    }
    // En la cuadrícula, las tareas de periodo solo se marcan en su inicio y su fecha límite (para no llenar todos los días)
    const cellTasks = info.tasks.filter(x => x.mode !== 'span' || key === x.date || key === x.due);
    if (f.has('tasks') && cellTasks.length) {
      dots.push(`<i class="d t ${cellTasks.some(x => !doneOn(x, key)) ? '' : 'done'}"></i>`);
      cellTasks.forEach(x => chips.push({ c: 't' + (doneOn(x, key) ? ' done' : ''), txt: (x.mode === 'repeat' ? '🔁 ' : x.mode === 'span' ? (key === x.due ? '⏳ vence: ' : '⏳ ') : '') + x.title }));
    }
    if (f.has('notes') && info.notes.length) {
      dots.push('<i class="d n"></i>');
      info.notes.forEach(n => chips.push({ c: 'n', txt: '📝 ' + noteLabel(n) }));
    }
    const sched = info.sched.filter(x => !hide.has(x.s.id));
    if (f.has('schedules') && sched.length) {
      [...new Set(sched.map(x => x.s))].forEach(s => dots.push(`<i class="d s" style="background:${s.color}" title="${esc(s.name)}"></i>`));   // un punto por horario, con su color
      sched.forEach(x => chips.push({ c: 's', style: `--c:${x.s.color}`, txt: (x.item.start ? fmtT(x.item.start) + ' ' : '') + x.item.title }));
    }

    const match = dots.length > 0;
    if (q && match) matchDays++;
    const cls = ['cal-cell', key === ui.today ? 'today' : '', key === ui.active ? 'sel' : '', q && !match ? 'dim' : '', q && match ? 'hit' : ''].join(' ');
    const shown = chips.slice(0, 3).map(c => `<span class="cc ${c.c}" ${c.style ? `style="${c.style}"` : ''}>${esc(c.txt)}</span>`).join('');
    const more = chips.length > 3 ? `<span class="cc more">+${chips.length - 3} más</span>` : '';
    html += `<button class="${cls}" data-action="select-day" data-key="${esc(key)}" aria-label="${esc(D.long(key))}"><span class="num">${+key.slice(8)}</span>${holidayName(key) ? `<span class="hol-dot" title="${esc('Festivo: ' + holidayName(key))}">🇨🇴</span>` : ''}<span class="dots">${dots.join('')}</span><span class="cell-chips">${shown}${more}</span></button>`;
  });
  $('#calMonth').innerHTML = html;

  $('#calSummary').textContent = q
    ? `${plural(matchDays, 'día con coincidencias', 'días con coincidencias')} para “${ui.queryRaw}”`
    : (allOn ? 'Toca un día para ver su detalle debajo del calendario.' : 'Mostrando: ' + TYPES.filter(k => f.has(k)).map(k => TYPE_LABEL[k].toLowerCase()).join(', '));

  // Debajo: todo lo del día elegido (al tocar un día se muestra aquí, sin ventana)
  $('#calDay').innerHTML = detailHtml(ui.active);
}

/** Actividades del día agrupadas por horario: encabezado con el color, el nombre y el tipo; debajo, sus actividades. */
function agendaGroups(list, k) {
  if (!list.length) return '';
  const groups = [];
  list.forEach(x => { let g = groups.find(g => g.s === x.s); if (!g) groups.push(g = { s: x.s, items: [] }); g.items.push(x.item); });
  return `<div class="agenda-groups">${groups.map(g => `<div class="ag-group" style="--c:${g.s.color}">
    <div class="ag-head"><i class="dot"></i><b>${esc(g.s.name)}</b><span class="tag">${SCHED_TYPES[g.s.type]}</span><span class="muted small">${plural(g.items.length, 'actividad', 'actividades')}</span></div>
    ${g.items.slice().sort(byStart).map(it => `<div class="s-line"><span class="tm">${timeLabel(it)}</span><span>${esc(it.title)}<div class="tags">${linkTags(g.s.id, it.id, k)}</div></span></div>`).join('')}
  </div>`).join('')}</div>`;
}

/* Detalle del día elegido (debajo del calendario): mismas secciones, nombres y orden que la vista Hoy */
function detailHtml(k) {
  const info = Cal.dayInfo(k, ''), rel = D.rel(k);
  let h = `<h2>${esc(cap(D.long(k)))}${rel ? `<span class="pill">${rel}</span>` : ''}${ui.tab === 'calendar' ? `<button class="btn btn-ghost btn-xs" data-action="go-today-view" data-key="${esc(k)}">Ver agenda del día</button>` : ''}</h2>${holidayName(k) ? `<p class="hol-badge">🇨🇴 Festivo: ${esc(holidayName(k))}</p>` : ''}`;

  h += '<section><h3>Fechas</h3>' + (info.bdays.length
    ? `<ul class="mini-list">${info.bdays.map(personLi).join('')}</ul>`
    : '<p class="empty-note">Sin fechas importantes este día.</p>') + '</section>';

  h += `<section><h3>Tareas</h3>${info.tasks.length ? `<ul class="tasks">${info.tasks.slice().sort(taskOrder(k)).map(t => taskRow(t, k)).join('')}</ul>` : '<p class="empty-note">Sin tareas para este día.</p>'}
    <button class="btn btn-ghost" style="margin-top:8px" data-action="new-task" data-key="${esc(k)}">+ Nueva tarea</button></section>`;

  h += '<section><h3>Notas</h3>' + (info.notes.length
    ? `<div class="mini-list">${info.notes.map(n => noteChip(n, k)).join('')}</div>`
    : '<p class="empty-note">No hay notas este día.</p>') +
    `<button class="btn btn-ghost" style="margin-top:8px" data-action="open-note" data-key="${esc(k)}">+ Nueva nota</button></section>`;

  h += '<section><h3>Agenda</h3>' + agendaGroups(info.sched, k) + skippedHtml(k) + (info.sched.length || skippedHtml(k) ? '' : '<p class="empty-note">Sin actividades programadas.</p>') + '</section>';
  return h;
}
