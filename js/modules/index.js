// The list of modules in the app.
// To add a feature, create js/modules/<name>.js exporting { id, title, icon, render(view, params) }
// and add it to the list below. It shows up under "Meer" automatically; only the
// modules in TABS get their own tab, so the tab bar never grows past five.
import today from './today.js';
import notes from './notes.js';
import recipes from './recipes.js';
import shopping from './shopping.js';
import workouts from './workouts.js';
import agenda from './agenda.js';
import todos from './todos.js';
import habits from './habits.js';
import more from './more.js';

// Tab bar, left to right. Everything else is under Meer.
export const TABS = ['vandaag', 'shopping', 'todos', 'sport', 'meer'];

export default [
  today,      // Vandaag: home screen (first = start screen)
  notes,
  recipes,
  shopping,
  workouts,   // sport: gym, cardio, sports, weight + coach
  agenda,     // agenda linked to sport
  todos,      // prioritized personal todo list
  habits,     // gewoontes: daily habits with a score out of 100
  more,       // Meer: list of everything not in TABS
];
