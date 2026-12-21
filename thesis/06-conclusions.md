# Chapter 6: Conclusions and Future Work

This final chapter evaluates the completed AutoServis Pro system against the general and specific objectives defined in Chapter 1, synthesizes key engineering lessons drawn from implementation and empirical testing, acknowledges the technical and methodological limitations of the project, and outlines concrete directions for future evolution.

## 6.1 Achievement of Thesis Objectives

The general objective of this Bachelor of Engineering thesis was to design, implement, and quantitatively evaluate a reliable, secure, and maintainable web-based workshop management system for a small independent automotive service workshop operating in Türkiye, guaranteeing data integrity under concurrent multi-user operation. As evidenced across Chapters 3 through 5, the delivered system moves well beyond simple form-based data entry by integrating normalized relational modeling, engine-level constraints, server-side access control, hybrid concurrency control, timezone-aware operational reporting, containerized reproducibility, and multi-layered empirical verification [10], [11].

Table 6.1 evaluates each of the six specific objectives formulated in Section 1.3.2 against the concrete engineering deliverables and verification metrics achieved.

Table 6.1: Evaluation of Completed Work Against Specific Thesis Objectives

| Objective | Planned Engineering Deliverable | Achieved Implementation and Empirical Verification | Status |
| :--- | :--- | :--- | :--- |
| 1. Normalized relational data modeling | 3NF PostgreSQL schema with intentional financial snapshots and multi-year indexing | Implemented 13-table 3NF schema with snapshot denormalization on job line items and invoices, 4 SQL CHECK constraints, partial unique active-invoice index, composite B-Tree indexes, and `pg_trgm` GIN indexes; verified under 25,000 jobs and 67,000 line items. | Fully achieved |
| 2. Layered full-stack architecture and workflow | Four-layer web application covering customers, vehicles, history, assignment, FSM tracking, and catalogue items | Implemented four-layer Next.js 16.2.9 and TypeScript modular monolith separating UI, HTTP transport, decoupled service/domain modules, and Prisma/PostgreSQL persistence; 50 automated tests and 0 type/lint errors. | Fully achieved |
| 3. Server-side authentication and RBAC | Stateful DB sessions, bcrypt hashing, CSRF protection, throttling, and 3-role server-side RBAC | Implemented bcrypt (cost 12) with timing-safe dummy checks, composite `(username, IP)` throttling, SHA-256 opaque session cookies (`HttpOnly`, `SameSite=Lax`), CSRF `Origin` checks, and 16-permission RBAC with object-level scoping; verified by TC-AUTH-01 to TC-AUTH-05, TC-RBAC-01 to TC-RBAC-08, and TC-HTTP-01 to TC-HTTP-05. | Fully achieved |
| 4. Concurrency-safe atomic invoicing and auditability | Hybrid OCC + PCC locking, gap-free sequential numbering, double-invoice prevention, atomic audit log | Implemented `version` checking on every job mutation including invoice issuance, ordered `SELECT ... FOR UPDATE` locks on `service_jobs` and `invoice_counters`, partial unique DB index, exact decimal 20% VAT math, and transactional audit entries; verified by TC-CONC-01 to TC-CONC-06 and TC-INV-01 to TC-INV-07. | Fully achieved |
| 5. Near-real-time synchronization and reporting | Bounded polling (<= 5 s) across active and background tabs, 6-month dashboard, admin CSV export in local time zone | Implemented TanStack Query 5,000 ms polling with `refetchIntervalInBackground: true`, `Europe/Istanbul` calendar boundaries, six-month service/revenue summary, and audited admin-only CSV export; verified by TC-RPT-01, live smoke test (43.6 ms API visibility), and 5-second staggered trials (max 4,583 ms). | Fully achieved |
| 6. Quantitative system evaluation | Automated suites, 25,000-job concurrent HTTP benchmark, and pilot SUS usability evaluation | Executed 50/50 passing automated tests, 7/7 live smoke checks, 200-run concurrent HTTP benchmark with 16 polling clients (all foreground p95 41.23 to 170.89 ms, 0 errors), and pilot usability study (n = 6, 100% completion, mean SUS 90.4, SD 5.6) [12], [13]. | Fully achieved |

*Source: Own elaboration.*

Table 6.1 confirms that every functional and non-functional objective established at the outset of the project was realized in executable software and validated with reproducible measurements rather than qualitative claims.

## 6.2 Engineering Lessons Learned

Executing the full lifecycle from problem analysis to end-to-end load testing highlighted four practical systems engineering insights:

1. Extending optimistic version validation to financial finalization closes subtle concurrency gaps: Early concurrency designs often treat optimistic locking (`version`) as a guard for routine edits while relying solely on pessimistic row locking (`SELECT ... FOR UPDATE`) for billing. During design review, however, a concrete vulnerability emerged: if a technician reopens a job, adds an extra work item, and marks it completed again after an administrator loaded the job page, a version-unaware invoice call would lock the latest row and silently bill an item the administrator had never reviewed. Requiring the client's loaded `version` inside `issueInvoice` eliminated that silent scope-drift race completely (verified by `TC-CONC-06` and `TC-HTTP-06`).
2. Containerized business applications must decouple accounting calendars from host system clocks: Default Linux container images execute in UTC. Computing daily completion counters, monthly revenue totals, or sequential yearly invoice prefixes (`INV-YYYY-NNNNNN`) with raw server dates silently misattributes activity occurring between 00:00 and 02:59 local time in Türkiye (`Europe/Istanbul`, UTC+3). Resolving explicit local midnight boundaries via `Intl.DateTimeFormat` ensured calendar accuracy without introducing heavy third-party date libraries.
3. End-to-end concurrent HTTP benchmarking reveals infrastructure behavior that unit benchmarks conceal: Direct single-threaded service measurements omit HTTP parsing, cookie session lookups, serialization, and connection-pool contention. Running 200 concurrent HTTP iterations over 25,000 jobs alongside 16 active 5-second polling clients confirmed strong foreground performance (`p95 <= 170.89 ms`) while simultaneously uncovering a `1,214.03 ms` background-polling `p99` tail spike during the 32.9 writes/s invoicing burst. Observing that real queuing phenomenon directly validated the need for read-replica offloading and PgBouncer connection pooling at multi-branch scale.
4. Security engineering includes configuration transparency between demonstration and production modes: Consistent with OWASP A02:2025 and NIST SP 800-190 [22], [23], packaging an immediately runnable demonstration stack (with seeded test accounts, plain-HTTP loopback cookies, and an exposed PostgreSQL port for test execution) requires explicit documentation separating demonstration defaults from mandatory production hardening controls.

## 6.3 System Limitations

An objective engineering conclusion must recognize the deliberate boundaries and residual limitations of the delivered system:

1. Single-branch administrative interface: Although the relational schema and service queries already isolate data by `location_id`, cross-branch administrative management and consolidated multi-workshop reporting interfaces were kept out of scope for this release.
2. Internal workshop billing only: Invoices produced by AutoServis Pro follow Turkish operational defaults (TRY currency, 20% VAT, `Europe/Istanbul` year boundaries) for internal tracking and customer printouts, and do not connect to the Turkish Revenue Administration (GİB) e-Fatura or e-Arşiv fiscal gateways.
3. Process-local login throttling and polling ceiling: Storing failed login counters in Node process memory is sufficient for a single-workshop container, but requires migration to a shared Redis store before running multiple load-balanced application replicas (Section 3.7). Similarly, 5-second HTTP polling is well suited to 5 to 20 workshop clients but should transition to Server-Sent Events (SSE) if deployed across dozens of concurrent branches [30].
4. Pilot usability sample scope: The usability evaluation in Section 5.4 involved `n = 6` computer-literate students and peers rather than full-time automotive mechanics operating under noisy workshop floor conditions. While the mean SUS score of 90.4 and 100% task completion rate provide encouraging evidence of interface learnability, they do not substitute for a longitudinal field study comparing paper-based and digital task durations in a live garage.

## 6.4 Directions for Future Work

Building cleanly on the modular architecture and normalized database established in this thesis, five concrete extensions are recommended for future iterations:

1. Multi-branch administration and infrastructure scaling: Introduce a super-administrator role with branch-scoped and consolidated financial dashboards using the existing `locations` schema, backed by Redis for shared rate limiting and SSE Pub/Sub fan-out, plus PgBouncer and a PostgreSQL read replica for reporting queries [19], [30].
2. Fiscal e-invoicing and accounting integration: Connect the immutable invoice snapshot model to an authorized Turkish e-Fatura / e-Arşiv integrator API and export journal entries compatible with standard accounting packages.
3. Customer communication and optional appointment scheduling: Add a dedicated booking calendar module prior to job intake alongside opt-in SMS or email status notifications when a vehicle transitions to `COMPLETED`.
4. Targeted interface refinements from pilot observations: Address the two minor usability friction points identified in Section 5.4 by placing a clearer account and sign-out control in the top header and increasing the initial visual prominence of the parts catalogue selector inside the add-item dialog.
5. Longitudinal workshop field evaluation: Deploy the hardened production stack inside an active independent automotive workshop to collect real-world staff SUS feedback and controlled before-and-after measurements of vehicle-history lookup times and invoicing error rates.

In summary, AutoServis Pro demonstrates that established enterprise software engineering practices (normalized relational modeling, hybrid concurrency control, server-side RBAC, OWASP-aligned authentication, deterministic near-real-time synchronization, and rigorous empirical testing) can be combined into a focused, maintainable, self-hostable management system tailored directly to the operational realities of a small independent business.
