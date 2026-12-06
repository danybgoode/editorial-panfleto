# panfleto-reels: python3 and ffmpeg, nothing else. Built in CI for linux/arm64 (.github/workflows/reels-image.yml),
# tagged by commit, pulled by digest on the VM (install.sh): nothing is compiled or installed on the host.
# Alpine's ffmpeg has libx264 and the lavfi `gradients` source the recipe draws its background with.
FROM alpine:3.21
RUN apk add --no-cache ffmpeg python3 && adduser -D -u 10001 reels
COPY reels.py /app/reels.py
USER reels
WORKDIR /tmp
ENTRYPOINT ["python3", "/app/reels.py"]
