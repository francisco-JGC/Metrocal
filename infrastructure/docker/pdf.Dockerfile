# Servicio interno de conversion HTML -> PDF (Chromium headless).
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium fonts-dejavu-core ca-certificates python3 python3-websockets \
 && rm -rf /var/lib/apt/lists/*
ENV HOME=/tmp
COPY infrastructure/docker/pdf/server.py /srv/server.py
USER nobody
EXPOSE 9300
CMD ["python3", "/srv/server.py"]
