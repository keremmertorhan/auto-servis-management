# 3. System Architecture, Concurrency Control & Scalability

## 3.1 Layered Architecture

The application follows a **4-layer modular monolith architecture** inside Next.js, separating presentation concerns from HTTP transport, business logic, and relational persistence.

```mermaid
flowchart TD
    Browser["Presentation Layer<br/>React Client Pages + TanStack Query (5s polling)"]
    Proxy["Edge / Proxy Guard<br/>src/proxy.ts (optimistic cookie redirect)"]
    API["API Transport Layer<br/>src/app/api/** + src/server/http.ts<br/>CSRF origin check, Server-Timing, error mapping"]
    Validation["Input Boundary<br/>Zod schemas (src/server/validation.ts)"]
    Service["Service & Domain Layer<br/>src/server/services/** + src/server/domain/**<br/>RBAC, state machine, decimal math, locking, audit"]
    ORM["Data Access Layer<br/>Prisma Client (parameterized SQL)"]
    DB[("PostgreSQL 16<br/>Constraints, Partial Indexes, pg_trgm")]

    Browser -->|"HTTP JSON + httpOnly cookie"| Proxy
    Proxy --> API
    API --> Validation
    Validation --> Service
    Service --> ORM
    ORM --> DB
```

**Design Rule:** `src/proxy.ts` performs only an optimistic UX redirect if the `as_session` cookie is absent. **All real authentication (`validateSession`), authorization (`authorize`), and business invariants execute inside the Service Layer**, ensuring direct HTTP/curl/script requests cannot bypass UI restrictions.

---

## 3.2 End-to-End Request Data Flow

The sequence below illustrates a typical authenticated mutation (e.g., adding a line item or updating status), highlighting validation, RBAC, transaction boundaries, and cache synchronization:

```mermaid
sequenceDiagram
    participant UI as React UI (TanStack Query)
    participant HTTP as API Route + http.ts
    participant SVC as Service Layer
    participant DB as PostgreSQL

    UI->>HTTP: POST /api/jobs/:id/status { toStatus, version }
    HTTP->>HTTP: checkOrigin() [CSRF] & validateSession(cookie SHA-256)
    HTTP->>SVC: changeStatus(actor, jobId, body)
    SVC->>SVC: authorize(actor, "job:updateStatus") & parse Zod schema
    SVC->>DB: BEGIN TRANSACTION
    SVC->>DB: SELECT job (check locationId & technicianId ownership)
    SVC->>SVC: canTransition(job.status, toStatus)
    SVC->>DB: UPDATE service_jobs SET status=..., version=version+1 WHERE id=... AND version=expected
    alt 0 rows updated
        DB-->>SVC: count = 0
        SVC-->>HTTP: ConflictError (409 VERSION_CONFLICT)
        HTTP-->>UI: 409 JSON → Banner + queryClient.invalidateQueries()
    else 1 row updated
        SVC->>DB: INSERT job_status_history + INSERT audit_logs
        SVC->>DB: COMMIT
        HTTP-->>UI: 200 OK (Server-Timing header) → Invalidate job & dashboard queries
    end
```

---

## 3.3 Security Implementation

1. **Password Storage (`src/server/auth/password.ts`):** Passwords are hashed with `bcryptjs` (work factor `12`). Unknown usernames still execute `verifyAgainstDummy()` so failed logins take uniform time, preventing username enumeration via timing side-channels.
2. **Brute-Force Throttling (`src/server/services/authService.ts`):** Tracks consecutive failed attempts per normalized username (`5` attempts within a `15`-minute window → `429 Too Many Requests`).
3. **Session Security (`src/server/auth/session.ts`):** Generates `32` random bytes (`base64url`), stores only `SHA-256(token)` in PostgreSQL `sessions`, sets `httpOnly`, `SameSite=Lax`, `Path=/` (and `Secure` in HTTPS production), and implements 8-hour sliding expiration plus immediate deactivation checks (`user.isActive`).
4. **CSRF Protection (`src/server/http.ts`):** Every mutating HTTP method (`POST`, `PUT`, `PATCH`, `DELETE`) verifies that the browser `Origin` header matches the server `Host` / `X-Forwarded-Host` header, reinforcing `SameSite=Lax`.
5. **SQL Injection & Input Validation:** All inputs are strictly typed and validated via Zod (`src/server/validation.ts`) before reaching Prisma's parameterized queries. Raw SQL in `issueInvoice` uses Prisma tagged template literals (`$queryRaw\`...\``), which bind parameters safely.
6. **Financial Record Protection:** Technicians have zero `invoice:*` or `job:overridePrice` permissions. They cannot invent custom prices, modify catalogue prices (`addLineItem` overwrites `unitPrice` from the `parts` table when `!mayOverridePrice`), view invoice totals, or alter an `INVOICED` job.

---

## 3.4 Concurrency Control: Technician Update vs. Admin Invoice Generation

Directly answering the supervisor's scenario: *"How will your system handle data consistency if a technician updates a job status at the exact same moment the administrator generates an invoice for that same job?"*

AutoServis Pro combines **Optimistic Concurrency Control (OCC)** for regular job updates with **Pessimistic Row-Level Locking (PCC)** for invoice generation:

```mermaid
sequenceDiagram
    participant T as Technician (loaded v=3)
    participant A as Administrator
    participant S as Service Layer
    participant DB as PostgreSQL (service_jobs row v=3, COMPLETED)

    par Simultaneous requests arrive
        A->>S: POST /api/jobs/:id/invoice
        T->>S: POST /api/jobs/:id/status { toStatus: IN_PROGRESS, version: 3 }
    end

    Note over S,DB: Case 1: Admin acquires pessimistic lock first
    S->>DB: BEGIN; SELECT ... FROM service_jobs WHERE id = :id FOR UPDATE
    Note over DB: Row is locked; Technician's UPDATE blocks or reads after commit
    S->>DB: Lock invoice_counters FOR UPDATE → next INV-2026-000001
    S->>DB: INSERT invoice + invoice_lines (snapshot)
    S->>DB: UPDATE service_jobs SET status='INVOICED', version=4
    S->>DB: COMMIT (releases row lock)

    Note over S,DB: Technician transaction now executes
    S->>DB: UPDATE service_jobs SET status='IN_PROGRESS', version=4 WHERE id=:id AND version=3
    DB-->>S: 0 rows matched (version is now 4, status is INVOICED)
    S-->>T: 409 Conflict (VERSION_CONFLICT) — UI reloads fresh INVOICED job
```

**Why this dual strategy works:**
- If the **Admin locks first**, the invoice is committed with exact line items, `version` becomes `4`, and the technician's concurrent update matches 0 rows and cleanly receives `409 Conflict`.
- If the **Technician updates first** (reopening the job to `IN_PROGRESS` before the invoice acquires `FOR UPDATE`), the invoice transaction reads `status = 'IN_PROGRESS'` under `FOR UPDATE` and rejects invoicing with `409 INVALID_STATE` (`Only completed jobs can be invoiced`).
- As a final defence-in-depth layer, PostgreSQL enforces `CREATE UNIQUE INDEX invoices_one_active_per_job ON invoices (job_id) WHERE status <> 'VOID'`, making double-invoicing physically impossible even under concurrent double-clicks (`TC-CONC-05`).

---

## 3.5 Scalability Analysis: Growing from 1 Location to 5 Locations

Directly answering the supervisor's scenario: *"If the workshop grows from one location to five, which parts of your current architecture would break first, and how would you redesign them to handle that scale?"*

1. **Multi-Tenant Data Isolation (Proactively Mitigated):**
   - *Risk if omitted:* Workshops share each other's queues and dashboards.
   - *Current Design:* `locations` table and `service_jobs.location_id` + `users.location_id` foreign keys are already built into every job and dashboard query (`scopedWhere(actor)` in `jobService.ts`, verified by `TC-LOC-01`). Only super-admin cross-branch reporting would need an explicit `locationId` selector.
2. **In-Memory Login Throttler (First Component to Break Under Horizontal Scaling):**
   - *What breaks:* `failedAttempts` in `src/server/services/authService.ts` is stored in Node process memory (`Map`). With 5 branches behind a load balancer running multiple Next.js replicas, an attacker could make 5 guesses per replica before triggering lockout.
   - *Redesign:* Move rate-limiting counters to a shared **Redis** store (`INCR` + `EXPIRE`), which is already outside the relational transaction path.
3. **5-Second HTTP Polling Load (Second Bottleneck as Concurrent Clients Grow):**
   - *What breaks:* With 5 branches × ~10 concurrent terminals (50 clients), 5-second polling generates ~10 req/s of mostly unchanged dashboard/job queries. At 50+ branches, constant polling wastes DB CPU.
   - *Redesign:* Replace polling with **Server-Sent Events (SSE)** backed by **Redis Pub/Sub**, emitting invalidation events scoped per `location_id` only when a job mutates.
4. **PostgreSQL Connection Pool Exhaustion:**
   - *What breaks:* Multiple Next.js replicas each opening default Prisma connection pools against one PostgreSQL instance can exceed `max_connections` (default 100).
   - *Redesign:* Place **PgBouncer** (transaction pooling) in front of PostgreSQL and add a **read replica** for heavy historical/reporting queries (`dashboardService`, `listInvoices`), while keeping `FOR UPDATE` writes on the primary node.
5. **Stateless Application Tier (Already Ready):**
   - Because sessions are stored in PostgreSQL (`sessions` table) rather than server RAM, multiple Next.js application containers can already run behind an NGINX/cloud load balancer without sticky sessions.
