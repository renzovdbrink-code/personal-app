import modules, { TABS } from './modules/index.js';
import { h, icon } from './ui.js';
import settings from './settings.js';

// Routes look like #/notes or #/notes/<id> or #/settings
const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
const all = [...modules, settings];
let cleanup = null;

function route() {
  const [id, ...params] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const mod = all.find(m => m.id === id) || modules[0];
  if (cleanup) { cleanup(); cleanup = null; }
  view.replaceChildren();
  view.scrollTop = 0;
  cleanup = mod.render(view, params.map(decodeURIComponent)) || null;
  renderTabs(mod.id, params.length > 0);
}

function renderTabs(activeId, inDetail) {
  tabbar.hidden = modules.length < 2 || inDetail;
  if (tabbar.hidden) return;
  // Modules that are not a tab (and Instellingen) live under Meer.
  const active = TABS.includes(activeId) ? activeId : 'meer';
  const tabs = TABS.map(id => all.find(m => m.id === id)).filter(Boolean);
  tabbar.replaceChildren(...tabs.map(m =>
    h('a', { href: `#/${m.id}`, class: 'tab' + (m.id === active ? ' active' : '') },
      icon(m.icon), h('span', {}, m.title))));
}

// Save any pending edits if the app is closed or backgrounded.
window.addEventListener('pagehide', () => cleanup && cleanup());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') window.dispatchEvent(new Event('app:flush'));
});

window.addEventListener('hashchange', route);
window.addEventListener('app:route', route);
route();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
