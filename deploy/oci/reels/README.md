# panfleto-reels

Renders the cortes' Instagram reels on the shared Oracle VM `panfleto-prod`, a tenant under the oracle-edge contract
(`oracle-edge/TENANTS.md`). Until 6 Dec 2026 the reels were rendered inside the Vercel function that feeder's visit to
`/cortes/feed.json` woke; at ≈30–60 CPU-seconds a reel that alone would spend the free plan's Active CPU. Here a reel
costs ≈25 s of one core, a few times a day: under 0.5% of the VM.

## How it works

Every ten minutes (`panfleto-reels.timer`, at :04/10) a container from this folder's image:

1. asks `GET https://panfleto.com.mx/cortes/reels/next` (Bearer `REELS_JOB_SECRET`). 204: nothing due, done.
2. gets the next reel's layers (PNG, drawn by the site with its fonts) and the exact ffmpeg arguments
   (`src/lib/reels/render.ts`: the recipe has one home, in the site);
3. renders them in a tmpfs with ffmpeg, capped at 1 CPU and 768 MB;
4. sends the mp4 back: `PUT /cortes/reels/<id>?hash=<reel hash>`. The site stores it in R2 and points the corte at it,
   unless the corte changed while it rendered (409: dropped, the next run makes the new one).

Up to three reels per run. The job refuses arguments that name absolute paths, `..`, URLs or the filters that open
files of their own. A failure exits 1, which fails the unit, which the watchdog reports; the next run tries again.

## Files

| | |
|---|---|
| `reels.py` | the job, standard-library Python; `--check` proves ffmpeg can render and the site knows the secret |
| `test_reels.py` | `python3 -m unittest discover -s deploy/oci/reels` |
| `Dockerfile` | Alpine + python3 + ffmpeg (libx264, lavfi `gradients`), built for arm64 by `.github/workflows/reels-image.yml` |
| `panfleto-reels.service`, `.timer` | oneshot `docker run --read-only --cap-drop=ALL --cpus=1 --memory=768m` every 10 min |
| `release.sh` | from the workstation: ships this folder at its last commit and runs `install.sh` on the VM |
| `install.sh` | on the VM: pulls the image CI built for that commit, pins its digest, runs `--check`, installs the timer |

## First install

1. Pick a secret: `openssl rand -hex 32`. Put it in the password manager.
2. Vercel (production): add `REELS_JOB_SECRET` with that value and redeploy.
3. VM: `sudo install -d -o ubuntu -g ubuntu /opt/panfleto-reels` and write `/opt/panfleto-reels/reels.env` (mode 0600):
   `REELS_JOB_SECRET=<the secret>`.
4. Merge to `main`; wait for the `reels-image` workflow. The image is private on GHCR: give the VM's `ghcr.io` login
   (ubuntu's, read:packages) access to `editorial-panfleto-reels`, or make the package public (it holds no secret).
5. `./deploy/oci/reels/release.sh`. It refuses a dirty folder or failing tests, and the VM refuses an image whose check
   fails; the previous image keeps running.

6. Then, and not before, add `[panfleto-reels]="/opt/panfleto-reels/reels.env"` to oracle-edge's `host/env-backup.sh`:
   it refuses to write any backup while a listed file is missing, so listing it earlier fails the nightly backup.

## From the VM alone (no workstation)

The image carries `install.sh` and the units, so one SSH session is enough. Set `REELS_JOB_SECRET` on Vercel and
redeploy first (the check asks the site), then on the VM, with `SHA` the commit CI built:

```bash
read -rsp 'REELS_JOB_SECRET: ' S; echo
sudo install -d -o ubuntu -g ubuntu /opt/panfleto-reels /opt/panfleto-reels/releases
(umask 077; printf 'REELS_JOB_SECRET=%s\n' "$S" > /opt/panfleto-reels/reels.env); unset S
IMG=ghcr.io/danybgoode/editorial-panfleto-reels:$SHA; R=/opt/panfleto-reels/releases/${SHA:0:12}
docker pull -q "$IMG" && mkdir -p "$R" && docker run --rm --entrypoint tar "$IMG" -C /app/deploy -cf - . | tar -xf - -C "$R" \
  && "$R/install.sh" "$SHA"
```

Logs: `journalctl -u panfleto-reels -n 50`. Run once now: `sudo systemctl start panfleto-reels`.
