import { visibleHabits, scheduled, habitProgress, addDays } from '../core.js';
import { deriveEvents } from './calendar.js';
import { estimateShopping } from './foods.js';
import { choresForDay } from './chores.js';

export const HOME_HABIT_LIMIT = 4;
export const HOME_UPCOMING_LIMIT = 4;
const AGENDA_TYPES = ['mascotas', 'citas'];

/** Cambia sólo la presentación; no modifica el orden ni los registros guardados. */
export function getHomeHabits(state, date) {
  return visibleHabits(state)
    .filter(habit => scheduled(habit, date))
    .map((habit, index) => ({ habit, index, done: habitProgress(habit, date).done }))
    .sort((left, right) => Number(left.done) - Number(right.done) || left.index - right.index)
    .slice(0, HOME_HABIT_LIMIT)
    .map(item => item.habit);
}

function activeHome(state) {
  return state.households.find(h => h.id === state.activeHousehold) || state.households[0];
}

/** Lo que toca hoy y mañana: citas, cuidados de mascotas y tratamientos activos. Sólo lectura. */
export function getHomeToday(state, date) {
  const tomorrow = addDays(date, 1);
  const items = deriveEvents(state, date, tomorrow)
    .filter(event => AGENDA_TYPES.includes(event.type) && !event.done)
    .map(event => ({ ...event, when: event.date === date ? 'Hoy' : 'Mañana' }));
  const care = (activeHome(state)?.pets || [])
    .filter(pet => pet.needsCare)
    .map(pet => ({ id: `care:${pet.id}`, type: 'mascotas', source: 'care', sourceId: pet.id, date, when: 'Hoy',
      title: `${pet.name} · Necesita cuidados`, note: 'Registra su medicamento', allDay: true }));
  return [...care, ...items];
}

/** Próximos cuidados y citas a partir de pasado mañana y hasta dos semanas. */
export function getHomeUpcoming(state, date) {
  return deriveEvents(state, addDays(date, 2), addDays(date, 14))
    .filter(event => AGENDA_TYPES.includes(event.type))
    .slice(0, HOME_UPCOMING_LIMIT);
}

/** Resumen del súper del hogar activo; reutiliza la misma estimación de Alimentos. */
export function getHomeShopping(state) {
  const home = activeHome(state);
  const estimate = estimateShopping(home || {});
  return { pending: estimate.pendingCount, subtotal: estimate.subtotal, unpriced: estimate.unpricedCount };
}

/** Tareas del hogar de hoy (con atrasadas) y de mañana, sin hechas de mañana. */
export function getHomeChores(state, date) {
  const home = activeHome(state);
  const tomorrow = addDays(date, 1);
  return [
    ...choresForDay(home, date, date).map(row => ({ ...row, when: 'Hoy' })),
    ...choresForDay(home, tomorrow, date).filter(row => !row.done).map(row => ({ ...row, when: 'Mañana' })),
  ];
}
