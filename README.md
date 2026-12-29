# Journal

A one-person journal for the iPhone Home Screen. Write 100 words about your day, then look back.

- Plain HTML, CSS and JavaScript. No build step and no dependencies.
- Entries stay in the phone's own storage. This repository only holds the app, never entries. Do not commit a backup file here.
- `lib.js` is the logic, `store.js` the storage, `app.js` the screens, `sw.js` the offline copy.
- Run it with `npm start` and test it with `npm test`.
- After changing any file, raise `VERSION` in `sw.js` so the phone picks it up.
