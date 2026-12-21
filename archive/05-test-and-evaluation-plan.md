# 5. Test & Quantitative Evaluation Plan

## 5.1 Evaluation Strategy (Chapter 5 Alignment)

To validate the system with objective engineering evidence rather than UI screenshots alone, evaluation combines three automated verification pillars plus an optional user-study protocol:
1. **Automated Unit & Integration UAT (`npm test`):** Verifies functional requirements, RBAC enforcement, finite state transitions, and concurrency invariants against a dedicated PostgreSQL 16 test database (`autoservis_test`).
2. **Scale Performance Benchmarking (`npm run bench`):** Measures p50/p95/p99/max latency across 30 repetitions per operation on a seeded 5-year equivalent dataset (**500 customers, 1,000 vehicles, 10,000 service jobs, 25,675 line items**).
3. **Containerized End-to-End Verification (`docker compose up --build`):** Confirms single-command portability and verifies live HTTP cookie auth and RBAC rejections over the network boundary.
4. **Optional Future User Study (Task-Completion Comparison):** Comparing timed retrieval of a vehicle's multi-year service history on paper folders vs. the web UI (`/vehicles/[id]`) with workshop participants (planned outside current automated verification).

---

## 5.2 Automated Test & UAT Verification Matrix

Latest Vitest run (`npm test`): **4 test files passed, 39/39 tests passed** (`17.28s` total duration).

### Unit Tests (`tests/unit/domain.test.ts` — 9/9 passed)
| Test Suite | FR / NFR | Expected & Verified Behavior | Status |
|---|---|---|---|
| Money calculations (3 tests) | NFR-07 | Exact `Prisma.Decimal` arithmetic (`0.10 + 0.20 = 0.3`), half-up commercial rounding (`0.5 × 0.05 = 0.03`), and 20% VAT computation. | PASS |
| Job status state machine (3 tests) | FR-08 | Allows valid transitions (`PENDING → IN_PROGRESS → COMPLETED`), blocks manual transition to `INVOICED`, enforces terminal `INVOICED`/`CANCELLED` states. | PASS |
| RBAC permission matrix (3 tests) | FR-03, NFR-05 | Technicians denied all financial/pricing rights; receptionists can read but not issue invoices; administrators hold full permission set. | PASS |

### Integration UAT & Location Isolation (`tests/integration/workflow.test.ts` — 13/13 passed)
| Case ID | Requirement | Expected Result | Actual Result (Observed) | Status |
|---|---|---|---|---|
| `TC-JOB-01` | FR-07, FR-15 | New job starts as `PENDING` with 1 status history row. | Created in `PENDING`, `statusHistory.length === 1`. | PASS |
| `TC-JOB-02` | FR-08 | Invalid jump (`PENDING → COMPLETED`) throws `ConflictError`. | Rejected with `ConflictError`. | PASS |
| `TC-JOB-03` | FR-09 | Unassigned technician cannot modify another technician's job. | Rejected with `ForbiddenError` (403). | PASS |
| `TC-JOB-04` | FR-10 | Catalogue part price is copied to `job_line_items`; later price update does not alter existing job. | Line item retained `1250.00` after part updated to `9999.00`. | PASS |
| `TC-HIST-01` | FR-06 | Vehicle history lists all service jobs newest first. | Returned `['second', 'first']`. | PASS |
| `TC-INV-01` | FR-12 | Issuing invoice sets `INV-YYYY-000001`, computes VAT (`2220.00`), locks job to `INVOICED`. | All assertions matched. | PASS |
| `TC-INV-02` | FR-12 | Non-completed jobs cannot be invoiced. | Rejected with `ConflictError`. | PASS |
| `TC-INV-03` | FR-12 | Issuing a second invoice on an already invoiced job fails. | Rejected (`already been invoiced`). | PASS |
| `TC-INV-04` | FR-13 | Adding line items to an `INVOICED` job fails. | Rejected with `ConflictError`. | PASS |
| `TC-INV-05` | FR-14 | Voiding an unpaid invoice reopens job to `COMPLETED`; next invoice gets sequential `000002`. | Voided `000001`, reopened job, issued `000002`. | PASS |
| `TC-INV-06` | FR-14 | Paid invoices cannot be voided. | Rejected with `ConflictError`. | PASS |
| `TC-INV-07` | FR-15, NFR-08 | Issuing and paying an invoice both write atomic entries to `audit_logs`. | Logged `['invoice.issue', 'invoice.pay']`. | PASS |
| `TC-LOC-01` | FR-09 | Admin from another branch cannot view branch A's job. | Rejected with `NotFoundError` (404). | PASS |

### Concurrency Control Suite (`tests/integration/concurrency.test.ts` — 5/5 passed)
| Case ID | Requirement | Scenario Tested | Actual Result (Observed) | Status |
|---|---|---|---|---|
| `TC-CONC-01` | FR-11, NFR-06 | Lost update prevention: stale `version=1` rejected after another user commits. | Second writer rejected with `409 VERSION_CONFLICT`. | PASS |
| `TC-CONC-02` | FR-11, NFR-06 | Two parallel status updates racing with `version=1`. | Exactly 1 fulfilled, 1 rejected; `job_status_history` has 2 rows. | PASS |
| `TC-CONC-03` | NFR-06 | 10 rounds of technician status change racing `issueInvoice` (`FOR UPDATE` + OCC). | Every round settled cleanly: either invoice won (tech got 409) or tech won (`0` invoices created). | PASS |
| `TC-CONC-04` | FR-12, NFR-06 | 8 parallel `issueInvoice` calls racing for sequential invoice numbers. | Produced `[1, 2, 3, 4, 5, 6, 7, 8]` with zero gaps or duplicates. | PASS |
| `TC-CONC-05` | FR-12, NFR-06 | Double-click simulation: two simultaneous `issueInvoice` calls on same job. | Exactly 1 succeeded; `1` invoice row in DB. | PASS |

### Authentication & RBAC Security Suite (`tests/integration/security.test.ts` — 12/12 passed)
| Case ID | Requirement | Security Property Verified | Actual Result (Observed) | Status |
|---|---|---|---|---|
| `TC-AUTH-01` | FR-01, NFR-04 | Session created on valid login; DB stores `SHA-256` hash (`id !== rawToken`). | Verified. | PASS |
| `TC-AUTH-02` | FR-01, NFR-04 | Wrong password and nonexistent user return identical 401 message. | Verified (`status=401`, identical messages). | PASS |
| `TC-AUTH-03` | FR-01, NFR-04 | 5 consecutive wrong passwords lock account (`429`) even with right password on 6th try. | Rejected with `status=429`. | PASS |
| `TC-AUTH-04` | FR-02, NFR-04 | `revokeAllSessions` immediately invalidates active token. | `validateSession` returned `null`. | PASS |
| `TC-AUTH-05` | FR-02, NFR-04 | Expired sessions are rejected and purged. | `validateSession` returned `null`. | PASS |
| `TC-RBAC-01` | FR-03, NFR-05 | Technician cannot issue invoices. | `status=403`. | PASS |
| `TC-RBAC-02` | FR-03, NFR-05 | Technician cannot list invoices or mark them paid. | `status=403`. | PASS |
| `TC-RBAC-03` | FR-10, NFR-05 | Technician cannot add custom-priced items. | `status=403`. | PASS |
| `TC-RBAC-04` | FR-10, NFR-05 | Technician supplying `unitPrice: "1.00"` on a catalogue part has price overridden by DB price (`1250.00`). | Price stayed `1250.00`. | PASS |
| `TC-RBAC-05` | FR-03, NFR-05 | Receptionist cannot read `audit_logs`. | `status=403`. | PASS |
| `TC-RBAC-06` | FR-06, FR-16 | Technician receives `invoice: null` in vehicle history and `finance: null` in dashboard. | Redacted cleanly. | PASS |
| `TC-RBAC-07` | NFR-10 | Invalid UUID / empty description rejected by Zod boundary. | `status=400`. | PASS |

---

## 5.3 Quantitative Performance Benchmark Results

- **Environment:** Docker PostgreSQL 16 (`postgres:16-alpine` on localhost:5432), Node.js 24, Prisma 6.
- **Dataset:** **500 customers, 1,000 vehicles, 10,000 service jobs** spread over 5 years, **25,675 line items** (`ANALYZE` executed prior to timing).
- **Command:** `npm run bench` (`scripts/benchmark.ts`)

| Operation | Runs | NFR Target (p95) | Min (ms) | Mean (ms) | p50 (ms) | **p95 (ms)** | p99 (ms) | Max (ms) | Result |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1. List jobs by status (10k rows, page 25) | 30 | ≤ 500 ms | 8.01 | 10.01 | 9.39 | **13.10** | 18.64 | 18.64 | **PASS** |
| 2. Search jobs by plate substring (10k rows) | 30 | ≤ 500 ms | 26.86 | 28.65 | 28.19 | **32.70** | 33.59 | 33.59 | **PASS** |
| 3. Vehicle full history (25 jobs / 10k total) | 30 | ≤ 250 ms | 4.31 | 5.21 | 5.07 | **6.24** | 6.84 | 6.84 | **PASS** |
| 4. Issue invoice (25 line items, ACID + `FOR UPDATE`) | 30 | ≤ 1,000 ms | 12.09 | 13.91 | 13.49 | **15.35** | 23.96 | 23.96 | **PASS** |
| 5. Customer search (`pg_trgm` GIN index) | 30 | ≤ 250 ms | 2.87 | 3.24 | 3.11 | **3.81** | 3.89 | 3.89 | **PASS** |

**Key Engineering Findings:**
- Even at **10,000 service jobs**, composite B-tree indexing keeps paginated status queries at **13.10 ms p95** (38× faster than the 500 ms NFR-01 budget).
- Vehicle service history retrieval (25 jobs with nested line items and invoices) completes in **6.24 ms p95**, validating the `(vehicle_id, created_at)` index design.
- Full ACID invoice generation with **25 line items**, pessimistic `FOR UPDATE` locking, gap-free counter allocation, and audit logging completes in **15.35 ms p95** (65× faster than the 1,000 ms NFR-02 budget).
