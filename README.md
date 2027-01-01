# Field Events Live

Live field-event scoring and results for track meets. One Node server serves the pages, saves every meet and updates every open phone.

- `/` home, `/results.html` all meets, `/live.html` one meet for spectators, `/display.html` big screen
- `/scoring.html` for officials, opened with a meet's 6-letter code
- `/director.html` and `/create-meet.html` for meet directors, who sign in with an account

## Run it on a computer (Node 22 or newer)

    npm install && npm run build
    npm run demo      # http://localhost:8080 with two sample meets, code TROJAN
    npm start         # the same with no sample meets
    npm test

## Put it on Fly

    fly deploy --ha=false

Run exactly one Machine: two would each hold different results. The server refuses to start on Fly without the `meet_data` volume, so results are never written to a disk that Fly erases.

## Saved data (on the volume, `/app/data`)

- `meets/`: one file per meet. Deleting a meet erases its file; Fly's daily volume snapshots keep it for 14 days
- `users.json`: director accounts, with scrambled (scrypt) passwords. `secret`: the sign-in key
- These files hold emails and meet codes, so never post a backup publicly.

Useful commands:

    fly ssh console -C "tar czf /tmp/backup.tgz -C /app data" && fly ssh sftp get /tmp/backup.tgz
    fly ssh console -C "node /app/server/reset-password.js someone@example.com"
    fly ssh console -C "node /app/server/make-admin.js someone@example.com"   # add: remove, to undo
    fly ssh console -C "node /app/server/give-meet.js m-123 someone@example.com" && fly apps restart field-manager-nocyna

## Good to know

- `public/privacy.html` must match how the app works. Update it if storage, backups (`snapshot_retention` in `fly.toml`) or outside services change.
- Pages load only from this site (see the Content-Security-Policy in `server/index.js`). Fonts are in `public/fonts/`.
- "Show initials only" and "Hide name" erase names from storage. Only the meet's director can use them.
- Anyone who can open the site can create a director account. Directors can change only their own meets.
- Site admins get `/admin.html`, where they can ban directors and delete any meet. Only `server/make-admin.js` makes one.
- Passwords are reset only with the command above. The app sends no email.
- A phone that loses its connection keeps scoring. Changes are saved on that phone and sent when it reconnects.

## Code

- `shared/`: ranking, units, finals and every allowed change to a meet, used by both the server and the pages
- `server/`: accounts, codes, saving, live updates. `client/`: the pages (React). `public/`: HTML and styles
- `public/places/` holds city names by state for suggestions, from kelvins/US-Cities-Database (MIT) plus some California cities it lacks. Section and league suggestions are in `client/places.js`.
