# Examly — CAT Coaching Platform

A full-stack, edge-native web application for CAT (Common Admission Test) coaching, built with React 19, TypeScript, TanStack Router & Query, Tailwind CSS, Hono on Cloudflare Pages Functions, Cloudflare D1 (Drizzle ORM), and Cloudflare R2.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, KaTeX, `@tanstack/react-router`, `@tanstack/react-query`, `@dnd-kit`, `mammoth`
- **Backend:** Cloudflare Pages Functions (`/functions/api/**`) with Hono
- **Database:** Cloudflare D1 (SQLite) + Drizzle ORM (`db/schema.ts`)
- **Storage:** Cloudflare R2 (`FILES` binding) for study materials, question images, and profile photos
- **Auth:** `jose` JWT access tokens + `httpOnly` refresh cookie, PBKDF2-SHA256 password hashing via Web Crypto API

## Demo Credentials (Seeded)
- **Teacher / Admin:** `admin` / `Admin@1234`
- **Students:** `student1` through `student20` / `Student@123`

## Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure local environment variables**
   Copy `.dev.vars.example` to `.dev.vars`:
   ```bash
   cp .dev.vars.example .dev.vars
   ```

3. **Apply D1 migrations & seed local database**
   ```bash
   npx wrangler d1 migrations apply catalyst-db --local
   npx tsx db/seed.ts --local
   ```

4. **Run Vite + Cloudflare Pages Functions locally**
   ```bash
   npm run build
   npx wrangler pages dev dist --port 8788
   ```
   Or run Vite dev server (`npm run dev`) alongside `npx wrangler pages dev --proxy 5173 --port 8788`.

5. **Run unit tests**
   ```bash
   npx vitest run
   ```

## Production Deployment (Cloudflare Pages)

1. Create D1 database & R2 bucket:
   ```bash
   npx wrangler d1 create catalyst-db
   npx wrangler r2 bucket create catalyst-files
   ```
2. Update `database_id` in `wrangler.toml`.
3. Apply remote migrations:
   ```bash
   npx wrangler d1 migrations apply catalyst-db --remote
   ```
4. Set secrets (`JWT_SECRET`, `REFRESH_SECRET`) in Cloudflare Pages dashboard or via `wrangler pages secret put`.
5. Build & deploy:
   ```bash
   npm run build
   npx wrangler pages deploy dist
   ```

## Optional: Cloudflare Worker Cron for Background Reminders
Pages Functions generates upcoming-test (`1 hour` / `15 min`), low-attendance (`<75%`), and fee reminders lazily when a student logs in or queries `/api/notifications`. If you want proactive push scheduling, deploy a standalone Cloudflare Worker with a `crons = ["*/15 * * * *"]` trigger that calls an internal signed endpoint or queries D1 directly.
