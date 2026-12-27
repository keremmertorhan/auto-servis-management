# Chapter 6: Conclusions and Future Work

This final chapter reviews the completed AutoServis Pro system against the general and specific objectives stated in Chapter 1, summarizes practical engineering lessons drawn from implementation, supervision review, and empirical testing, outlines the technical and methodological limitations of the project, and identifies concrete directions for future development.

## 6.1 Review of Thesis Objectives

The general objective of this Bachelor of Engineering thesis was to design, implement, and evaluate a reliable, secure, and maintainable web-based workshop management system for a small independent automotive service workshop operating in Türkiye, maintaining data integrity under concurrent multi-user operation. Across Chapters 3 through 5, the project addressed normalized relational modeling, database-level constraints, server-side access control, hybrid concurrency control, timezone-aware operational reporting, containerized deployment, and multi-layered quantitative verification [10], [11].

Table 6.1 maps each of the six specific objectives formulated in Section 1.3.2 to the implemented engineering artifacts and the corresponding verification sections in Chapter 5.

Table 6.1: Summary of Completed Deliverables Against Specific Thesis Objectives

| Objective | Planned Engineering Scope | Implemented Deliverable | Verification Reference |
| :--- | :--- | :--- | :--- |
| 1. Normalized relational data modeling | Normalized schema with financial snapshots and multi-year indexing | 13-table 3NF PostgreSQL schema with line-item and invoice snapshots, SQL check constraints, partial unique active-invoice index, composite B-Tree indexes, and trigram GIN indexes. | Sections 3.6, 5.2, 5.3 |
| 2. Layered web application and workflow | Layered application covering customers, vehicles, history, assignment, state tracking, and catalogue items | Four-layer Next.js 16.2.9 and TypeScript modular monolith separating UI, HTTP transport, decoupled service/domain modules, and Prisma/PostgreSQL persistence with zero type or lint errors. | Sections 3.3, 4.1, 5.2 |
| 3. Authentication and server-side RBAC | Server-side sessions, password hashing, CSRF protection, abuse throttling, and 3-role RBAC | Adaptive bcrypt hashing (cost 12) with dummy checks, proxy-gated progressive login backoff with Retry-After headers, SHA-256 opaque session cookies, cross-origin CSRF validation, and 16-permission RBAC with location and assignment scoping. | Sections 3.4, 4.2.1, 5.2 |
| 4. Concurrency-safe invoicing and auditability | Prevention of lost updates, stale billing, duplicate invoices, and numbering gaps with atomic auditing | Optimistic version checks across all job mutations including invoice issuance, ordered row-level exclusive locks on service jobs and yearly counters, partial unique active-invoice index, exact decimal 20% VAT math, and transactional audit logging. | Sections 3.5, 4.2.2, 5.2 |
| 5. Bounded synchronization and reporting | Bounded status visibility, dashboards, historical monthly summaries, and local-timezone export | Periodic 5-second polling with background-tab refetching enabled, Istanbul (UTC+3) calendar boundaries, six-month service and revenue trend reporting, and audited administrator-only CSV export. | Sections 4.2.4, 4.3.1, 5.3.3 |
| 6. Quantitative system evaluation | Automated functional, security, and concurrency suites, concurrent HTTP benchmark, and pilot SUS study | Executed all 55 automated tests against PostgreSQL 16, live containerized smoke checks, concurrent HTTP load benchmarking with background polling clients, a campus pilot SUS study, and an explicit threats-to-validity analysis [12], [13]. | Sections 5.2 to 5.6 |

*Source: Own elaboration.*

As summarized in Table 6.1, each objective defined in Chapter 1 was realized in executable software and evaluated using reproducible test suites, HTTP benchmarks, and a pilot usability study, with detailed numerical outcomes and validity boundaries documented in Chapter 5.

## 6.2 Engineering Lessons Learned

Carrying the project from problem specification through iterative supervision reviews and end-to-end benchmarking highlighted five practical systems engineering lessons:

1. Extending optimistic version checks to financial finalization closes subtle race windows: Early concurrency designs often apply optimistic version validation only to routine record edits while relying solely on pessimistic row locking for billing. During supervision review, however, a concrete concurrency gap was identified: if a technician reopens a completed job, adds another line item, and marks it completed again after an administrator loaded the job page, a version-unaware invoicing request locks the updated row and bills an item the administrator never saw. Requiring the client's loaded version during invoice issuance closed this scope-drift race, as verified by the concurrency and HTTP tests in Section 5.2.
2. Forwarded proxy headers must follow an explicit trust boundary: A second security flaw identified during supervision review showed that unconditionally reading forwarded client IP headers allows an attacker on a direct connection to bypass login throttling by rotating header values on each request, while clients without a proxy share a single fallback bucket. Gating forwarded IP and host header trust behind an explicit trusted-proxy setting, selecting the rightmost proxy-appended address when enabled, and applying progressive exponential backoff on direct connections addressed both the bypass vector and the shared-bucket lockout risk (Sections 4.2.1 and 5.2).
3. Containerized applications must decouple accounting calendars from host system clocks: Default Linux container images execute in UTC. Computing daily completion counters, monthly revenue totals, or sequential yearly invoice prefixes from raw server dates misattributes activity occurring between 00:00 and 02:59 local time in Türkiye (Istanbul, UTC+3). Computing explicit local midnight boundaries with the standard ECMAScript internationalization API preserved calendar accuracy without introducing external date libraries.
4. End-to-end concurrent HTTP benchmarking reveals queuing behavior that direct service tests conceal: Single-threaded service measurements omit HTTP parsing, cookie session lookups, serialization, and connection-pool contention. Running concurrent HTTP workloads alongside active background polling over a 25,000-job dataset confirmed comfortable foreground latencies while exposing a background-polling tail spike during sustained invoicing write bursts (Section 5.3.2). Observing that queuing effect directly supported the multi-branch read-replica and connection-pooling redesign outlined in Section 3.7.
5. Security engineering requires clear separation between demonstration and production configurations: Consistent with OWASP A02:2025 and NIST SP 800-190 [22], [23], packaging an immediately runnable demonstration stack (with seeded test accounts, plain-HTTP loopback cookies, and an exposed PostgreSQL port for local test execution) requires explicit documentation distinguishing demonstration conveniences from production hardening controls (Table 4.2).

## 6.3 System Limitations

An objective assessment must recognize the deliberate scope boundaries and residual limitations of the delivered system:

1. Single-branch administrative interface: Although the relational schema and service queries already isolate data by workshop location, cross-branch administrative management and consolidated multi-workshop reporting interfaces were kept out of scope for this release.
2. Internal workshop billing only: Invoices produced by AutoServis Pro follow Turkish operational conventions (TRY currency, 20% VAT, Istanbul calendar boundaries) for internal tracking and customer printouts, and do not connect to the Turkish Revenue Administration (GİB) e-Fatura or e-Arşiv fiscal gateways.
3. Process-local login throttling and polling ceiling: Storing progressive login backoff counters in Node process memory is adequate for a single-workshop container, but requires migration to a shared Redis store before running multiple load-balanced application replicas (Section 3.7). Similarly, 5-second HTTP polling suits 5 to 20 workshop terminals but should transition to Server-Sent Events (SSE) if deployed across dozens of concurrent branches [30].
4. Evaluation and sample boundaries: As detailed in Section 5.6, the performance measurements relied on a synthetic dataset executed on a single local machine against self-defined acceptance targets, and the pilot usability study involved six university students in a campus environment rather than practicing automotive mechanics on a workshop floor. While the pilot outcomes in Section 5.4 indicate clear initial learnability, they do not substitute for a longitudinal field evaluation comparing paper-based and digital task durations inside an active repair shop.

## 6.4 Directions for Future Work

Building on the modular architecture and normalized database established in this thesis, five concrete extensions are recommended for future iterations:

1. Multi-branch administration and infrastructure scaling: Introduce a super-administrator role with branch-scoped and consolidated financial dashboards using the existing location-partitioned schema, backed by Redis for shared rate limiting and SSE publish/subscribe fan-out, plus PgBouncer and a PostgreSQL read replica for reporting queries [19], [30].
2. Fiscal e-invoicing and accounting integration: Connect the immutable invoice snapshot model to an authorized Turkish e-Fatura or e-Arşiv integrator API and export journal entries compatible with standard accounting packages.
3. Customer communication and optional appointment scheduling: Add a dedicated booking calendar module prior to job intake alongside opt-in SMS or email status notifications when a vehicle transitions to Completed.
4. Targeted interface refinements from pilot observations: Address the two minor usability friction points noted in Section 5.4 by placing a clearer account and sign-out control in the top header and increasing the initial visual prominence of the parts catalogue selector inside the add-item dialog.
5. Longitudinal workshop field evaluation: Deploy the hardened production stack inside an operating independent automotive workshop to collect real-world staff usability feedback and controlled before-and-after measurements of vehicle-history lookup times and billing error rates.

In summary, AutoServis Pro shows how established software engineering practices (normalized relational modeling, hybrid concurrency control, server-side RBAC, OWASP-aligned authentication, bounded near-real-time synchronization, and reproducible quantitative testing) can be combined into a focused, maintainable, self-hostable management system tailored to the daily operations of a small independent workshop.
