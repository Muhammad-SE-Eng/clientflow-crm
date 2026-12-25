# ClientFlow architecture

## Request flow

```mermaid
flowchart LR
  B[Browser] --> P[Next proxy and nonce CSP]
  P --> S[App Router server page]
  P --> A[Auth.js]
  P --> R[REST handlers]
  S --> U[Session and user version]
  A --> U
  R --> U
  U --> M[Membership and capabilities]
  M --> T[Transactional services]
  T --> D[(PostgreSQL via Prisma)]
```

The server page resolves the current account before rendering the workspace. Client components handle hash navigation, forms, the board and charts. The workspace query selects a membership after server lookup. SWR keys include the organization. Successful writes trigger revalidation. Board moves wait for the server.

Registration hashes the password with bcrypt at cost 12 and atomically creates the account and workspace or consumes an invitation. Credentials accept 12 or more characters up to 72 UTF-8 bytes. Auth.js uses encrypted JWT session cookies with an eight-hour maximum age and its own CSRF flow. No provider Account or database Session table is required. A password change increments the user version to invalidate earlier sessions.

The proxy issues a per-request script nonce. Production scripts use self and the nonce. Inline styles support chart positioning. Custom writes require JSON and an Origin matching NEXTAUTH_URL. PostgreSQL upserts count attempts in fixed ten-minute windows across instances. Buckets use hashed keys. Login limits include email and proxy address. Invitations store only SHA-256 digests of 32 random bytes and check email, expiry and single consumption.

## Data and access

```mermaid
erDiagram
  User ||--o{ Membership : joins
  Organization ||--|{ Membership : grants
  Organization ||--o{ Invitation : issues
  Organization ||--|| Pipeline : initializes
  Pipeline ||--|{ Stage : orders
  Stage ||--o{ Deal : classifies
  Company o|--o{ Contact : employs
  Company o|--o{ Lead : attracts
  Company o|--o{ Deal : negotiates
  Contact o|--o{ Deal : represents
  Lead o|--o| Deal : converts
  Membership ||--o{ Task : owns
  Membership ||--o{ Activity : acts
  Membership ||--o{ AuditLog : administers
  Membership ||--o{ Note : writes
  Deal o|--o{ Task : schedules
```

The diagram shows principal application relationships. See prisma/schema.prisma for all optional links. Membership is unique per organization and user. Owners of CRM records are memberships. Each scoped relation uses a composite foreign key with orgId, so even an otherwise valid foreign ID fails. Tasks may reference contacts, deals or leads. Notes reference one parent selected by the handler. Activities and audits keep historical target IDs after deletions. The service removes attached notes when deleting a record and rejects deletion while dependent business records remain.

| Capability | Owner | Admin | Member | Viewer |
|---|---|---|---|---|
| Read CRM, search, activity, reports, CSV | Yes | Yes | Yes | Yes |
| Write CRM, add notes, assign, convert, move, complete | Yes | Yes | Yes | No |
| Delete CRM records | Yes | Yes | No | No |
| Manage stages and view audit | Yes | Yes | No | No |
| Invite, suspend and change Member or Viewer roles | Yes | Yes | No | No |
| Grant or manage Admin access | Yes | No | No | No |
| Change workspace, currency and time zone | Yes | No | No | No |

Owners cannot be demoted or suspended. All users manage their own profile, create independent organizations and accept valid invitations. A viewer cannot write CRM data. An active membership is resolved inside each scoped serializable transaction. URL IDs never authorize operations. Strict schemas reject extra fields. Prisma parameterizes data queries, including tagged SQL for calendar boundaries. CSV cells are quoted and formula prefixes neutralized.

## REST contract

Auth.js owns /api/auth/*. POST /api/register accepts name, email, password and either organization or token. PATCH /api/profile takes name, compact and optionally current and password. GET /api/organizations lists active memberships. POST creates with organization or joins with token. The remaining paths are relative to /api/organizations/{orgId}.

| Path | Methods and inputs |
|---|---|
| /meta | GET membership, team, stage order and personal due count |
| /contacts, /companies, /leads, /deals, /tasks | GET page, POST create |
| /{collection}/{id} | GET record and associations, PATCH full editable fields, DELETE as manager |
| /{collection}/{id}/notes | POST text |
| /contacts/bulk | PATCH ids and status for up to 15 contacts |
| /leads/{id}/convert | POST optional contactId and companyName when a company is needed |
| /pipeline | GET page of cards and aggregate totals |
| /search | GET q, at most five matches per type |
| /reports | GET days of 30, 90 or 365, optional format=csv |
| /activity, /audit | GET page of 25 events |
| /settings | PATCH name, currency and timezone |
| /members/{id} | PATCH role or active |
| /invitations, /invitations/{id} | POST email and role, DELETE by ID |
| /stages, /stages/{id} | POST name, PATCH name and zero-based position |

Example with an authenticated same-origin session. The server looks up the new stage and derives the outcome.

```http
PATCH /api/organizations/org123/deals/deal456
Origin: https://crm.example
Content-Type: application/json

{"stageId":"stage789"}
```

The response includes the updated record inside data. Task completion similarly accepts only status set to Completed. For an empty GET /contacts?q=lee&page=1 the complete response is `{"data":{"rows":[],"total":0}}`. List queries accept owner, status (industry for companies), sort, dir and format=csv. Page numbers begin at 1. Default sort is createdAt descending. Field definitions in src/lib/records.ts are the contract for full submissions. Submit dates as YYYY-MM-DD, amounts as decimal strings and probability as an integer.

POST returns 201. Other successes return 200. An example 403 is `{"error":"Permission denied"}`. Other statuses include 400 invalid data, 401 missing session, 404 missing scoped record, 405 unsupported operation, 409 conflict, 413 size, 415 media type, 429 throttled and 500 unexpected error. Refresh before retrying a concurrent write.

## Workflow and metric definitions

Lead conversion requires Qualified status. A single transaction resolves or creates the company and contact, creates an opportunity in the first open stage, conditionally updates the lead and writes activity. Competing conversions cannot both commit.

Current counts cover all contacts, New/Contacted/Qualified leads and Open deals. Pipeline value sums open deals without weighting. Stage counts include closed deals. Upcoming tasks include overdue items first. The reminder count is personal and includes today. Sales periods start at local midnight in the organization's time zone and include today. Won revenue sums currently Won deals closed in that period. Win rate is wins divided by wins plus losses, returning zero without decisions. Changing outcome replaces the close time and reopening clears it. Historical reports therefore reflect current outcomes. Owner performance uses current assignment. Lead source conversion measures currently converted leads among those created in the period. Decimal aggregation happens in PostgreSQL. Chart coordinates use numeric conversions.

## Verification strategy

Vitest checks validation, capabilities and transactional behavior against isolated PostgreSQL. Playwright exercises a production build and separate browser sessions through the public endpoints. The [CI workflow](.github/workflows/ci.yml) runs on pushes and pull requests. The [browser tests](tests/crm.spec.ts) cover the sales workflow, workspace switching, invitation permissions and access revocation. See the [test setup](README.md#tests-and-local-production-build) to reproduce these checks.
