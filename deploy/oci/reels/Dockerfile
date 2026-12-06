# panfleto-reels: python3 and ffmpeg, nothing else. Built in CI for linux/arm64 (.github/workflows/reels-image.yml),
# tagged by commit, pulled by digest on the VM (install.sh): nothing is compiled or installed on the host.
# Alpine's ffmpeg has libx264 and the lavfi `gradients` source the recipe draws its background with.
FROM alpine:3.21
RUN apk add --no-cache ffmpeg python3 && adduser -D -u 10001 reels
COPY reels.py /app/reels.py
# The units and install.sh travel in the image too, so the VM can install from it alone (README: "From the VM alone").
COPY install.sh panfleto-reels.service panfleto-reels.timer /app/deploy/
USER reels
WORKDIR /tmp
ENTRYPOINT ["python3", "/app/reels.py"]
