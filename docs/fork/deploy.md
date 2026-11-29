# Running the fork without Docker (Debian LXC / VM)

This is how the fork is run: a native install replicating the upstream Dockerfile. Docker works
too; use the upstream instructions and build from this fork.

1. **Node 24** from nodejs.org in `/usr/local` (verify with `SHASUMS256`), plus `git`,
   `poppler-utils`, `antiword`, `catdoc`, `unrtf`.
2. **Source:** `git clone <this repo> /opt/chordy/src && git checkout chordy-plus`.
3. **Build:** `npm ci && npm run build` (the `standalone` output is used).
4. **Assemble `/opt/chordy/app`** from the build:
   - the whole `.next/standalone` (delete the `.env` it copies),
   - `.next/static` → `app/.next/static`, `public` → `app/public`,
   - the **entire** `node_modules/better-sqlite3` package (otherwise the native binary is missing),
   - `migrations`, `scripts`, `src/lib/db.js`, `src/components/config.js`.
5. **User and data:** a `chordy` system user, database at `/var/lib/chordy/chordy.db` on a **local
   disk** (never NFS/SMB: SQLite's WAL breaks there).
6. **Configuration** in `/etc/chordy/chordy.env` (mode 640, owner root:chordy):
   `NODE_ENV=production`, `HOSTNAME=0.0.0.0`, `PORT=3000`, `SITE_URL`, `DATABASE_PATH`,
   `DISABLE_SIGNUP`, `AUTH_SECRET` (long random string; if you change it, every session closes).
7. **Services:** copy `extras/systemd/*` to `/etc/systemd/system`, then
   `systemctl enable --now chordy chordy-backup.timer chordy-enrich.timer`.
8. **Importer:** `cp -r extras/importer /opt/chordy/importer && (cd /opt/chordy/importer && npm ci)`
   and put `extras/chordy-add` in `/usr/local/bin`.

## HTTPS and several addresses

`SITE_URL` is the address cookies and sign-in links are built for. To reach Chordy by more than one
address (for example `https://…ts.net` through `tailscale serve` and `http://<lan-ip>:3000` at
home), set:

```
SITE_URL=https://your-host.your-tailnet.ts.net:8445
TRUSTED_ORIGINS=http://192.168.0.10:3000,http://chordy.lan:3000
INSECURE_COOKIES=true
```

`TRUSTED_ORIGINS` lists the extra origins allowed to sign in. `INSECURE_COOKIES=true` drops the
`Secure` flag so the session also works over plain http; only use it when every address is on your
LAN or tailnet. `tailscale serve --bg --https=8445 http://<chordy-ip>:3000` publishes it inside the
tailnet only (not to the internet). HTTPS is what lets a phone install Chordy as a full PWA.

Without SMTP the sign-in code is printed in `journalctl -u chordy`. Set a password from the
account menu so you don't need it. With `DISABLE_SIGNUP=true` only existing accounts can sign in;
leave it `false` just until your account exists.

## Next.js body limit

`next.config.mjs` sets `experimental.proxyClientMaxBodySize: '110mb'`. Without it the proxy
(`src/proxy.js`) silently truncates any request body over 10 MB and uploaded files arrive broken.
The import route accepts up to 50 files, 15 MB each, 100 MB per request.

## Updating the app

1. Back up first: `systemctl start chordy-backup` (never copy the `.db` while it is running).
2. `git pull`, `npm ci`, `rm -rf .next/cache`, `npm run build`. If the build finishes suspiciously
   fast, check the new code is in `.next/static/chunks` with `grep`.
3. Assemble the new app next to the old one, stop the service, swap the folders (keep the old one
   as `app.anterior`), start. To roll back: stop, swap back, start.
4. Migrations run on start (`ExecStartPre`). This fork adds `0008_song_details.sql`.

See [upstream-sync.md](upstream-sync.md) for pulling in upstream changes.
