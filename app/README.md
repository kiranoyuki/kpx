# KPX app

TypeScript implementation workspace. Requires Node 22.18+.

## Start

```sh
npm install
npm run smoke        # build the sandbox DB from db/modules/*.sql and verify it
npm start            # open the database and print connectivity
```

## Docker sandbox

```sh
npm run up
npm run down
```

Configuration via environment — see `.env.example`.
