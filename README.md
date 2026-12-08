# Personal app

A personal web app for iPhone, starting with an Apple Notes style notes app
(notes and checklists). Plain HTML, CSS and JavaScript, no build step, so it runs
straight from GitHub Pages and works offline once opened.

## Install on iPhone
1. Open the GitHub Pages link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the home screen icon. It runs full screen, like a normal app.

## Using it
- Pencil button: new note. The first line is the title.
- Checklist button (bottom left in a note): turns the current line into a checklist item.
  Enter adds the next item, Enter on an empty item ends the list, Backspace at the start turns an item back into text.
- `…` menu in a note: pin, uncheck all, move checked to bottom, delete checked, share, delete.
- Gear on the main screen: export or restore a backup.

Notes are saved on the phone itself (local storage). Export a backup from Settings now and then.

## Structure
```
index.html              app shell
css/app.css             styles (light and dark mode)
js/app.js               router + tab bar
js/store.js             storage, one collection per module, backup/restore
js/ui.js                small DOM helpers, icons, action sheet
js/settings.js          backup screen
js/modules/index.js     list of modules (tabs)
js/modules/notes.js     the notes module
sw.js                   offline cache (bump VERSION after changes)
```

## Adding a module later
Create `js/modules/<name>.js` exporting `{ id, title, icon, render(view, params) }`,
use `collection('<name>')` from `store.js` for its data, add it to `js/modules/index.js`
and to the file list in `sw.js`. The tab bar appears once there are two modules.
Planned: recipes to aisle-sorted shopping list, workout tracking and coach, prioritized todo list.
