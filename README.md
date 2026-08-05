# Monthly Budget Manager

A Next.js frontend + Node.js/Express backend port of the original single-file
`BudgetManager` React component. The UI is unchanged; the old `window.storage`
sandbox calls have been replaced with a REST API backed by **MongoDB**.

## Structure

```
monthly-budget-manager/
├── docker-compose.yml   Local MongoDB for development
├── backend/             Express API (Node.js, ESM) + Mongoose models
│   └── src/
│       ├── db.js            Mongo connection
│       ├── models/          Transaction, Setting schemas
│       ├── store.js         data-access functions used by the routes
│       └── routes.js        REST endpoints + input validation
└── frontend/            Next.js 14 App Router, Tailwind CSS, same UI/UX as the original component
```

## Run it

**1. MongoDB** — either run your own, or start the bundled one:

```bash
docker compose up -d      # from the repo root, needs Docker installed
```

**2. Backend** (http://localhost:4000):

```bash
cd backend
cp .env.example .env      # defaults already point at the docker-compose Mongo
npm install
npm run dev
```

**3. Frontend** (http://localhost:3000):

```bash
cd frontend
npm install
npm run dev
```

The frontend reads the backend URL from `NEXT_PUBLIC_API_BASE_URL`
(`frontend/.env.local`, defaults to `http://localhost:4000`).

## API

| Method | Path                                | Body                                             | Description                                        |
|--------|--------------------------------------|---------------------------------------------------|-----------------------------------------------------|
| GET    | `/api/settings/currency`             | –                                                   | Get saved currency code                             |
| PUT    | `/api/settings/currency`             | `{ currency }`                                     | Save currency code                                  |
| GET    | `/api/transactions?month=YYYY-MM`    | –                                                   | List transactions for a month                       |
| POST   | `/api/transactions`                  | `{ month, type, amount, category, note, date }`    | Create a transaction, returns the saved doc (`id`)   |
| DELETE | `/api/transactions/:id`              | –                                                   | Delete a transaction by its Mongo `_id`              |
| GET    | `/api/aside-totals?exclude=YYYY-MM`  | –                                                   | Sum of savings/investment across all months except the excluded one, via a Mongo aggregation |

`type` is one of `income \| expense \| savings \| investment`. `month` is
`YYYY-MM` — the budget month the entry was added under (independent of the
`date` field, matching the original component's behavior).

## Data model (MongoDB)

- **transactions**: `{ month, type, amount, category, note, date, createdAt, updatedAt }`, indexed on `{ month, date }`.
- **settings**: flat `{ key, value }` documents (currently just `currency`).

Swap `MONGODB_URI` in `backend/.env` to point at Atlas or any other Mongo
instance for production — no code changes needed.

## Notes

- CORS is restricted to `FRONTEND_ORIGIN` (defaults to
  `http://localhost:3000`); set it as an env var in production.
- Fonts are loaded via `next/font/google` in `app/layout.jsx` instead of the
  original runtime `<link>` injection.
- Adding a transaction now round-trips to the server before it appears in the
  list (Mongo assigns the `id`); deleting is optimistic with rollback on
  failure.
