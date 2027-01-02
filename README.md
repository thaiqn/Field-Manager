# Field Events Live

Live field-event scoring and results for track meets. One Node server serves the pages, saves every meet and updates every open phone.

- `/` home, `/results.html` all meets, `/live.html` one meet for spectators, `/display.html` big screen
- `/scoring.html` for officials, opened with a meet's 6-letter code
- `/print.html` results on a plain page to print or save as a PDF. Opened from Live results and Setup
- `/qr.html` a page to print with a QR code, for live results or for officials. Opened from Setup
- `/director.html` and `/create-meet.html` for meet directors, who sign in with an account

## Run it on a computer (Node 22 or newer)

    npm install && npm run build
    npm run demo      # http://localhost:8080 with two sample meets, code TROJAN
    npm start         # the same with no sample meets
    npm test

## Put it on Fly

    fly deploy --ha=false

Run exactly one Machine: two would each hold different results. The server refuses to start on Fly without the `meet_data` volume, so results are never written to a disk that Fly erases.

## The demo site

`demo.milpitasxctf.com` is a second Fly app, `field-manager-nocyna-demo`, built from this same folder with `fly.demo.toml`. It has no volume and never touches the real meets.

    fly apps create field-manager-nocyna-demo                          # once
    fly deploy -c fly.demo.toml --ha=false                             # again after each update
    fly certs add demo.milpitasxctf.com -a field-manager-nocyna-demo   # once

`server/demo-site.js` gives each visitor a private copy of the sample meets, kept by a cookie and erased after 2 hours without use or whenever the app goes to sleep. The QR codes there let a second phone join the same copy. To run it on a computer: `DEMO_SITE=1 npm start`.

## Saved data (on the volume, `/app/data`)

- `meets/`: one file per meet. Deleting a meet erases its file; Fly's daily volume snapshots keep it for 14 days
- `users.json`: director accounts, with scrambled (scrypt) passwords. `secret`: the sign-in key
- `pictures/`: one small JPEG for each director who added a picture. Erased when they remove it or delete their account
- These files hold emails and meet codes, so never post a backup publicly.

- `admin-log.json`: the last 500 things site admins did, with account ids and meet names but no athletes' names

Useful commands:

    fly ssh console -C "tar czf /tmp/backup.tgz -C /app data" && fly ssh sftp get /tmp/backup.tgz
    fly ssh console -C "node /app/server/reset-password.js someone@example.com"
    fly ssh console -C "node /app/server/make-admin.js someone@example.com"   # add: remove, to undo
    fly ssh console -C "node /app/server/give-meet.js m-123 someone@example.com" && fly apps restart field-manager-nocyna

To put back meets from a file made with Download backup (only adds missing meets), run `fly ssh sftp shell`, then `put backup.json /app/data/backup.json`, then:

    fly ssh console -C "node /app/server/restore-backup.js /app/data/backup.json"
    fly ssh console -C "rm /app/data/backup.json"
    fly apps restart field-manager-nocyna

## Good to know

- `public/privacy.html` must match how the app works. Update it if storage, backups (`snapshot_retention` in `fly.toml`) or outside services change.
- Pages load only from this site (see the Content-Security-Policy in `server/index.js`). Fonts are in `public/fonts/`.
- "Show initials only" and "Hide name" erase names from storage. Only the meet's director or a site admin can use them.
- Anyone who can open the site can create a director account. With email set up, they confirm their address first. `server/spam-check.js` looks for spam. On the live site it bans the account, except ones with a school or district email, which only show under Review on `/admin.html`. The demo never bans. A director can create 12 meets a day (midnight to midnight Pacific). Reaching that 4 days in a row counts as spam. Banned directors can appeal once, and admins can unban. Sign-up has a captcha that runs on this site alone (`server/captcha.js`). Directors can change only their own meets.
- Site admins get `/admin.html`, where they can review and ban directors, reset passwords, hide names, hand over or delete meets, download a backup and read the log. Only `server/make-admin.js` makes one.
- Passwords are reset on `/admin.html` or with the command above. With email set up, directors can also use "Forgot password?".
- Email goes through Resend (`server/mail.js`) and only confirms new directors' addresses and resets passwords. It is off until the key is set: `fly secrets set RESEND_API_KEY=...` (sending access only, limited to the sending domain). Keep open and click tracking off in Resend, as the privacy page promises no tracking. The sender and link addresses are in `fly.toml`.
- Wind is asked for only in events named long jump or triple jump, and is always optional. Over 2.0 m/s the mark still counts for places but earns no record badge.
- Team points cover field events only. They are off until someone picks a scoring in Setup. Athletes who tie share the points for the places they cover. There is no limit on how many athletes a school can score.
- Copying a meet never copies marks or hidden athletes. Only the meet's own director can copy it.
- Directors can keep a team roster (up to 500 athletes) on the director page: name, gender, varsity or JV, events and an optional bib. It is saved in `rosters/`, one file per director, and only that director can read it. Setup adds roster athletes to the events they do. Deleting the account deletes the roster. Admin backups don’t include it.
- Following an athlete saves their ids in that browser only. Nothing is sent to the server.
- A phone that loses its connection keeps scoring. Changes are saved on that phone and sent when it reconnects.

## Code

- `shared/`: ranking, units, finals and every allowed change to a meet, used by both the server and the pages
- `server/`: accounts, codes, saving, live updates. `client/`: the pages (React). `public/`: HTML and styles
- `shared/events.js` reads event names, such as "JV Girls LJ". `shared/results.js` works out final places and team points
- `shared/roster.js` reads pasted or uploaded rosters. `shared/team.js` does the same for a director’s own roster, and matches it to a meet’s events
- `public/places/` holds city names by state for suggestions, from kelvins/US-Cities-Database (MIT) plus some California cities it lacks. Section and league suggestions are in `client/places.js`.
