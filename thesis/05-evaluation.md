# Chapter 5: Testing and Quantitative Evaluation

Evaluating an engineering project against its stated requirements calls for reproducible quantitative evidence rather than visual walkthroughs alone [10], [11]. This chapter documents the verification of AutoServis Pro across four complementary methods: automated unit, integration, concurrency, security, and HTTP transport tests; live containerized smoke verification; an end-to-end concurrent HTTP performance benchmark executed over a 25,000-job dataset under active background polling; and a pilot usability evaluation using standardized task timings and the System Usability Scale (SUS) [12], [13]. The chapter concludes with a consolidated requirements traceability summary and an explicit discussion of threats to validity.

## 5.1 Verification Strategy and Experimental Environment

All automated integration tests and performance benchmarks ran against an isolated PostgreSQL 16 test database hosted inside the same Docker Compose database engine as the main application, ensuring that storage-engine constraints (domain check rules, restrictive foreign keys, row-level exclusive locks, the partial unique index on active invoices, and trigram GIN indexes) were exercised directly rather than substituted with in-memory mocks [17], [19]. Each integration test truncates and re-seeds its fixtures before execution to prevent cross-test state leakage.

Because latency measurements cannot be interpreted without specifying the underlying platform, Table 5.1 records the exact hardware and software environment used for all test executions, live smoke checks, and HTTP benchmark runs reported in this chapter.

Table 5.1: Hardware and Software Environment Used for Verification and Benchmarking

| Environment Component | Specification |
| :--- | :--- |
| Processor (CPU) | 13th Gen Intel Core i5-13500HX (14 physical cores, 20 logical threads) |
| Memory (RAM) | 32 GB DDR5 (31.7 GB usable) |
| Operating system | Windows 11 Pro (64-bit, build 26300) |
| Node.js runtime | Node.js v24.11.1 |
| Web application server | Next.js 16.2.9 production build running natively on host loopback (`127.0.0.1:3100`) |
| Relational database engine | PostgreSQL 16 (`postgres:16-alpine`) running inside Docker Desktop (WSL 2 backend, port `5432`) |
| Test and benchmark tooling | Vitest 3.2.7 and tsx 4.23.15 executed on the same host machine |

*Source: Own elaboration.*

Static quality gates were verified prior to dynamic evaluation: TypeScript strict type checking completed with zero errors, and ESLint static analysis completed with zero errors and zero warnings. End-to-end HTTP performance benchmarking ran against a compiled production Next.js server listening on local loopback rather than a development server or direct function calls, so all measured latencies include TCP loopback transport, HTTP cookie authentication, SHA-256 session lookup, schema validation, Prisma query execution, PostgreSQL transactional locking, and JSON serialization.

## 5.2 Automated Functional, Security, Concurrency, and HTTP Testing

### 5.2.1 Static Verification and Automated Test Suite Overview

The automated verification suite comprises 55 deterministic tests organized across six test files under Vitest 3.2.7. Table 5.2 summarizes the execution layer, test counts, scope covered, and observed outcomes across all static gates and automated suites.

Table 5.2: Summary of Automated Test Suites and Static Quality Gates

| Verification Suite | Execution Layer | Test Count | Scope Covered | Observed Result |
| :--- | :--- | :---: | :--- | :--- |
| TypeScript static type check | Compile-time | N/A | End-to-end schema, API, and UI type safety | 0 errors |
| ESLint static analysis | Compile-time | N/A | Code style, React hooks, Next.js best practices | 0 errors, 0 warnings |
| Domain unit test suite | Pure TypeScript | 11 | Decimal math, FSM transitions, RBAC matrix, workshop time zone | 11 / 11 succeeded |
| Proxy trust unit test suite | Pure TypeScript | 2 | Default-deny forwarded headers and rightmost proxy IP resolution | 2 / 2 succeeded |
| Workflow and reporting suite | Service + PostgreSQL | 14 | Intake, line items, history, invoicing, voiding, isolation, CSV | 14 / 14 succeeded |
| Concurrency race suite | Service + PostgreSQL | 6 | Lost updates, parallel status/invoice races, gap-free numbering, stale invoice | 6 / 6 succeeded |
| Security and RBAC suite | Service + PostgreSQL | 14 | Session hashing, progressive backoff, per-IP throttling, revocation, role isolation | 14 / 14 succeeded |
| HTTP transport suite | Route Handlers + Proxy + DB | 8 | Proxy 307 redirects, cookie flags, CSRF 403, route RBAC, 409, TRUST_PROXY checks | 8 / 8 succeeded |
| Total automated test cases | Full stack | 55 | Requirements FR-01 to FR-16 and NFR-04 to NFR-08 | 55 / 55 succeeded |

*Source: Own elaboration.*

The 13 pure unit tests verify five core modules independently of PostgreSQL: three tests check exact decimal addition (0.10 + 0.20 = 0.3), half-up commercial rounding (0.5 multiplied by 0.05 equals 0.03), and 20% VAT totals (2,150.00 subtotal plus 430.00 tax equals 2,580.00); three tests check legal finite-state transitions, denial of manual transitions into the Invoiced state, and terminal finality of Invoiced and Cancelled jobs; three tests check the 16-permission RBAC matrix across all three roles; two tests check Istanbul (UTC+3) midnight boundary resolution across UTC year rollover alongside six contiguous monthly reporting ranges; and two unit tests verify that forwarded IP headers are ignored when trusted-proxy mode is unset or disabled, while reading the proxy-supplied real IP or rightmost forwarding-chain hop when trusted-proxy mode is enabled.

### 5.2.2 Functional Workflow, Security, Concurrency, and HTTP Traceability

To provide traceable requirement verification, every integration and HTTP test case is mapped from its requirement identifier to its expected behavior and observed result. All 42 named integration, concurrency, security, and HTTP test cases executed against PostgreSQL 16 matched their expected assertions with zero failures, as detailed in Table 5.3.

Table 5.3: Automated Integration, Concurrency, Security, and HTTP Test Cases

| Test ID | Mapped Req. | Scenario Tested | Expected Result | Observed Result |
| :--- | :--- | :--- | :--- | :--- |
| TC-JOB-01 | FR-07, FR-15 | Receptionist opens new job | Created in PENDING with 1 initial status-history entry | Created in PENDING; 1 history row |
| TC-JOB-02 | FR-08 | Jump directly PENDING to COMPLETED | Rejected with HTTP 409 Conflict | Rejected (HTTP 409) |
| TC-JOB-03 | FR-09 | Unassigned technician edits job | Rejected with HTTP 403 Forbidden | Rejected (HTTP 403) |
| TC-JOB-04 | FR-10 | Catalogue price raised after item added | Existing line item retains original 1,250.00 price | Retained 1,250.00 snapshot |
| TC-HIST-01 | FR-06 | Query vehicle service history | Returns all jobs ordered newest first | Returned newest first |
| TC-INV-01 | FR-12 | Issue invoice on completed 2-item job | Sequential INV-YYYY-000001, 20% VAT total, job INVOICED | Numbered 000001; job INVOICED |
| TC-INV-02 | FR-12 | Issue invoice on non-completed job | Rejected with HTTP 409 Conflict | Rejected (HTTP 409) |
| TC-INV-03 | FR-12 | Attempt second invoice on invoiced job | Rejected with ALREADY_INVOICED conflict | Rejected (ALREADY_INVOICED) |
| TC-INV-04 | FR-13 | Add line item to INVOICED job | Rejected with HTTP 409 Conflict | Rejected (HTTP 409) |
| TC-INV-05 | FR-14 | Void unpaid invoice then re-invoice | Job reopens to COMPLETED; replacement gets 000002 | Reopened; re-issued as 000002 |
| TC-INV-06 | FR-14 | Void a PAID invoice | Rejected with HTTP 409 Conflict | Rejected (HTTP 409) |
| TC-INV-07 | FR-15, NFR-08 | Issue and pay invoice, inspect audit log | Audit log contains invoice.issue and invoice.pay | Both audit rows recorded |
| TC-LOC-01 | FR-09, NFR-05 | Foreign-branch admin reads job by ID | Rejected with HTTP 404 Not Found | Rejected (HTTP 404) |
| TC-RPT-01 | FR-16, NFR-08 | Admin 6-month summary and CSV export | 6 buckets, 2,220.00 revenue, valid CSV, export audit | 6 buckets, 2,220.00, CSV audited |
| TC-CONC-01 | FR-11, NFR-06 | Stale second writer submits version 1 | Rejected with 409 VERSION_CONFLICT; first edit kept | 409 returned; first edit kept |
| TC-CONC-02 | FR-11, NFR-06 | Two parallel writers submit version 1 | Exactly 1 succeeds, 1 rejected, 2 history rows | 1 committed, 1 rejected (409) |
| TC-CONC-03 | FR-12, NFR-06 | 10 rounds of invoice vs. status race | Either INVOICED (edit fails) or IN_PROGRESS (0 bills) | Consistent state in all 10 rounds |
| TC-CONC-04 | FR-12, NFR-06 | 8 parallel invoice issuances | Unique gap-free suffixes 1 through 8 | Suffixes 1 to 8 without gaps |
| TC-CONC-05 | FR-12, NFR-06 | Parallel double-click on invoice issue | Exactly 1 invoice created; duplicate rejected | 1 invoice created; 1 rejected |
| TC-CONC-06 | FR-11, FR-12 | Technician adds item after admin loaded job | Stale invoice rejected 409; reload bills all 2 lines | Stale 409; reload billed 2 lines |
| TC-AUTH-01 | FR-01, NFR-04 | Valid login and stored session inspection | Session validates ADMIN; DB stores SHA-256 hash only | ADMIN validated; hash stored |
| TC-AUTH-02 | FR-01, NFR-04 | Wrong password vs. unknown username | Identical HTTP 401 status and generic error message | Identical 401 and message |
| TC-AUTH-03 | FR-01, NFR-04 | 5 failed logins from IP A; valid login IP B | IP A throttled with HTTP 429; IP B logs in normally | IP A got 429; IP B succeeded |
| TC-AUTH-04 | FR-02, NFR-04 | Revoke sessions upon user deactivation | Existing session token rejected immediately | Token returned null |
| TC-AUTH-05 | FR-02, NFR-04 | Validate expired session token | Returns null (unauthenticated) | Returned null |
| TC-AUTH-06 | FR-01, NFR-04 | Progressive login backoff and recovery | 5th failure gives 15 s delay; 6th gives 30 s; login resets | 15 s then 30 s delay; reset on login |
| TC-RBAC-01 | FR-03, NFR-05 | Technician attempts to issue invoice | Rejected with HTTP 403 Forbidden | Rejected (HTTP 403) |
| TC-RBAC-02 | FR-03, NFR-05 | Technician lists invoices or marks paid | Rejected with HTTP 403 Forbidden | Rejected (HTTP 403) |
| TC-RBAC-03 | FR-10, NFR-05 | Technician submits custom-priced item | Rejected with HTTP 403 Forbidden | Rejected (HTTP 403) |
| TC-RBAC-04 | FR-10, NFR-05 | Technician tampers with catalogue price | Server overwrites price from catalogue (1,250.00) | Saved catalogue price 1,250.00 |
| TC-RBAC-05 | FR-03, NFR-05 | Receptionist queries audit logs | Rejected with HTTP 403 Forbidden | Rejected (HTTP 403) |
| TC-RBAC-06 | FR-06, FR-16 | Technician reads vehicle history and dashboard | Invoices, finance card, and monthly revenue are null | All financial fields null |
| TC-RBAC-07 | FR-07, NFR-04 | Receptionist submits invalid job payload | Rejected with HTTP 400 validation error | Rejected (HTTP 400) |
| TC-RBAC-08 | FR-16, NFR-05 | Technician and receptionist request CSV | Both rejected with HTTP 403 Forbidden | Both rejected (HTTP 403) |
| TC-HTTP-01 | FR-02, NFR-04 | Request proxy redirect checks | Unauthenticated /dashboard gets 307; authed root gets 307 | Both returned HTTP 307 |
| TC-HTTP-02 | NFR-09 | GET /api/health transport headers | HTTP 200, status ok, Server-Timing, Cache-Control no-store | HTTP 200 with both headers |
| TC-HTTP-03 | FR-02, NFR-04 | Login cookie flags, /me, logout replay | HttpOnly and SameSite=Lax set; post-logout replay gets 401 | Flags present; replay got 401 |
| TC-HTTP-04 | NFR-04 | Cross-origin POST with evil Origin header | Rejected with HTTP 403 Forbidden (CSRF guard) | Rejected (HTTP 403) |
| TC-HTTP-05 | FR-03, FR-16 | Route-handler RBAC on invoices and CSV | Technician gets 403; admin gets 200 text/csv | Tech 403; admin 200 CSV |
| TC-HTTP-06 | FR-11, FR-12 | Route POST /api/jobs/[id]/invoice stale v | Returns HTTP 409 VERSION_CONFLICT JSON error | Returned 409 VERSION_CONFLICT |
| TC-HTTP-07 | FR-01, NFR-04 | Spoofed forwarded IP and host without TRUST_PROXY | Rotating X-Forwarded-For stays 429 + Retry-After; host 403 | 429 with Retry-After; host 403 |
| TC-HTTP-08 | FR-01, NFR-04 | Per-IP login isolation with TRUST_PROXY=1 | Spoofed leading hop stays 429; distinct client IP gets 200 | Spoofed chain 429; clean IP 200 |

*Source: Own elaboration.*

Three test scenarios in Table 5.3 address the highest-risk operational failure modes. First, the parallel status-versus-invoice race test repeats simultaneous invoice issuance and status updates across ten clean database iterations; in every round, PostgreSQL row locking serializes execution so the job ends either in Invoiced (with the technician's edit rejected) or in In Progress (with zero invoices created). Second, the stale-invoice concurrency test verifies protection against silent scope drift during billing: when a technician reopens a job, adds two hours of labour, and re-completes it after an administrator loaded the screen, the administrator's stale billing submission fails with HTTP 409 until the updated version is reloaded. Third, the proxy-trust HTTP tests confirm that rotating forwarded IP headers cannot bypass login throttling when proxy trust is disabled, while enabling proxy trust isolates distinct workshop clients using the rightmost proxy-appended address.

### 5.2.3 Live Containerized HTTP Smoke Verification

To validate end-to-end transport behavior over real TCP connections against the built Docker Compose stack (with trusted-proxy mode disabled for direct loopback access), a reproducible live smoke script executed seven sequential HTTP checks on 29 December 2026 against the current application codebase (code revision 60e52a2, verified at commit b1abaa1). Table 5.4 reports the endpoints verified and the exact responses observed.

Table 5.4: Live HTTP Smoke Verification Checks Against Running Docker Container

| Check | Endpoint / Flow Verified | Observed Result |
| :--- | :--- | :--- |
| 1 | `GET /api/health` readiness | HTTP 200 with `{ status: "ok" }` |
| 2 | Unauthenticated access protection | `/api/dashboard` returned HTTP 401; `/dashboard` returned HTTP 307 redirect |
| 3 | Cross-origin CSRF protection | `POST /api/auth/login` with mismatched `Origin` returned HTTP 403 |
| 4 | Admin login, cookies, dashboard, CSV | `HttpOnly` and `SameSite=Lax` flags present; 6-month dashboard and CSV returned HTTP 200 |
| 5 | Technician RBAC over live HTTP | `/api/invoices` and CSV export returned HTTP 403; dashboard `finance` was `null` |
| 6 | Cross-client API status readback | Status change committed by admin read back by second client session in 37.9 ms |
| 7 | Logout session invalidation | `POST /api/auth/logout` returned HTTP 200 and invalidated server sessions |

*Source: Own elaboration (executed on 29 December 2026 against commit b1abaa1 / code revision 60e52a2).*

All seven live smoke checks returned their expected HTTP responses, confirming that the production container image, migration startup, cookie flags, CSRF guard, RBAC enforcement, and cross-session readback operate consistently outside the Vitest harness.

## 5.3 Concurrent HTTP Performance Benchmarking and NFR-03 Propagation

### 5.3.1 Benchmark Workload Design

Direct single-threaded service benchmarks with small sample sizes understate operational latency because they omit HTTP routing, cookie authentication, session lookups, JSON serialization, and concurrent background traffic. To measure end-to-end request behavior on the hardware described in Table 5.1, an automated HTTP benchmark was executed on 29 December 2026 against the current trusted-proxy codebase (code revision 60e52a2, verified at commit b1abaa1) using a compiled production Next.js server backed by the isolated test database populated with a five-year synthetic workshop dataset: 1,000 customers, 2,500 vehicles, 25,000 service jobs, and 67,000 line items (with PostgreSQL table statistics updated prior to timing).

Throughout the foreground benchmark, 16 distinct authenticated workshop staff sessions (2 administrators, 4 receptionists, and 10 technicians, assigned distinct simulated client addresses with trusted-proxy mode enabled for the benchmark server) continuously polled mixed operational endpoints (job queue, dashboard, and completed jobs) every 5,000 ms on staggered offsets, producing approximately 3.2 background read requests per second. Concurrently, 4 authenticated foreground workers executed 200 full HTTP iterations per workload (including reading the complete response body) so that p50, p95, p99, and maximum latencies remain statistically distinct, with p99 corresponding to the 198th of 200 samples rather than collapsing to the single maximum.

### 5.3.2 End-to-End Latency, Throughput, and Tail-Latency Analysis

Table 5.5 presents the measured latency distributions, request throughput, error counts, and NFR acceptance targets across all six foreground workloads and the concurrent 16-client background polling stream.

Table 5.5: Concurrent HTTP Benchmark Results (25,000 Jobs, 16 Polling Clients, 200 Runs)

| HTTP Workload | Runs | Errors | Target p95 | Min (ms) | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Req/s |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/jobs?status=IN_PROGRESS` (25k rows) | 200 | 0 | <= 500 ms | 15.27 | 18.75 | 18.43 | 22.12 | 25.23 | 32.22 | 211.1 |
| `GET /api/jobs?search=06 B` (25k rows) | 200 | 0 | <= 500 ms | 60.48 | 65.85 | 64.40 | 74.23 | 84.63 | 99.20 | 59.9 |
| `GET /api/vehicles/:id` (30 jobs / 25k total) | 200 | 0 | <= 250 ms | 8.40 | 11.13 | 10.60 | 15.80 | 17.91 | 23.05 | 357.9 |
| `POST /api/jobs/:id/invoice` (25 lines, ACID) | 200 | 0 | <= 1,000 ms | 26.46 | 39.89 | 39.01 | 49.27 | 69.02 | 84.15 | 99.5 |
| `GET /api/customers?search=Customer 042` (`pg_trgm`) | 200 | 0 | <= 250 ms | 6.23 | 8.19 | 7.91 | 10.12 | 17.41 | 18.07 | 485.9 |
| `GET /api/dashboard` (admin + 6-month history) | 200 | 0 | <= 500 ms | 15.53 | 22.78 | 21.76 | 30.49 | 33.12 | 41.07 | 174.8 |
| Background 16 polling clients (mixed 5 s cadence) | 71 | 0 | <= 500 ms | 9.86 | 48.77 | 25.04 | 43.43 | 875.16 | 875.16 | 3.2 |

*Source: Own elaboration (measured on 29 December 2026 on the Table 5.1 environment at commit b1abaa1 / code revision 60e52a2).*

Figure 5.1 visualizes the foreground p95 latencies from Table 5.5 against each workload's quantitative target on the 25,000-job dataset.

```mermaid
xychart-beta
    title "Foreground HTTP p95 Latency vs. Acceptance Target (ms, 25,000 Jobs)"
    x-axis ["Jobs Filter", "Plate Search", "Veh History", "Invoice 25L", "Cust Search", "Dashboard"]
    y-axis "Latency (ms)" 0 --> 1050
    bar [22.12, 74.23, 15.80, 49.27, 10.12, 30.49]
    line [500, 500, 250, 1000, 250, 500]
```

Figure 5.1: Foreground HTTP p95 Latency Compared to Per-Endpoint NFR Targets

*Source: Own elaboration based on benchmark data in Table 5.5.*

Across all six foreground workloads, zero HTTP or database errors occurred and measured p95 latencies remained between 10.12 ms and 74.23 ms (between 6.7x and 24.7x below the self-defined NFR-01 and NFR-02 thresholds): trigram-indexed customer substring search recorded a p95 of 10.12 ms at 485.9 req/s, 30-job vehicle history retrieval over 25,000 rows recorded 15.80 ms at 357.9 req/s, administrator dashboard aggregation with six-month summaries recorded 30.49 ms, and 25-line-item ACID invoicing with dual locking and version checks completed at a p95 of 49.27 ms (99.5 invoices/s).

Equally informative is the tail-latency behavior observed on the 16 concurrent background polling clients in Table 5.5. Across the 71 background polling requests issued during the run, median latency remained low (25.04 ms) and p95 (43.43 ms) stayed well below 500 ms, while the single worst tail sample (at which p99 coincides with the maximum over 71 samples) spiked to 875.16 ms. That transient tail spike coincided with the 4 foreground workers executing 200 back-to-back 25-line-item invoicing transactions at 99.5 writes/s, saturating PostgreSQL row locks on the yearly invoice counter and queuing concurrent reads behind the default single-node connection pool. Although a single small workshop will not issue nearly 100 invoices per second in practice, this observation directly supports the Section 3.7 scalability analysis: under sustained multi-branch write bursts, separating reporting reads onto a read replica and adding PgBouncer connection pooling would be necessary to prevent read-tail queuing.

### 5.3.3 Near-Real-Time Status Propagation Analysis (NFR-03)

For a periodic polling architecture configured with a 5,000 ms refresh interval and background-tab refetching enabled [29], the visibility latency observed by a second workstation follows directly from the design: it equals the remaining phase offset until that client's next scheduled poll (between 0 and 5,000 ms) plus the combined write-and-read HTTP request latency. Consequently, the five staggered propagation trials executed during the 25,000-job benchmark (using scheduled observer phase offsets of 500 ms, 1,500 ms, 2,500 ms, 3,500 ms, and 4,500 ms under 16-client background load) are not an independent experimental discovery of the 5-second ceiling; rather, they verify that server-and-transport overhead stays small relative to the configured polling interval.

The observed end-to-end visibility durations were 553.3 ms, 1,542.9 ms, 2,537.2 ms, 3,538.3 ms, and 4,552.8 ms. Subtracting each trial's scheduled phase offset isolates a request-and-readback overhead of 37.2 ms to 53.3 ms under concurrent load (closely matching the 37.9 ms uncontested readback recorded in Table 5.4). Because this overhead remains near 0.05 seconds, cross-client visibility remains governed predictably by the 5-second polling cadence across both focused and inactive browser tabs.

## 5.4 Pilot Usability Evaluation (Task Completion and SUS)

### 5.4.1 Study Protocol, Ethics, and Standardized Instrument

Automated benchmarks evaluate functional correctness and server latency, but cannot assess whether human users navigate the workflow without confusion. To obtain preliminary evidence on ISO/IEC 25010 interaction capability (NFR-10) [11], a small-scale pilot usability evaluation was conducted on 11 December 2026 in person on campus at WSB Merito University in Wrocław with six university student participants (n = 6) operating the live AutoServis Pro web application on a desktop browser. All six participants (P1 through P6) were independent university students who had no prior involvement in designing, developing, testing, or authoring AutoServis Pro. Participation was voluntary; before beginning, each participant was briefed on the study purpose and gave verbal informed consent for their anonymized task timings, questionnaire ratings, and observational notes to be recorded and included in this thesis without personally identifiable information.

Each participant received a brief verbal overview of the three workshop roles and then completed four representative operational tasks independently while completion times were timed with a stopwatch:

1. Task T1 (Intake as Receptionist): Log in as Receptionist, register a new customer and vehicle, and open a new service job assigned to a technician.
2. Task T2 (Repair work as Technician): Switch to Technician, locate the assigned job, advance its status to In Progress, add a catalogue spare part and labour item, and mark the job Completed.
3. Task T3 (Billing as Administrator): Switch to Administrator, locate the completed job, issue an internal invoice, inspect the 20% VAT breakdown, and mark the invoice Paid.
4. Task T4 (History lookup): Retrieve the vehicle's chronological service history via license plate search (internal reference target: 30 seconds or less).

Immediately after Task T4, each participant completed John Brooke's standardized 10-item System Usability Scale (SUS) questionnaire on a 1-to-5 Likert scale [12]. SUS was chosen because it is technology-agnostic, concise, and widely used across operational dashboard evaluations; for example, a systematic literature review by Almasi et al. covering 29 studies of clinical and administrative dashboards in healthcare settings reported SUS as the most frequently applied standardized usability questionnaire [41]. Individual SUS scores (0 to 100) are calculated by subtracting 1 from odd-numbered items, subtracting even-numbered items from 5, summing the ten adjusted scores, and multiplying by 2.5 [12]. On Bangor, Kortum, and Miller's empirical adjective rating scale, 68 represents an average score, 71.4 marks "Good", and 85.5 marks "Excellent" [13]. The complete anonymized raw questionnaire responses are archived in Appendix B (Table B.2) and in the repository's CSV dataset.

### 5.4.2 Quantitative Results and Qualitative Observations

All six participants completed all four tasks without intervention (24 of 24 task attempts completed). Table 5.6 summarizes individual task completion times, raw SUS ratings, computed SUS scores, and qualitative observations recorded during the sessions.

Table 5.6: Pilot Usability Study Task Completion Times and Individual SUS Scores (n = 6)

| Participant | Profile | T1 Intake (s) | T2 Repair (s) | T3 Billing (s) | T4 History (s) | SUS Raw Responses (Q1 to Q10) | SUS Score | Observation / Participant Note |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| P1 | University student | 74 | 37 | 44 | 24 | 4, 2, 5, 1, 4, 2, 5, 2, 4, 1 | 85.0 | Found the interface comfortable to use |
| P2 | University student | 70 | 55 | 32 | 21 | 5, 1, 5, 1, 5, 1, 5, 1, 4, 1 | 97.5 | Reported controls were clear and accessible |
| P3 | University student | 65 | 63 | 50 | 30 | 4, 1, 5, 1, 4, 1, 5, 1, 5, 2 | 92.5 | Liked the interface layout and functionality |
| P4 | University student | 90 | 53 | 27 | 28 | 4, 1, 5, 2, 5, 2, 4, 2, 4, 2 | 82.5 | Experienced no workflow issues; felt responsive |
| P5 | University student | 80 | 46 | 31 | 18 | 5, 1, 5, 1, 4, 2, 5, 2, 5, 1 | 92.5 | Spent ~7 s locating Sign Out to switch roles |
| P6 | University student | 77 | 39 | 30 | 15 | 5, 2, 5, 2, 5, 1, 5, 2, 5, 1 | 92.5 | Did not notice parts catalogue dropdown immediately |
| Mean (SD) | n = 6 | 76.0 (8.6) | 48.8 (10.0) | 35.7 (9.1) | 22.7 (5.8) | Range: 82.5 to 97.5 | 90.4 (5.6) | 100% task completion (24 / 24 attempts) |

*Source: Own elaboration based on pilot study data collected on 11 December 2026 and SUS methodology [12], [13].*

Three key observations emerge from Table 5.6:

1. Standardized SUS scores: Across the six participants, the mean SUS score was 90.4 out of 100 (sample standard deviation 5.6, range 82.5 to 97.5), exceeding both the NFR-10 reference target of 70 and Bangor et al.'s "Excellent" benchmark of 85.5 [13].
2. Task completion durations: Full intake (T1) averaged 76.0 s (SD 8.6 s); technician status and line-item entry (T2) averaged 48.8 s (SD 10.0 s); invoicing and payment recording (T3) averaged 35.7 s (SD 9.1 s); and vehicle service history lookup (T4) averaged 22.7 s (SD 5.8 s), with all six participants finishing within 30 seconds.
3. Interface friction points: Observational notes from P5 and P6 identified two concrete, minor usability issues despite high numeric scores. Participant P5 spent roughly 7 seconds looking for the sidebar sign-out control when switching between workshop roles, and Participant P6 did not immediately notice the parts catalogue dropdown inside the add-item dialog. Surfacing a persistent account control in the top header and making the catalogue selector visually prominent would improve first-time discoverability.

## 5.5 Summary of Requirements Traceability

Table 5.7 consolidates all ten non-functional requirements defined in Chapter 3 against the quantitative evidence gathered in Sections 5.1 through 5.4.

Table 5.7: Consolidated Verification Matrix for Non-Functional Requirements (NFR-01 to NFR-10)

| NFR ID | Quality Target | Measured Evidence | Assessment |
| :--- | :--- | :--- | :--- |
| NFR-01 | Reads p95 <= 500 ms (jobs/dashboard) and <= 250 ms (history/search) over 25k jobs | Job filter 22.12 ms, plate search 74.23 ms, dashboard 30.49 ms, history 15.80 ms, customer search 10.12 ms (0 errors) | Met (synthetic local benchmark) |
| NFR-02 | 25-line-item ACID invoicing p95 <= 1,000 ms under concurrent polling | p95 = 49.27 ms, p99 = 69.02 ms across 200 concurrent HTTP transactions (0 errors) | Met (synthetic local benchmark) |
| NFR-03 | Cross-client status visibility <= 5 s (active and background tabs) | 5 s polling with background refetch; 37.2 to 53.3 ms request overhead in staggered trials (max 4,552.8 ms) | Met (bounded by polling design) |
| NFR-04 | Secure password hashing, opaque SHA-256 sessions, cookies, CSRF, proxy trust | TC-AUTH-01 to TC-AUTH-06, 2 proxy unit tests, and TC-HTTP-01 to TC-HTTP-04, 07, 08 succeeded | Met |
| NFR-05 | 100% server-side RBAC and per-location isolation | TC-RBAC-01 to TC-RBAC-08, TC-LOC-01, and TC-HTTP-05 succeeded; finance null for technicians | Met |
| NFR-06 | Zero lost updates, zero stale billings, zero duplicate/gapped invoices | TC-CONC-01 to TC-CONC-06 and TC-HTTP-06 succeeded (10-round race and 8-way numbering) | Met |
| NFR-07 | Zero binary floating-point rounding drift | Exact decimal half-up rounding verified in unit suite and PostgreSQL CHECK constraints | Met |
| NFR-08 | 100% atomic audit logging on mutations and exports | TC-INV-07 and TC-RPT-01 verified transactional audit rows for invoicing, payment, and CSV exports | Met |
| NFR-09 | Single-command reproducible containerized boot | Clean Docker Compose build booted cleanly and completed all 7 live HTTP smoke checks | Met |
| NFR-10 | Zero type/lint errors; pilot SUS mean >= 70 | 0 TypeScript errors, 0 ESLint errors, 55/55 tests succeeded, pilot SUS mean 90.4 (SD 5.6, n = 6) | Met (small student pilot) |

*Source: Own elaboration.*

## 5.6 Threats to Validity

An objective engineering evaluation must explicitly examine the methodological boundaries that limit how broadly the preceding measurements can be generalized [10]. Five main threats to validity apply to this evaluation:

1. Synthetic benchmark data (external and construct validity): The 25,000-job and 67,000-line-item dataset used in Section 5.3 was generated programmatically with uniform distributions across vehicle brands, statuses, and item counts. Real multi-year workshop databases exhibit skewed customer repeat frequencies, longer free-text diagnostic notes, seasonal workload clustering, and table bloat from ongoing updates and deletions, which can affect PostgreSQL index selectivity and query plans differently than freshly analyzed synthetic rows.
2. Single-machine loopback testbed (internal and external validity): As documented in Table 5.1, the Next.js server, the Dockerized PostgreSQL 16 database, and the benchmark client workers all ran on a single local laptop over loopback networking. This setup eliminates real LAN or Wi-Fi packet latency, TLS handshake overhead from an HTTPS reverse proxy, and realistic multi-device client rendering costs, while simultaneously causing the application, database, and load generator to compete for the same CPU cores and memory bandwidth.
3. Small computer-literate student sample for usability (external validity): The pilot SUS evaluation in Section 5.4 involved six university students tested in a quiet campus setting rather than practicing automotive mechanics, service advisors, or workshop owners operating under noisy bay conditions, interruptions, or tablet ergonomics. High computer literacy among students tends to elevate SUS scores and shorten task times, and a sample of six participants cannot support statistical generalization to the broader SME workforce.
4. Design-dependent NFR-03 propagation check (construct validity): Because periodic 5-second polling defines the visibility window structurally, the staggered trials in Section 5.3.3 primarily reflect the chosen phase offsets (0.5 s to 4.5 s) plus approximately 0.05 s of HTTP request latency. They confirm low server overhead within the polling budget rather than acting as an independent empirical proof of real-time push delivery; real browser tabs subject to aggressive operating-system sleep or power-saving policies could still experience slightly delayed timer callbacks outside a controlled benchmark.
5. Self-defined NFR thresholds and absence of a paper baseline (construct validity): The quantitative acceptance targets in Table 3.2 (250 ms, 500 ms, and 1,000 ms p95 latencies; 30-second history lookup; SUS mean of at least 70) were established internally for this project rather than derived from an external industry SLA or benchmarked directly against a live automotive workshop's existing paper records. Consequently, while the measurements show clear engineering headroom against the project's targets, they do not directly quantify percentage time savings compared to physical paper folders in an active repair shop.

Recognizing these threats frames the Chapter 5 results accurately: the automated tests establish functional, security, and concurrency invariants on PostgreSQL 16, the HTTP benchmark characterizes end-to-end request behavior and lock-contention limits on a single-host 25,000-job workload, and the SUS pilot provides encouraging preliminary usability evidence that should be validated in a live workshop field study. Chapter 6 reviews these findings against the initial thesis objectives and outlines concrete lessons learned and future work.
