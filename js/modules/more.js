// Meer: everything that is not in the tab bar, so new modules never add tabs.
import { h, icon, icons } from '../ui.js';
import modules, { TABS } from './index.js';

icons.vdChev = icons.vdChev || '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

export default {
  id: 'meer',
  title: 'Meer',
  icon: 'more',
  render(view) {
    const rest = modules.filter(m => !TABS.includes(m.id));
    const row = (href, ic, title) => h('a', { class: 'row vd-more-row', href }, icon(ic), h('span', {}, title), icon('vdChev'));
    view.append(
      h('header', { class: 'nav' }),
      h('div', { class: 'page vd' },
        h('h1', { class: 'large-title' }, 'Meer'),
        h('div', { class: 'group' }, rest.map(m => row(`#/${m.id}`, m.icon, m.title))),
        h('div', { class: 'group vd-more-settings' }, row('#/settings', 'gear', 'Instellingen'))));
  },
};
