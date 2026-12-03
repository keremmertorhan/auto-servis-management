# 2. System Requirements Specification

## 2.1 Functional Requirements (FR)

| ID | Category | Requirement | Verification |
|---|---|---|---|
| **FR-01** | Auth & Access | Users authenticate with username and password against bcrypt hashes (`cost = 12`); failed logins return a generic error and are throttled after 5 failed attempts in 15 minutes. | TC-AUTH-01..03 |
| **FR-02** | Session Lifecycle | Valid logins create a server-side session (`8h` sliding TTL) stored as a `SHA-256` hash and delivered via `httpOnly`, `SameSite=Lax` cookie; logout/revocation invalidates immediately. | TC-AUTH-04..05 |
| **FR-03** | RBAC Enforcement | Every API and service operation enforces the Role-Permission Matrix (`ADMIN`, `RECEPTIONIST`, `TECHNICIAN`) server-side, returning `403 Forbidden` on unauthorized attempts. | TC-RBAC-01..07 |
| **FR-04** | Customer Management | Admins and receptionists can create, update, and search customers by name, phone, or email with pagination. | API & UI |
| **FR-05** | Vehicle Management | Admins and receptionists can register vehicles linked to an existing customer, enforcing unique license plates and optional unique 17-char VINs. | API & UI |
| **FR-06** | Vehicle Service History | Any authorized staff member can view a vehicle's complete chronological service history across locations; invoice details are hidden from technicians. | TC-HIST-01, TC-RBAC-06 |
| **FR-07** | Job Intake & Assignment | Receptionists and admins can open a new `ServiceJob` (initial status `PENDING`, mileage optional) and assign/reassign an active technician in the same workshop location. | TC-JOB-01 |
| **FR-08** | Job State Machine | Job statuses follow a strict finite state machine (`PENDING` → `IN_PROGRESS` ↔ `WAITING_PARTS` → `COMPLETED`, or `CANCELLED`); manual transition to `INVOICED` is prohibited. | TC-JOB-02 |
| **FR-09** | Object-Level Scoping | Technicians can only modify status or line items on jobs assigned to them; users of one location cannot access jobs of another location. | TC-JOB-03, TC-LOC-01 |
| **FR-10** | Job Line Items & Pricing | Editable jobs accept `PART` and `LABOR` line items from the catalogue, copying unit price at insertion time; only `ADMIN` may enter custom prices or override catalogue prices. | TC-JOB-04, TC-RBAC-03..04 |
| **FR-11** | Optimistic Concurrency | Every job mutation requires the client's `version`; stale updates are rejected with `409 VERSION_CONFLICT` rather than silently overwriting another user's changes. | TC-CONC-01..02 |
| **FR-12** | Atomic Invoice Issuing | Only `ADMIN` can issue an invoice for a `COMPLETED` job with ≥ 1 line item. Issuing locks the job row (`SELECT ... FOR UPDATE`), generates a gap-free `INV-YYYY-NNNNNN` number, snapshots lines and VAT (`20%` default), and moves the job to `INVOICED`. | TC-INV-01..03, TC-CONC-03..05 |
| **FR-13** | Invoice Immutability | Once issued, invoice line items and totals cannot be edited; `INVOICED` jobs cannot accept further line item or status edits. | TC-INV-04 |
| **FR-14** | Payment & Voiding | Admins can mark an `ISSUED` invoice as `PAID`, or `VOID` an unpaid `ISSUED` invoice with a mandatory reason (keeping the voided record and reopening the job to `COMPLETED`). | TC-INV-05..06 |
| **FR-15** | Status History & Audit | Every job status transition appends to `job_status_history`; every mutating operation writes an immutable record to `audit_logs` within the same transaction. | TC-INV-07 |
| **FR-16** | Live Dashboard | Dashboard displays active jobs, daily completions, customer/vehicle counts, status distribution, and (for admins only) monthly revenue and unpaid invoice totals. | TC-RBAC-06 |

### Explicit Scope Boundaries (Aligned with Chapter 1)
Outside scope for this BEng release: native mobile apps, third-party payment gateway or tax-authority API integrations, automated SMS/email customer notifications, and real-time spare-parts warehouse inventory procurement.

---

## 2.2 Non-Functional Requirements (NFR)

| ID | Category | Quantitative Target | Architectural Mechanism | Verification Method |
|---|---|---|---|---|
| **NFR-01** | Performance (Reads) | Filtered job list & substring search over **10,000 jobs** achieves **p95 ≤ 500 ms**; vehicle history retrieval achieves **p95 ≤ 250 ms**. | Composite B-tree indexes (`(location_id, status)`, `(vehicle_id, created_at)`) and `pg_trgm` GIN indexes on plate/name. | `scripts/benchmark.ts` (30 runs per query on 10k-row PostgreSQL dataset) |
| **NFR-02** | Performance (Writes) | Issuing an invoice with **25 line items** inside a full ACID transaction (`FOR UPDATE` + counter lock + audit log) completes in **p95 ≤ 1,000 ms**. | Single PostgreSQL transaction with targeted row locks and bulk nested line creation. | `scripts/benchmark.ts` (30 runs on 25-line-item jobs) |
| **NFR-03** | Responsiveness (Near-Real-Time) | A job status change made by one user becomes visible on other connected clients within **≤ 5 seconds**. | TanStack Query polling (`POLL_INTERVAL_MS = 5000`) + cache invalidation on focus/mutation. | Design & UI configuration (`src/lib/api.ts`) |
| **NFR-04** | Security (Authentication) | Passwords are never stored in plaintext (`bcrypt` cost 12); session tokens are 256-bit random values hashed with `SHA-256`; cookies use `httpOnly` + `SameSite=Lax`. | `src/server/auth/password.ts`, `src/server/auth/session.ts`, CSRF Origin check in `src/server/http.ts`. | Automated security suite (`TC-AUTH-01..05`) |
| **NFR-05** | Security (Authorization) | Unauthorized role actions (e.g., technician accessing invoices or custom pricing) are rejected with **HTTP 403** at the service layer (`100%` enforcement). | Central `authorize()` matrix in `src/server/auth/permissions.ts`; server-side financial redaction. | Automated RBAC suite (`TC-RBAC-01..07`) & live HTTP smoke test |
| **NFR-06** | Data Integrity & Concurrency | **0 lost updates** under concurrent edits and **0 duplicate/gapped invoice numbers** under parallel invoice generation. | Optimistic locking (`version` column) + Pessimistic locking (`SELECT ... FOR UPDATE`) + partial unique DB index `invoices_one_active_per_job` + SQL `CHECK` constraints. | Concurrent race suite (`TC-CONC-01..05`) |
| **NFR-07** | Financial Accuracy | **0 floating-point rounding drift** in monetary subtotals, taxes, and invoice totals. | `DECIMAL(10,2)` / `DECIMAL(12,2)` in PostgreSQL paired with `Prisma.Decimal` half-up commercial rounding (`src/server/domain/money.ts`). | Unit tests (`domain.test.ts`) |
| **NFR-08** | Auditability | **100%** of CUD operations, status changes, and invoice actions produce an atomic audit entry tied to `user_id` and timestamp. | `audit()` helper invoked inside every mutating `prisma.$transaction`. | Integration tests (`TC-INV-07`) |
| **NFR-09** | Portability | Full application + database boots from a clean state with a single command (`docker compose up --build`) with zero manual DB setup. | Multi-stage `Dockerfile`, `docker-compose.yml` healthcheck, automated `prisma migrate deploy && tsx prisma/seed.ts`. | Clean Docker Compose build & `/api/health` smoke test |
| **NFR-10** | Maintainability | Core domain rules (`money`, `jobStatus`, `permissions`) are pure, unit-tested TypeScript functions decoupled from Next.js HTTP handlers. | Layered folder structure (`src/server/domain/`, `src/server/services/`, `src/app/api/`). | `npm run typecheck` + `npm run lint` + `npm test` |

---

## 2.3 Role-Based Access Control (RBAC) Matrix

Defined as the single source of truth in `src/server/auth/permissions.ts`:

| Permission | `ADMIN` | `RECEPTIONIST` | `TECHNICIAN` |
|---|:---:|:---:|:---:|
| `customer:read` / `vehicle:read` / `job:read` | ✅ | ✅ | ✅ |
| `customer:write` / `vehicle:write` | ✅ | ✅ | ❌ |
| `job:create` / `job:assign` | ✅ | ✅ | ❌ |
| `job:updateStatus` / `job:editItems` | ✅ | ✅ *(no)* ❌ | ✅ *(assigned jobs only)* |
| `job:overridePrice` (custom price/item) | ✅ | ❌ | ❌ |
| `invoice:read` | ✅ | ✅ | ❌ |
| `invoice:issue` / `invoice:markPaid` / `invoice:void` | ✅ | ❌ | ❌ |
| `report:revenue` / `audit:read` | ✅ | ❌ | ❌ |
