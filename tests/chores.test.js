import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, validateState, migrateBackup, importBackup } from '../src/core.js';
import { buildChore, choresForDay, toggleChore, choreCompletions, isOverdue, assigneeName, EVERYONE } from '../src/modules/chores.js';
import { deriveEvents } from '../src/modules/calendar.js';
import { getHomeChores } from '../src/modules/home.js';

const TODAY = '2026-12-22'; // martes
function setup() {
  const state = initialState();
  const home = state.households[0];
  home.people = [{ id: 'p1', name: 'Toño' }];
  home.chores = [
    buildChore({ title: 'Sacar la basura', frequency: 'weekdays', weekdays: ['2', '5'], startDate: '2026-12-01', assignee: 'p1' }, {}, 'c1'),
    buildChore({ title: 'Pagar la luz', frequency: 'once', startDate: '2026-12-20', assignee: EVERYONE }, {}, 'c2'),
    buildChore({ title: 'Regar plantas', frequency: 'interval', interval: '3', startDate: '2026-12-20' }, {}, 'c3'),
  ];
  return { state, home };
}

test('lo de hoy incluye repetidas del día y atrasadas de una sola vez, sin acumular', () => {
  const { home } = setup();
  const rows = choresForDay(home, TODAY, TODAY);
  assert.deepEqual(rows.map(r => [r.chore.id, r.overdue]), [['c2', true], ['c1', false]]);
  assert.deepEqual(choresForDay(home, '2026-12-23', TODAY).map(r => r.chore.id), ['c3']);
  // el viernes pasado la basura no se sacó: hoy sólo aparece una vez
  assert.equal(choresForDay(home, TODAY, TODAY).filter(r => r.chore.id === 'c1').length, 1);
});

test('marcar guarda quién y cuándo; una tarea de una vez atrasada se cumple en la fecha real', () => {
  const { home } = setup();
  assert.equal(toggleChore(home, 'c2', '2026-12-20', { today: TODAY }), true);
  assert.deepEqual(home.chores[1].done, { '2026-12-20': { on: TODAY } });
  assert.equal(isOverdue(home.chores[1], TODAY), false);
  toggleChore(home, 'c1', TODAY, { today: TODAY, by: 'p1' });
  const done = choreCompletions(home, TODAY, TODAY);
  assert.deepEqual(done.map(e => [e.sourceId, e.date, e.note]), [['c1', TODAY, 'Hecha por Toño'], ['c2', TODAY, 'Hecha']]);
  assert.equal(toggleChore(home, 'c1', TODAY, { today: TODAY }), false);
  assert.deepEqual(home.chores[0].done, {});
});

test('Calendario sólo muestra tareas hechas, con su color y en el día que se hicieron', () => {
  const { state, home } = setup();
  assert.equal(deriveEvents(state, '2026-12-01', '2026-12-31').filter(e => e.type === 'tareas').length, 0);
  toggleChore(home, 'c3', '2026-12-20', { today: '2026-12-20' });
  const events = deriveEvents(state, '2026-12-01', '2026-12-31').filter(e => e.type === 'tareas');
  assert.deepEqual(events.map(e => e.date), ['2026-12-20']);
});

test('Inicio muestra las de hoy y las pendientes de mañana', () => {
  const { state } = setup();
  assert.deepEqual(getHomeChores(state, TODAY).map(r => [r.chore.id, r.when]), [['c2', 'Hoy'], ['c1', 'Hoy'], ['c3', 'Mañana']]);
});

test('validación y compatibilidad: hogares antiguos sin tareas siguen siendo válidos', () => {
  const { state } = setup();
  assert.doesNotThrow(() => validateState(state));
  const old = structuredClone(state); delete old.households[0].chores; delete old.households[0].people;
  assert.doesNotThrow(() => validateState(old));
  assert.deepEqual(migrateBackup(old).data.households[0].chores, []);
  const bad = structuredClone(state); bad.households[0].chores[0].startDate = 'mañana';
  assert.throws(() => validateState(bad));
  assert.throws(() => buildChore({ title: '', frequency: 'once', startDate: TODAY }, {}, 'x'));
  assert.throws(() => buildChore({ title: 'x', frequency: 'weekdays', weekdays: [], startDate: TODAY }, {}, 'x'));
  assert.equal(assigneeName(state.households[0], EVERYONE), 'Todos');
});

test('importar una copia con tareas las agrega una sola vez', () => {
  const { state } = setup();
  const target = initialState(); target.households[0].id = state.households[0].id; target.activeHousehold = target.households[0].id;
  const first = importBackup(target, state, {});
  assert.equal(first.state.households[0].chores.length, 3);
  const second = importBackup(first.state, state, {});
  assert.equal(second.state.households[0].chores.length, 3);
});
