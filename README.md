# AutoServis Pro — Web-Based Workshop Management System

> **Bachelor's Thesis Project (BEng Software Development)**  
> **Author:** Kerem Mert Orhan (Student No: 97337)  
> **Institution:** WSB Merito University  
> **Supervisor:** dr Przemysław Żarnecki  
> **Topic:** *Design and Implementation of a Web-Based Management System for a Small Business*

---

## Overview

AutoServis Pro is a layered, full-stack web application engineered for small automotive service workshops. Moving beyond basic CRUD screens, the system enforces relational integrity in PostgreSQL, server-side Role-Based Access Control (RBAC), optimistic + pessimistic concurrency control, immutable financial invoicing with gap-free numbering, and near-real-time status synchronization across workshop terminals.

---

## Key Engineering Features

- **PostgreSQL 16 + Prisma ORM (3NF + Controlled Snapshot Denormalization):** Normalized schema across 13 tables (`Location`, `User`, `Session`, `Customer`, `Vehicle`, `Part`, `ServiceJob`, `JobLineItem`, `JobStatusHistory`, `Invoice`, `InvoiceLine`, `InvoiceCounter`, `AuditLog`) with database-level `CHECK` constraints, a partial unique index preventing duplicate active invoices per job, and `pg_trgm` GIN indexes for fast multi-year search.
- **Server-Side Authentication & RBAC:** `bcryptjs` (cost 12) password hashing, timing-safe unknown-user login, brute-force throttling (5 attempts / 15 min), opaque 256-bit sessions (`SHA-256` hashed in DB, `httpOnly` + `SameSite=Lax` cookies), CSRF origin validation, and strict server-side permission checks across `ADMIN`, `RECEPTIONIST`, and `TECHNICIAN` roles.
- **Concurrency Control:** Optimistic locking (`version` column returning `409 Conflict` on stale updates) paired with PostgreSQL pessimistic row locks (`SELECT ... FOR UPDATE`) during invoice generation and gap-free invoice counter increments.
- **Near-Real-Time Updates:** TanStack Query polls job queues and dashboards every 5 seconds (`POLL_INTERVAL_MS = 5000`), keeping workshop screens synchronized without WebSocket state complexity.
- **Immutable Financial Trail:** Issued invoices snapshot line descriptions/prices at billing time, restrict edits (`INVOICED` terminal job state), support audited voiding (`VOID`), and record all state changes in `audit_logs`.

---

## Documentation (`docs/`)

| Document | Contents |
|---|---|
| [Chapter 1 Draft](docs/chapter1_draft.md) | Thesis introduction, problem statement, objectives, and scope |
| [01 — Technology Stack](docs/01-technology-stack.md) | Stack justification, PostgreSQL vs NoSQL rationale, near-real-time trade-offs |
| [02 — Requirements](docs/02-requirements.md) | Functional (`FR-01..FR-16`) & Non-Functional (`NFR-01..NFR-10`) specs, RBAC matrix |
| [03 — System Architecture](docs/03-system-architecture.md) | Layered architecture, data flow, security, concurrency & 5-location scalability analysis |
| [04 — Database Design](docs/04-database-design.md) | 13-table ERD, 3NF normalization, snapshot denormalization, SQL constraints & indexes |
| [05 — Test & Evaluation Plan](docs/05-test-and-evaluation-plan.md) | 39 automated UAT/concurrency/security tests and 10,000-row benchmark results |

---

## Quick Start (Docker Compose — Recommended)

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up --build
```

The container automatically runs database migrations (`prisma migrate deploy`), seeds initial workshop accounts and sample data, and starts the server at **http://localhost:3000**.

### Demo Accounts

| Role | Username | Password | Capabilities |
|---|---|---|---|
| **Administrator** | `admin` | `Admin123!` | Full access, custom pricing, invoice issuing/voiding, revenue & audit logs |
| **Receptionist** | `reception` | `Reception123!` | Customer/vehicle intake, create & assign jobs, read invoices |
| **Technician** | `tech1` / `tech2` | `Tech123!` | Update status & catalogue items on assigned jobs only; financial data hidden |

---

## Local Development, Tests & Benchmark

### Prerequisites
- Node.js 20+ (tested on Node 24)
- PostgreSQL 16 (can be started via `docker compose up -d db`)

### Commands

```bash
# 1. Install dependencies & configure environment
cp .env.example .env
npm install

# 2. Apply migrations and seed dev database
npx prisma migrate deploy
npm run db:seed

# 3. Start development server
npm run dev

# 4. Run typecheck, linter, and automated test suite (39 tests against autoservis_test)
npm run typecheck
npm run lint
npm test

# 5. Run 10,000-job quantitative performance benchmark (against autoservis_test)
npm run bench
```
