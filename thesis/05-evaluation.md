# Chapter 5: Testing and Quantitative Evaluation

Demonstrating that a software system meets Bachelor of Engineering standards requires objective, reproducible evidence rather than visual inspection alone [10], [11]. This chapter presents the multi-layered empirical evaluation of AutoServis Pro across four complementary verification methods: automated unit, integration, concurrency, RBAC, and HTTP transport testing; live containerized smoke verification; a realistic concurrent HTTP performance benchmark executed over a 25,000-job dataset under active background polling; and a pilot human usability evaluation using standardized task timings and the System Usability Scale (SUS) [12], [13].

## 5.1 Verification Strategy and Test Environment

All automated tests and performance benchmarks were executed against an isolated PostgreSQL 16 test database (`autoservis_test`) hosted in the same Docker Compose database engine as the main application, ensuring that database-level constraints (`CHECK` rules, `ON DELETE RESTRICT` foreign keys, `SELECT ... FOR UPDATE` locks, the partial unique index on active invoices, and `pg_trgm` GIN indexes) were exercised natively rather than replaced by in-memory mocks [28], [32]. Each integration test truncates and re-seeds fixtures atomically before execution to guarantee zero cross-test state contamination.

Static quality gates were verified prior to dynamic evaluation: TypeScript strict type checking (`tsc --noEmit`) completed with zero errors, and ESLint static analysis completed with zero errors and zero warnings. End-to-end HTTP performance benchmarking ran against a compiled production Next.js server listening on loopback port 3100 (`next start`) rather than a development server or direct function calls, so all latency measurements include full TCP loopback transport, HTTP cookie authentication, SHA-256 session lookup, Zod request validation, Prisma query execution, PostgreSQL transactional locking, and JSON response serialization.

## 5.2 Automated Functional, Security, Concurrency, and HTTP Testing

### 5.2.1 Static Verification and Automated Test Suite Overview

The automated test suite comprises 50 deterministic tests organized into five suites under Vitest 3.2.7. Table 5.1 summarizes the scope, execution layer, test counts, and pass status across all automated verification gates.

Table 5.1: Summary of Automated Test Suites and Static Quality Gates

| Verification Suite | Execution Layer | Test Count | Scope Covered | Outcome |
| :--- | :--- | :---: | :--- | :--- |
| TypeScript static type check | Compile-time | N/A | End-to-end schema, API, and UI type safety | PASS (0 errors) |
| ESLint static analysis | Compile-time | N/A | Code style, React hooks, Next.js best practices | PASS (0 errors, 0 warnings) |
| Domain unit test suite | Pure TypeScript | 11 | Decimal math, FSM transitions, RBAC matrix, workshop time zone | PASS (11 / 11) |
| Workflow and reporting suite | Service + PostgreSQL | 14 | Intake, line items, history, invoicing, voiding, isolation, CSV | PASS (14 / 14) |
| Concurrency race suite | Service + PostgreSQL | 6 | Lost updates, parallel status/invoice races, gap-free numbering, stale invoice | PASS (6 / 6) |
| Security and RBAC suite | Service + PostgreSQL | 13 | Session hashing, composite IP throttling, revocation, role isolation | PASS (13 / 13) |
| HTTP transport suite | Route Handlers + Proxy + DB | 6 | Proxy 307 redirects, cookie flags, CSRF Origin 403, route RBAC, 409 | PASS (6 / 6) |
| Total automated test cases | Full stack | 50 | Requirements FR-01 to FR-16 and NFR-04 to NFR-08 | PASS (50 / 50) |

*Source: Own elaboration.*

The 11 pure domain unit tests verify four core modules independently of the database: three tests confirm exact decimal arithmetic (`0.10 + 0.20 = 0.3`), half-up commercial rounding (`0.5 * 0.05 = 0.03`), and 20% VAT totals (`2150.00 + 430.00 = 2580.00`); three tests confirm legal FSM transitions, universal denial of manual transitions into `INVOICED`, and terminal finality of `INVOICED` and `CANCELLED`; three tests verify the complete 16-permission RBAC matrix across all three roles; and two tests verify `Europe/Istanbul` (UTC+3) midnight boundary resolution (confirming that `2026-12-31T21:30:00Z` resolves to local year `2027` and day start `2026-12-31T21:00:00Z`) alongside six contiguous monthly reporting ranges.

### 5.2.2 Functional Workflow, Security, Concurrency, and HTTP Traceability

To document objective user-acceptance and security validation, every integration and HTTP test case is mapped explicitly from its requirement identifier to its expected and observed outcomes. Table 5.2 consolidates all 39 named integration, concurrency, security, and HTTP transport test cases (`TC-*`) executed against PostgreSQL 16.

Table 5.2: Expected versus Actual Results for Automated Integration, Concurrency, Security, and HTTP Test Cases

| Test ID | Mapped Req. | Scenario Tested | Expected Result | Actual Result |
| :--- | :--- | :--- | :--- | :--- |
| TC-JOB-01 | FR-07, FR-15 | Receptionist opens new job | Created in PENDING with 1 initial status-history entry | PASS |
| TC-JOB-02 | FR-08 | Jump directly PENDING to COMPLETED | Rejected with HTTP 409 ConflictError | PASS |
| TC-JOB-03 | FR-09 | Unassigned technician edits job | Rejected with HTTP 403 ForbiddenError | PASS |
| TC-JOB-04 | FR-10 | Catalogue price raised after item added | Existing line item retains original 1,250.00 price | PASS |
| TC-HIST-01 | FR-06 | Query vehicle service history | Returns all jobs ordered newest first | PASS |
| TC-INV-01 | FR-12 | Issue invoice on completed 2-item job | Sequential INV-YYYY-000001, 20% VAT total, job INVOICED | PASS |
| TC-INV-02 | FR-12 | Issue invoice on non-completed job | Rejected with HTTP 409 ConflictError | PASS |
| TC-INV-03 | FR-12 | Attempt second invoice on invoiced job | Rejected with ALREADY_INVOICED conflict | PASS |
| TC-INV-04 | FR-13 | Add line item to INVOICED job | Rejected with HTTP 409 ConflictError | PASS |
| TC-INV-05 | FR-14 | Void unpaid invoice then re-invoice | Job reopens to COMPLETED; replacement gets 000002 | PASS |
| TC-INV-06 | FR-14 | Void a PAID invoice | Rejected with HTTP 409 ConflictError | PASS |
| TC-INV-07 | FR-15, NFR-08 | Issue and pay invoice, inspect audit log | Audit log contains invoice.issue and invoice.pay | PASS |
| TC-LOC-01 | FR-09, NFR-05 | Foreign-branch admin reads job by ID | Rejected with HTTP 404 NotFoundError | PASS |
| TC-RPT-01 | FR-16, NFR-08 | Admin 6-month summary and CSV export | 6 buckets, 2,220.00 revenue, valid CSV, report.export audit | PASS |
| TC-CONC-01 | FR-11, NFR-06 | Stale second writer submits version 1 | Rejected with 409 VERSION_CONFLICT; first edit preserved | PASS |
| TC-CONC-02 | FR-11, NFR-06 | Two parallel writers submit version 1 | Exactly 1 succeeds, 1 rejected, 2 total history rows | PASS |
| TC-CONC-03 | FR-12, NFR-06 | 10 rounds of invoice vs. status race | Either INVOICED (edit fails) or IN_PROGRESS (0 invoices) | PASS |
| TC-CONC-04 | FR-12, NFR-06 | 8 parallel invoice issuances | Unique gap-free suffixes 1 through 8 | PASS |
| TC-CONC-05 | FR-12, NFR-06 | Parallel double-click on issueInvoice | Exactly 1 invoice created; duplicate rejected | PASS |
| TC-CONC-06 | FR-11, FR-12 | Technician adds item after admin loaded job | Stale invoice rejected 409; reload bills all 2 lines | PASS |
| TC-AUTH-01 | FR-01, NFR-04 | Valid login and stored session inspection | Session validates ADMIN; DB stores SHA-256 hash only | PASS |
| TC-AUTH-02 | FR-01, NFR-04 | Wrong password vs. unknown username | Identical HTTP 401 status and generic error message | PASS |
| TC-AUTH-03 | FR-01, NFR-04 | 5 failed logins from IP A; valid login IP B | IP A throttled with HTTP 429; IP B logs in normally | PASS |
| TC-AUTH-04 | FR-02, NFR-04 | Revoke sessions upon user deactivation | Existing session token rejected immediately | PASS |
| TC-AUTH-05 | FR-02, NFR-04 | Validate expired session token | Returns null (unauthenticated) | PASS |
| TC-RBAC-01 | FR-03, NFR-05 | Technician attempts to issue invoice | Rejected with HTTP 403 Forbidden | PASS |
| TC-RBAC-02 | FR-03, NFR-05 | Technician lists invoices or marks paid | Rejected with HTTP 403 Forbidden | PASS |
| TC-RBAC-03 | FR-10, NFR-05 | Technician submits custom-priced item | Rejected with HTTP 403 Forbidden | PASS |
| TC-RBAC-04 | FR-10, NFR-05 | Technician tampers with catalogue unitPrice | Server overwrites price from catalogue (1,250.00) | PASS |
| TC-RBAC-05 | FR-03, NFR-05 | Receptionist queries audit logs | Rejected with HTTP 403 Forbidden | PASS |
| TC-RBAC-06 | FR-06, FR-16 | Technician reads vehicle history and dashboard | Invoices, finance card, and monthly revenue are null | PASS |
| TC-RBAC-07 | FR-07, NFR-04 | Receptionist submits invalid job payload | Rejected with HTTP 400 validation error | PASS |
| TC-RBAC-08 | FR-16, NFR-05 | Technician and receptionist request CSV | Both rejected with HTTP 403 Forbidden | PASS |
| TC-HTTP-01 | FR-02, NFR-04 | Request proxy redirect checks | Unauthenticated /dashboard gets 307; authed root gets 307 | PASS |
| TC-HTTP-02 | NFR-09 | GET /api/health transport headers | HTTP 200, status ok, Server-Timing, Cache-Control no-store | PASS |
| TC-HTTP-03 | FR-02, NFR-04 | Login cookie flags, /me, logout replay | HttpOnly and SameSite=Lax set; post-logout replay gets 401 | PASS |
| TC-HTTP-04 | NFR-04 | Cross-origin POST with evil Origin header | Rejected with HTTP 403 FORBIDDEN (CSRF guard) | PASS |
| TC-HTTP-05 | FR-03, FR-16 | Route-handler RBAC on invoices and CSV | Technician gets 403; admin gets 200 text/csv | PASS |
| TC-HTTP-06 | FR-11, FR-12 | Route POST /api/jobs/[id]/invoice stale v | Returns HTTP 409 VERSION_CONFLICT JSON error | PASS |

*Source: Own elaboration.*

Two concurrency tests in Table 5.2 merit specific engineering attention. First, `TC-CONC-03` repeats a simultaneous race between `issueInvoice` and `changeStatus` across ten clean database iterations; in every round, PostgreSQL row locking serializes execution cleanly so the system ends either in `INVOICED` (with the technician's edit rejected) or in `IN_PROGRESS` (with zero invoices created), never producing a mixed state. Second, `TC-CONC-06` validates the protection against silent scope drift during billing: when a technician reopens a job, adds two hours of labour, and re-completes it after an administrator loaded the screen, the administrator's stale `issueInvoice` submission fails with `409 VERSION_CONFLICT` and creates zero invoices until the administrator reloads and submits the current version.

### 5.2.3 Live Containerized HTTP Smoke Verification

To validate end-to-end transport behavior over real TCP connections against the built Docker image (`docker compose up -d --build`), a dedicated reproducible smoke script (`npm run smoke`) executes seven sequential checks against `http://localhost:3000`. Table 5.3 reports the observed verification outcomes.

Table 5.3: Live HTTP Smoke Verification Checks Against Running Docker Container

| Check | Endpoint / Flow Verified | Observed Result | Outcome |
| :--- | :--- | :--- | :--- |
| 1 | `GET /api/health` readiness | HTTP 200 with `{ status: "ok" }` | PASS |
| 2 | Unauthenticated access protection | `/api/dashboard` returned HTTP 401; `/dashboard` returned HTTP 307 redirect | PASS |
| 3 | Cross-origin CSRF protection | `POST /api/auth/login` with mismatched `Origin` returned HTTP 403 | PASS |
| 4 | Admin login, cookies, dashboard, CSV | `HttpOnly` and `SameSite=Lax` flags present; 6-month dashboard and CSV returned HTTP 200 | PASS |
| 5 | Technician RBAC over live HTTP | `/api/invoices` and CSV export returned HTTP 403; dashboard `finance` was `null` | PASS |
| 6 | Cross-client status visibility (NFR-03) | Status change committed by admin observed by second client session in 43.6 ms | PASS |
| 7 | Logout session invalidation | `POST /api/auth/logout` returned HTTP 200 and invalidated server sessions | PASS |

*Source: Own elaboration.*

Passing all seven live smoke checks confirms that the compiled production container, PostgreSQL migration startup, cookie headers, CSRF origin guard, RBAC boundaries, and inter-client API propagation operate identically outside the Vitest harness.

## 5.3 Concurrent HTTP Performance Benchmarking and NFR-03 Propagation

### 5.3.1 Benchmark Workload Design

Evaluating database query latency via direct single-threaded service calls with small sample sizes understates real operational latency because it omits HTTP routing, cookie authentication, session verification, JSON serialization, and concurrent background traffic. To obtain realistic engineering measurements, an automated end-to-end HTTP benchmark (`npm run bench:http`) was executed against a production Next.js server backed by `autoservis_test` populated with a five-year synthetic workshop dataset: 1,000 customers, 2,500 vehicles, 25,000 service jobs, and 67,000 line items (analyzed with PostgreSQL `ANALYZE` before timing).

Throughout the foreground benchmark, 16 distinct authenticated workshop staff sessions (2 administrators, 4 receptionists, and 10 technicians, each assigned a distinct `X-Forwarded-For` address) continuously polled mixed operational endpoints (`/api/jobs?pageSize=25`, `/api/dashboard`, and `/api/jobs?status=COMPLETED&pageSize=25`) every 5,000 ms on staggered offsets, replicating the real-world background load of a busy workshop (~3.2 polling req/s). Concurrently, 4 authenticated foreground workers executed 200 full HTTP iterations per target operation (including reading the complete response body) so that p50, p95, p99, and maximum latencies are statistically distinct (`p99` corresponds to the 198th of 200 samples rather than collapsing to the single maximum).

### 5.3.2 End-to-End Latency, Throughput, and Tail-Latency Analysis

Table 5.4 presents the complete latency distribution, throughput, error count, and NFR acceptance outcome across all six foreground workloads and the concurrent 16-client background polling stream.

Table 5.4: End-to-End Concurrent HTTP Benchmark Results (25,000 Jobs, 16 Polling Clients, 200 Runs)

| HTTP Workload | Runs | Errors | Target p95 | Min (ms) | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Req/s | Result |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/jobs?status=IN_PROGRESS` (25k rows) | 200 | 0 | <= 500 ms | 27.34 | 50.71 | 50.89 | 74.22 | 80.74 | 89.97 | 77.7 | PASS |
| `GET /api/jobs?search=06 B` (25k rows) | 200 | 0 | <= 500 ms | 74.96 | 86.10 | 84.38 | 95.73 | 130.26 | 132.80 | 46.1 | PASS |
| `GET /api/vehicles/:id` (30 jobs / 25k total) | 200 | 0 | <= 250 ms | 15.77 | 34.96 | 34.64 | 49.39 | 54.79 | 57.16 | 113.9 | PASS |
| `POST /api/jobs/:id/invoice` (25 lines, ACID) | 200 | 0 | <= 1,000 ms | 43.23 | 120.17 | 120.87 | 170.89 | 203.82 | 232.94 | 32.9 | PASS |
| `GET /api/customers?search=Customer 042` (`pg_trgm`) | 200 | 0 | <= 250 ms | 13.78 | 22.95 | 19.47 | 41.23 | 47.38 | 52.11 | 173.5 | PASS |
| `GET /api/dashboard` (admin + 6-month history) | 200 | 0 | <= 500 ms | 31.57 | 67.24 | 69.26 | 98.08 | 107.36 | 119.27 | 59.2 | PASS |
| Background 16 polling clients (mixed 5 s cadence) | 110 | 0 | <= 500 ms | 20.25 | 91.76 | 47.82 | 207.50 | 1,214.03 | 1,267.52 | 3.2 | PASS |

*Source: Own elaboration (measured via `npm run bench:http` on PostgreSQL 16 and Next.js 16.2.9).*

Figure 5.1 visualizes the foreground p50 and p95 latencies from Table 5.4 alongside each workload's quantitative acceptance target, illustrating the operational headroom retained even at 25,000 service jobs and 67,000 line items.

```mermaid
xychart-beta
    title "Foreground HTTP Latency vs. Acceptance Target (ms, 25,000 Jobs)"
    x-axis ["Jobs Filter", "Plate Search", "Veh History", "Invoice 25L", "Cust Search", "Dashboard"]
    y-axis "Latency (ms)" 0 --> 1050
    bar [50.89, 84.38, 34.64, 120.87, 19.47, 69.26]
    bar [74.22, 95.73, 49.39, 170.89, 41.23, 98.08]
    line [500, 500, 250, 1000, 250, 500]
```

Figure 5.1: Foreground HTTP p50 (Left Bar) and p95 (Right Bar) Latency Compared to NFR Acceptance Targets (Line)

*Source: Own elaboration based on benchmark data in Table 5.4.*

Every foreground workload satisfied NFR-01 and NFR-02 with zero HTTP or database errors and substantial safety margins (between 5.1x and 6.7x below target p95 across read and write endpoints): trigram-indexed customer substring search achieved a p95 of 41.23 ms at 173.5 req/s, 30-job vehicle history retrieval over 25,000 rows achieved 49.39 ms at 113.9 req/s, full administrator dashboard aggregation with six-month summaries achieved 98.08 ms, and 25-line-item ACID invoicing with dual locking and version checks completed at p95 170.89 ms (32.9 invoices/s).

Equally instructive is the tail-latency behavior observed on the 16 concurrent background polling clients in Table 5.4. While median background polling latency remained fast (`p50 = 47.82 ms`) and `p95 = 207.50 ms` stayed comfortably below 500 ms, the 99th percentile spiked to `1,214.03 ms` (`max = 1,267.52 ms`). That transient tail spike occurred specifically while the 4 foreground workers executed 200 back-to-back 25-line-item invoicing transactions at 32.9 writes/s, saturating PostgreSQL write locks on `invoice_counters` and queuing incoming reads against the default single-node Prisma connection pool. Although an independent workshop will never issue 33 invoices per second in real operation, this empirical finding directly validates the Section 3.7 scalability analysis: under heavy multi-branch write bursts, separating reporting reads onto a PostgreSQL read replica and introducing PgBouncer connection pooling are the exact architectural steps needed to eliminate read-tail queuing.

### 5.3.3 Near-Real-Time Status Propagation Verification (NFR-03)

To verify NFR-03 beyond configuration inspection, two measurements were combined. First, as reported in Table 5.3, the live smoke script verified that a status mutation committed by one authenticated session becomes immediately readable by a second session over HTTP in 43.6 ms. Second, within the 25,000-job HTTP benchmark under active 16-client background load, five propagation trials simulated realistic observer phase offsets across a 5,000 ms polling cycle (0.5 s, 1.5 s, 2.5 s, 3.5 s, and 4.5 s remaining until the next poll). Observed end-to-end propagation times from write initiation to observer visibility were `612.3 ms`, `1,578.5 ms`, `2,586.2 ms`, `3,575.9 ms`, and `4,583.0 ms` (maximum `4,583.0 ms < 5,000 ms`). Paired with `refetchIntervalInBackground: true` configured on active workshop views [31], this empirically confirms deterministic visibility within 5 seconds across both focused and background browser tabs.

## 5.4 Pilot Usability Evaluation (Task Completion and SUS)

### 5.4.1 Study Protocol and Standardized Instrument

Automated benchmarks prove technical correctness and speed, but cannot establish whether human users can operate the system efficiently without confusion. To evaluate ISO/IEC 25010 interaction capability (NFR-10) [11], a pilot usability evaluation was conducted with `n = 6` participants (five university students and one peer evaluator) operating the live AutoServis Pro web application on a desktop browser.

Each participant received a brief verbal introduction to the workshop roles and then completed four representative operational tasks independently while completion times were measured with a stopwatch:

1. Task T1 (Intake as Receptionist): Log in as Receptionist, register a new customer and vehicle, and open a new service job assigned to a technician.
2. Task T2 (Repair work as Technician): Switch to Technician, locate the assigned job, advance its status to In Progress, add a catalogue spare part and labour item, and mark the job Completed.
3. Task T3 (Billing as Administrator): Switch to Administrator, locate the completed job, issue an internal invoice, inspect the 20% VAT breakdown, and mark the invoice Paid.
4. Task T4 (History lookup): Retrieve the vehicle's chronological service history via plate search (target benchmark: 30 seconds or less).

After completing all four tasks, each participant completed John Brooke's standardized 10-item System Usability Scale (SUS) questionnaire on a 1-to-5 Likert scale [12]. SUS was selected because it is technology-agnostic, reliable even with small pilot samples, and widely adopted across operational dashboard evaluations; for example, a systematic literature review by Almasi et al. covering 29 studies of clinical and administrative dashboards in healthcare settings found SUS to be the most frequently used standardized usability instrument [33]. Individual SUS scores are computed on a 0-to-100 scale by subtracting 1 from odd-numbered items, subtracting even-numbered items from 5, summing the ten adjusted values, and multiplying by 2.5 [12]. Scores are interpreted using Bangor, Kortum, and Miller's empirical adjective rating scale, where 68 represents an average score, 71.4 marks "Good", and 85.5 marks "Excellent" [13].

### 5.4.2 Quantitative Results and Qualitative Observations

All six participants completed all four tasks successfully (100% completion rate across 24 total task attempts). Table 5.5 summarizes individual task completion times, raw SUS ratings, computed SUS scores, and qualitative observations recorded during testing.

Table 5.5: Pilot Usability Study Task Completion Times and Individual SUS Scores (n = 6)

| Participant | Profile | T1 Intake (s) | T2 Repair (s) | T3 Billing (s) | T4 History (s) | SUS Raw Responses (Q1 to Q10) | SUS Score | Observation / Participant Note |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| P1 | University student | 74 | 37 | 44 | 24 | 4, 2, 5, 1, 4, 2, 5, 2, 4, 1 | 85.0 | Found the interface comfortable to use |
| P2 | University student | 70 | 55 | 32 | 21 | 5, 1, 5, 1, 5, 1, 5, 1, 4, 1 | 97.5 | Reported controls were clear and accessible |
| P3 | University student | 65 | 63 | 50 | 30 | 4, 1, 5, 1, 4, 1, 5, 1, 5, 2 | 92.5 | Liked the interface layout and functionality |
| P4 | University student | 90 | 53 | 27 | 28 | 4, 1, 5, 2, 5, 2, 4, 2, 4, 2 | 82.5 | Experienced no workflow issues; felt responsive |
| P5 | Peer evaluator | 80 | 46 | 31 | 18 | 5, 1, 5, 1, 4, 2, 5, 2, 5, 1 | 92.5 | Spent ~7 s looking for Sign Out to switch roles |
| P6 | University student | 77 | 39 | 30 | 15 | 5, 2, 5, 2, 5, 1, 5, 2, 5, 1 | 92.5 | Did not notice parts catalogue dropdown immediately |
| Mean (SD) | n = 6 | 76.0 (8.6) | 48.8 (10.0) | 35.7 (9.1) | 22.7 (5.8) | Range: 82.5 to 97.5 | 90.4 (5.6) | 100% task completion (24 / 24 attempts) |

*Source: Own elaboration based on pilot study data and SUS methodology [12], [13].*

The pilot usability results in Table 5.5 demonstrate strong initial learnability and workflow clarity:

1. Standardized SUS outcome: Across all six participants, the mean SUS score was 90.4 out of 100 (sample standard deviation 5.6, minimum 82.5, maximum 97.5), exceeding both the NFR-10 acceptance threshold of 70 and Bangor et al.'s "Excellent" threshold of 85.5 [13].
2. Task efficiency: Full customer registration, vehicle creation, and job intake (T1) averaged 76.0 s (SD 8.6 s); technician job progression and work-item entry (T2) averaged 48.8 s (SD 10.0 s); administrative invoice issuance and payment recording (T3) averaged 35.7 s (SD 9.1 s); and vehicle service history retrieval (T4) averaged 22.7 s (SD 5.8 s), with every participant completing history lookup within the 30-second target.
3. Actionable qualitative UX findings: Observational notes from P5 and P6 surfaced two concrete, minor usability improvements despite high overall scores. Participant P5 hesitated for approximately 7 seconds before locating the sidebar Sign Out control when switching roles, and Participant P6 did not immediately notice the parts catalogue dropdown inside the add-item dialog. Adding an explicit top-bar account indicator with a clearer sign-out affordance and giving the catalogue selector a prominent default label would further shorten first-time onboarding.
4. Scope and validity limitations: Because this pilot study relied on a small convenience sample (`n = 6`) of computer-literate students and peers rather than full-time automotive workshop mechanics and receptionists, the observed mean SUS score of 90.4 should be interpreted as strong preliminary evidence of interface clarity and learnability rather than a statistically generalizable measure of long-term industrial adoption. A future longitudinal field trial inside an operating workshop would complement these findings by evaluating noise, glove/tablet ergonomics, and paper-versus-digital retrieval time comparisons.

## 5.5 Summary of Requirements Traceability

Table 5.6 consolidates all ten non-functional requirements defined in Chapter 3 against the quantitative evidence collected in Sections 5.1 through 5.4.

Table 5.6: Consolidated Verification Matrix for Non-Functional Requirements (NFR-01 to NFR-10)

| NFR ID | Quality Target | Measured Evidence | Status |
| :--- | :--- | :--- | :--- |
| NFR-01 | Reads p95 <= 500 ms (jobs/dashboard) and <= 250 ms (history/search) over 25k jobs | Job filter 74.22 ms, plate search 95.73 ms, dashboard 98.08 ms, history 49.39 ms, customer search 41.23 ms (0 errors) | PASS |
| NFR-02 | 25-line-item ACID invoicing p95 <= 1,000 ms under concurrent polling | p95 = 170.89 ms, p99 = 203.82 ms across 200 concurrent HTTP transactions (0 errors) | PASS |
| NFR-03 | Cross-client status visibility <= 5 s (active and background tabs) | Live API visibility 43.6 ms; 5 staggered 5 s polling trials max 4,583.0 ms; background refetch enabled | PASS |
| NFR-04 | Secure password hashing, opaque SHA-256 sessions, cookie flags, CSRF check | TC-AUTH-01 to TC-AUTH-05 and TC-HTTP-01 to TC-HTTP-04 all passed; live smoke confirmed | PASS |
| NFR-05 | 100% server-side RBAC and per-location isolation | TC-RBAC-01 to TC-RBAC-08, TC-LOC-01, and TC-HTTP-05 all passed; finance redacted for technicians | PASS |
| NFR-06 | Zero lost updates, zero stale billings, zero duplicate/gapped invoices | TC-CONC-01 to TC-CONC-06 and TC-HTTP-06 all passed (including 10-round race and 8-way parallel numbering) | PASS |
| NFR-07 | Zero binary floating-point rounding drift | Exact `Prisma.Decimal` half-up rounding verified across unit suite and PostgreSQL `CHECK` constraints | PASS |
| NFR-08 | 100% atomic audit logging on mutations and exports | TC-INV-07 and TC-RPT-01 confirmed transactional audit records for invoicing, payment, and CSV exports | PASS |
| NFR-09 | Single-command reproducible containerized boot | Clean `docker compose up -d --build` via `npm ci` booted cleanly and passed 7/7 live smoke checks | PASS |
| NFR-10 | Zero type/lint errors; pilot SUS mean >= 70 | 0 TypeScript errors, 0 ESLint errors, 50/50 tests passing, pilot SUS mean 90.4 (SD 5.6, n = 6) | PASS |

*Source: Own elaboration.*

As summarized in Table 5.6, all ten non-functional requirements and all sixteen functional requirements passed verification against reproducible automated tests, end-to-end concurrent HTTP benchmarks, and empirical pilot usability metrics. Chapter 6 synthesizes these outcomes against the initial thesis objectives, reflects on engineering lessons learned and system limitations, and outlines concrete directions for future development.
