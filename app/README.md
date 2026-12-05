# KPX app

TypeScript implementation workspace. This scaffolding only proves SQLite
connectivity against the schema the repository already defines in
`db/modules/*.sql`; no domain logic yet.

It uses Node's built-in `node:sqlite`, so there is no native driver build and
no `sqlite3` CLI requirement. Node 22.18 or newer is needed to run the `.ts`
sources directly.

## Setup

```sh
npm install
npm run typecheck
npm run build        # emits dist/
```

## Schema and smoke test without Docker

```sh
npm run smoke        # rebuilds app/.sandbox/kpx.db from db/modules/*.sql
                     # and asserts module 12 tables, views and seed rows
npm run schema       # rebuild the sandbox database only
npm start            # open the existing database and print connectivity
```

The smoke test exits 0 on success and prints `smoke: PASS`. The database is a
throwaway build artefact under `app/.sandbox/` (gitignored).

Configuration comes from the environment, optionally loaded from `app/.env`.
See `.env.example` for `KPX_DB_PATH`, `KPX_MODULES_DIR` and `KPX_REPO_ROOT`.

## Docker sandbox

```sh
npm run up           # node:26-slim mounts the repo read-only, rebuilds the
                     # schema into /tmp and runs the same smoke test
npm run down         # remove the container
```

`npm run up` needs Docker with Compose v2. The local path above needs neither.
