# panfleto-site

panfleto.com.mx (Next.js + Payload) on the shared Oracle VM `panfleto-prod`, a tenant under the oracle-edge contract
(`oracle-edge/TENANTS.md`). Until 7 Dec 2026 it ran on Vercel; that team was paused for Fluid Active CPU (the house
edition rebuilt inline on every visit while Upstash refused, 5–6 Dec), and the owner prefers the VM anyway.

## How it works

```
merge to main ─► site-image.yml (arm64 runner): payload migrate + next build (standalone), boot under the cap, push
                 ghcr.io/danybgoode/editorial-panfleto-site:{<sha>,main}
VM, every 2 min ─► panfleto-site-deploy.timer ─► update.sh --if-changed: :main → digest, start, health, rollback,
                   install panfleto-site.caddy into the shared proxy
Cloudflare (DNS only) ─► edge-caddy :443 (Let's Encrypt) ─► panfleto-site:3000 on the `edge` network
```

- **Database**: Postgres 17 in this compose project (`db`, alias `panfleto-site-db` on a private network only `web`
  joins), data on the block volume at `/data/panfleto-site/postgres`, dumped nightly to OCI (`backup.sh`,
  `panfleto-site-backup.timer`, 03:30 UTC). Until 7 Dec 2026 it was Neon via the Vercel Marketplace. The server
  applies pending migrations itself on first connect (`prodMigrations`); CI builds against a throwaway Postgres and
  `update.sh` marks every static page for regeneration once the new image is healthy (`POST /next/revalidate`).
- **Media**: Cloudflare R2, as before.
- **Miniflux and the accounts API** are next door on the `edge` network (`ACCOUNTS_URL=http://panfleto-landing:3000/...`).
- **Caches**: ISR pages, Next's data cache (the house edition, 5 min) and optimized images live in the `cache` volume.
- **Cap**: 1 CPU / 1.5 GB. A runaway render slows Panfleto, not the other tenants.
- **`VERCEL_ENV=production` stays set** in `site.env`: the cortes, editions, handoffs and read counters are keyed by
  it (`cortes:v1:production`, …). Unset, the site would read an empty keyspace and could ask the owner twice.

## Files

| | |
|---|---|
| `docker-compose.yml` | `db` (Postgres 17, private network, `/data/panfleto-site/postgres`) and `web` (env from `site.env`, cache volume, `edge` alias `panfleto-site`) |
| `backup.sh` | nightly `pg_dump -Fc` → `/data/panfleto-site/backups` (7 kept) and OCI `panfleto-backups/db/panfleto-site/` |
| `update.sh` | the deploy (same shape as golden-frijoles'): pin or `:main` digest, health from inside, rollback, site file |
| `panfleto-site.caddy` | the proxy's site file for `panfleto.com.mx` and `www` |
| `maintenance.caddy` | "volvemos pronto" (503). To take the site down on purpose: install it as `/opt/edge/sites/panfleto-site.caddy` and reload the proxy |
| `systemd/` | `panfleto-site-deploy.{service,timer}`, `panfleto-site-backup.{service,timer}` |

## On the VM

```
/opt/panfleto-site/site.env    runtime env, 0600 (also the GitHub secret SITE_BUILD_ENV; CI swaps DATABASE_URL)
/opt/panfleto-site/db.env      POSTGRES_USER / POSTGRES_PASSWORD / POSTGRES_DB, 0600
/data/panfleto-site/postgres   the database; /data/panfleto-site/backups the last seven dumps
/opt/panfleto-site/state.env   SITE_IMAGE (running digest), SITE_IMAGE_PIN (rollback), SITE_IMAGE_FAILED
/opt/panfleto-site/repo        shallow clone of this repo; update.sh re-reads itself from it
```

First install (done 7 Dec 2026):

```bash
sudo install -d -o ubuntu -g ubuntu /opt/panfleto-site
git clone -q --depth 1 https://github.com/danybgoode/editorial-panfleto.git /opt/panfleto-site/repo
# site.env: 0600, every variable the site reads (see the README's env list), plus VERCEL_ENV=production,
# VERCEL_PROJECT_PRODUCTION_URL=panfleto.com.mx, NEXT_PUBLIC_SERVER_URL=https://panfleto.com.mx
/opt/panfleto-site/repo/deploy/oci/site/update.sh
sudo cp /opt/panfleto-site/repo/deploy/oci/site/systemd/* /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now panfleto-site-deploy.timer
```

Then add the env files to oracle-edge's `host/env-backup.sh` and `panfleto-site-backup` to the watchdog's backup units.

Restore a dump: `docker exec -i panfleto-site-db-1 pg_restore -U panfleto -d panfleto --clean --if-exists --no-owner < FILE`.

Changing an env value: edit `site.env` on the VM, update the GitHub secret `SITE_BUILD_ENV` to match
(`gh secret set SITE_BUILD_ENV < site.env`, from a copy), then `docker compose -p panfleto-site ... up -d` via
`update.sh` (a hand-run restarts the container with the new env).
