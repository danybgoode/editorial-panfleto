#!/usr/bin/env bash
# Deploy panfleto.com.mx on the shared Oracle VM. Run ON the VM, as `ubuntu`:
#
#   /opt/panfleto-site/repo/deploy/oci/site/update.sh               # deploy :main now (or the pin)
#   /opt/panfleto-site/repo/deploy/oci/site/update.sh --if-changed  # what the 2-minute timer runs: quiet when nothing moved
#
# A merge to main builds ghcr.io/danybgoode/editorial-panfleto-site:{main,<sha>} (.github/workflows/site-image.yml;
# that build also runs `payload migrate`, as the Vercel build did). The timer sees the new digest and runs this. The
# moving tag never runs: :main is resolved to a DIGEST and that digest starts. Health is checked from inside the
# container; a failed check puts the previous digest back. Same shape as golden-frijoles' update.sh.
#
# Layout: /opt/panfleto-site/site.env (0600, the runtime env), db.env (0600, the database's own user and password),
# /opt/panfleto-site/state.env (pins, written here), /data/panfleto-site/postgres (the database),
# /opt/panfleto-site/repo (a shallow clone of this repo; this script re-reads itself from it).
#
# Roll back: add SITE_IMAGE_PIN=ghcr.io/danybgoode/editorial-panfleto-site:<sha> to state.env and run this.
set -euo pipefail

BASE=/opt/panfleto-site
ROOT="$BASE/repo"
DEPLOY="$ROOT/deploy/oci/site"
STATE="$BASE/state.env"
REPO_IMAGE=ghcr.io/danybgoode/editorial-panfleto-site
CADDY="${EDGE_CADDY:-edge-caddy}"
SITE=/opt/edge/sites/panfleto-site.caddy
IF_CHANGED=0
[ "${1:-}" = "--if-changed" ] && IF_CHANGED=1

exec 9< "$BASE"
flock -n 9 || { [ "$IF_CHANGED" = 1 ] || echo "another panfleto-site deploy is running"; exit 0; }

if [ -z "${PS_UPDATE_REEXEC:-}" ]; then
  git -C "$ROOT" fetch -q --depth 1 origin +main:refs/remotes/origin/main
  git -C "$ROOT" reset -q --hard origin/main
  flock -u 9
  PS_UPDATE_REEXEC=1 exec "$DEPLOY/update.sh" "$@"
fi

[ -s "$BASE/site.env" ] || { echo "✗ $BASE/site.env is missing — restore it from the env backup (0600, owner ubuntu)" >&2; exit 1; }
[ "$(stat -c %a "$BASE/site.env")" = 600 ] || { echo "✗ $BASE/site.env must be mode 0600" >&2; exit 1; }
[ -s "$BASE/db.env" ] || { echo "✗ $BASE/db.env is missing — restore it from the env backup (0600: POSTGRES_USER/PASSWORD/DB)" >&2; exit 1; }
[ -d /data/panfleto-site/postgres ] || { echo "✗ /data/panfleto-site/postgres is missing (the database's data directory)" >&2; exit 1; }
touch "$STATE"
compose() { docker compose -p panfleto-site -f "$DEPLOY/docker-compose.yml" --env-file "$STATE" "$@"; }
set_env() { if grep -q "^$1=" "$STATE"; then sed -i "s|^$1=.*|$1=$2|" "$STATE"; else echo "$1=$2" >> "$STATE"; fi; }
getv() { grep -E "^$1=" "$STATE" | tail -1 | cut -d= -f2- || true; }

resolve() {
  local pin digest
  pin="$(getv SITE_IMAGE_PIN)"
  if [ -n "$pin" ]; then docker pull -q "$pin" > /dev/null || { echo "✗ could not pull $pin" >&2; return 1; }; echo "$pin"; return; fi
  docker pull -q "$REPO_IMAGE:main" > /dev/null || { echo "✗ could not pull $REPO_IMAGE:main — refusing to deploy a cached image" >&2; return 1; }
  digest="$(docker image inspect "$REPO_IMAGE:main" --format '{{range .RepoDigests}}{{println .}}{{end}}' | grep -m1 "^$REPO_IMAGE@" || true)"
  [ -n "$digest" ] || { echo "✗ no $REPO_IMAGE digest after pulling :main" >&2; return 1; }
  echo "$digest"
}
rev() { docker image inspect "$1" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' 2>/dev/null || true; }

IMAGE="$(resolve)" || exit 1
PREV_IMAGE="$(getv SITE_IMAGE)"
RUNNING="$(compose ps -q web 2>/dev/null | head -1)"
SITE_SAME=0; cmp -s "$DEPLOY/panfleto-site.caddy" "$SITE" && SITE_SAME=1
# A change to the compose file (a new service, a cap) is a change too, even with the same image.
COMPOSE_SUM="$(sha256sum "$DEPLOY/docker-compose.yml" | cut -c1-16)"
COMPOSE_SAME=0; [ "$(getv COMPOSE_SUM)" = "$COMPOSE_SUM" ] && COMPOSE_SAME=1

[ "$IF_CHANGED" = 1 ] && [ "$IMAGE" = "$PREV_IMAGE" ] && [ -n "$RUNNING" ] && [ "$SITE_SAME" = 1 ] && [ "$COMPOSE_SAME" = 1 ] && exit 0
FAILED="$(getv SITE_IMAGE_FAILED)"
SKIP_IMAGE=0
if [ "$IF_CHANGED" = 1 ] && [ -n "$FAILED" ] && [ "$IMAGE" = "$FAILED" ]; then
  [ "$SITE_SAME" = 1 ] && exit 0
  SKIP_IMAGE=1
  echo "▶ $IMAGE failed its health check before — not retried; installing the changed site file only"
fi
[ "$SKIP_IMAGE" = 1 ] || echo "▶ deploying $IMAGE (commit $(rev "$IMAGE" | cut -c1-7)); was ${PREV_IMAGE:-nothing}"

rollback() {
  echo "✗ $1" >&2
  if [ -n "$PREV_IMAGE" ] && [ "$PREV_IMAGE" != "$IMAGE" ]; then
    set_env SITE_IMAGE_FAILED "$IMAGE"
    set_env SITE_IMAGE "$PREV_IMAGE"
    SITE_IMAGE="$PREV_IMAGE" compose up -d --remove-orphans && echo "↩ rolled back to $PREV_IMAGE" >&2
  elif [ -z "$PREV_IMAGE" ]; then
    sed -i '/^SITE_IMAGE=/d' "$STATE"
    compose stop web > /dev/null 2>&1 || true
  fi
  exit 1
}
if [ "$SKIP_IMAGE" != 1 ]; then
  set_env SITE_IMAGE "$IMAGE"
  SITE_IMAGE="$IMAGE" compose up -d --remove-orphans || rollback "docker compose could not start $IMAGE"
  set_env COMPOSE_SUM "$COMPOSE_SUM"
  healthy=0
  for _ in $(seq 1 36); do
    if compose exec -T web node -e "fetch('http://127.0.0.1:3000/site.webmanifest').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2> /dev/null; then
      healthy=1; break
    fi
    sleep 5
  done
  [ "$healthy" = 1 ] || rollback "panfleto-site did not answer its health check in 3 min — docker compose -p panfleto-site logs web"
  echo "✓ web healthy"
  # The image's static pages were prerendered in CI against a throwaway database: regenerate them all from the real
  # one on their next visit (src/app/(frontend)/next/revalidate). A failure here is loud but not a rollback.
  compose exec -T web node -e "fetch('http://127.0.0.1:3000/next/revalidate',{method:'POST',headers:{authorization:'Bearer '+(process.env.CRON_SECRET||'').trim()}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" \
    && echo "✓ static pages marked for regeneration" || echo "⚠ could not revalidate the static pages — they refresh on their own timers" >&2
fi

# Until the first healthy start the proxy keeps whatever panfleto-site.caddy it has (the maintenance page at cutover).
if [ "$SITE_SAME" != 1 ]; then
  [ -f "$SITE" ] && cp "$SITE" "$SITE.prev"
  install -m 0644 "$DEPLOY/panfleto-site.caddy" "$SITE"
  if ! docker exec "$CADDY" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile > /dev/null 2>&1 \
    || ! docker exec "$CADDY" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile > /dev/null; then
    if [ -f "$SITE.prev" ]; then mv "$SITE.prev" "$SITE"; else rm -f "$SITE"; fi
    echo "✗ the proxy rejected panfleto-site.caddy — previous site file restored; the proxy is unchanged" >&2
    exit 1
  fi
  rm -f "$SITE.prev"
  echo "✓ proxy validated + reloaded"
fi
[ "$SKIP_IMAGE" = 1 ] && { echo "✓ site file installed; $IMAGE stays skipped until a new merge or a hand-run"; exit 0; }
sed -i '/^SITE_IMAGE_FAILED=/d' "$STATE"
docker image prune -f > /dev/null || true
echo "✓ deployed panfleto-site $(rev "$IMAGE" | cut -c1-7)"
