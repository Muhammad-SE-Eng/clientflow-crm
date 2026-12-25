# ClientFlow CRM

**[Try the live demo](https://clientflow-crm-nu.vercel.app/?demo=1)** · [Sign in or create a workspace](https://clientflow-crm-nu.vercel.app/) · [Architecture & REST API](ARCHITECTURE.md)

ClientFlow helps sales teams track a customer from the first enquiry to a closed deal. Each organization has its own contacts, pipeline, follow-up tasks and reports. People who work across teams can switch workspaces with one account.

[![ClientFlow overview showing open pipeline value, won revenue, deals by stage and upcoming tasks](screenshots/overview.png)](https://clientflow-crm-nu.vercel.app/?demo=1)

## Explore the demo

The public demo opens **without registration** in a read-only workspace. Its fictional records use a fixed reporting date so the same sales history remains available to every visitor.

1. Open [Contacts](https://clientflow-crm-nu.vercel.app/?demo=1#contacts), search for **Amina Shah** and open her record to see the linked company and opportunity.
2. Find **Website redesign** in the [sales pipeline](https://clientflow-crm-nu.vercel.app/?demo=1#pipeline). Each column shows the number and total value of deals at that stage.
3. Open [Reports](https://clientflow-crm-nu.vercel.app/?demo=1#reports). The sample team won four deals and lost two, giving a **66.7% win rate**. Open deals are excluded from that calculation.

### Sales pipeline

[![Six sales stages from New Opportunity to Closed Lost, with values and owners on each deal card](screenshots/pipeline.png)](https://clientflow-crm-nu.vercel.app/?demo=1#pipeline)

| Contact directory | Sales reports |
| --- | --- |
| [![Search and filter customer contacts by status and owner](screenshots/contacts.png)](https://clientflow-crm-nu.vercel.app/?demo=1#contacts) | [![Revenue, lead conversion by source, deal outcomes and team performance](screenshots/reports.png)](https://clientflow-crm-nu.vercel.app/?demo=1#reports) |

## Working in a private workspace

Create a workspace to try editing records. A useful first exercise is to qualify a lead, convert it, move the resulting deal to **Closed Won** and check how the revenue figure changes.

| Workflow | What the team can do |
| --- | --- |
| Customer management | Link contacts to companies, add notes, search across records and update contact statuses in bulk. |
| Sales | Assign leads, convert qualified leads, reorder stages and move deals by dragging a card or using its stage menu. |
| Follow-ups | Assign tasks, filter personal or team workloads, flag overdue work and review activity history. |
| Reporting | Compare 30, 90 and 365-day periods, review results by owner and export team performance or a filtered page of records to CSV. |
| Administration | Invite teammates with expiring links, manage Admin, Member and Viewer roles, and suspend access. |

## Engineering decisions

- **Tenant isolation.** The [API handlers](src/server/api.ts) check active membership inside each workspace transaction. Composite foreign keys in the [Prisma schema](prisma/schema.prisma) prevent cross-organization record links.
- **Lead conversion.** A [single transaction](src/server/records.ts) links the company and contact, creates the opportunity and records the conversion. A conditional update prevents duplicate conversions.
- **Dashboard performance.** The [report query](src/server/reports.ts) combines 17 database calls into one parameterized PostgreSQL statement. The widgets share a consistent snapshot, and the database sums monetary values as decimals. The deployed functions and database run in Singapore.
- **Public access.** The [demo migration](prisma/migrations/003_public_demo/migration.sql) creates a dedicated fictional workspace. The public API fixes the workspace on the server, allows selected reads and rejects writes.

| Layer | Technology |
| --- | --- |
| Interface | Next.js App Router, React, TypeScript, Tailwind CSS, SWR, Recharts, Lucide |
| Server | Next.js REST route handlers, Auth.js credentials, bcrypt, Zod |
| Data and hosting | PostgreSQL, Prisma, Neon, Vercel |
| Verification | Vitest, Playwright, ESLint, TypeScript |

## Run locally

Use Node.js 24, npm 11, Docker Compose v2, Bash and OpenSSL. Run the following on a fresh checkout. The setup creates a private local environment file and starts PostgreSQL 17 on port 5432.

```bash
git clone https://github.com/Muhammad-SE-Eng/clientflow-crm.git
cd clientflow-crm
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

docker compose up -d db
until docker compose exec -T db pg_isready -h 127.0.0.1 -U postgres; do sleep 1; done
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Try Live Demo** or register a new account. The migrations include the read-only demo. For a separate editable local dataset, run `npm run db:seed` and sign in as `reviewer@northstar.example` with the generated `DEMO_PASSWORD`. Repeating the seed preserves existing edits.

Keep `.env` private. See [.env.example](.env.example) for the variable names.

## Tests and production build

Create the local test database once. The [test configuration](tests/database.ts) requires a loopback PostgreSQL URL ending in `/clientflow_test`. Use a disposable local database and keep production credentials out of the test environment.

```bash
docker compose exec -T db createdb -U postgres clientflow_test
set -a
source .env
set +a
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest covers [tenant boundaries and sales logic](tests/data.test.ts) and [role permissions](tests/permissions.test.ts). Playwright starts the built app on port 3187 to exercise [sales workflows and separate browser sessions](tests/crm.spec.ts) and [guest access](tests/demo.spec.ts). Run `npm run start` to serve the production build locally.

## Deploy to Vercel with Neon

1. Import the repository using the Next.js preset, Node.js 24 and `npm ci`. Use a separate Neon database for each environment.
2. Set `DATABASE_URL` to Neon's pooled connection URL. Set `NEXTAUTH_URL` to the exact HTTPS origin and generate an independent `NEXTAUTH_SECRET` with `openssl rand -hex 32`.
3. For the portfolio deployment, set `DIRECT_URL` to the direct database connection and use the build command below. It applies pending migrations before compiling the app.

```bash
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy && npm run build
```

The [Vercel configuration](vercel.json) selects Singapore. Choose a function region near your database if hosting elsewhere. Keep production secrets out of preview deployments. For a separate release process, run migrations in a trusted job with a dedicated migration role and use `npm run build` on Vercel.

## Current scope

Each workspace has one configurable pipeline and one reporting currency. Active members can see the workspace's CRM records. Assignment determines responsibility. Invitations use privately shared links that expire after 48 hours. Automated invitation emails, password recovery and MFA are outside the current release.
