// The list of modules (tabs) in the app.
// To add a feature later (recipes, workouts, todos), create js/modules/<name>.js
// exporting { id, title, icon, render(view, params) } and add it here.
// The tab bar appears automatically once there is more than one module.
import notes from './notes.js';
import recipes from './recipes.js';
import shopping from './shopping.js';
import workouts from './workouts.js';
import agenda from './agenda.js';
import todos from './todos.js';
import habits from './habits.js';

export default [
  notes,
  recipes,
  shopping,
  workouts,   // sport: gym, cardio, sports, weight + coach
  agenda,     // agenda linked to sport
  todos,      // prioritized personal todo list
  habits,     // gewoontes: daily habits with a score out of 100
];
