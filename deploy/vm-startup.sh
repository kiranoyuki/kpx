#!/bin/bash
# The staging VM's startup script (Compute Engine runs it as root on every boot).
# It is safe to run again: each step checks before it changes anything, then the
# latest images are pulled and started. Debian 12, e2-micro.
set -euo pipefail

# 1 GB of memory is tight; a swap file keeps a spike from killing the API.
if [ ! -f /swapfile ]; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon -a

# Docker and its compose plugin, from Docker's own apt repository.
if ! command -v docker >/dev/null; then
  apt-get update
  apt-get install -y ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
fi
# Cap container logs, so they can't fill the 30 GB disk over months.
if [ ! -f /etc/docker/daemon.json ]; then
  echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' > /etc/docker/daemon.json
  systemctl restart docker
fi

# The images are private, in this project's Artifact Registry. Docker signs in
# as the VM's own service account (it may only read them); nothing is stored here.
gcloud auth configure-docker us-west1-docker.pkg.dev --quiet

# The compose file from main; image names from this VM's project, and host names
# from its external address: 34.82.10.5 becomes 34-82-10-5.sslip.io (patient)
# and clinic.34-82-10-5.sslip.io.
mkdir -p /opt/kpx
curl -fsSL https://raw.githubusercontent.com/kiranoyuki/kpx/main/deploy/compose.yml -o /opt/kpx/compose.yml
metadata() { curl -fsS -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/$1"; }
project=$(metadata project/project-id)
ip=$(metadata instance/network-interfaces/0/access-configs/0/external-ip)
host="${ip//./-}.sslip.io"
registry="us-west1-docker.pkg.dev/$project/kpx"
printf 'KPX_API_IMAGE=%s\nKPX_WEB_IMAGE=%s\nKPX_PATIENT_HOST=%s\nKPX_CLINIC_HOST=clinic.%s\n' \
  "$registry/kpx-api:main" "$registry/kpx-web:main" "$host" "$host" > /opt/kpx/.env

cd /opt/kpx
docker compose pull
docker compose up -d
