# Chapter 3: System Analysis and Design

This chapter translates the operational problems identified in Chapter 1 and the theoretical principles reviewed in Chapter 2 into a concrete systems engineering specification for AutoServis Pro. It defines the traceable functional and non-functional requirements, the role-based access model and service job state machine, the four-layer architecture and end-to-end request flow, the security and dual-locking concurrency mechanisms, the normalized 13-table relational schema with database-enforced invariants, and an architectural scalability assessment for expanding from a single workshop to five locations.

## 3.1 Requirements Specification

Requirements engineering follows the IEEE and ISO/IEC 25010:2023 quality framework so that every capability and quality target can be traced directly to both architectural controls and objective verification tests in Chapter 5 [10], [11].

### 3.1.1 Functional Requirements

Functional requirements define the operational behaviors, business invariants, and access boundaries that the system must deliver to workshop personnel. Table 3.1 specifies all sixteen functional requirements (FR-01 through FR-16) together with their verification identifiers.

Table 3.1: Functional Requirements Specification (FR-01 to FR-16)

| ID | Category | Requirement Description | Verification Reference |
| :--- | :--- | :--- | :--- |
| FR-01 | Authentication | Users authenticate with username and password verified against adaptive bcrypt hashes (work factor 12). Failed logins return a generic error and trigger progressive exponential backoff (15 s after 5 failures, doubling up to 15 min) with Retry-After headers, isolated by client IP when trusted-proxy mode is enabled. | TC-AUTH-01 to TC-AUTH-03, TC-AUTH-06, TC-HTTP-07, TC-HTTP-08 |
| FR-02 | Session Lifecycle | Successful logins create a server-side session with an 8-hour sliding expiration stored as a SHA-256 digest and delivered via an HttpOnly, SameSite=Lax cookie. Logout or account deactivation invalidates access immediately. | TC-AUTH-04, TC-AUTH-05, TC-HTTP-01, TC-HTTP-03 |
| FR-03 | RBAC Enforcement | Every API route and service operation enforces the role-permission matrix (Administrator, Receptionist, Technician) on the server, returning HTTP 403 Forbidden for unauthorized requests. | TC-RBAC-01 to TC-RBAC-08, TC-HTTP-05 |
| FR-04 | Customer Management | Administrators and receptionists can create, update, and search customers by name, phone number, or email address with server-side pagination. | API integration and UI workflow |
| FR-05 | Vehicle Management | Administrators and receptionists can register vehicles linked to an existing customer, enforcing unique license plates and optional unique 17-character VIN values. | API integration and UI workflow |
| FR-06 | Vehicle Service History | Any authenticated staff member can inspect a vehicle's complete chronological service history across workshop visits; financial invoice fields are omitted for technicians. | TC-HIST-01, TC-RBAC-06 |
| FR-07 | Job Intake and Assignment | Receptionists and administrators can open a new service job (initial status PENDING, optional mileage) and assign or reassign an active technician belonging to the same workshop location. | TC-JOB-01 |
| FR-08 | Job State Machine | Service job status transitions follow a strict finite state machine (PENDING, IN_PROGRESS, WAITING_PARTS, COMPLETED, CANCELLED); manual transition into INVOICED is prohibited. | TC-JOB-02 |
| FR-09 | Object-Level Scoping | Technicians can modify status or line items only on jobs assigned to them; users belonging to one workshop location cannot read or mutate jobs belonging to another location. | TC-JOB-03, TC-LOC-01 |
| FR-10 | Job Line Items and Pricing | Editable service jobs accept spare-part and labour line items from the catalogue, copying unit prices at insertion time. Only administrators may enter custom items or override catalogue prices. | TC-JOB-04, TC-RBAC-03, TC-RBAC-04 |
| FR-11 | Optimistic Concurrency | Every service job mutation, including status changes, line-item edits, and invoice issuance, requires the client's loaded version integer; stale mutations are rejected with HTTP 409 Conflict. | TC-CONC-01, TC-CONC-02, TC-CONC-06, TC-HTTP-06 |
| FR-12 | Atomic Invoice Issuing | Only administrators can issue an internal invoice for a COMPLETED job containing at least one line item. Issuing locks the job row, verifies its version, reserves a gap-free INV-YYYY-NNNNNN number in the workshop time zone, snapshots line items and 20% default VAT, and moves the job to INVOICED. | TC-INV-01 to TC-INV-03, TC-CONC-03 to TC-CONC-06 |
| FR-13 | Invoice Immutability | Issued invoice line items and totals cannot be modified after creation, and INVOICED jobs reject further status or line-item modifications. | TC-INV-04 |
| FR-14 | Payment and Voiding | Administrators can mark an ISSUED invoice as PAID, or VOID an unpaid ISSUED invoice with a mandatory reason, retaining the voided record for auditability and returning the job to COMPLETED. | TC-INV-05, TC-INV-06 |
| FR-15 | Status History and Audit | Every job status transition appends an entry to the status history table, and every state-mutating operation writes an audit log entry inside the same database transaction. | TC-INV-07 |
| FR-16 | Dashboard and CSV Export | The dashboard presents active jobs, current-day completions, customer and vehicle counts, status distribution, a six-month service and revenue trend, unpaid totals (financial fields restricted to administrators), and administrator-only CSV report export evaluated in the workshop time zone. | TC-RBAC-06, TC-RBAC-08, TC-RPT-01 |

*Source: Own elaboration.*

The functional requirements in Table 3.1 directly mirror the operational lifecycle described in Chapter 1, ensuring that financial controls (FR-10, FR-12, FR-13, FR-14), concurrency guarantees (FR-11, FR-12), and operational visibility (FR-15, FR-16) are specified as verifiable system behaviors rather than informal UI features.

### 3.1.2 Non-Functional Requirements

To evaluate the completed system objectively in Chapter 5, non-functional requirements are aligned with ISO/IEC 25010:2023 quality characteristics (performance efficiency, security, reliability, maintainability, portability, and interaction capability) and assigned explicit quantitative acceptance thresholds [11]. Table 3.2 defines all ten non-functional requirements (NFR-01 through NFR-10).

Table 3.2: Non-Functional Requirements Specification (NFR-01 to NFR-10)

| ID | Quality Characteristic | Quantitative Acceptance Target | Supporting Architectural Mechanism | Verification Method |
| :--- | :--- | :--- | :--- | :--- |
| NFR-01 | Performance Efficiency (Reads) | Over a 25,000-job dataset with 16 concurrent polling clients, filtered job lists and substring search achieve p95 latency of at most 500 ms; customer search and 30-job vehicle history achieve p95 latency of at most 250 ms. | Composite B-Tree indexes and PostgreSQL trigram GIN indexes on customer names and vehicle plates [19]. | End-to-end concurrent HTTP benchmark (200 runs per endpoint) |
| NFR-02 | Performance Efficiency (Writes) | Issuing a 25-line-item invoice inside a full ACID transaction under concurrent background polling achieves p95 latency of at most 1,000 ms with zero errors. | Single PostgreSQL transaction with targeted row locks, version verification, and nested batch line insertion [19], [40]. | End-to-end concurrent HTTP benchmark (200 invoice transactions) |
| NFR-03 | Responsiveness (Near-Real-Time) | A job status change committed by one user becomes visible on other connected workstations (both active and background browser tabs) within at most 5 seconds. | TanStack Query periodic polling every 5,000 ms with background refetching enabled plus immediate local cache invalidation [29]. | Live HTTP propagation smoke test and staggered 5-second polling trials |
| NFR-04 | Security (Authentication and Transport) | Zero plaintext passwords stored; 256-bit session tokens stored exclusively as SHA-256 digests; HttpOnly and SameSite=Lax cookies; CSRF Origin validation on all state-mutating HTTP requests; proxy headers ignored unless trusted-proxy mode is explicitly enabled. | Adaptive bcrypt hashing (cost 12), progressive login backoff, explicit TRUST_PROXY gating, server-side session storage, RFC 6265 cookie flags, and Host/Origin checks [24], [25], [26], [27]. | Automated authentication, unit proxy, and HTTP suites (TC-AUTH-01 to TC-AUTH-06, TC-HTTP-01 to TC-HTTP-04, TC-HTTP-07, TC-HTTP-08) |
| NFR-05 | Security (Authorization) | 100% server-side enforcement of role permissions and object-level ownership; unauthorized requests always return HTTP 403 or 404 without leaking financial data. | Centralized server-side authorization matrix, per-location query scoping, and role-based response filtering [22], [28]. | Automated RBAC and HTTP suites (TC-RBAC-01 to TC-RBAC-08, TC-LOC-01, TC-HTTP-05) |
| NFR-06 | Reliability (Data Integrity and Concurrency) | Zero lost updates under concurrent job edits, zero stale-version billings, and zero duplicate or gapped invoice numbers under parallel invoicing. | Hybrid OCC version checks, PCC SELECT FOR UPDATE row locks, partial unique index, and SQL CHECK constraints [19], [21]. | Automated concurrency race suite (TC-CONC-01 to TC-CONC-06, TC-HTTP-06) |
| NFR-07 | Reliability (Financial Accuracy) | Zero binary floating-point rounding drift across subtotals, 20% VAT calculations, and invoice totals. | Fixed-precision PostgreSQL DECIMAL columns paired with arbitrary-precision decimal arithmetic and half-up commercial rounding [19], [40]. | Automated financial domain unit tests |
| NFR-08 | Accountability (Auditability) | 100% of mutating workflow, status, and billing operations produce an atomic audit entry recording actor identity, action, entity reference, and timestamp. | Transactional audit logging executed inside the same database transaction as the parent mutation. | Integration verification (TC-INV-07) |
| NFR-09 | Portability and Reproducibility | Full application and PostgreSQL 16 database start cleanly from a single container orchestration command with deterministic schema migrations. | Multi-stage Docker image built via lockfile-verified installation and Docker Compose health-checked startup [17]. | Clean container rebuild and live HTTP smoke verification |
| NFR-10 | Maintainability and Usability | Zero TypeScript type errors and zero lint errors across the codebase; core domain logic decoupled from HTTP handlers; pilot System Usability Scale (SUS) mean score of at least 70 out of 100. | Four-layer modular architecture with pure domain modules and role-tailored user interface [12], [13], [14]. | Static analysis, 55 automated tests, and pilot SUS usability evaluation |

*Source: Own elaboration based on [10], [11], [12], [13], [22].*

Defining explicit numerical criteria in Table 3.2 provides objective verification targets. Every non-functional requirement maps to an automated test suite, benchmark measurement, or standardized usability score reported in Chapter 5.

### 3.1.3 Scope Alignment

The requirements specified in Tables 3.1 and 3.2 adhere strictly to the unified scope boundaries established in Section 1.4. In particular, the design operates for a single independent workshop using Turkish operational conventions (TRY currency, 20% VAT, Istanbul UTC+3 time zone, and internal workshop billing documents) while maintaining location-scoped relational tables for future expansion. Online appointment scheduling, multi-branch administration interfaces, legally binding national e-invoice integration, external supplier or payment-gateway APIs, customer self-service portals, and native mobile applications remain excluded from this system design.

## 3.2 Role-Based Access Control and Domain Workflow Design

### 3.2.1 Role-Permission Matrix and Object-Level Isolation

Following the RBAC model reviewed in Section 2.4.3 [28], AutoServis Pro defines sixteen atomic permissions grouped across three organizational roles reflecting a small automotive workshop's division of duties: Administrator (workshop owner or manager), Receptionist (front-desk intake coordinator), and Technician (bay mechanic). Table 3.3 defines the complete server-side permission matrix.

Table 3.3: Server-Side Role-Based Access Control Matrix

| Permission | Administrator | Receptionist | Technician |
| :--- | :---: | :---: | :---: |
| customer:read | Allowed | Allowed | Allowed |
| customer:write | Allowed | Allowed | Denied |
| vehicle:read | Allowed | Allowed | Allowed |
| vehicle:write | Allowed | Allowed | Denied |
| job:read | Allowed | Allowed | Allowed |
| job:create | Allowed | Allowed | Denied |
| job:assign | Allowed | Allowed | Denied |
| job:updateStatus | Allowed | Denied | Allowed (assigned jobs only) |
| job:editItems | Allowed | Denied | Allowed (assigned jobs only) |
| job:overridePrice | Allowed | Denied | Denied |
| invoice:read | Allowed | Allowed | Denied |
| invoice:issue | Allowed | Denied | Denied |
| invoice:markPaid | Allowed | Denied | Denied |
| invoice:void | Allowed | Denied | Denied |
| report:revenue | Allowed | Denied | Denied |
| audit:read | Allowed | Denied | Denied |

*Source: Own elaboration based on [22], [28].*

Role checks alone are insufficient when operational ownership boundaries exist within a role. AutoServis Pro therefore enforces two additional object-level rules inside the service layer: first, a technician holding status-update and line-item permissions can mutate only those service jobs explicitly assigned to the authenticated actor; second, every job, invoice, and dashboard query automatically filters by the authenticated user's workshop location, preventing cross-branch data exposure even if a record identifier is guessed. In addition, technicians cannot enter custom line-item prices: when a technician adds a spare part or standard labour item, the server ignores any client-supplied unit price and copies the authoritative price directly from the parts catalogue.

### 3.2.2 Service Job Finite State Machine

Service job progression is governed by a deterministic finite state machine enforced purely in the domain layer before any database update executes. Figure 3.1 depicts all six job statuses and the legal transitions among them.

```mermaid
stateDiagram-v2
    [*] --> PENDING : Job opened by Receptionist or Admin
    PENDING --> IN_PROGRESS : Work started
    PENDING --> CANCELLED : Cancelled before start
    IN_PROGRESS --> WAITING_PARTS : Awaiting spare parts
    IN_PROGRESS --> COMPLETED : Repair finished
    IN_PROGRESS --> CANCELLED : Cancelled during work
    WAITING_PARTS --> IN_PROGRESS : Parts arrived
    WAITING_PARTS --> CANCELLED : Cancelled while waiting
    COMPLETED --> IN_PROGRESS : Reopened for rework
    COMPLETED --> INVOICED : Atomic invoice issuance (Admin only)
    INVOICED --> COMPLETED : Unpaid invoice voided (Admin only)
    CANCELLED --> [*]
```

Figure 3.1: Service Job Lifecycle State Transition Diagram

*Source: Own elaboration.*

Two key invariants are visible in Figure 3.1. First, manual status transitions can never enter the Invoiced state; a job becomes Invoiced exclusively as an atomic side effect of issuing an invoice, and can leave Invoiced only if an administrator voids an unpaid invoice with an audited justification. Second, adding or removing line items is permitted only while a job is in one of the three open editable states (Pending, In Progress, or Waiting Parts). Once a technician marks a job Completed, the work scope is frozen for administrative review prior to billing; if additional work is discovered, the job must first be explicitly reopened to In Progress (incrementing its version and appending to the status history).

## 3.3 System Architecture and Request Flow

### 3.3.1 Four-Layer Modular Monolith Architecture

Consistent with the architectural trade-off analysis in Section 2.1 [10], [14], AutoServis Pro is structured as a four-layer modular monolith running inside a single Next.js application container backed by PostgreSQL 16 [16], [19]. Figure 3.2 illustrates the vertical layers and strict downward dependency direction from browser clients to database storage.

```mermaid
flowchart LR
    L1["1. Presentation\nReact Views\nTanStack Query 5s"]
    L2["2. API Transport\nProxy Guard, CSRF\nZod Validation"]
    L3["3. Service & Domain\nRBAC, FSM, Decimal\nDual Locking, Audit"]
    L4[("4. Persistence\nPrisma ORM\nPostgreSQL 16")]

    L1 -->|"HTTP + Cookie"| L2
    L2 -->|"Actor + Input"| L3
    L3 -->|"ACID + Locks"| L4
```

Figure 3.2: Four-Layer Modular Monolith Architecture

*Source: Own elaboration based on [14], [16], [19], [40].*

A foundational security boundary illustrated in Figure 3.2 is the separation between the Request Proxy Guard and the Service Layer. The proxy layer checks solely for the presence of a session cookie to redirect unauthenticated browser navigation cleanly to the login screen (HTTP 307). It is never trusted as a security gate: every API handler and service method independently validates the cryptographic session digest against PostgreSQL, verifies that the user account remains active, enforces CSRF origin checks on mutations, validates request payloads against strict schemas, and authorizes permissions before accessing data. Direct HTTP requests that bypass the web interface therefore encounter identical security and integrity rules.

### 3.3.2 End-to-End Authenticated Request Data Flow

To illustrate how presentation caching, transport security, domain rules, optimistic locking, and transactional auditability interact at runtime, Figure 3.3 traces a typical authenticated service job status update from click to commit.

```mermaid
sequenceDiagram
    participant UI as Browser Client (TanStack Query)
    participant HTTP as API Transport Layer
    participant SVC as Service and Domain Layer
    participant DB as PostgreSQL 16

    UI->>HTTP: POST /api/jobs/:id/status (toStatus, version)
    HTTP->>HTTP: Verify CSRF Origin and SHA-256 Session
    HTTP->>SVC: Invoke changeStatus(actor, jobId, payload)
    SVC->>SVC: Check RBAC permission and validate schema
    SVC->>DB: BEGIN TRANSACTION
    SVC->>DB: Load job (verify location and technician ownership)
    SVC->>SVC: Verify FSM transition canTransition(from, to)
    SVC->>DB: UPDATE service_jobs SET status, version=version+1 WHERE id and version match
    alt 0 rows updated (concurrent modification)
        DB-->>SVC: count = 0
        SVC-->>HTTP: ConflictError (409 VERSION_CONFLICT)
        HTTP-->>UI: 409 JSON response (display warning and refetch job)
    else 1 row updated
        SVC->>DB: INSERT job_status_history and audit_logs
        SVC->>DB: COMMIT
        HTTP-->>UI: 200 OK with Server-Timing header (invalidate local queries)
    end
```

Figure 3.3: Authenticated Service Job Mutation Sequence

*Source: Own elaboration.*

As Figure 3.3 demonstrates, the API layer attaches a server timing HTTP header to responses for transparent server-side latency observability, while typed domain errors for authentication, authorization, missing resources, validation, concurrency conflicts, and rate limiting map deterministically to HTTP status codes 401, 403, 404, 400, 409, and 429 without exposing raw stack traces or database internals. Upon a successful commit, the client invalidates its local job and dashboard query caches immediately while other open terminals observe the updated state within their 5-second background polling cycle [29].

## 3.4 Security Architecture Design

Defensive controls are designed systematically against the OWASP Top 10:2025 categories established in Section 2.4 [22] and implemented as reusable server-side primitives rather than ad-hoc checks:

1. Adaptive password verification and anti-enumeration (A04:2025, A07:2025): Staff passwords are salted and hashed using bcrypt with a work factor of 12 [24]. When an unrecognized username or deactivated account attempts to log in, the authentication service still executes a dummy bcrypt comparison before returning a uniform error message, preventing attackers from enumerating valid usernames through response-time side channels.
2. Proxy-aware progressive login throttling (A07:2025): Failed authentication attempts are tracked per normalized username and resolved client address over a 15-minute inactivity window. Rather than imposing an immediate 15-minute hard lockout upon five failures, the authentication service applies progressive exponential backoff (starting at 15 seconds after five consecutive failures and doubling on each subsequent failure up to a 15-minute ceiling), returning HTTP 429 Too Many Requests together with a standard Retry-After response header. Crucially, forwarded address headers (X-Forwarded-For and X-Real-IP) are ignored by default and trusted only when an administrator explicitly enables trusted-proxy mode (via the TRUST_PROXY setting documented in Chapter 4) behind a reverse proxy such as Nginx or Caddy. When proxy trust is enabled, the server reads the proxy-supplied real IP or the rightmost proxy-appended address in the forwarding chain so clients cannot bypass throttling by spoofing leading header values. In direct deployments without a reverse proxy, ignoring untrusted headers closes header-spoofing bypasses while the short initial backoff prevents a five-attempt burst from locking out shared local clients for 15 minutes.
3. Hardened stateful session cookies (A04:2025, A07:2025): Successful logins generate 32 cryptographically random bytes encoded in URL-safe Base64. Only the SHA-256 hex digest is persisted in the sessions table, ensuring that a read-only database compromise cannot directly replay active sessions [25]. Cookies are issued with HttpOnly, SameSite=Lax, Path=/, and Secure attributes (with Secure enabled by default in production unless explicitly overridden for plain-HTTP local demonstration) [26]. Sessions extend automatically on an 8-hour sliding shift window and verify account active status on every request so deactivated accounts lose access immediately.
4. Layered CSRF mitigation (A01:2025): Every state-mutating HTTP request verifies that the browser's Origin header matches the request's Host header, complementing SameSite=Lax cookie semantics [27]. Consistent with the proxy trust boundary above, a forwarded host header is consulted only when trusted-proxy mode is explicitly enabled, preventing untrusted clients from spoofing cross-origin checks on direct connections.
5. Schema validation and SQL injection defense (A05:2025): All request bodies and query parameters pass through strict typed schema validation before entering service methods. Database access relies on parameterized ORM queries [40], and raw SQL queries used for row-level locking bind parameters exclusively through tagged template literals rather than string interpolation.
6. Financial privilege separation and transactional auditing (A01:2025, A09:2025): Technicians hold zero invoice or price-override permissions, financial fields are redacted server-side from technician dashboard and vehicle-history responses, and every mutating workflow writes an audit log entry inside the same ACID transaction so no state change can commit without an accountability record.

## 3.5 Concurrency Control Design

A central engineering challenge in multi-user workshop software is maintaining data consistency when staff operate on the same service job simultaneously. Consider two concrete race conditions: first, a technician adds a spare part or reopens a completed job after an administrator has already loaded the job screen to review totals and click "Issue Invoice"; second, a technician submits a status change at the exact millisecond the administrator submits an invoice issuance request for that same job.

To resolve both cross-request staleness and simultaneous commit races cleanly, AutoServis Pro implements a three-layer hybrid concurrency control strategy combining Optimistic Concurrency Control [21], Pessimistic Row-Level Locking [9], [19], and database-enforced uniqueness constraints:

1. Optimistic version propagation on all mutations: Every service job record carries a monotonically increasing integer version initialized to 1. Every mutating operation (updating status, assigning a technician, adding or removing a line item, and issuing an invoice) requires the client to submit the version it loaded. If another user modified the job in the meantime, the version mismatch triggers HTTP 409 Conflict, preventing both lost updates and blind billing of unreviewed line items.
2. Pessimistic row-level locking with deterministic lock order for invoicing: When an administrator issues an invoice, the service opens a PostgreSQL transaction and acquires an exclusive row lock on the target service job before verifying location ownership, Completed status, and exact version equality. Next, it locks the yearly row in the invoice counter table to reserve the next gap-free sequential invoice number (formatted by year and six-digit sequence). Because all invoicing transactions acquire locks in the identical order (service job row followed by yearly counter row), circular wait deadlocks are structurally prevented [9].
3. Engine-level partial unique index: As a final defence-in-depth invariant independent of application code, PostgreSQL enforces a partial unique index restricting active non-void invoices to at most one per service job (defined in Table 3.4), preventing duplicate active invoices even under parallel submissions.

Figure 3.4 illustrates the exact transaction interleaving when a technician's status update and an administrator's invoice request arrive simultaneously for a completed job at version 3.

```mermaid
sequenceDiagram
    participant T as Technician (loaded v=3)
    participant A as Administrator (loaded v=3)
    participant S as Service Layer
    participant DB as PostgreSQL (job v=3, COMPLETED)

    par Simultaneous requests arrive
        A->>S: POST /api/jobs/:id/invoice (version=3)
    and
        T->>S: POST /api/jobs/:id/status (toStatus=IN_PROGRESS, version=3)
    end

    Note over S,DB: Path A - Administrator acquires row lock first
    S->>DB: BEGIN and SELECT service_jobs WHERE id=:id FOR UPDATE
    Note over DB: Job row locked, Technician UPDATE waits until commit
    S->>DB: Verify status=COMPLETED and version=3
    S->>DB: Lock invoice_counters FOR UPDATE and reserve INV-YYYY-NNNNNN
    S->>DB: INSERT invoice and immutable invoice_lines snapshot
    S->>DB: UPDATE service_jobs SET status=INVOICED, version=4
    S->>DB: INSERT job_status_history and audit_logs then COMMIT

    Note over S,DB: Technician transaction resumes after lock release
    S->>DB: UPDATE service_jobs SET status=IN_PROGRESS, version=4 WHERE id=:id AND version=3
    DB-->>S: 0 rows matched (current version is 4, status is INVOICED)
    S-->>T: 409 Conflict (VERSION_CONFLICT), client reloads INVOICED job
```

Figure 3.4: Dual-Locking Concurrency Control Sequence for Job Mutation and Invoice Issuance

*Source: Own elaboration based on [8], [9], [19], [21].*

Every possible execution ordering under Figure 3.4 preserves a consistent database state. If the administrator's transaction acquires the row lock first, the invoice commits with the exact reviewed line items, the job advances to Invoiced (version 4), and the technician's blocked update matches zero rows and receives HTTP 409 Conflict. Conversely, if the technician's update commits first (either reopening the job to In Progress or adding a line item that increments the version to 4), the administrator's transaction immediately observes the post-commit row under the exclusive lock and rejects invoicing with HTTP 409 Conflict, prompting the administrator to reload and review the latest job items before issuing a bill.

## 3.6 Relational Database Design

### 3.6.1 Entity-Relationship Model

The persistence tier is modeled in PostgreSQL 16 as a 13-table relational schema designed for referential integrity, multi-year historical traceability, immutable financial records, and location-level isolation. Figure 3.5 presents the complete Entity-Relationship Diagram (ERD) showing primary keys (PK), foreign keys (FK), unique business keys (UK), cardinality constraints, and snapshot fields.

```mermaid
erDiagram
    LOCATION ||--o{ USER : "employs"
    LOCATION ||--o{ SERVICE_JOB : "handles"
    USER ||--o{ SESSION : "authenticates"
    USER ||--o{ SERVICE_JOB : "creates"
    USER ||--o{ SERVICE_JOB : "assigned_to"
    USER ||--o{ JOB_STATUS_HISTORY : "records"
    USER ||--o{ INVOICE : "issues"
    USER ||--o{ AUDIT_LOG : "performs"
    CUSTOMER ||--o{ VEHICLE : "owns"
    VEHICLE ||--o{ SERVICE_JOB : "receives"
    SERVICE_JOB ||--o{ JOB_LINE_ITEM : "contains"
    PART ||--o{ JOB_LINE_ITEM : "referenced_by"
    SERVICE_JOB ||--o{ JOB_STATUS_HISTORY : "tracks"
    SERVICE_JOB ||--o{ INVOICE : "billed_by"
    INVOICE ||--o{ INVOICE_LINE : "itemizes"

    LOCATION {
        uuid id PK
        string name UK
        string address
        timestamp created_at
    }
    USER {
        uuid id PK
        string username UK
        string full_name
        string password_hash
        enum role
        boolean is_active
        uuid location_id FK
    }
    SESSION {
        string id PK
        uuid user_id FK
        timestamp expires_at
        timestamp created_at
    }
    CUSTOMER {
        uuid id PK
        string full_name
        string phone
        string email
        string address
    }
    VEHICLE {
        uuid id PK
        uuid customer_id FK
        string plate UK
        string vin UK
        string brand
        string model
        int year
        string color
    }
    PART {
        uuid id PK
        string sku UK
        string name
        decimal unit_price
    }
    SERVICE_JOB {
        uuid id PK
        int job_number UK
        uuid vehicle_id FK
        uuid location_id FK
        uuid technician_id FK
        uuid created_by_id FK
        string description
        int mileage
        enum status
        int version
        timestamp created_at
        timestamp completed_at
    }
    JOB_LINE_ITEM {
        uuid id PK
        uuid job_id FK
        uuid part_id FK
        enum type
        string description
        decimal quantity
        decimal unit_price
    }
    JOB_STATUS_HISTORY {
        uuid id PK
        uuid job_id FK
        enum from_status
        enum to_status
        uuid changed_by_id FK
        timestamp changed_at
    }
    INVOICE {
        uuid id PK
        string number UK
        uuid job_id FK
        uuid issued_by_id FK
        string customer_name
        string vehicle_plate
        enum status
        decimal subtotal
        decimal tax_rate
        decimal tax_amount
        decimal total
        timestamp issued_at
        timestamp paid_at
        timestamp voided_at
    }
    INVOICE_LINE {
        uuid id PK
        uuid invoice_id FK
        enum type
        string description
        decimal quantity
        decimal unit_price
        decimal line_total
    }
    INVOICE_COUNTER {
        int year PK
        int last_number
    }
    AUDIT_LOG {
        uuid id PK
        uuid user_id FK
        string action
        string entity_type
        string entity_id
        jsonb details
        timestamp created_at
    }
```

Figure 3.5: Normalized 13-Table Entity-Relationship Diagram

*Source: Own elaboration.*

Deletion behavior across foreign keys in Figure 3.5 is configured defensively to preserve historical and accounting integrity: parent references on customers, vehicles, service jobs, invoices, and users restrict deletion so historical service records and issued bills cannot be orphaned or silently destroyed, whereas transient child entities such as active sessions cascade on user deletion and open job line items or status history entries bind strictly to their owning service job.

### 3.6.2 Normalization Analysis and Intentional Snapshot Denormalization

The schema in Figure 3.5 satisfies First, Second, and Third Normal Form (1NF to 3NF) across all operational master and transactional tables [9], [18]:

1. First Normal Form (1NF): Every attribute stores a single atomic value. Work line items and invoice lines are stored in dedicated child tables rather than embedded arrays, and status changes append discrete rows to the status history table instead of overwriting timestamp columns.
2. Second Normal Form (2NF): Twelve tables use single-column surrogate UUID or token-hash primary keys and the yearly invoice counter table uses a single integer year primary key, preventing partial key dependencies.
3. Third Normal Form (3NF): Transitive dependencies are eliminated across core entities. A service job record references a vehicle identifier without repeating the customer identifier, customer contact details, license plate, brand, or model; similarly, user records reference a workshop location identifier without duplicating branch address attributes. Updating a customer's phone number or address therefore updates a single row and reflects across all linked vehicles and open jobs without update anomalies.

Strict 3NF is intentionally relaxed in two clearly bounded historical locations to preserve financial immutability [8], [9]. First, when a catalogue part is added to a job line item, its current name and unit price are copied onto the line item; subsequent catalogue price increases do not retroactively alter open or historical repair orders. Second, when an invoice is issued, the invoice record snapshots the customer name, vehicle plate, subtotal, VAT rate, tax amount, and total, while its child invoice lines copy every billed description, quantity, unit price, and line total. Even if a customer later changes name, transfers vehicle ownership, or catalogue prices change, previously issued internal bills remain permanently accurate historical documents.

### 3.6.3 Engine-Level Constraints and Indexing Strategy

To ensure data integrity even if database access occurs outside the application service layer, critical business invariants and performance indexes are defined directly inside the PostgreSQL migration schema [19]. Table 3.4 summarizes all storage-engine constraints and index families.

Table 3.4: Database-Level Integrity Constraints and Indexing Strategy

| Mechanism | PostgreSQL Definition | Engineering Purpose |
| :--- | :--- | :--- |
| Partial unique index | `UNIQUE INDEX invoices_one_active_per_job ON invoices (job_id) WHERE status <> 'VOID'` | Prevents a job from holding two active (`ISSUED` or `PAID`) invoices while preserving `VOID` invoices for audit traceability. |
| Domain CHECK constraints | `quantity > 0`, `unit_price >= 0`, `total = subtotal + tax_amount`, `version >= 1` | Rejects non-positive quantities, negative prices, arithmetic mismatches, and invalid version values at commit time. |
| Fixed-precision numeric types | `DECIMAL(10,2)` for quantities and unit prices; `DECIMAL(12,2)` for totals; `DECIMAL(5,4)` for VAT rates | Eliminates binary floating-point rounding errors in financial storage (NFR-07). |
| Composite B-Tree indexes | `(vehicle_id, created_at)`, `(location_id, status)`, `(technician_id, status)` on `service_jobs`; `(job_id, changed_at)` on `job_status_history`; `(status, issued_at)` on `invoices` | Supports logarithmic lookups for multi-year vehicle histories, branch-scoped queues, technician workloads, and monthly financial summaries (NFR-01). |
| Trigram GIN indexes | `pg_trgm` GIN indexes on `customers.full_name` and `vehicles.plate` (`gin_trgm_ops`) | Accelerates case-insensitive substring queries (`ILIKE '%term%'`) over multi-year tables without degrading to sequential scans (NFR-01). |
| Yearly sequence counter | `invoice_counters (year PK, last_number)` locked via `SELECT ... FOR UPDATE` | Guarantees sequential, gap-free `INV-YYYY-NNNNNN` numbering under parallel invoicing (NFR-06). |

*Source: Own elaboration based on [9], [19].*

Combining declarative constraints with targeted composite and trigram indexes ensures that both data integrity and query latency scale predictably as workshop history grows over years of operation.

## 3.7 Architectural Scalability Analysis (One to Five Locations)

Although AutoServis Pro is scoped operationally for a single independent workshop, sound systems engineering requires evaluating how the architecture behaves if the business expands from one location to five branches (approximately 50 to 75 concurrent terminals across sites and five times the annual job volume). Analyzing each tier exposes which components are already multi-branch ready and which components would break first under horizontal scale. Table 3.5 summarizes this bottleneck assessment and the corresponding incremental redesign plan.

Table 3.5: Bottleneck Analysis and Redesign Roadmap for Scaling from One to Five Locations

| Architectural Component | Behavior at 5 Locations (Multiple App Replicas) | Failure Priority | Incremental Redesign Path |
| :--- | :--- | :--- | :--- |
| In-memory login throttler | Process-local map is not shared across replicas; an attacker can attempt 5 logins per replica before throttling triggers. | First to break | Move rate-limit counters to a shared Redis key store with atomic increment and 15-minute TTL expiration. |
| 5-second HTTP polling | 50 to 75 terminals generate 10 to 15 read queries per second, increasing idle database CPU utilization during quiet periods. | Second bottleneck | Replace polling with Server-Sent Events (SSE) [30] fanned out via Redis Pub/Sub channels scoped by `location_id`. |
| Database connection pools | Multiple stateless application containers each opening Prisma pools can exhaust PostgreSQL's default 100-connection limit. | Third bottleneck | Deploy PgBouncer in transaction-pooling mode in front of PostgreSQL and route heavy reporting queries to a read replica [19]. |
| Location data isolation | Already modeled via `locations`, `users.location_id`, `service_jobs.location_id`, and scoped service queries (verified by TC-LOC-01). | Already prepared | Add a super-administrator role and branch-selector reporting views without altering the core relational schema. |
| Session management | Sessions reside in PostgreSQL rather than process RAM, so multiple application replicas work immediately without sticky sessions. | Already prepared | Optionally cache validated session lookups briefly in Redis if authentication read volume increases further. |

*Source: Own elaboration based on [8], [19], [30].*

As Table 3.5 illustrates, choosing a modular monolith backed by normalized location-scoped PostgreSQL tables and database-backed sessions reduces the scope of structural changes required during growth. Scaling from one workshop to five branches requires no relational schema redesign; instead, it introduces targeted infrastructure components (Redis for shared rate limiting and SSE fan-out, plus PgBouncer and a read replica for database throughput) only when multi-instance traffic warrants their operational overhead. Chapter 4 details how this design is realized in code, containerized for reproducible execution, and exposed through role-appropriate user interfaces.
