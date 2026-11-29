/* ===== js/main.js — Inicio de la aplicación =====
   Script clásico: comparte el ámbito global con los demás archivos de /js (ver el orden en index.html). */
'use strict';

$('#schedColors').innerHTML = SCHED_COLORS.map((c, i) => `<label class="sw" style="--c:${c}"><input type="radio" name="color" value="${c}" ${i === 0 ? 'checked' : ''}><span></span></label>`).join('');
$('form[data-form=schedule] select[name=hstart]').innerHTML = hourOptions(6);
$('form[data-form=schedule] select[name=hend]').innerHTML = hourOptions(21);
syncSchedForm();
syncTaskForm($('form[data-form=task]'));
ensureGiftTasks();
applyTheme();
applyFont();
render();

// Pasada la medianoche con la app abierta, "Hoy" avanza solo (si estabas viendo hoy, pasas al nuevo día)
setInterval(() => {
  const k = D.todayKey(); if (k === ui.today) return;
  const wasToday = ui.active === ui.today;
  ui.today = k; if (wasToday) setActiveSilent(k);
  ensureGiftTasks(); render();
}, 60000);
if (!Store.available) toast('El almacenamiento del navegador no está disponible: los datos no se conservarán al cerrar.', 'error');
