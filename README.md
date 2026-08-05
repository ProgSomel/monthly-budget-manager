# Monthly Budget Manager

A Next.js frontend + Node.js/Express backend port of the original single-file
`BudgetManager` React component. The UI is unchanged; the old `window.storage`
sandbox calls have been replaced with a REST API backed by **MongoDB**, with
**JWT-based login/registration** so each user's data is private to them.

## Structure

```
monthly-budget-manager/
├── docker-compose.yml   Local MongoDB for development
├── backend/             Express API (Node.js, ESM) + Mongoose models
│   └── src/
│       ├── db.js            Mongo connection
│       ├── middleware/auth.js   JWT signing + requireAuth middleware
│       ├── models/          User, Transaction, Setting schemas
│       ├── store.js         data-access functions used by the routes (all scoped by userId)
│       ├── routes.js        REST endpoints + input validation
│       └── routes/auth.js   register / login / me
└── frontend/            Next.js 14 App Router, Tailwind CSS, same UI/UX as the original component
    ├── app/login, app/register   auth pages
    └── lib/AuthContext.jsx, lib/auth-storage.js   client-side auth state (JWT in localStorage)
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
# generate a real secret: openssl rand -hex 32, put it in JWT_SECRET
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
(`frontend/.env.local`, defaults to `http://localhost:4000`). Visiting `/`
without a valid session redirects to `/login`.

## API

All routes except `/api/health` and `/api/auth/*` require
`Authorization: Bearer <jwt>` and only ever return/modify the caller's own data.

| Method | Path                                | Body                                             | Description                                        |
|--------|--------------------------------------|---------------------------------------------------|-----------------------------------------------------|
| POST   | `/api/auth/register`                 | `{ email, password }`                              | Create an account, returns `{ token, user }`         |
| POST   | `/api/auth/login`                    | `{ email, password }`                              | Returns `{ token, user }`                            |
| GET    | `/api/auth/me`                       | –                                                   | Returns `{ user }` for the current token             |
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

- **users**: `{ email, passwordHash, createdAt, updatedAt }`. Passwords hashed with bcrypt (10 rounds), never returned by the API.
- **transactions**: `{ userId, month, type, amount, category, note, date, createdAt, updatedAt }`, indexed on `{ userId, month, date }`.
- **settings**: `{ userId, key, value }`, unique on `{ userId, key }` (currently just `currency`).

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
- Auth is JWT-based: the token lives in `localStorage` and is sent as
  `Authorization: Bearer <token>`. Chosen over session cookies because the
  frontend and backend are deployed as separate origins (e.g. Vercel +
  Render), which avoids cross-site cookie/CORS complications. Tokens expire
  after 30 days (`backend/src/middleware/auth.js`).
