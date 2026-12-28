# Staging deployment

One small Google Cloud VM runs the whole app on **seed data with stub auth**:
anyone with the URL can act as any staff member. It is for trying the app,
never for real patients. Real data waits for real login (`REMAINING_WORK.md`).

```
internet ── Caddy (web image) ──┬─ <ip>.sslip.io          patient app + /api/public + /api/patient
           HTTPS, both UIs      └─ clinic.<ip>.sslip.io   clinic app  + /api
                    │
                    └── API (api image) ── /data/kpx.db  (kpx-data volume)
```

- **Images.** `.github/workflows/images.yml` builds both images from
  `deploy/Dockerfile`, smoke-tests the stack (`deploy/smoke.sh`), and on every
  push to `main` publishes `kpx-api:main` and `kpx-web:main` to the project's
  **private** Artifact Registry. The VM only pulls them; it is too small to build.
- **No stored keys.** GitHub Actions signs in to Google with Workload Identity
  Federation, which trusts only `kiranoyuki/kpx` on `main`, as a service account
  that may only upload images. The VM pulls as its own service account, which may
  only read them.
- **Host names.** [sslip.io](https://sslip.io) turns the VM's IP address into a
  host name (`34-82-10-5.sslip.io` resolves to `34.82.10.5`), and Caddy gets an
  HTTPS certificate for it. No domain needed; a real one can replace it later.
- **Database.** Built from the seed on the first start, in the `kpx-data`
  volume. Restarts and upgrades keep it; only a reset (below) starts over.
  One API container is the only writer (`conventions.md` §3).
- **Patients' pictures.** Files in `/data/pictures`, in the same volume, so a
  reset takes them too. The database only holds their names: the backup that
  `db/upgrade.sh` makes does not contain them.
- **Cost.** In `us-west1` (Oregon) the e2-micro VM and its 30 GB standard disk
  are within Google's free tier. The public IPv4 address is not: about
  US$0.005 an hour, roughly US$3.65 a month, static or ephemeral alike. A static
  address left unattached costs more, so release it if you delete the VM.
  Artifact Registry stores about 0.5 GB free, then about US$0.10 per GB a month;
  `registry-cleanup.json` keeps the last five versions.

## Set up the registry and publishing (once)

From a machine with `gcloud` signed in as a project owner. `P` is the project ID.

```sh
P=<project-id>
N=$(gcloud projects describe $P --format='value(projectNumber)')
gcloud config set project $P
gcloud services enable compute.googleapis.com artifactregistry.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

# The private registry, pruned to the last five versions.
gcloud artifacts repositories create kpx --repository-format=docker --location=us-west1
gcloud artifacts repositories set-cleanup-policies kpx --location=us-west1 \
  --policy=deploy/registry-cleanup.json

# Who uploads: a service account that may only write to that registry...
gcloud iam service-accounts create kpx-deployer --display-name='kpx image publisher'
gcloud artifacts repositories add-iam-policy-binding kpx --location=us-west1 \
  --member=serviceAccount:kpx-deployer@$P.iam.gserviceaccount.com --role=roles/artifactregistry.writer

# ...used only by GitHub Actions runs of kiranoyuki/kpx on main.
gcloud iam workload-identity-pools create github --location=global --display-name=GitHub
gcloud iam workload-identity-pools providers create-oidc kpx-github --location=global \
  --workload-identity-pool=github --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref \
  --attribute-condition="assertion.repository=='kiranoyuki/kpx' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding kpx-deployer@$P.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$N/locations/global/workloadIdentityPools/github/attribute.repository/kiranoyuki/kpx"

# Who downloads: the VM's own service account, which may only read images and write logs.
gcloud iam service-accounts create kpx-vm --display-name='kpx staging VM'
gcloud artifacts repositories add-iam-policy-binding kpx --location=us-west1 \
  --member=serviceAccount:kpx-vm@$P.iam.gserviceaccount.com --role=roles/artifactregistry.reader
gcloud projects add-iam-policy-binding $P \
  --member=serviceAccount:kpx-vm@$P.iam.gserviceaccount.com --role=roles/logging.logWriter
```

Then tell the workflow where to publish, as **repository variables** (not secrets:
none of these grants anything on its own), in GitHub under Settings → Secrets and
variables → Actions → Variables:

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID` | the project ID |
| `GCP_WIF_PROVIDER` | `projects/<project-number>/locations/global/workloadIdentityPools/github/providers/kpx-github` |
| `GCP_DEPLOY_SA` | `kpx-deployer@<project-id>.iam.gserviceaccount.com` |

Until they are set, runs on `main` still build and smoke-test the images, and
say they did not publish. Re-run the latest **Images** run on `main` once they are.

## Create the VM (once)

In the same shell, with `P` set as above:

```sh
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
  --service-account=kpx-vm@$P.iam.gserviceaccount.com --scopes=cloud-platform \
  --metadata-from-file=startup-script=deploy/vm-startup.sh
```

`deploy/vm-startup.sh` runs on every boot. It installs Docker the first time,
lets Docker pull from the registry as the VM's service account, writes
`/opt/kpx/.env` from the VM's project and address, and starts the latest images. The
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

**Data fixes.** A database already in use keeps its data across deploys, so a
release that changes the tables, or what stored values mean, comes with a script
in `db/upgrades/`. Run it right after deploying that release: where the tables
changed, the pages that read them fail until it has run. `db/upgrade.sh` takes a
backup, then applies all of the script or none of it.

```sh
FIX=2026-12-26-tooth-conditions

# Rehearse on a copy. The app keeps running.
kpx "sudo docker compose exec api sqlite3 /data/kpx.db \".backup '/data/rehearsal.db'\""
kpx "sudo docker compose exec -e DATABASE_PATH=/data/rehearsal.db api ./db/upgrade.sh $FIX"

# For real. The API is stopped, because only one process may write.
kpx "sudo docker compose stop api && sudo docker compose run --rm --no-deps api ./db/upgrade.sh $FIX; sudo docker compose start api"
```

The backup stays in the volume as `/data/kpx.db.before-<fix>-<time>`.

## Run the stack locally

```sh
docker build -f deploy/Dockerfile --target api -t kpx-api:local .
docker build -f deploy/Dockerfile --target web -t kpx-web:local .
KPX_API_IMAGE=kpx-api:local KPX_WEB_IMAGE=kpx-web:local \
KPX_PATIENT_HOST=http://patient.localhost KPX_CLINIC_HOST=http://clinic.localhost \
KPX_HTTP_PORT=8080 KPX_HTTPS_PORT=8443 docker compose -f deploy/compose.yml up -d
deploy/smoke.sh      # then http://clinic.localhost:8080 in a browser
```
