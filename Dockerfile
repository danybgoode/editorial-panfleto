# The production image of the site (Next.js + Payload), run on the shared Oracle VM since Dec 2026 (deploy/oci/site).
# Built for linux/arm64 in CI (.github/workflows/site-image.yml); nothing is compiled on the VM.
#
# The build needs the production env, like the Vercel build did: `payload migrate` runs against the database and
# the static pages prerender from it and from Miniflux. The env comes in as a BuildKit SECRET (`--secret id=env`),
# read only inside the RUN that needs it: it never lands in a layer, and the runtime stage copies build output only.
# At runtime the VM supplies the env (deploy/oci/site/site.env).
#
#   docker buildx build --platform linux/arm64 --secret id=env,src=site.env -t panfleto-site .

ARG NODE_IMAGE=node:22-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_STANDALONE switches next.config to `output: 'standalone'` (Vercel builds stay as they were).
RUN --mount=type=secret,id=env,required=true \
    while IFS= read -r line || [ -n "$line" ]; do \
      case "$line" in ''|'#'*) ;; *=*) export "$line" ;; esac; \
    done < /run/secrets/env && \
    export NEXT_STANDALONE=1 && \
    pnpm payload migrate && pnpm build

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ARG REVISION=
LABEL org.opencontainers.image.source="https://github.com/danybgoode/editorial-panfleto" \
      org.opencontainers.image.revision="${REVISION}"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 SITE_REVISION=${REVISION}
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# ISR pages, the data cache and optimized images live here; the VM mounts a volume on it so a restart keeps them.
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/site.webmanifest').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
