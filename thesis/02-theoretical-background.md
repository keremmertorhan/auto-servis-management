# Chapter 2: Theoretical Background and Related Work

This chapter establishes the software engineering concepts, database principles, security models, and synchronization mechanisms that underpin the design of AutoServis Pro. Rather than treating these topics in the abstract, each section examines the concrete engineering trade-offs relevant to a small-business transactional web application and concludes with a comparative analysis of existing approaches used by independent automotive service workshops.

## 2.1 Web Application Architectures for Operational Business Systems

### 2.1.1 Layered Architecture and Separation of Concerns

The architectural structure of an enterprise web application determines how effectively it can be tested, maintained, and evolved as operational requirements grow [10], [11]. A foundational pattern for business information systems is the Layered Architecture, formalized in enterprise software literature by Fowler [14]. In a layered design, system responsibilities are partitioned into four distinct horizontal tiers with strict dependency boundaries:

1. Presentation layer: Renders user interfaces, captures user input, formats localized display values (such as dates and currency), and manages client-side view state. Presentation components must remain free of authoritative security decisions or transactional persistence rules.
2. Transport and API layer: Exposes HTTP endpoints following resource-oriented conventions derived from the Representational State Transfer (REST) architectural style [15]. This layer parses request payloads, validates input schemas, enforces authentication and cross-site request forgery checks, translates domain exceptions into deterministic HTTP status codes, and serializes responses.
3. Application service and domain layer: Encapsulates business workflows, authorization rules, finite-state transitions, financial calculations, and transaction boundaries [14]. By isolating business logic inside framework-agnostic service modules rather than embedding it directly inside HTTP route handlers or user-interface components, the same domain invariants can be invoked uniformly by web requests, automated integration tests, and administrative scripts.
4. Data persistence layer: Manages relational schema mapping, parameterized query execution, connection pooling, and transactional ACID guarantees within a database management system [9].

Strict separation of concerns improves multiple quality characteristics defined in ISO/IEC 25010:2023 [11]. Maintainability increases because changes to visual components do not require modifying database transactions, while testability improves because core domain and service rules can be verified deterministically without driving a web browser [10], [14].

### 2.1.2 Modular Monolith versus Microservices for Small-Business Workloads

A recurring architectural decision in modern web engineering is whether to deploy a system as a modular monolith or as a set of distributed microservices [10], [14]. Microservice architectures decompose a system into independently deployable network services, each owning its private data store. While this model benefits large engineering organizations that must scale disparate subsystems independently and deploy dozens of teams in parallel, it introduces substantial operational and transactional overhead: distributed network latency, eventual consistency across service boundaries, saga-based compensation workflows for multi-entity operations, inter-service authentication, and complex container orchestration [8], [10].

In an automotive service workshop, core operational entities (customers, vehicles, service jobs, parts catalogues, invoices, and audit logs) are tightly coupled within single transactional workflows. Issuing an invoice, for example, must verify the job state, copy immutable snapshots of all line items, increment a sequential invoice counter, lock the service job against further modification, and write a corresponding audit record atomically. Executing this workflow inside a single relational database transaction within a modular monolith preserves strong ACID consistency without distributed two-phase commit complexity [8], [9].

Furthermore, empirical research on SME digital transformation highlights that smaller enterprises with limited technical staff benefit most from focused, maintainable architectures aligned with their operational scale rather than over-engineered enterprise topologies [6]. Modern full-stack web frameworks such as Next.js allow the presentation tier, HTTP route handlers, and decoupled server-side service modules to be compiled and deployed inside a single containerized runtime alongside a relational database [16], [17]. Table 2.1 summarizes the key engineering trade-offs between the two architectural styles in a small-business context.

Table 2.1: Architectural Trade-Offs Between Modular Monolith and Microservices for Small-Business Workloads

| Criterion | Modular Monolith | Microservices Architecture |
| :--- | :--- | :--- |
| Transactional consistency | Native single-database ACID transactions across coupled entities | Distributed transactions or eventual consistency (sagas) required |
| Operational complexity | Single application container plus one database instance | Multiple services, service discovery, API gateway, distributed tracing |
| Inter-module latency | In-process function calls (sub-millisecond) | Network serialization and RPC/HTTP overhead on every boundary |
| Maintainability for small teams | Clear internal module boundaries with unified build and test pipeline | High DevOps overhead across multiple repositories and deployments |
| Multi-location scaling path | Vertical scaling, read replicas, and targeted extraction of hotspots | Independent horizontal scaling of every bounded context |

*Source: Own elaboration based on [6], [8], [10], [14], [17].*

As shown in Table 2.1, a modular monolith does not sacrifice internal discipline; rather, it enforces clean module boundaries in code while avoiding premature distributed-systems complexity. For a single independent workshop, and even for a regional operator expanding to several branches, the modular monolith provides superior transactional reliability, lower infrastructure cost, and straightforward deployment reproducibility.

## 2.2 Relational Data Modeling, Normalization, and Indexing

### 2.2.1 Relational versus NoSQL Paradigms for Financial Workflows

Selecting the underlying storage paradigm is one of the most consequential design choices in a data-intensive business application [8]. In Codd's relational model, data is organized into structured relations (tables) composed of tuples (rows) and typed attributes (columns), with entity relationships enforced declaratively through primary keys, foreign keys, check constraints, and unique indexes [9], [18]. By contrast, document-oriented NoSQL databases store semi-structured nested documents (typically JSON or BSON), prioritizing flexible schemas and horizontal sharding over multi-collection joins and rigid relational invariants [8].

Workshop management data exhibits high relational density and strict financial invariants. A single customer may own multiple vehicles; each vehicle accumulates dozens of historical service jobs over several years; each job references multiple line items tied to a parts catalogue, tracks every status transition, and produces at most one active invoice that must never be duplicated. Expressing these relationships in a document database creates structural dilemmas: embedding all service jobs inside a vehicle document leads to unbounded document growth and difficult cross-entity reporting, whereas normalizing documents into separate collections forces the application layer to emulate foreign-key integrity and multi-entity joins manually [8]. Table 2.2 contrasts the two storage paradigms across operational workshop requirements.

Table 2.2: Comparison of Relational (RDBMS) and Document-Oriented (NoSQL) Storage for Workshop Operations

| Engineering Requirement | Relational Database (RDBMS) | Document-Oriented Database (NoSQL) |
| :--- | :--- | :--- |
| Referential integrity | Enforced natively by foreign-key constraints in the storage engine | Enforced primarily in application code |
| Financial arithmetic and precision | Native fixed-precision `DECIMAL` / `NUMERIC` types preventing floating-point drift | Often relies on IEEE-754 doubles unless explicit decimal wrappers are used |
| Multi-entity aggregations | Native SQL `JOIN` and `GROUP BY` across jobs, vehicles, and invoices | Complex aggregation pipelines or pre-computed materialized views |
| Database-level uniqueness invariants | Conditional partial unique indexes (e.g., one active invoice per job) | Limited conditional uniqueness enforcement across related documents |
| Schema evolution trade-off | Explicit, versioned SQL migrations required before structural changes | Flexible schema-on-read; lower upfront migration ceremony |

*Source: Own elaboration based on [8], [9], [18], [19].*

The comparison in Table 2.2 demonstrates that the primary trade-off accepted when choosing a relational database (requiring explicit versioned schema migrations for structural changes) is directly outweighed by engine-level referential integrity, exact fixed-precision decimal arithmetic, expressive multi-table reporting, and strong concurrency primitives.

### 2.2.2 Database Normalization (1NF–3NF) and Intentional Denormalization

Relational database normalization is a formal design methodology aimed at eliminating data redundancy and preventing insertion, update, and deletion anomalies [9], [18]. In classical relational theory, three foundational normal forms govern operational schema design. First Normal Form (1NF) requires that every column store atomic, indivisible values rather than repeating groups or embedded arrays [9]. In a workshop system, service line items and status transition histories must therefore be placed in dedicated child tables rather than serialized inside a single column on the parent service job.

Second Normal Form (2NF) builds on 1NF by requiring that every non-key attribute be fully functionally dependent on the entire primary key rather than on part of a composite key [9]. Using surrogate single-column primary keys (such as UUIDs) alongside explicit business uniqueness constraints ensures that non-key attributes depend on the whole key. Third Normal Form (3NF) further eliminates transitive dependencies so that no non-key attribute depends on the primary key through another non-key attribute [9]. In practice, a service job references a vehicle identifier rather than duplicating the customer's name, phone number, or license plate; updating a customer's contact number in a single row therefore propagates consistently across all associated vehicles and active jobs without update anomalies.

Strict 3NF must nevertheless be applied thoughtfully in financial and historical domains. If an issued invoice or a completed service job dynamically joined live rows from a spare-parts catalogue or customer table to compute its displayed amounts, raising a part's catalogue price six months later, or a customer changing surnames, would retroactively mutate historical bills. Database engineering practice therefore pairs 3NF core entities with intentional snapshot denormalization on immutable historical artifacts [8], [9]. Copying unit prices and item descriptions at the moment a line item is recorded, and capturing customer identity, vehicle plate, subtotal, VAT rate, and totals onto an immutable invoice record upon issuance, guarantees historical financial accuracy without reintroducing operational redundancy.

### 2.2.3 Indexing Strategies for Multi-Year Operational Queries

As a small workshop operates over several years, transactional tables grow from hundreds to tens of thousands of rows. Without deliberate indexing, queries filtering active service jobs, reconstructing multi-year vehicle histories, or searching customers by partial name or license plate degrade into full sequential table scans whose latency grows linearly with table size [9], [19].

PostgreSQL provides specialized index structures suited to distinct query patterns [19]:

1. Composite B-Tree indexes: Organize keys in balanced tree order, supporting efficient equality filters, range scans, and pre-sorted retrieval [9], [19]. Indexing `(location_id, status, created_at)` allows a workshop queue view filtered by branch and status to return ordered results in logarithmic time without scanning archived historical rows.
2. Partial unique indexes: Enforce uniqueness only across rows matching a predicate (`WHERE` clause) [19]. In invoicing workflows, a partial unique index on `job_id` restricted to non-void invoices prevents double invoicing at the storage-engine level while still allowing a voided invoice to remain archived for auditability and a replacement invoice to be issued.
3. Generalized Inverted Indexes with trigrams (`pg_trgm` GIN): Standard B-Tree indexes accelerate prefix searches (`LIKE '06%'`) but cannot accelerate case-insensitive substring lookups (`ILIKE '%ABC%'`), which are common when receptionists search partial license plates or customer surnames [19]. PostgreSQL's `pg_trgm` extension decomposes strings into three-character sequences indexed in a GIN structure, allowing substring queries over large tables to execute in milliseconds.

Index design always involves a write-amplification trade-off: every additional index accelerates `SELECT` queries at the cost of extra disk space and index maintenance on `INSERT` and `UPDATE` operations [8], [9]. Selecting targeted composite, partial, and trigram indexes only for verified operational access paths keeps both read latency and write overhead bounded.

## 2.3 ACID Transactions and Concurrency Control

### 2.3.1 ACID Guarantees and ANSI SQL Isolation Anomalies

Multi-user operational systems must preserve correctness even when multiple staff members read and modify overlapping records simultaneously or when a process crashes mid-operation. Relational databases formalize transactional reliability through the ACID properties [8], [9]. Atomicity ensures that either all operations within a transaction commit permanently or none take effect upon failure or rollback. Consistency guarantees that every committed transaction moves the database from one valid state to another while respecting all declared constraints, foreign keys, and domain invariants. Isolation ensures that concurrent transactions execute without exposing intermediate inconsistent state to one another, and durability guarantees that committed effects persist in non-volatile storage despite power loss or software crashes.

The SQL standard defines four isolation levels (Read Uncommitted, Read Committed, Repeatable Read, and Serializable) originally framed around dirty reads, non-repeatable reads, and phantom reads [9]. In their seminal critique, Berenson et al. demonstrated that those three phenomena do not capture all real-world concurrency hazards under Multi-Version Concurrency Control (MVCC), notably highlighting lost updates and write skew [20].

In PostgreSQL, the default isolation level is `READ COMMITTED` implemented via MVCC, where readers never block writers and writers never block readers [19]. While MVCC provides high read concurrency, `READ COMMITTED` alone does not prevent a lost update when two users load the same service job record, edit different fields in their browsers, and submit updates consecutively. Without explicit application-level or lock-based concurrency control, the second `UPDATE` silently overwrites the first [8], [20].

### 2.3.2 Optimistic versus Pessimistic Concurrency Control

Database and enterprise architecture literature identifies two primary strategies for preventing lost updates and write races across concurrent transactions: Optimistic Concurrency Control (OCC) and Pessimistic Concurrency Control (PCC) [9], [14], [21].

Proposed by Kung and Robinson, Optimistic Concurrency Control assumes that write conflicts between users are relatively infrequent and avoids holding long-lived database locks during human think time [21]. In web applications, OCC is typically implemented using an integer `version` column on each mutable entity [8], [14]. When a client reads a record, it receives the current `version` (for example, `version = 3`). When submitting a modification, the client returns that expected version, and the server executes a conditional update (`WHERE id = :id AND version = :expectedVersion`, incrementing `version` atomically). If another user modified the record in the meantime, the conditional update matches zero rows, and the server rejects the stale mutation with HTTP `409 Conflict`, prompting the client to reload fresh state rather than silently overwriting the intervening edit.

By contrast, Pessimistic Concurrency Control acquires explicit row-level exclusive locks via `SELECT ... FOR UPDATE` in SQL before reading and mutating contended state, forcing concurrent writers targeting the same row to block until the active transaction commits or rolls back [9], [19]. PCC is particularly critical for short, high-stakes transactional operations such as generating a sequential invoice number from a yearly counter row or freezing a service job during invoice finalization, where retrying failed commits would risk numbering gaps or partially consistent artifacts [8]. Table 2.3 compares these concurrency mechanisms and their hybrid combination.

Table 2.3: Comparison of Concurrency Control Mechanisms in Multi-User Web Applications

| Mechanism | Primary Guarantee | Behavior Under Conflict | Strengths | Limitations |
| :--- | :--- | :--- | :--- | :--- |
| Optimistic Concurrency Control (OCC) | Detects stale reads across human think time via version check | Second writer receives conflict error (`409 Conflict`) and reloads | No locks held across HTTP requests; high read throughput | Requires clients to transmit version tokens and handle retries |
| Pessimistic Row Locking (`FOR UPDATE`) | Serializes concurrent writers inside an active DB transaction | Concurrent writers block until lock holder commits | Prevents races on counters and financial finalization | Cannot span disconnected HTTP requests; deadlock risk if lock order varies |
| Database Unique Constraints | Unconditional storage-engine invariant enforcement | Conflicting `INSERT`/`UPDATE` fails with unique violation | Defence-in-depth independent of application bugs | Covers uniqueness invariants only, not arbitrary workflow rules |
| Hybrid OCC + PCC + Constraints | Protects both cross-request staleness and simultaneous commit races | Stale request gets `409`; concurrent commits serialize deterministically | Eliminates lost updates, stale billing, and double invoicing | Requires disciplined lock ordering and version propagation on all mutations |

*Source: Own elaboration based on [8], [9], [14], [19], [20], [21].*

Table 2.3 illustrates why relying on a single concurrency control mechanism is insufficient for an operational billing system. Passing a job `version` token into every mutation, including invoice generation, prevents an administrator from inadvertently billing a job whose line items a technician modified moments earlier, while pairing that check with `SELECT ... FOR UPDATE` and a partial unique index guarantees deterministic serialization even if two requests reach the server within the same millisecond.

## 2.4 Web Application Security and Access Control

### 2.4.1 Threat Landscape: OWASP Top 10:2025 and Configuration Risks

Business management systems store personally identifiable customer records and internal financial documents, making systematic security engineering a core non-functional requirement [11]. The Open Worldwide Application Security Project (OWASP) publishes the OWASP Top 10:2025 consensus taxonomy of the most critical web application security risks [22]. Several categories directly govern the architecture of a small-business management platform:

1. A01:2025 (Broken Access Control): Remains the top web security risk, occurring when authorization checks are missing on server-side endpoints or enforced solely in the browser interface [22].
2. A02:2025 (Security Misconfiguration): Encompasses insecure default credentials, unhardened container configurations, overly permissive cookie flags, and exposed internal services [22]. In containerized deployments, NIST SP 800-190 highlights embedded credentials, exposed network services, and unhardened runtime defaults as recurring operational risks, underscoring the need for explicit hardening guidelines that clearly separate local demonstration settings from production configurations [23].
3. A04:2025 (Cryptographic Failures): Covers weak password storage, plaintext token persistence, or missing transport encryption [22].
4. A05:2025 (Injection): Arises when untrusted input is concatenated into SQL or command interpreters rather than bound via parameterized queries and strict schema validation [22].
5. A06:2025 (Insecure Design): Reflects missing architectural controls such as unvalidated state transitions or unprotected concurrent financial operations [22].
6. A07:2025 (Authentication Failures): Includes credential stuffing, brute-force attacks without throttling, username enumeration via timing differences, and flawed session lifecycle handling [22].
7. A09:2025 (Security Logging and Alerting Failures): Highlights the necessity of recording authoritative audit trails for sensitive state changes and financial operations [22].
8. A10:2025 (Mishandling of Exceptional Conditions): Addresses insecure failure modes where uncaught errors leak internal diagnostics or leave partial state uncommitted [22].

Framing security requirements against OWASP Top 10:2025 ensures that defensive controls are integrated directly into authentication, data access, error handling, and deployment design rather than bolted on after implementation.

### 2.4.2 Authentication, Stateful Sessions, and CSRF Defense

Secure user authentication begins with irreversible, computationally expensive password storage. Plain cryptographic hashes (such as SHA-256) execute too rapidly on modern hardware to resist offline brute-force cracking. Provos and Mazières introduced the bcrypt adaptive password hashing algorithm built on the Eksblowfish key schedule, incorporating a per-password random salt and a configurable work factor so computational cost can increase as hardware improves [24]. To defend against online password guessing without creating a denial-of-service vector against legitimate accounts, login throttling must track failed attempts by both the target account identifier and the client network address rather than by username alone, and unknown usernames should undergo dummy verification to prevent timing-based account enumeration [25].

Once authenticated, a web application must maintain session state across stateless HTTP requests. Two dominant mechanisms exist: stateful server-side opaque sessions and stateless JSON Web Tokens (JWTs) [25]. With opaque server-side sessions, the server generates a high-entropy random identifier, stores only its cryptographic digest (such as SHA-256) in the database alongside user identity and expiration timestamps, and transmits the raw token inside an HTTP cookie configured with `HttpOnly`, `SameSite=Lax`, and (under HTTPS) `Secure` attributes as specified in RFC 6265 [25], [26]. Table 2.4 compares stateful sessions and stateless JWTs for an internal workshop system.

Table 2.4: Comparison of Stateful Server-Side Sessions and Stateless JWT Authentication

| Evaluation Criterion | Stateful Server-Side Opaque Sessions | Stateless JWT (Bearer / Cookie) |
| :--- | :--- | :--- |
| Immediate session revocation | Instant via database row deletion or user deactivation check | Difficult before token expiry without adding a server-side denylist |
| Impact of database read leak | Stored SHA-256 token digests cannot be replayed directly | Signing secret compromise allows forging arbitrary tokens |
| Sliding shift-based expiry | Naturally extends active workshop shifts on authenticated activity | Requires refresh-token rotation machinery |
| Per-request database cost | One indexed primary-key lookup (sub-millisecond in PostgreSQL) | Zero DB lookup for signature verification alone |
| XSS token theft resistance | `HttpOnly` cookie is inaccessible to client-side JavaScript | `localStorage` tokens are directly readable if XSS occurs |

*Source: Own elaboration based on [25], [26].*

As summarized in Table 2.4, immediate revocation is essential in a small workshop: if a staff member leaves or an administrator deactivates an account, access must terminate on the very next request. Because cookie-based sessions are automatically attached by browsers to same-site requests, cookie authentication must be paired with Cross-Site Request Forgery (CSRF) protection [27]. Combining the `SameSite=Lax` cookie directive [26] with explicit server-side validation that the `Origin` (or `Referer`) header on every state-mutating request (`POST`, `PUT`, `PATCH`, `DELETE`) matches the application's host provides layered defense against cross-origin request forgery [27].

### 2.4.3 Role-Based Access Control (RBAC)

To enforce the principle of least privilege and separation of duties across distinct workshop staff roles, enterprise systems adopt Role-Based Access Control (RBAC), formalized by Sandhu et al. [28]. Instead of assigning individual permissions directly to user accounts, RBAC introduces an intermediate role abstraction: permissions are bound to organizational roles (such as Administrator, Receptionist, and Technician), and users are assigned to roles. This indirection simplifies administration as staff change and makes security policies auditable through an explicit role-permission matrix [28].

Consistent with OWASP A01:2025 [22], RBAC enforcement must reside strictly on the server inside the transport and service layers rather than solely in frontend navigation menus. Hiding an invoicing button or a financial summary tab in the user interface improves usability by reducing visual clutter, but provides zero security against direct HTTP requests crafted by an unauthorized authenticated user. Server-side permission guards, combined with response-field sanitization so restricted financial figures are never serialized to unauthorized roles, ensure that privilege boundaries hold regardless of client behavior.

## 2.5 Near-Real-Time Client–Server Synchronization Patterns

In collaborative operational applications, the term real-time is frequently used imprecisely. In systems engineering, a clear distinction must be drawn between hard or sub-second push communication (required for live telemetry, collaborative document editing, or financial trading feeds) and bounded near-real-time synchronization, where status updates propagate across shared workstations within a deterministic upper bound of a few seconds [8], [15].

Three primary browser-compatible synchronization patterns exist for updating shared operational views:

1. Periodic HTTP Polling: Clients issue lightweight, authenticated `GET` requests at a fixed interval (for example, every 5 seconds) using structured cache-management libraries such as TanStack Query [29]. Local mutations immediately invalidate affected query keys for instant feedback on the originating workstation, while background polling synchronizes other terminals. An important engineering nuance in modern browsers and query libraries is background-tab throttling: by default, libraries such as TanStack Query disable polling when a browser tab loses focus (`refetchIntervalInBackground: false`) [29], meaning a secondary status board in an inactive window becomes stale unless background refetching is explicitly enabled and verified.
2. Server-Sent Events (SSE): Standardized in Section 9.2 of the WHATWG HTML Living Standard, SSE maintains a persistent, unidirectional HTTP stream from server to client (`text/event-stream`) with built-in automatic reconnection [30]. SSE reduces redundant empty responses when updates are sparse, but requires long-lived server connections and, across multiple application instances, an external publish/subscribe broker (such as Redis) to fan out events.
3. WebSockets: Defined in RFC 6455, WebSockets upgrade an HTTP connection into a persistent, full-duplex TCP channel capable of low-latency bidirectional messaging [31]. While optimal for chat systems or interactive multi-player interfaces, WebSockets introduce stateful connection management, custom heartbeat and reconnection logic, sticky-session load-balancing constraints, and additional complexity in serverless or container-restarted web runtimes [16], [31].

Table 2.5 compares these three synchronization patterns for a workshop status board serving a small team.

Table 2.5: Engineering Trade-Offs of Near-Real-Time Web Synchronization Mechanisms

| Characteristic | Periodic HTTP Polling (≤ 5 s) | Server-Sent Events (SSE) | WebSockets (RFC 6455) |
| :--- | :--- | :--- | :--- |
| Communication direction | Client-initiated request/response | Server-to-client unidirectional push | Full-duplex bidirectional channel |
| Propagation latency | Bounded by poll interval (0–5 s) | Near-instant (sub-second) | Near-instant (sub-second) |
| Connection statefulness | Fully stateless standard HTTP | Long-lived HTTP connection per client | Long-lived upgraded TCP socket per client |
| Proxy / firewall compatibility | Universal (standard HTTP/HTTPS) | High (standard HTTP, buffering caveats) | Requires WebSocket upgrade support |
| Multi-instance scaling complexity | Trivial behind any HTTP load balancer | Requires pub/sub fan-out (e.g., Redis) | Requires sticky sessions + pub/sub broker |
| Suitability for 5–20 workshop clients | High (~1–4 lightweight GET req/s) | Medium–high (recommended upgrade path) | Over-engineered for status-board updates |

*Source: Own elaboration based on [15], [16], [29], [30], [31].*

As Table 2.5 indicates, for a workshop floor with 5 to 20 concurrent terminals monitoring job progression (Pending, In Progress, Waiting Parts, Completed, and Invoiced), periodic 5-second HTTP polling generates only 1 to 4 lightweight read requests per second. This load remains well within the throughput capacity of a single PostgreSQL instance [19], while keeping the architecture completely stateless, resilient to temporary network drops, and naturally compatible with HTTP cookie authentication. Should a deployment scale to dozens of concurrent branches, migrating status notifications to SSE backed by a publish/subscribe broker represents a clean incremental upgrade path.

## 2.6 Related Work and Existing SME Workshop Solutions

Research on SME digitalization and operational software engineering highlights a recurring tension between generic enterprise suites and the daily workflows of small specialized businesses [1], [3], [6], [7]. Recent applied studies illustrate how custom web and database-backed software addresses this operational gap across small workshops and service SMEs:

1. Custom shopfloor software bridging ERP limitations: Amaro et al. developed GIP (Integrated Production Management), a modular C# and SQL Server application for a precision-mechanics SME to automate technical drawing validation, part traceability, and centralized operational logging where horizontal ERP suites fell short on daily shopfloor workflows [32]. Their case study reinforces the premise that focused relational software tailored to floor-level operations yields practical traceability improvements over generic ERP adoption alone, although their system targets manufacturing part tracking integrated with an existing ERP rather than standalone automotive service job lifecycles and customer billing.
2. Web-based SME billing and inventory systems: Goel et al. presented BillWise Pro, an integrated web application supporting SME customer management, real-time inventory tracking, billing, and invoice generation with OTP-based authentication and operational dashboards [33]. While addressing the same manual-billing error problem in small businesses, its scope centers on general retail billing and stock alerts rather than multi-state repair job progression, concurrent edit-versus-invoice locking, or role-based separation between technical and financial personnel.
3. Repair-workshop web management systems: Ferdias et al. designed and implemented SIMASTOK, a web-based Laravel and MySQL management system for a motor repair and spare-parts workshop (SHR Jaya Motor) to replace fragmented manual recording, delayed stock updates, and unclear access control, validating functional behavior through Black Box Testing and User Acceptance Testing [34]. Their problem context closely parallels independent automotive repair shops and confirms the relevance of web-based RBAC in small workshops; however, the system focuses primarily on spare-parts inventory movements rather than finite-state service job orchestration, hybrid optimistic and pessimistic concurrency control for billing, or concurrent HTTP load evaluation.

In commercial practice, independent automotive service workshops typically choose among three broad tooling categories, each carrying distinct engineering and economic trade-offs [1], [3], [6], [7]:

1. Paper logs and general-purpose spreadsheets: Many small independent workshops begin with physical job folders, wall boards, and spreadsheet files such as Microsoft Excel or Google Sheets. While upfront cost is negligible and flexibility is high, spreadsheets lack relational foreign-key constraints, structured multi-user RBAC, immutable billing snapshots, transactional audit trails, and safe concurrent editing across workshop bays [1]. Over several years of vehicle histories, manual retrieval slows down and copy-paste pricing errors become common.
2. Horizontal SME ERP suites: General-purpose ERP platforms such as Odoo [35] and SAP Business One [36] (the latter also examined in SME ERP adoption case studies [7]) offer broad accounting, purchasing, human-resources, and CRM modules. However, empirical studies show that smaller enterprises often struggle with licensing costs, implementation consulting overhead, and steep learning curves when adapting horizontal ERP schemas to specialized repair-shop workflows [1], [3], [6], [7], [32].
3. Commercial automotive shop-management platforms: Vertical workshop platforms, including cloud SaaS suites such as Tekmetric [37] and Shopmonkey [38] as well as desktop or hybrid suites such as Mitchell 1 Manager SE [39], provide automotive-specific work orders, customer histories, and billing. While well suited to larger multi-bay shops, commercial platforms typically require recurring subscription or per-seat licensing fees, keep operational data within vendor-hosted ecosystems, and bundle dealership-oriented modules (such as marketing automation, parts-distributor ordering networks, or full fiscal accounting suites) that exceed the scope and budget of a single small workshop [1], [5], [6].

Table 2.6 compares these existing commercial categories against the focused, self-hostable engineering approach adopted for AutoServis Pro across criteria derived from Chapter 1.

Table 2.6: Comparative Overview of Management Approaches for Independent Automotive Workshops

| Criterion | Paper / Spreadsheets | Horizontal SME ERP | Commercial Automotive Suites | AutoServis Pro (This Thesis) |
| :--- | :--- | :--- | :--- | :--- |
| Automotive job-lifecycle fit | Manual, unstructured | Requires heavy customization | High (domain-specific) | High (tailored 5-state FSM) |
| Normalized multi-year vehicle history | Fragmented across files | Possible with custom modules | Built-in | Built-in 3NF + indexed search |
| Server-side RBAC & financial isolation | None or file-level only | Strong (complex to configure) | Strong | Strict 3-role server-side RBAC |
| Concurrency control & immutable bills | Vulnerable to overwrites | Transactional RDBMS | Transactional vendor backend | Hybrid OCC + row locks + snapshots |
| Self-hosting & full data ownership | Local files only | Self-hostable or cloud | Mostly vendor-hosted / proprietary | Self-hostable Docker Compose stack |
| Local Turkish operational defaults | Manual formulas | Paid localization packages | Often US/EU-centric or paid add-on | Built-in (TRY, 20% VAT, Europe/Istanbul) |
| Cost & complexity for 1 small shop | Low cost, high error rate | High setup & training burden | Recurring license / subscription fees | Open self-hosted stack, focused scope |

*Source: Own elaboration based on [1], [3], [6], [7], [32], [33], [34], [35], [36], [37], [38], [39].*

Taken together, both the academic related work [32], [33], [34] and the commercial landscape in Table 2.6 clarify the engineering niche addressed by this thesis. Existing academic prototypes for small workshops and SMEs frequently validate basic functional CRUD modules and stock workflows, whereas commercial vertical suites bundle broad dealership features behind recurring subscriptions. AutoServis Pro focuses on the core daily operations of a single independent Turkish workshop while explicitly addressing database normalization, hybrid optimistic and pessimistic concurrency control, server-side RBAC, OWASP-aligned session security, bounded near-real-time synchronization, and concurrent HTTP performance verification. Chapter 3 translates these foundations into concrete functional and non-functional requirements, system architecture diagrams, security controls, and a normalized relational database design.
