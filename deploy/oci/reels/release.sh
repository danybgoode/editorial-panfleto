#!/usr/bin/env bash
# Ship the reel job to the VM. Run from your workstation once CI has built the image for this folder's last commit:
#   ./deploy/oci/reels/release.sh
# Only committed files travel (git archive of this folder): a dirty tree is refused, so what runs is a commit you can name.
set -euo pipefail
cd "$(dirname "$0")"
VM="${REELS_VM:-ubuntu@159.54.158.4}"
KEY="${REELS_KEY:-$HOME/.ssh/panfleto_oci}"
[ -z "$(git status --porcelain -- .)" ] || { echo "✗ commit first: deploy/oci/reels has changes" >&2; exit 1; }
python3 -m unittest discover -s . > /dev/null 2>&1 || { echo "✗ tests fail: python3 -m unittest discover -s deploy/oci/reels" >&2; exit 1; }
# The last commit that changed this folder: CI builds the image only for those (.github/workflows/reels-image.yml).
SHA="$(git log -1 --format=%H -- .)"
SHORT="${SHA:0:12}"
echo "▶ releasing panfleto-reels $SHORT to $VM"
git archive --format=tar.gz "$SHA:deploy/oci/reels" | ssh -i "$KEY" "$VM" "set -e
  sudo install -d -o ubuntu -g ubuntu /opt/panfleto-reels /opt/panfleto-reels/releases
  rm -rf /opt/panfleto-reels/releases/$SHORT.tmp && mkdir -p /opt/panfleto-reels/releases/$SHORT.tmp
  tar -xzf - -C /opt/panfleto-reels/releases/$SHORT.tmp
  rm -rf /opt/panfleto-reels/releases/$SHORT && mv /opt/panfleto-reels/releases/$SHORT.tmp /opt/panfleto-reels/releases/$SHORT
  /opt/panfleto-reels/releases/$SHORT/install.sh $SHA"
