# AutoServis Pro — Web-Based Workshop Management System

> **Bachelor's Thesis Project (BEng Information Technology — Software Development)**  
> **Author:** Kerem Mert Orhan (Student No: 97337)  
> **Institution:** WSB Merito University in Wrocław  
> **Supervisor:** MSc Eng. Przemysław Żarnecki  
> **Topic:** *Design and Implementation of a Web-Based Management System for a Small Business*

---

## Overview

AutoServis Pro is a layered web application for managing day-to-day operations in a small automotive service workshop (configured for Turkey: `TRY` / `₺`, `tr-TR` formatting, 20% VAT, Turkish vehicle plates, `Europe/Istanbul` time zone; invoices are internal workshop documents rather than legally binding e-invoices).

Key engineering characteristics:
- **PostgreSQL 16 + Prisma ORM:** 13-table 3NF schema with controlled invoice snapshot denormalization, SQL `CHECK` constraints, a partial unique index (`invoices_one_active_per_job`), and `pg_trgm` GIN indexes for substring search.
- **Server-Side Authentication & RBAC:** `bcryptjs` (cost 12) password hashes, timing-safe unknown-user login, progressive `(username, IP)` brute-force backoff (`TRUST_PROXY`-gated forwarded headers with `Retry-After`), `SHA-256`-hashed server-side sessions (`httpOnly`, `SameSite=Lax`), CSRF `Origin` checks, and role enforcement (`ADMIN`, `RECEPTIONIST`, `TECHNICIAN`) inside the service layer.
- **Concurrency Control:** Optimistic locking (`version` → `409 VERSION_CONFLICT`) on all job mutations including invoice issuing, combined with `SELECT ... FOR UPDATE` row locks on the job and sequential yearly invoice counter.
- **Near-Real-Time Updates:** TanStack Query polls job queues and dashboards every 5 seconds (`refetchIntervalInBackground: true`) so passive displays stay synchronized.
- **Monthly Reporting & Audit Trail:** 6-month service/revenue summary on the dashboard, admin-only CSV export (`/api/reports/monthly?format=csv`), and transactional `audit_logs` writes.

---

## Documentation

| Folder / File | Contents |
|---|---|
| `docs/` | Engineering design notes (technology stack, FR/NFR, architecture, ERD, test & benchmark plan) |
| `thesis/` | Full thesis chapters and bibliography (added incrementally alongside code updates) |

---

## Quick Start (Docker Compose — Demo Profile)

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up --build
```

The application starts at **http://localhost:3000**, applies Prisma migrations, and seeds initial demo accounts if the database is empty.

> **Demo Configuration vs. Production Hardening:**  
> The provided `docker-compose.yml` is intentionally configured for **local evaluation and demonstration**: it seeds known demo passwords on first start, sets `INSECURE_COOKIES=1` so cookies work over plain HTTP on `localhost`, keeps `TRUST_PROXY=0` so untrusted `X-Forwarded-For` headers are ignored on direct connections, and publishes PostgreSQL on host port `5432`. Before deploying on a public network, place the app behind an HTTPS reverse proxy (e.g., Nginx or Caddy), set `TRUST_PROXY=1` so the proxy-appended client IP isolates login throttling per terminal, remove `INSECURE_COOKIES`, disable demo seeding, keep PostgreSQL on an internal Docker network (remove `ports`), and use strong randomly generated database credentials.

### Demo Accounts

| Role | Username | Password | Capabilities |
|---|---|---|---|
| **Administrator** | `admin` | `Admin123!` | Full access, custom pricing, invoice issuing/voiding, revenue, CSV export, audit log |
| **Receptionist** | `reception` | `Reception123!` | Customer/vehicle intake, create & assign jobs, read invoices |
| **Technician** | `tech1` / `tech2` | `Tech123!` | Update status & catalogue items on assigned jobs only; financial data hidden |

---

## Local Development, Tests, Smoke Check & Benchmarks

### 1. Environment Setup

```bash
cp .env.example .env
cp .env.test.example .env.test
npm ci
```

`.env.example` configures the development database (`autoservis`) and `WORKSHOP_TIMEZONE="Europe/Istanbul"`. `.env.test.example` points Vitest and benchmark scripts to the isolated `autoservis_test` database so tests never overwrite development data.

### 2. Database Migrations & Seed

```bash
# Start PostgreSQL (automatically creates both autoservis and autoservis_test)
docker compose up -d db

# Migrate and seed development database
npx prisma migrate deploy
npm run db:seed

# Migrate isolated test database
DATABASE_URL="postgresql://autoservis:autoservis@localhost:5432/autoservis_test" npx prisma migrate deploy
```

*(On Windows PowerShell: `$env:DATABASE_URL="postgresql://autoservis:autoservis@localhost:5432/autoservis_test"; npx prisma migrate deploy`)*

### 3. Verification Commands

```bash
npm run dev        # Start local Next.js dev server
npm run typecheck  # TypeScript check
npm run lint       # ESLint check
npm test           # Run full Vitest suite (unit, workflow, concurrency, security, HTTP routes)
npm run smoke      # Run live HTTP smoke & NFR-03 propagation check against http://localhost:3000
npm run bench      # Run service-layer 10,000-job benchmark against autoservis_test
npm run bench:http # Run HTTP-level 25,000-job concurrent benchmark (16 polling clients, requires npm run build)
```
