# ClientFlow CRM

ClientFlow gives each business its own contacts, companies, opportunities, lead conversions, tasks and reports. One account can switch between teams. The responsive workspace includes global search, notes, activity, a configurable Kanban board with drag and keyboard controls, CSV exports and role-based settings.

Built with Next.js App Router, React, strict TypeScript, Tailwind, Geist, Lucide, SWR and Recharts. Auth.js credentials, Zod, Prisma and PostgreSQL power the REST handlers. See [architecture and API](ARCHITECTURE.md).

## Deploy from GitHub with Vercel and Neon

1. Import the repository into Vercel with the Next.js preset. Select the directory containing package.json as the project root.
2. Create a Neon PostgreSQL database. In Vercel's Production environment, set `DATABASE_URL` to the pooled URL and `DIRECT_URL` to the direct URL. Keep both private.
3. Set `NEXTAUTH_SECRET` to a random secret of at least 32 bytes and `NEXTAUTH_URL` to the exact HTTPS origin of the project. Verify the assigned domain after deployment and redeploy if the origin changed.
4. For a portfolio deployment, use `npm ci` for installation and the following build command to apply migrations before building. Configure separate database credentials for any preview deployments.

```bash
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy && npm run build
```

Register a new account on the live site. Use fictional data for a public demonstration. For a separate migration job and stricter credential isolation, see [managed deployment](#vercel-and-managed-postgresql).

## Local setup

Use Node 24, npm 11, Docker Compose v2 and OpenSSL. From the repository root, run these commands in Bash on a fresh checkout. They generate local secrets and start a persistent PostgreSQL 17 container on loopback. Keep existing environment files when upgrading.

```bash
npm ci
npx prisma generate
umask 077
dbpass=$(openssl rand -hex 20)
cat > .env <<ENV
POSTGRES_PASSWORD=$dbpass
DATABASE_URL=postgresql://postgres:$dbpass@127.0.0.1:5432/clientflow
TEST_DATABASE_URL=postgresql://postgres:$dbpass@127.0.0.1:5432/clientflow_test
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=$(openssl rand -hex 32)
DEMO_PASSWORD=$(openssl rand -hex 16)
ENV
docker compose up -d --wait
until docker compose exec -T db pg_isready -h 127.0.0.1 -U postgres; do sleep 1; done
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000 using that exact origin. Register for a blank workspace, or use **reviewer@northstar.example** and the locally generated DEMO_PASSWORD in .env. The seed creates Northstar Studio once. Running it again preserves edits and the original password. It requires the local clientflow database. Never provision that account on a public service.

Try qualifying a lead, converting it, moving the resulting deal to Closed Won, then checking Overview. Invite a colleague from Settings by privately sharing the generated single-use link. New users register with the invited email. Existing users sign in through that link and accept. Links expire in 48 hours. Generating another for the same address replaces the previous link.

## Tests and local production build

Create the disposable database once. Run the remaining checks after each change. Use a separate terminal or stop the dev server before building.

```bash
docker compose exec -T db createdb -U postgres clientflow_test
set -a
source .env
set +a
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
npm run start
```

Tests require a loopback PostgreSQL URL ending in /clientflow_test without query options. Never point it at a production tunnel. Vitest uses unique tenants. Playwright starts the built app on port 3187 with a fresh secret. Set CHROMIUM_PATH to a system Chromium executable to skip the browser download. Test data persists in the isolated database. Repeated quick runs can hit the same 10-minute signup throttle. The GitHub Actions workflow uses a fresh service per job.

Use `npx prisma migrate dev --name change_name` only against a development database when authoring migrations. Review SQL and commit migrations. Apply reviewed changes with `npm run db:migrate`. No reset is needed.

## Vercel and managed PostgreSQL

1. Provision a separate PostgreSQL database per environment with TLS, backups and a restore plan. Choose a region close to the Node functions. Use a least-privilege runtime role and a separate migration role. Size the connection pool for the provider's limits.
2. Import this directory as a Next.js project. Use Node 24, `npm ci` and `npm run build`. Configure DATABASE_URL with the provider's Prisma-compatible pooled connection string. Set NEXTAUTH_URL to the canonical HTTPS origin and NEXTAUTH_SECRET to an independent random 32-byte or longer secret. Credentials are the only provider. No OAuth registration is needed.
3. In a trusted release job set DATABASE_URL to the direct migration connection and run `npm run db:migrate` once before promoting the app. Keep the direct URL out of the client and preview environments. Do not seed, pass demo secrets, or supply test credentials to production.
4. Use separate preview origins and data. Ensure proxy headers overwrite client-supplied X-Real-IP, require HTTPS, restrict request sizes, redact invitation URLs in logs, and configure registration abuse controls. Verify secure cookies, sign-in, role changes, CSP, exports and tenant isolation in staging. Monitor errors, rate limits, pool pressure and backup restores before real use.

## Scope and limits

- One configurable sales pipeline per workspace. Stage outcomes are fixed. Change a deal's stage to win, lose or reopen it. Reporting currency locks while leads or deals exist. Values support two fractional digits.
- All active team members see the workspace's CRM data. Assignment is responsibility, not a separate visibility rule. Suspension preserves attribution. Owner transfers, automatic invitation emails, email verification, password recovery and MFA are outside this build.
- CSV record exports cover the filtered page. The team CSV covers the selected period. Details show the latest 50 notes, events and records per related type. The board pages 100 cards at a time with totals across all pages. The source chart shows the top six with all groups listed below.
- Activity can include record names. Establish a retention policy before processing personal data. Browser checks cover Chromium. Independent accessibility, load, security and production operations reviews are outstanding.
