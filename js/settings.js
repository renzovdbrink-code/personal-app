import { h, icon } from './ui.js';
import { exportAll, importAll } from './store.js';

export default {
  id: 'settings',
  title: 'Settings',
  icon: 'gear',
  render(view) {
    const status = h('p', { class: 'muted small' });

    const exportBtn = h('button', { class: 'list-btn', onclick: async () => {
      const json = JSON.stringify(exportAll(), null, 2);
      const name = `notes-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); status.textContent = 'Backup shared.'; }
        catch { /* cancelled */ }
      } else {
        const a = h('a', { href: URL.createObjectURL(file), download: name });
        a.click();
        status.textContent = 'Backup downloaded.';
      }
    } }, 'Export backup');

    const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        importAll(JSON.parse(await f.text()));
        status.textContent = 'Backup restored.';
      } catch (err) { status.textContent = err.message || 'Could not read that file.'; }
    } });

    view.append(
      h('header', { class: 'nav' },
        h('a', { class: 'nav-btn', href: '#/notes' }, icon('back'), 'Notes')),
      h('div', { class: 'page' },
        h('h1', { class: 'large-title' }, 'Settings'),
        h('h2', { class: 'section-title' }, 'Backup'),
        h('div', { class: 'group' },
          exportBtn,
          h('button', { class: 'list-btn', onclick: () => fileInput.click() }, 'Restore from backup'),
          fileInput),
        status,
        h('p', { class: 'muted small' },
          'Your notes are stored only on this device. Export a backup now and then (for example to iCloud Drive) so you never lose them. ' +
          'Restoring replaces the current data with the backup.'))
    );
  },
};
