import assert from 'node:assert/strict';
import test from 'node:test';
import { initialState } from '../src/core.js';
import { getHomeHabits, HOME_HABIT_LIMIT } from '../src/modules/home.js';

const DATE = '2026-11-12';
const habit = (id, extra = {}) => ({ id, name: id, startDate: DATE, frequency: 'daily', type: 'check', logs: {}, ...extra });
const ids = habits => habits.map(h => h.id);

function sample() {
  const state = initialState();
  state.personal.habits = Array.from({ length: 7 }, (_, i) => habit(`h${i + 1}`));
  return state;
}

test('Inicio limita a cuatro hábitos', () => {
  const state = sample();
  assert.equal(HOME_HABIT_LIMIT, 4);
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['h1', 'h2', 'h3', 'h4']);
});

test('marcar un hábito sube el siguiente pendiente sin borrar ni reordenar los registros', () => {
  const state = sample();
  state.personal.habits[0].logs[DATE] = true;
  const snapshot = structuredClone(state);
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['h2', 'h3', 'h4', 'h5']);
  assert.deepEqual(state, snapshot);
  assert.equal(state.personal.habits[0].logs[DATE], true);
});

test('los realizados quedan debajo de los pendientes cuando caben en Inicio', () => {
  const state = sample();
  state.personal.habits = state.personal.habits.slice(0, 4);
  state.personal.habits[0].logs[DATE] = true;
  state.personal.habits[2].logs[DATE] = true;
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['h2', 'h4', 'h1', 'h3']);
  state.personal.habits[0].logs[DATE] = false;
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['h1', 'h2', 'h4', 'h3']);
});

test('una cantidad parcial sigue pendiente y sólo una meta cumplida baja al final', () => {
  const state = initialState();
  state.personal.habits = [habit('agua', { type: 'quantity', target: 2, goalPeriod: 'day', unit: 'litros', logs: { [DATE]: 0.75 } }), habit('leer')];
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['agua', 'leer']);
  assert.equal(state.personal.habits[0].logs[DATE], 0.75);
  state.personal.habits[0].logs[DATE] = 2;
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['leer', 'agua']);
});

test('Inicio combina hábitos personales y del hogar activo pero no los de otro hogar ni fechas futuras', () => {
  const state = initialState();
  state.personal.habits = [habit('personal'), habit('futuro', { startDate: '2026-12-01' })];
  state.households[0].habits = [habit('familia')];
  state.households.push({ ...structuredClone(state.households[0]), id: 'otro-hogar', name: 'Otra casa', habits: [habit('otro')] });
  assert.deepEqual(ids(getHomeHabits(state, DATE)), ['personal', 'familia']);
});

import { getHomeToday, getHomeUpcoming, getHomeShopping, HOME_UPCOMING_LIMIT } from '../src/modules/home.js';

function homeWith(state) { return state.households.find(h => h.id === state.activeHousehold) || state.households[0]; }

test('Hoy muestra citas y cuidados de mascotas de hoy y mañana, sin hábitos ni pendientes ya hechos', () => {
  const state = sample();
  state.personal.appointments = [
    { id: 'a1', title: 'Dentista', date: DATE, time: '10:00', allDay: false },
    { id: 'a2', title: 'Junta', date: '2026-11-13', allDay: true },
    { id: 'a3', title: 'Lejos', date: '2026-11-20', allDay: true },
  ];
  const home = homeWith(state);
  home.pets = [{ id: 'p1', name: 'Luna', needsCare: true, activities: [
    { id: 'v1', type: 'bath', title: 'Baño', date: '2026-11-13' },
    { id: 'v2', type: 'bath', title: 'Baño', date: DATE, done: true },
  ] }];
  const items = getHomeToday(state, DATE);
  assert.deepEqual(items.map(i => i.id), ['care:p1', 'a1', 'a2', 'pet:p1:v1']);
  assert.deepEqual(items.map(i => i.when), ['Hoy', 'Hoy', 'Mañana', 'Mañana']);
  assert.ok(items.every(i => i.type !== 'habitos'));
});

test('Lo que viene empieza pasado mañana, llega a 14 días y no repite lo de Hoy', () => {
  const state = sample();
  state.personal.appointments = ['2026-11-13', '2026-11-14', '2026-11-26', '2026-11-27']
    .map((date, i) => ({ id: `a${i}`, title: `Cita ${i}`, date, allDay: true }));
  assert.deepEqual(getHomeUpcoming(state, DATE).map(e => e.id), ['a1', 'a2']);
  state.personal.appointments = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, title: 'x', date: '2026-11-15', allDay: true }));
  assert.equal(getHomeUpcoming(state, DATE).length, HOME_UPCOMING_LIMIT);
});

test('el resumen del súper usa la misma estimación de Alimentos', () => {
  const state = sample();
  const home = homeWith(state);
  assert.deepEqual(getHomeShopping(state), { pending: 0, subtotal: null, unpriced: 0 });
  home.shopping = [{ id: 's1', name: 'Leche', quantity: 3, unit: 'pieza' }, { id: 's2', name: 'Pan', quantity: 1, unit: 'pieza' }];
  home.purchases = [{ id: 'c1', date: '2026-11-01', lines: [{ id: 'l1', name: 'Leche', quantity: 2, unit: 'pieza', amount: 50 }] }];
  assert.deepEqual(getHomeShopping(state), { pending: 2, subtotal: 75, unpriced: 1 });
});
