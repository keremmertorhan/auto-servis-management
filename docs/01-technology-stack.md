# 1. Technology Stack & Architectural Justifications

## 1.1 Overview of Selected Stack

| Layer | Selected Technology | Version | Role in System |
|---|---|---|---|
| **Frontend Framework** | Next.js (App Router) + React + TypeScript | Next.js 16.2 / React 19.2 / TS 5 | Server/client rendering, routing, type-safe UI components |
| **Styling** | Tailwind CSS + Custom CSS Variables | Tailwind CSS v4 | Responsive dark-mode dashboard layout and print stylesheet |
| **Frontend Server State** | TanStack Query (React Query) | v5 | Cached server-state synchronization, optimistic UI updates, 5s polling |
| **Backend / API Layer** | Next.js Route Handlers + Decoupled Service Layer | Node.js 22 / TypeScript | REST-style JSON endpoints (`src/app/api/**`) delegating to pure domain/service modules (`src/server/services/**`) |
| **Input Validation** | Zod | v3 | Runtime schema validation and coercion at the API boundary (`src/server/validation.ts`) |
| **Database Engine** | PostgreSQL | 16 (Alpine) | Relational ACID persistence, row-level locking (`FOR UPDATE`), `pg_trgm` indexing |
| **ORM & Migrations** | Prisma ORM | v6 | Type-safe query generation, declarative schema, versioned SQL migrations |
| **Authentication** | Server-side opaque sessions + `bcryptjs` (cost 12) | bcryptjs v3 | Stateful `httpOnly` cookie sessions (`SHA-256` token hash stored in DB) |
| **Containerization** | Docker + Docker Compose | PostgreSQL 16 + Node 22 | Single-command reproducible deployment (`docker compose up --build`) |
| **Testing & Benchmarking** | Vitest + `tsx` benchmark harness | Vitest 3.2 | Unit, integration, concurrency, RBAC security tests, and 10k-row latency benchmarks |

---

## 1.2 Layer-by-Layer Justification & Trade-Offs

### Frontend & Full-Stack Framework: Next.js + TypeScript
- **Justification:** Using TypeScript across frontend, validation, service logic, and database queries (via Prisma-generated types) provides end-to-end compile-time type safety and eliminates schema drift between API payloads and UI components. Next.js App Router consolidates page routing, edge/proxy redirects (`src/proxy.ts`), and API route handlers into a single cohesive codebase.
- **Alternatives Evaluated:** React + Vite SPA paired with a separate Express/NestJS backend; Angular.
- **Trade-Off Accepted:** Coupling frontend and backend inside one Next.js deployment simplifies operations for a single-workshop SME (one build, one container, zero CORS overhead), at the cost of coupling frontend and backend release cycles. Because all business rules reside in framework-agnostic modules under `src/server/services/`, the API layer can be extracted into a standalone Node service if independent scaling becomes necessary.

### Backend Architecture: Decoupled Service Layer Inside a Modular Monolith
- **Justification:** Rather than embedding database queries directly inside Next.js Route Handlers, the backend enforces strict separation of concerns (`HTTP Layer → Service Layer → Prisma/PostgreSQL`). Every authorization check (`authorize`), state-machine guard (`canTransition`), and ACID transaction (`prisma.$transaction`) lives inside `src/server/services/`. This allows integration and concurrency tests to exercise real transactional behavior directly against PostgreSQL without HTTP mocking.
- **Alternatives Evaluated:** Microservices; Serverless Functions with direct DB calls inside route handlers.
- **Trade-Off Accepted:** A modular monolith avoids distributed transaction complexity and network latency between services, which is unnecessary for a workshop with 5–20 staff members.

### Database: Why Relational (PostgreSQL) Over NoSQL (e.g., MongoDB)?
This is a core architectural decision driven by the domain's data integrity requirements:
1. **Strict Referential Integrity:** The workshop domain forms a normalized relational hierarchy: `Location` → `User` / `ServiceJob`, and `Customer` → `Vehicle` → `ServiceJob` → `JobLineItem` → `Invoice` → `InvoiceLine`. Foreign keys with `ON DELETE RESTRICT` guarantee at the database engine level that an invoice or vehicle with active history can never become orphaned.
2. **Multi-Table ACID Transactions:** Issuing an invoice (`issueInvoice`) must atomically: (a) acquire a row-level lock on the job, (b) generate a gap-free sequential invoice number via a locked `invoice_counters` row, (c) copy immutable snapshot lines into `invoices` and `invoice_lines`, (d) transition the job to `INVOICED` and increment `version`, (e) append to `job_status_history`, and (f) record an `audit_logs` entry. PostgreSQL guarantees all-or-nothing atomicity across all six tables.
3. **Row-Level Locking & Partial Indexes:** PostgreSQL supports `SELECT ... FOR UPDATE` for pessimistic concurrency control and partial unique indexes (`CREATE UNIQUE INDEX invoices_one_active_per_job ON invoices (job_id) WHERE status <> 'VOID'`), enforcing financial invariants directly in the storage engine.
4. **Relational Aggregations & Multi-Year Search:** Generating monthly revenue totals, status breakdowns, and cross-branch vehicle service histories relies on relational joins and SQL aggregations. PostgreSQL B-tree composite indexes and `pg_trgm` GIN indexes keep substring searches performant as records accumulate over years.
5. **Trade-Off Accepted:** Schema changes require explicit SQL migrations (`prisma migrate`), sacrificing the schema-less flexibility of document stores (NoSQL) in exchange for strong consistency and enforceable invariants.

### Authentication: Server-Side Opaque Sessions vs. Stateless JWT
- **Justification:** Random 256-bit tokens (`crypto.randomBytes(32)`) are issued upon login; only their `SHA-256` digest is stored in the `sessions` table, while the raw token is sent in an `httpOnly`, `SameSite=Lax` cookie.
- **Why not stateless JWT?** When a technician or receptionist leaves the workshop, an administrator must be able to revoke access immediately (`revokeAllSessions`). Stateless JWTs remain valid until expiry unless paired with a server-side blocklist — which reintroduces database lookups anyway. Furthermore, a leaked database dump containing `SHA-256` session hashes cannot be replayed to hijack active user sessions.
- **Trade-Off Accepted:** Every authenticated request incurs one indexed primary-key lookup on `sessions`. On PostgreSQL, this lookup takes sub-millisecond time and enables sliding 8-hour shift expiration and immediate revocation.

### Frontend State & Defining "Near-Real-Time" Tracking
- **Engineering Clarification:** Strict real-time communication (sub-100ms push) requires persistent bidirectional sockets (WebSockets) or server push streams (SSE). For a workshop coordination board (tracking vehicles moving from *Pending* → *In Progress* → *Waiting Parts* → *Completed*), **near-real-time status propagation** with a deterministic upper bound is sufficient and far more resilient.
- **Selected Mechanism:** TanStack Query (`src/lib/api.ts`) polls active dashboard and job views every **5 seconds** (`POLL_INTERVAL_MS = 5000`), automatically invalidates caches on local mutations, and refetches immediately on browser window focus.
- **Alternatives Evaluated:**
  - *WebSockets (Socket.io / `ws`):* Provides instant push, but Next.js Route Handlers and serverless/container restarts complicate sticky stateful socket connections and require heartbeat/reconnection state management.
  - *Server-Sent Events (SSE):* Lighter than WebSockets for one-way updates, and represents the recommended upgrade path if the workshop scales to multiple branches or high concurrent user counts (paired with Redis Pub/Sub).
- **Trade-Off Accepted:** At 5–15 workshop terminals, 5-second polling generates ~1–3 lightweight `GET` requests per second, well within PostgreSQL capacity, while guaranteeing that any status change is visible across all screens within **≤ 5 seconds**.
