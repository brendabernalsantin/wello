import { scheduled, validDate, addDays } from '../core.js';

/**
 * Tareas del hogar. Viven en el hogar activo (home.chores) junto con la lista
 * de personas (home.people), así que se sincronizan con el mismo registro del
 * hogar en la nube. Marcar una tarea guarda quién y cuándo, sin borrar nada.
 */
export const CHORE_FREQUENCIES = [
  { value: 'once', label: 'Una sola vez' },
  { value: 'daily', label: 'Todos los días' },
  { value: 'weekdays', label: 'Ciertos días de la semana' },
  { value: 'interval', label: 'Cada cierto número de días' },
  { value: 'monthly', label: 'Una vez al mes' },
];
export const EVERYONE = 'todos';
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function choresOf(home) { return Array.isArray(home?.chores) ? home.chores : []; }
export function peopleOf(home) { return Array.isArray(home?.people) ? home.people : []; }

/** ¿Le toca a esta tarea el día indicado? */
export function choreDue(chore, date) {
  if (!validDate(date)) return false;
  if (chore.frequency === 'once') return date === chore.startDate;
  return scheduled(chore, date);
}
/** Clave del registro de cumplimiento: la fecha que le tocaba. */
function doneKey(chore, date) { return chore.frequency === 'once' ? chore.startDate : date; }
export function choreDone(chore, date) { return Boolean(chore.done?.[doneKey(chore, date)]); }
export function isOverdue(chore, today) {
  return chore.frequency === 'once' && chore.startDate < today && !choreDone(chore, chore.startDate);
}

export function assigneeName(home, id) {
  if (!id) return '';
  if (id === EVERYONE) return 'Todos';
  return peopleOf(home).find(person => person.id === id)?.name || '';
}

/**
 * Lo que toca un día. Hoy además incluye las tareas de una sola vez atrasadas.
 * Las repetidas que no se hicieron no se acumulan: sólo cuenta su día.
 */
export function choresForDay(home, date, today = date) {
  const rows = [];
  for (const chore of choresOf(home)) {
    if (choreDue(chore, date)) rows.push({ chore, date, key: doneKey(chore, date), done: choreDone(chore, date), overdue: false });
    else if (date === today && isOverdue(chore, today)) rows.push({ chore, date: chore.startDate, key: chore.startDate, done: false, overdue: true });
  }
  return rows.sort((a, b) => Number(a.done) - Number(b.done) || Number(b.overdue) - Number(a.overdue) || a.chore.title.localeCompare(b.chore.title, 'es'));
}

/** Tareas hechas, en la fecha real en que se marcaron, para Calendario. */
export function choreCompletions(home, start, end) {
  const out = [];
  for (const chore of choresOf(home)) {
    for (const [key, entry] of Object.entries(chore.done || {})) {
      const on = validDate(entry?.on) ? entry.on : key;
      if (on < start || on > end) continue;
      const by = assigneeName(home, entry?.by);
      out.push({
        id: `chore:${chore.id}:${key}`, type: 'tareas', source: 'chore', sourceId: chore.id,
        date: on, allDay: true, done: true, title: chore.title,
        note: by ? `Hecha por ${by}` : 'Hecha',
      });
    }
  }
  return out;
}

/** Marca o desmarca. Devuelve true si quedó hecha. */
export function toggleChore(home, choreId, date, { by = '', today = date } = {}) {
  const chore = choresOf(home).find(item => item.id === choreId);
  if (!chore) throw Error('No encontramos esa tarea.');
  const key = doneKey(chore, date);
  chore.done = { ...(chore.done || {}) };
  if (chore.done[key]) { delete chore.done[key]; return false; }
  chore.done[key] = { on: chore.frequency === 'once' ? today : date, ...(by ? { by } : {}) };
  return true;
}

export function frequencyText(chore) {
  switch (chore.frequency) {
    case 'once': return 'Una sola vez';
    case 'weekdays': return (chore.weekdays || []).slice().sort((a, b) => a - b).map(day => DAY_NAMES[day]?.slice(0, 3)).join(', ') || 'Días elegidos';
    case 'interval': return `Cada ${Math.max(1, Number(chore.interval) || 1)} días`;
    case 'monthly': return `Día ${Math.min(31, Math.max(1, Number(chore.monthDay) || 1))} de cada mes`;
    default: return 'Todos los días';
  }
}

/** Valida y arma una tarea a partir del formulario. */
export function buildChore(input, previous = {}, id) {
  const title = String(input.title || '').trim();
  if (!title || title.length > 120) throw Error('Escribe el nombre de la tarea (máximo 120 caracteres).');
  const frequency = CHORE_FREQUENCIES.some(f => f.value === input.frequency) ? input.frequency : 'once';
  const startDate = String(input.startDate || '');
  if (!validDate(startDate)) throw Error('Elige una fecha válida.');
  const chore = { ...previous, id: previous.id || id, title, frequency, startDate, assignee: String(input.assignee || ''), done: previous.done || {} };
  delete chore.weekdays; delete chore.interval; delete chore.monthDay;
  if (frequency === 'weekdays') {
    const days = [...new Set((input.weekdays || []).map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))];
    if (!days.length) throw Error('Elige al menos un día de la semana.');
    chore.weekdays = days;
  }
  if (frequency === 'interval') {
    const interval = Number(input.interval);
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) throw Error('El intervalo debe ser de 1 a 365 días.');
    chore.interval = interval;
  }
  if (frequency === 'monthly') chore.monthDay = Number(startDate.slice(8, 10));
  return chore;
}

// ---------- Interfaz ----------

function home(ctx) { return ctx.home(); }
function ensureCollections(target) { if (!Array.isArray(target.chores)) target.chores = []; if (!Array.isArray(target.people)) target.people = []; }
function persist(ctx, rollback) {
  try { if (ctx.save() !== false) { ctx.render(); return true; } } catch (error) { ctx.toast(error.message || 'No se pudo guardar.'); }
  rollback(); ctx.render(); return false;
}
function snapshot(target) { return structuredClone({ chores: target.chores, people: target.people }); }
function restore(target, copy) { target.chores = copy.chores; target.people = copy.people; }

export function choreRow(ctx, row, { showDate = false, prefix = '' } = {}) {
  const who = assigneeName(home(ctx), row.chore.assignee);
  const meta = [prefix, row.overdue ? 'Atrasada' : '', showDate ? ctx.prettyDate(row.date) : '', who].filter(Boolean).join(' · ');
  return `<div class="compact-habit chore-row ${row.overdue ? 'overdue' : ''}"><span><strong>${ctx.esc(row.chore.title)}</strong>${meta ? `<span class="small muted">${ctx.esc(meta)}</span>` : ''}</span><button type="button" class="daily-check ${row.done ? 'done' : ''}" data-action="chore-toggle" data-id="${ctx.esc(row.chore.id)}" data-date="${row.date}" aria-label="Marcar o desmarcar ${ctx.esc(row.chore.title)}" aria-pressed="${row.done}">${ctx.icon('check', 17)}</button></div>`;
}

export function renderChores(ctx) {
  const target = home(ctx); const today = ctx.today();
  const todayRows = choresForDay(target, today, today);
  const tomorrowRows = choresForDay(target, addDays(today, 1), today);
  const all = choresOf(target).slice().sort((a, b) => a.title.localeCompare(b.title, 'es'));
  const people = peopleOf(target);
  const list = all.length ? all.map(chore => `<button type="button" class="list-row" data-action="chore-edit" data-id="${ctx.esc(chore.id)}"><span><strong>${ctx.esc(chore.title)}</strong><span class="small muted">${ctx.esc([frequencyText(chore), chore.frequency === 'once' ? ctx.prettyDate(chore.startDate) : '', assigneeName(target, chore.assignee)].filter(Boolean).join(' · '))}</span></span>${ctx.icon('pencil', 17)}</button>`).join('')
    : ctx.empty('Todavía no hay tareas.', 'Crea la primera: sacar la basura, regar las plantas o pagar la luz.', ctx.btn('Crear tarea', 'chore-new'));
  return `<div class="page-heading"><div><span class="eyebrow">ENTRE TODOS ES MÁS FÁCIL</span><h1>Tareas del hogar</h1><p>Lo que hay que hacer en casa y quién lo hace.</p></div>${ctx.btn('Crear tarea', 'chore-new')}</div>
  <div class="home-bottom chores-top">
    <section class="panel"><div class="section-head"><h2>Hoy</h2></div>${todayRows.length ? todayRows.map(row => choreRow(ctx, row)).join('') : '<p class="small muted">No hay tareas para hoy.</p>'}</section>
    <section class="panel"><div class="section-head"><h2>Mañana</h2></div>${tomorrowRows.length ? tomorrowRows.map(row => choreRow(ctx, row)).join('') : '<p class="small muted">No hay tareas para mañana.</p>'}</section>
  </div>
  <section class="panel"><div class="section-head"><h2>Todas las tareas</h2></div>${list}</section>
  <section class="panel"><div class="section-head"><h2>Personas del hogar</h2>${ctx.btn(ctx.icon('plus', 17) + ' Agregar', 'chore-person-new', '', 'secondary')}</div><p class="small muted">Sólo son nombres para repartir tareas; no necesitan cuenta.</p>${people.length ? people.map(person => `<div class="list-row"><strong>${ctx.esc(person.name)}</strong><div class="row">${ctx.btn(ctx.icon('pencil', 16), 'chore-person-edit', `data-id="${ctx.esc(person.id)}" aria-label="Editar ${ctx.esc(person.name)}"`, 'icon-button')}${ctx.btn(ctx.icon('trash-2', 16), 'chore-person-delete', `data-id="${ctx.esc(person.id)}" aria-label="Quitar ${ctx.esc(person.name)}"`, 'icon-button')}</div></div>`).join('') : ''}</section>`;
}

function group(name, active, html) { return `<div data-chore-frequency="${name}" ${active ? '' : 'hidden'}>${html}</div>`; }
function syncForm(form) {
  const frequency = form?.querySelector('[name="frequency"]')?.value || 'once';
  form?.querySelectorAll('[data-chore-frequency]').forEach(node => {
    const active = node.dataset.choreFrequency === frequency; node.hidden = !active;
    node.querySelectorAll('input,select').forEach(input => { input.disabled = !active; });
  });
  const label = form?.querySelector('[data-chore-date-label]');
  if (label) label.textContent = frequency === 'once' ? 'Fecha' : 'Empieza el';
}

function openChore(ctx, id) {
  const target = home(ctx); const chore = choresOf(target).find(item => item.id === id) || {};
  const frequency = chore.frequency || 'once';
  const assignees = [{ value: '', label: 'Sin responsable' }, { value: EVERYONE, label: 'Todos' }, ...peopleOf(target).map(person => ({ value: person.id, label: person.name }))];
  const weekdays = `<fieldset><legend>Días</legend><div class="week-pick">${[1, 2, 3, 4, 5, 6, 0].map(day => `<label><input type="checkbox" name="weekdays" value="${day}" ${(chore.weekdays || []).includes(day) ? 'checked' : ''} ${frequency === 'weekdays' ? '' : 'disabled'} aria-label="${DAY_NAMES[day]}"><span>${DAY_NAMES[day].slice(0, 2)}</span></label>`).join('')}</div></fieldset>`;
  const html = `${ctx.field('Tarea', 'title', chore.title || '', 'text', 'required maxlength="120" placeholder="Sacar la basura, regar las plantas…"')}
    ${ctx.select('Responsable', 'assignee', assignees, chore.assignee || '')}
    ${ctx.select('¿Cada cuánto?', 'frequency', CHORE_FREQUENCIES, frequency).replace('<select ', '<select data-change="chore-frequency" ')}
    <label class="field"><span data-chore-date-label>${frequency === 'once' ? 'Fecha' : 'Empieza el'}</span><input type="date" name="startDate" value="${ctx.esc(chore.startDate || ctx.today())}" required></label>
    ${group('weekdays', frequency === 'weekdays', weekdays)}
    ${group('interval', frequency === 'interval', ctx.field('Cada cuántos días', 'interval', chore.interval || 2, 'number', `min="1" max="365" ${frequency === 'interval' ? '' : 'disabled'}`))}
    ${group('monthly', frequency === 'monthly', '<p class="small muted">Se repite cada mes en el mismo día de la fecha de inicio.</p>')}
    ${chore.id ? ctx.btn('Eliminar tarea', 'chore-delete', `data-id="${ctx.esc(chore.id)}"`, 'danger') : ''}`;
  ctx.modal(chore.id ? 'Editar tarea' : 'Una nueva tarea', html, (values, form) => {
    const input = { ...values, weekdays: [...(form?.querySelectorAll('[name="weekdays"]:checked') || [])].map(node => node.value) };
    let next;
    try { next = buildChore(input, chore, ctx.id()); } catch (error) { ctx.toast(error.message); return false; }
    ensureCollections(target); const copy = snapshot(target);
    const index = target.chores.findIndex(item => item.id === next.id);
    if (index >= 0) target.chores[index] = next; else target.chores.push(next);
    if (!persist(ctx, () => restore(target, copy))) return false;
    ctx.toast(chore.id ? 'Tarea actualizada.' : 'Tarea creada.');
  });
}

function openPerson(ctx, id) {
  const target = home(ctx); const person = peopleOf(target).find(item => item.id === id) || {};
  ctx.modal(person.id ? 'Editar nombre' : 'Agregar persona', ctx.field('Nombre', 'name', person.name || '', 'text', 'required maxlength="60"'), values => {
    const name = String(values.name || '').trim(); if (!name) return false;
    ensureCollections(target); const copy = snapshot(target);
    if (person.id) target.people = target.people.map(item => item.id === person.id ? { ...item, name } : item);
    else target.people.push({ id: ctx.id(), name });
    if (!persist(ctx, () => restore(target, copy))) return false;
  });
}

function personAssignee(target, id) {
  const assignee = choresOf(target).find(chore => chore.id === id)?.assignee || '';
  return peopleOf(target).some(person => person.id === assignee) ? assignee : '';
}
export function registerChores(ctx) {
  ctx.action('chore-new', () => openChore(ctx));
  ctx.action('chore-edit', data => openChore(ctx, data.id));
  ctx.action('chore-delete', data => ctx.confirm('¿Eliminar esta tarea y su historial?', () => {
    const target = home(ctx); ensureCollections(target); const copy = snapshot(target);
    target.chores = target.chores.filter(item => item.id !== data.id);
    persist(ctx, () => restore(target, copy));
  }));
  ctx.action('chore-toggle', data => {
    const target = home(ctx); ensureCollections(target); const copy = snapshot(target);
    try { toggleChore(target, data.id, data.date, { today: ctx.today(), by: personAssignee(target, data.id) }); }
    catch (error) { ctx.toast(error.message); return; }
    persist(ctx, () => restore(target, copy));
  });
  ctx.action('chore-person-new', () => openPerson(ctx));
  ctx.action('chore-person-edit', data => openPerson(ctx, data.id));
  ctx.action('chore-person-delete', data => ctx.confirm('¿Quitar este nombre? Sus tareas quedarán sin responsable.', () => {
    const target = home(ctx); ensureCollections(target); const copy = snapshot(target);
    target.people = target.people.filter(item => item.id !== data.id);
    target.chores = target.chores.map(chore => chore.assignee === data.id ? { ...chore, assignee: '' } : chore);
    persist(ctx, () => restore(target, copy));
  }));
  ctx.change('chore-frequency', (data, event, element) => syncForm(element.form));
}
