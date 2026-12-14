# DAHAB DIVE CENTER — Full-Stack Project

A full-stack diving-center booking starter for the AAST AI project.

- **Frontend:** React + Vite
- **Backend:** Node.js + Express + TypeScript
- **Database:** PostgreSQL on Supabaseh
- **Authentication:** Custom login with Argon2id password hashing and HTTP-only JWT cookies (not Supabase Auth)

## Project structure

```text
DAHAB-DIVE-CENTER/
├── database/
│   └── demo_data_optional.sql
├── client/                 # React + Vite frontend
│   ├── src/
│   │   ├── App.jsx
│   │   ├── api.js
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── .env.example
│   └── package.json
├── server/                 # Express + TypeScript backend
│   ├── scripts/
│   │   └── create-receptionist.ts
│   ├── src/
│   ├── .env.example
│   └── package.json
├── schema_update.sql
└── README.md
```

## 1. Open the project in VS Code

1. Download and extract the ZIP file.
2. In VS Code, choose **File → Open Folder**.
3. Select the extracted `DAHAB-DIVE-CENTER` folder (the one containing `client`, `server`, and `schema_update.sql`).
4. Open **Terminal → New Terminal**.

You need Node.js 20 or newer and an existing Supabase project.

## 2. Prepare the Supabase database

1. Open your Supabase project and open **SQL Editor → New query**.
2. For a new, empty database, run [`database/schema.sql`](database/schema.sql). It creates the complete tables and indexes the application needs.
3. If you already have the original `customers`, `staff`, `diving_sessions`, and `bookings` tables, run [`schema_update.sql`](schema_update.sql) instead to add the app's custom-login and booking fields. Do not run both scripts on a new database.
4. Optional: if you want demo instructors and future sessions to appear in the app, run [`database/demo_data_optional.sql`](database/demo_data_optional.sql) after the schema. This is separate from the schema and can be skipped.

The frontend needs scheduled rows in `public.diving_sessions` to show bookable dives. The optional SQL creates three example future sessions.

## 3. Configure the backend

In VS Code, create a file named `.env` inside the `server` folder by copying `server/.env.example`.

Fill in:

```env
PORT=5000
NODE_ENV=development
DATABASE_URL=YOUR_SUPABASE_POSTGRES_CONNECTION_STRING
JWT_SECRET=PUT_A_RANDOM_SECRET_HERE_AT_LEAST_32_CHARACTERS_LONG
```

Get the PostgreSQL connection string from your Supabase project's **Connect** menu. Keep this file private. Never put `DATABASE_URL` or `JWT_SECRET` in the frontend.

Database TLS:

- A **local** PostgreSQL (`localhost`) is used without TLS automatically.
- A **remote** database (Supabase) is TLS-verified by default. Supabase's CA is not in Node's trust store, so download it (Supabase: **Project Settings → Database → SSL Configuration**) and set `DATABASE_CA_CERT` to its contents (write newlines as `
` in a one-line variable). Without it, login and registration fail with a certificate error that the server logs together with this hint.
- `DATABASE_SSL=require` keeps TLS but skips certificate verification. Use it only if you accept that risk.

See `server/.env.example` for every option.

## 4. Install and run the backend

Open a VS Code terminal:

```bash
cd server
npm install
npm run dev
```

Keep this terminal running. Check that the API is responding by opening:

`http://localhost:5000/api/health`

You should see a message that the DAHAB DIVE CENTER API is running.

## 5. Install and run the frontend

Open a **second** VS Code terminal (leave the backend terminal running):

```bash
cd client
npm install
```

The Vite development server proxies `/api` requests to the backend on port 5000, so no frontend API URL is needed. Then run:

```bash
npm run dev
```

Open the local URL Vite prints (normally `http://localhost:5173`).

## Deploy both services to Vercel

The root `vercel.json` deploys the Vite client and Express API as services in one Vercel project. The client is public at `/`; `/api/...` is routed to the server. They share the deployment's origin, so the browser uses relative `/api` URLs and no service binding is needed.

Import the repository into Vercel with the repository root as the project root. Set these environment variables for each deployment environment (never with a `VITE_` prefix):

| Variable | Notes |
|---|---|
| `DATABASE_URL` | Supabase **pooler** string (port 6543). The direct `db.<ref>.supabase.co` host is IPv6-only and fails from Vercel. |
| `JWT_SECRET` | At least 32 random characters. |
| `DATABASE_CA_CERT` | Supabase CA certificate (see above). |

After deploying, open `/api/health/ready`. `{"ready":true}` means the API can reach the database and the schema is installed; a `503` means the variables or schema are wrong, and the function logs explain which. If the server is missing `DATABASE_URL` or `JWT_SECRET`, every `/api` call (except `/api/health`) answers `503` instead of crashing. `vercel dev` can run both services locally; the regular Vite proxy flow above remains available for development too.

## 6. Create a receptionist account (optional)

Customer accounts can register from the website. Receptionist accounts must be created by the project owner; there is no public receptionist registration.

1. Stop the backend terminal with `Ctrl + C`.
2. Add these temporary values to `server/.env`:

```env
RECEPTIONIST_NAME=Reception Desk
RECEPTIONIST_EMAIL=reception@example.com
RECEPTIONIST_PASSWORD=ChooseAStrongPassword123!
```

3. In the backend terminal, run:

```bash
npm run create:receptionist
```

4. Remove the three `RECEPTIONIST_...` lines from `.env` after the account is created.
5. Start the backend again with `npm run dev`.
6. Sign in on the website using the receptionist email and password. The Reception desk page will appear.

Do not commit `.env` or share the receptionist password.

## 7. Push the project to GitHub from VS Code

1. In VS Code, open the **Source Control** icon on the left.
2. Click **Initialize Repository** if Git is not initialized yet.
3. Make sure `.env` files and `node_modules` are not listed as files to commit. The `.gitignore` files exclude them.
4. Enter a commit message, for example `Add DAHAB DIVE CENTER full-stack project`, and click **Commit**.
5. Click **Publish Branch** or **Publish to GitHub** and choose your repository `kokshany42-creator/aiproject`.

If you prefer the VS Code terminal, run these commands from the project root:

```bash
git init
git add .
git status
git commit -m "Add DAHAB DIVE CENTER full-stack project"
git branch -M main
git remote add origin https://github.com/kokshany42-creator/aiproject.git
git push -u origin main
```

If `git remote add origin` says the remote already exists, use:

```bash
git remote set-url origin https://github.com/kokshany42-creator/aiproject.git
git push -u origin main
```

GitHub may ask you to sign in through your browser. Never put your GitHub password or token inside project files.

## Main features included

### Customer
- Create an account and sign in.
- Browse scheduled diving sessions.
- Choose an instructor (optional) and submit a booking request.
- View personal bookings and booking status.

### Receptionist
- Sign in with a provisioned receptionist account.
- View all customer bookings.
- Change a booking to pending, confirmed, or cancelled.

### Backend API

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/register` | Public customer registration |
| POST | `/api/auth/login` | Customer/receptionist |
| POST | `/api/auth/logout` | Public |
| GET | `/api/auth/me` | Signed in |
| GET | `/api/sessions` | Signed in |
| GET | `/api/instructors` | Signed in |
| GET | `/api/customers/me` | Customer |
| POST | `/api/bookings` | Customer |
| GET | `/api/bookings/my` | Customer |
| GET | `/api/bookings` | Receptionist |
| PATCH | `/api/bookings/:id/status` | Receptionist |

## Testing and CI

```bash
cd server
npm run typecheck
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/testdb npm test   # needs database/schema.sql applied
npm run build
```

Without `TEST_DATABASE_URL` the database-backed tests are skipped. `.github/workflows/ci.yml` runs typecheck, tests (against a Postgres service), builds, and `npm audit` on every push and pull request.

## Troubleshooting login / registration

The message shown on the form comes from the API. If it says *"The service is temporarily unavailable"* or *"An unexpected server error occurred"*, check the server logs:

| Log message | Fix |
|---|---|
| `database TLS certificate could not be verified` | Set `DATABASE_CA_CERT` (see above). |
| `does not support TLS` | Local database: set `DATABASE_SSL=disable`. |
| `ENOTFOUND` / `ENETUNREACH` on Vercel | Use the Supabase pooler connection string. |
| `relation "public.users" does not exist` | Apply `database/schema.sql` (or `schema_update.sql` for an existing database). |
| `Server configuration problems` | Set `DATABASE_URL` and a 32+ character `JWT_SECRET`. |
| Form shows *"Request origin is not allowed."* | The browser's site differs from the host the API sees (custom proxy/domain). Add the site to `ALLOWED_ORIGINS`, e.g. `https://www.example.com`. |

## Security notes

- Passwords are hashed with Argon2id; sessions are HTTP-only, `SameSite=Lax`, `Secure` in production JWT cookies (default lifetime 2 hours, `SESSION_TTL_MINUTES`).
- State-changing API requests are rejected when the browser `Origin` is not the site itself (or listed in `ALLOWED_ORIGINS`). Cookies are `SameSite=Lax`, so cross-site requests do not carry the session.
- Login is rate limited per IP and per target email, and registration per IP (all attempts count). On serverless platforms the limiter is per instance; put a platform firewall/rate limit in front for strong protection.
- Receptionist accounts can only be created by the owner via `npm run create:receptionist`.

## Known limitations

- The starter does not yet write to `booking_history`, enforce instructor availability, or paginate lists.
- There is no password reset or email verification flow.
- Browsers may block cookies across unrelated domains; keep the client and API on the same origin (as `vercel.json` does).
