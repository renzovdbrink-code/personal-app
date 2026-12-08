import { h, icon } from './ui.js';
import { exportAll, importAll } from './store.js';

export default {
  id: 'settings',
  title: 'Instellingen',
  icon: 'gear',
  render(view) {
    const status = h('p', { class: 'muted small' });

    const exportBtn = h('button', { class: 'list-btn', onclick: async () => {
      const json = JSON.stringify(exportAll(), null, 2);
      const name = `app-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); status.textContent = 'Back-up gedeeld.'; }
        catch { /* cancelled */ }
      } else {
        const a = h('a', { href: URL.createObjectURL(file), download: name });
        a.click();
        status.textContent = 'Back-up gedownload.';
      }
    } }, 'Exporteer back-up');

    const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        importAll(JSON.parse(await f.text()));
        status.textContent = 'Back-up teruggezet.';
      } catch (err) { status.textContent = err.message || 'Kon dit bestand niet lezen.'; }
    } });

    view.append(
      h('header', { class: 'nav' },
        h('a', { class: 'nav-btn', href: '#/', onclick: e => { if (history.length > 1) { e.preventDefault(); history.back(); } } }, icon('back'), 'Terug')),
      h('div', { class: 'page' },
        h('h1', { class: 'large-title' }, 'Instellingen'),
        h('h2', { class: 'section-title' }, 'Back-up'),
        h('div', { class: 'group' },
          exportBtn,
          h('button', { class: 'list-btn', onclick: () => fileInput.click() }, 'Zet back-up terug'),
          fileInput),
        status,
        h('p', { class: 'muted small' },
          'Je notities, recepten en boodschappen staan alleen op deze telefoon. Maak af en toe een back-up (bijvoorbeeld naar iCloud Drive) zodat je niets kwijtraakt. ' +
          'Terugzetten vervangt de huidige gegevens door de back-up.'))
    );
  },
};
