# Staging deployment

One small Google Cloud VM runs the whole app on **seed data with stub auth**:
anyone with the URL can act as any staff member. It is for trying the app,
never for real patients. Real data waits for real login (`REMAINING_WORK.md`).

```
internet ── Caddy (web image) ──┬─ <ip>.sslip.io          patient app + /api/public
           HTTPS, both UIs      └─ clinic.<ip>.sslip.io   clinic app  + /api
                    │
                    └── API (api image) ── /data/kpx.db  (kpx-data volume)
```

- **Images.** `.github/workflows/images.yml` builds both images from
  `deploy/Dockerfile`, smoke-tests the stack (`deploy/smoke.sh`), and on every
  push to `main` publishes `ghcr.io/kiranoyuki/kpx-api:main` and `kpx-web:main`.
  The VM only pulls them; it is too small to build.
- **Host names.** [sslip.io](https://sslip.io) turns the VM's IP address into a
  host name (`34-82-10-5.sslip.io` resolves to `34.82.10.5`), and Caddy gets an
  HTTPS certificate for it. No domain needed; a real one can replace it later.
- **Database.** Built from the seed on the first start, in the `kpx-data`
  volume. Restarts and upgrades keep it; only a reset (below) starts over.
  One API container is the only writer (`conventions.md` §3).
- **Cost.** In `us-west1` (Oregon) the e2-micro VM and its 30 GB standard disk
  are within Google's free tier. The public IPv4 address is not: about
  US$0.005 an hour, roughly US$3.65 a month, static or ephemeral alike. A static
  address left unattached costs more, so release it if you delete the VM.

## Create the VM (once)

From a machine with `gcloud` signed in to the project:

```sh
gcloud config set project <project-id>
gcloud services enable compute.googleapis.com

# A fixed address, so the URL survives stops and restarts.
gcloud compute addresses create kpx-staging --region=us-west1

# HTTP and HTTPS in (HTTP only redirects to HTTPS and answers certificate checks).
gcloud compute firewall-rules create kpx-web \
  --allow=tcp:80,tcp:443,udp:443 --target-tags=kpx-web

gcloud compute instances create kpx-staging \
  --zone=us-west1-b --machine-type=e2-micro \
  --image-family=debian-12 --image-project=debian-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-standard \
  --address=kpx-staging --tags=kpx-web \
  --metadata-from-file=startup-script=deploy/vm-startup.sh
```

`deploy/vm-startup.sh` runs on every boot. It installs Docker the first time,
writes `/opt/kpx/.env` from the VM's address, and starts the latest images. The
first boot takes a few minutes. The address to open:

```sh
gcloud compute addresses describe kpx-staging --region=us-west1 --format='value(address)'
# 34.82.10.5 → https://clinic.34-82-10-5.sslip.io (clinic) and https://34-82-10-5.sslip.io (patients)
```

## Day to day

```sh
kpx() { gcloud compute ssh kpx-staging --zone=us-west1-b --command="cd /opt/kpx && $1"; }

kpx 'sudo docker compose pull && sudo docker compose up -d'   # deploy what main last published
kpx 'sudo docker compose ps'                                  # what is running
kpx 'sudo docker compose logs --tail=100 api'                 # API log (web for Caddy)

# Start over on fresh seed data: removes the database volume.
kpx 'sudo docker compose down && sudo docker volume rm kpx-staging_kpx-data && sudo docker compose up -d'
```

Rebooting the VM also deploys the latest images.

## Run the stack locally

```sh
docker build -f deploy/Dockerfile --target api -t kpx-api:local .
docker build -f deploy/Dockerfile --target web -t kpx-web:local .
KPX_API_IMAGE=kpx-api:local KPX_WEB_IMAGE=kpx-web:local \
KPX_PATIENT_HOST=http://patient.localhost KPX_CLINIC_HOST=http://clinic.localhost \
KPX_HTTP_PORT=8080 KPX_HTTPS_PORT=8443 docker compose -f deploy/compose.yml up -d
deploy/smoke.sh      # then http://clinic.localhost:8080 in a browser
```
