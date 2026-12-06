#!/usr/bin/env bash
# On the VM: pull the reel image for <sha>, prove it can render and that the site accepts our secret, make it current,
# install the timer. Called by release.sh. Safe to re-run with the same sha.
set -euo pipefail
SHA="${1:?usage: install.sh <full commit sha>}"
ROOT=/opt/panfleto-reels
REL="$ROOT/releases/${SHA:0:12}"
ENV_FILE="$ROOT/reels.env"
REPO="${REELS_IMAGE_REPO:-ghcr.io/danybgoode/editorial-panfleto-reels}"

exec 9< "$ROOT"
flock -n 9 || { echo "✗ another panfleto-reels deploy is running" >&2; exit 1; }

# REELS_JOB_SECRET=… (the same value as on Vercel; 32+ characters). Never in git; keep a copy in the password manager.
[ -s "$ENV_FILE" ] || { echo "✗ $ENV_FILE is missing: add REELS_JOB_SECRET=… (mode 0600)" >&2; exit 1; }
[ "$(stat -c %a "$ENV_FILE")" = 600 ] || { echo "✗ $ENV_FILE must be mode 0600" >&2; exit 1; }

# The image CI built for this commit, pinned by digest so what runs never changes under a tag.
docker pull -q "$REPO:$SHA" > /dev/null || { echo "✗ no image $REPO:$SHA yet: has CI finished for this commit?" >&2; exit 1; }
IMAGE="$(docker inspect --format '{{index .RepoDigests 0}}' "$REPO:$SHA")"

# It must render and reach the site before it becomes current.
docker run --rm --pull=never --read-only --tmpfs /tmp:rw,size=64m --cap-drop=ALL --env-file "$ENV_FILE" "$IMAGE" --check \
  || { echo "✗ check failed: ${SHA:0:12} is not installed, the previous image keeps running" >&2; exit 1; }

printf 'REELS_IMAGE=%s\n' "$IMAGE" > "$REL/image.env"
ln -sfn "$REL/image.env" "$ROOT/image.env"
for u in panfleto-reels.service panfleto-reels.timer; do sudo install -m 0644 "$REL/$u" "/etc/systemd/system/$u"; done
sudo systemctl daemon-reload
sudo systemctl enable --now panfleto-reels.timer > /dev/null

# Keep the last five releases; images go with the host's weekly prune.
ls -1dt "$ROOT"/releases/*/ | tail -n +6 | xargs -r rm -rf
echo "✓ panfleto-reels ${SHA:0:12} is current ($IMAGE); next run: $(systemctl show panfleto-reels.timer -p NextElapseUSecRealtime --value)"
