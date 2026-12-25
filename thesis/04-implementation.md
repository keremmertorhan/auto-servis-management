# Chapter 4: System Implementation

This chapter documents the realization of the AutoServis Pro architecture designed in Chapter 3. It justifies the selected technology stack and locked package versions, examines key backend implementations for HTTP security, dual-locking invoicing, fixed-precision financial arithmetic, timezone-aware reporting, and CSV export, describes the frontend state-synchronization strategy and user interface modules, and contrasts the reproducible containerized demonstration setup with the hardening controls required for production deployment.

## 4.1 Technology Stack Selection and Engineering Trade-Offs

### 4.1.1 Full-Stack Technology Overview

AutoServis Pro is implemented in TypeScript across both browser presentation views and server-side service logic, compiled on Node.js 24, and backed by PostgreSQL 16. Using a single statically typed language across validation schemas, domain functions, ORM queries, and client components reduces serialization mismatches between backend responses and frontend state. Table 4.1 summarizes the exact stack and locked versions verified in the project build configuration.

Table 4.1: Implemented Technology Stack and Locked Versions

| Architectural Layer | Selected Technology | Locked Version | Role in System |
| :--- | :--- | :--- | :--- |
| Presentation framework | Next.js App Router and React | Next.js 16.2.9 / React 19.2.4 | Application routing, client views, and integrated route handlers [16] |
| Language and static checking | TypeScript and ESLint | TypeScript 5 / ESLint 9 | End-to-end compile-time type safety and static code verification |
| Styling and print layout | Tailwind CSS | v4 | Responsive dashboard layout and dedicated invoice print stylesheet |
| Client server-state cache | TanStack Query | 5.108.4 | Query caching, local cache invalidation, and 5-second background polling [29] |
| Server runtime and validation | Node.js and Zod | Node.js 24 / Zod 3.25.76 | HTTP execution runtime and strict runtime input validation |
| Relational database | PostgreSQL | 16 (Alpine) | ACID transactions, row-level locking, partial unique and trigram indexes [19] |
| ORM and migrations | Prisma ORM | 6.19.3 | Typed SQL query builder, decimal support, and versioned migrations [40] |
| Password cryptography | bcryptjs | 3.0.3 | Adaptive salted password hashing with work factor 12 [24] |
| Container orchestration | Docker and Docker Compose | Multi-stage Debian Slim + Postgres 16 | Reproducible local deployment with health-checked database startup [17] |
| Automated testing | Vitest and tsx | Vitest 3.2.7 / tsx 4.23.15 | Unit, integration, concurrency, RBAC, HTTP tests, and benchmarks |

*Source: Own elaboration based on [16], [17], [19], [29], [40].*

Each dependency in Table 4.1 was selected to minimize operational moving parts for a small workshop while retaining mature transactional and security primitives. No heavy external state-management framework, message broker, or separate reverse-proxy build step is required for single-workshop operation.

### 4.1.2 Architectural Trade-Offs Across Layers

Every major technology choice represents a deliberate engineering trade-off aligned with the requirements in Chapter 3:

1. Unified Next.js full-stack deployment versus separate SPA and API repositories: Consolidating frontend pages, the optimistic session proxy guard, and HTTP API handlers into one Next.js deployment eliminates cross-origin resource sharing (CORS) complexity and halves container deployment overhead [16]. The accepted trade-off is coupled frontend and backend release cycles. To preserve long-term modularity, all business rules, authorization guards, and database transactions live inside framework-agnostic TypeScript service modules rather than inside route handlers, allowing the service layer to be extracted into a standalone Node server if independent scaling ever becomes necessary [14].
2. PostgreSQL 16 versus document-oriented NoSQL storage: As analyzed in Section 2.2.1, restrictive foreign-key deletion rules, multi-table ACID transactions across six tables during invoice issuance, pessimistic row-level locking, fixed-precision decimal columns, and conditional partial unique indexes make PostgreSQL 16 better suited to financial workshop workflows than schema-less document stores [8], [9], [19]. The trade-off accepted is mandatory versioned SQL migrations before schema changes [40].
3. Stateful database-backed sessions versus stateless JWTs: Storing SHA-256 digests of 256-bit random tokens in PostgreSQL allows immediate access revocation whenever a staff member is deactivated and supports sliding 8-hour shift expiration [25]. The accepted trade-off is one indexed primary-key lookup per authenticated request, which executes in sub-millisecond time on PostgreSQL and avoids the revocation limitations of stateless tokens.
4. Periodic 5-second background polling versus WebSockets or SSE: For 5 to 20 concurrent workshop screens, polling every 5,000 ms via TanStack Query remains completely stateless behind standard HTTP cookies and proxies, avoiding persistent socket lifecycle management and sticky-session constraints [29], [30], [31]. The accepted trade-off is a deterministic propagation window of up to 5 seconds instead of sub-second push latency, together with a clear upgrade path to SSE if the system scales to multiple branches (Section 3.7).

## 4.2 Core Backend and Transactional Implementation

### 4.2.1 HTTP Transport Wrapper, Trusted-Proxy Gating, and Progressive Login Throttling

To prevent security or error-handling omissions across individual API endpoints, every route handler is wrapped by a shared transport utility. Before invoking route logic on any state-mutating HTTP request, the wrapper verifies that any browser-supplied Origin header matches the expected application host [27]. Crucially, forwarded proxy headers (for client IP resolution and forwarded host validation) are ignored by default and consulted only when trusted-proxy mode is explicitly enabled for deployments running behind a controlled reverse proxy such as Nginx or Caddy. After executing the handler, the wrapper attaches a server timing header reporting processing duration in milliseconds, marks responses as non-cacheable so sensitive workshop data is not retained by intermediaries, and normalizes domain or database errors into structured JSON responses. Listing 4.1 presents the core transport wrapper, trusted-proxy check, cross-origin guard, and client IP resolver directly as implemented.

```typescript
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function route<C>(handler: Handler<C>) {
  return async (request: NextRequest, context: C) => {
    const started = performance.now();
    try {
      if (MUTATING.has(request.method)) checkOrigin(request);
      const result = await handler(request, context);
      const response = result instanceof NextResponse
        ? result
        : NextResponse.json(result ?? { ok: true });
      response.headers.set('Server-Timing', `app;dur=${(performance.now() - started).toFixed(1)}`);
      response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

export function isTrustedProxy(): boolean {
  const raw = process.env.TRUST_PROXY?.trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

function checkOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  const host = isTrustedProxy()
    ? (request.headers.get('x-forwarded-host') ?? request.headers.get('host'))
    : request.headers.get('host');
  if (new URL(origin).host !== host) {
    throw new ForbiddenError('Cross-origin request rejected');
  }
}

export function clientIp(request: NextRequest): string {
  if (!isTrustedProxy()) return 'local';
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',').map(part => part.trim()).filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }
  return 'local';
}
```

Listing 4.1: Request Transport Wrapper, Trusted-Proxy Gating, and Client IP Resolution

*Source: Own elaboration.*

Centralizing error translation inside the transport layer aligns with OWASP A10:2025 error-handling guidance [22]: known domain errors map to exact HTTP status codes (400, 401, 403, 404, 409, and 429), database unique-constraint violations map cleanly to HTTP 409 Conflict, rate-limit errors include a standard Retry-After header specifying remaining cooldown seconds, and unexpected exceptions log internally while returning a generic HTTP 500 payload without exposing stack traces or SQL structure.

As shown in Listing 4.1, gating proxy header trust prevents two concrete attacks on authentication and CSRF controls. When trusted-proxy mode is disabled (the default for direct local deployments), untrusted clients cannot rotate forwarded IP headers to bypass login throttling or inject a forged forwarded host to evade cross-origin verification. When trusted-proxy mode is enabled behind a single reverse proxy, selecting either the proxy-supplied real IP or the rightmost proxy-appended entry in the forwarding chain prevents attackers from spoofing leading addresses. To balance brute-force protection against shared-bucket lockout when no proxy is present, the authentication service tracks failures per normalized username and resolved IP using progressive exponential backoff rather than an immediate 15-minute lockout: after five consecutive failed logins, a 15-second cooldown takes effect and doubles on each subsequent failure (30 s, 60 s, 120 s, 240 s, 480 s) up to a 15-minute cap, resetting upon a successful login or after 15 minutes of inactivity.

### 4.2.2 Optimistic Concurrency Control and Atomic Invoicing

Standard service-job mutations (status transitions, technician reassignment, and adding or removing line items) enforce optimistic concurrency through a conditional SQL update matching both the job identifier and the client's loaded version, incrementing the version atomically inside a database transaction. If zero rows match, the service aborts the transaction and raises a conflict error mapped to HTTP 409 Conflict.

Invoice issuance requires stronger coordination because it bridges operational job editing and immutable financial accounting. Listing 4.2 presents the core atomic transaction that locks the job row, verifies location ownership, checks both Completed state and optimistic version equality, reserves a gap-free yearly invoice number under a second row lock, snapshots all billing lines, transitions the job to Invoiced, and records both status history and audit logs in a single commit.

```typescript
export async function issueInvoice(actor: Actor, jobId: string, input: unknown) {
  authorize(actor, 'invoice:issue');
  const { version, taxRate } = parse(issueInvoiceSchema, input);

  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<
      { id: string; status: JobStatus; version: number; location_id: string }[]
    >`SELECT id, status, version, location_id
      FROM service_jobs WHERE id = ${jobId}::uuid FOR UPDATE`;

    const row = locked[0];
    if (!row || row.location_id !== actor.locationId) throw new NotFoundError('Service job');
    if (row.status === 'INVOICED') throw new ConflictError('This job has already been invoiced', 'ALREADY_INVOICED');
    if (row.status !== 'COMPLETED') throw new ConflictError('Only completed jobs can be invoiced', 'INVALID_STATE');
    if (row.version !== version) {
      throw new ConflictError('This job was modified after you loaded it.', 'VERSION_CONFLICT');
    }

    const job = await tx.serviceJob.findUniqueOrThrow({
      where: { id: jobId },
      include: { lineItems: { orderBy: { createdAt: 'asc' } }, vehicle: { include: { customer: true } } },
    });
    if (job.lineItems.length === 0) throw new ValidationError('Cannot invoice a job without line items');

    const totals = calculateTotals(job.lineItems, taxRate ?? DEFAULT_TAX_RATE);
    const number = await nextInvoiceNumber(tx, workshopYear());

    const invoice = await tx.invoice.create({
      data: {
        number, jobId, issuedById: actor.id,
        customerName: job.vehicle.customer.fullName,
        vehiclePlate: job.vehicle.plate,
        subtotal: totals.subtotal, taxRate: totals.taxRate,
        taxAmount: totals.taxAmount, total: totals.total,
        lines: { create: job.lineItems.map(li => ({
          type: li.type, description: li.description,
          quantity: li.quantity, unitPrice: li.unitPrice, lineTotal: lineTotal(li),
        })) },
      },
    });

    await tx.serviceJob.update({
      where: { id: jobId },
      data: { status: 'INVOICED', version: { increment: 1 } },
    });
    await tx.jobStatusHistory.create({
      data: { jobId, fromStatus: 'COMPLETED', toStatus: 'INVOICED', changedById: actor.id },
    });
    await audit(tx, actor, 'invoice.issue', 'Invoice', invoice.id, { number, jobId, total: totals.total.toString() });
    return invoice;
  });
}
```

Listing 4.2: Atomic Invoice Issuance with Row Locking and Version Verification

*Source: Own elaboration.*

Listing 4.2 illustrates how parameterized tagged-template SQL enables PostgreSQL row-level locking without introducing SQL injection risk [19], [40]. Passing the expected job version into invoice issuance closes a subtle operational race: if a technician edits line items and re-completes a job while an administrator is reviewing an older browser snapshot, the version check fails before any invoice number is reserved, forcing the administrator to inspect the updated total prior to issuing the bill. Voiding an unpaid invoice follows the inverse atomic pattern, updating the invoice status to Void, recording the mandatory reason in the audit log, returning the service job to Completed, and incrementing the job version while preserving the voided invoice row permanently.

### 4.2.3 Fixed-Precision Financial Arithmetic and Workshop Time Zone

All monetary calculations avoid JavaScript IEEE-754 binary floating-point numbers (where decimal fractions introduce binary representation error). Instead, pure domain helpers compute line totals, subtotals, default 20% VAT, and grand totals using arbitrary-precision decimal arithmetic with commercial half-up rounding to two decimal places, matching PostgreSQL's fixed-precision decimal columns exactly. Listing 4.3 shows the core totals calculation routine.

```typescript
export const DEFAULT_TAX_RATE = new Decimal('0.20');

export function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function lineTotal(line: PricedLine): Decimal {
  return round2(new Decimal(line.quantity).mul(new Decimal(line.unitPrice)));
}

export function calculateTotals(
  lines: PricedLine[],
  taxRate: Decimal | string | number = DEFAULT_TAX_RATE,
) {
  const rate = new Decimal(taxRate);
  const subtotal = lines.reduce((sum, l) => sum.add(lineTotal(l)), new Decimal(0));
  const taxAmount = round2(subtotal.mul(rate));
  return {
    subtotal: round2(subtotal),
    taxRate: rate,
    taxAmount,
    total: round2(subtotal.add(taxAmount)),
  };
}
```

Listing 4.3: Exact Decimal Financial Calculation Helper

*Source: Own elaboration.*

A subtle operational bug arises when containerized applications evaluate daily or monthly accounting boundaries using server system time. Docker Linux images run in UTC by default; at 01:30 local time in Türkiye (Istanbul, UTC+3), UTC is still 22:30 of the previous calendar day, causing jobs completed after midnight or invoices issued on January 1st at 00:15 local time to be attributed to the previous day, month, or year. To prevent calendar drift without adding external date dependencies, a dedicated time-zone helper uses the standard ECMAScript internationalization date-formatting API configured via the workshop time-zone environment setting (defaulting to Istanbul time) to resolve local calendar dates and convert local midnight boundaries into exact UTC instants for PostgreSQL timestamp comparisons and yearly invoice prefixes.

### 4.2.4 Six-Month Operational Reporting and Administrator CSV Export

The dashboard and reporting service aggregates operational metrics across the workshop's local calendar boundaries. In addition to active job counts, current-day completions, status distribution, and current-month revenue and unpaid balances, the service computes a chronological six-month summary bucketed by local calendar month. Role-based data isolation is enforced at the query and serialization layer: while all authenticated staff receive completed job counts per month, invoice counts, invoiced revenue, and paid revenue are queried and populated only when the authenticated actor holds the revenue-reporting permission; for receptionists and technicians, financial fields remain null and no invoice revenue query executes.

For workshop owners needing offline bookkeeping or spreadsheet review, an administrator-only monthly reporting endpoint generates a UTF-8 CSV download summarizing monthly completed jobs, invoiced jobs, invoiced revenue in TRY, and paid revenue in TRY. Every CSV export enforces revenue-reporting authorization server-side (returning HTTP 403 to receptionists and technicians) and records an export event in the audit log.

## 4.3 Frontend State Synchronization and User Interface Workflows

### 4.3.1 Client-Side Query Caching and Background Polling

Browser communication flows through a thin typed HTTP client configured for same-origin credentials so HttpOnly session cookies attach automatically without exposing tokens to client scripts. Any HTTP 401 response triggers a redirect back to the login view, while structured error payloads populate a typed client error preserving the HTTP status and machine-readable conflict code.

To fulfill NFR-03 (bounded near-real-time synchronization within 5 seconds across active and inactive workstation screens), operational views configure TanStack Query to poll every 5 seconds and keep polling active even while a browser tab is in the background [29]. Enabling background refetching keeps a secondary workshop monitor or inactive browser tab synchronized without requiring manual focus or page reload. When a staff member executes a local mutation (such as advancing a job to In Progress or adding a spare part), the mutation callback immediately invalidates affected job, dashboard, and invoice query caches for prompt feedback on the originating workstation. If a stale mutation returns HTTP 409 Conflict, the detail view displays an explicit conflict banner and automatically refetches the latest server version so the user can review intervening edits before retrying. All monetary values render in Turkish Lira with two fractional digits following Turkish locale formatting.

### 4.3.2 Implemented User Interface Modules

The client interface is organized around a persistent left navigation sidebar filtered according to the logged-in user's role, keeping each workflow concise while relying strictly on the backend for security enforcement. Figure 4.1 shows the authentication screen, which provides credential login alongside quick-fill demonstration hints during local evaluation.

![AutoServis Pro Login Screen](figures/fig-4-1-login.png)

Figure 4.1: Authentication Screen for Staff Login

*Source: Own elaboration (captured from running AutoServis Pro instance).*

Upon authentication, users land on the operational dashboard shown in Figure 4.2. Administrators see active job counters, current-day completions, current-month invoiced revenue and unpaid invoice totals in TRY, job status distribution, a six-month service and revenue trend chart with an Export CSV action, and recently updated service jobs. When a technician logs in, financial summary cards, monthly revenue bars, and the CSV export control are omitted from the interface and the backend omits financial fields from the response.

![Operational Dashboard with Six-Month Summary and CSV Export](figures/fig-4-2-dashboard.png)

Figure 4.2: Administrator Dashboard Showing KPIs, Status Distribution, Six-Month Trend, and CSV Export

*Source: Own elaboration (captured from running AutoServis Pro instance).*

Customer and vehicle records are managed through paginated searchable directories. Selecting any vehicle opens its complete chronological service history across visits, displaying recorded mileage, descriptions, assigned technicians, and status badges. Figure 4.3 shows the vehicle directory and multi-year service history workflow.

![Vehicle Registry and Multi-Year Service History View](figures/fig-4-3-vehicle-history.png)

Figure 4.3: Vehicle Service History View Displaying Chronological Maintenance Records

*Source: Own elaboration (captured from running AutoServis Pro instance).*

Daily workshop floor coordination takes place in the service job queue and job detail views. The queue supports status filtering and substring search across license plates, customer names, descriptions, and job numbers. Opening a specific job presents its metadata, version-aware status transition controls (mirroring the finite state machine so only legal next transitions appear), catalogue-backed spare-part and labour line items, chronological status history, and administrative invoice issuance controls, as shown in Figure 4.4.

![Service Job Detail View with Line Items and Status Controls](figures/fig-4-4-job-detail.png)

Figure 4.4: Service Job Detail Screen Showing State Controls, Line Items, and Status History

*Source: Own elaboration (captured from running AutoServis Pro instance).*

Once an administrator issues an internal invoice for a completed job, the invoice detail view displays the sequential invoice number, snapshotted customer and vehicle identity, itemized quantities and prices, 20% VAT calculation, payment and void actions, and a print-optimized layout via a dedicated print stylesheet. Figure 4.5 presents the issued internal workshop invoice view.

![Issued Internal Workshop Invoice and Print View](figures/fig-4-5-invoice.png)

Figure 4.5: Internal Workshop Invoice Detail View with Immutable Line Snapshots and Payment Controls

*Source: Own elaboration (captured from running AutoServis Pro instance).*

Finally, administrators can inspect the chronological audit trail of critical system actions (job creation, status transitions, line-item edits, invoice issuance, payments, voids, and CSV report exports) in the audit log view illustrated in Figure 4.6.

![Administrator Audit Log View](figures/fig-4-6-audit-log.png)

Figure 4.6: Chronological Audit Log Recording Actor Identity, Action, Entity, and Timestamp

*Source: Own elaboration (captured from running AutoServis Pro instance).*

Together, Figures 4.1 through 4.6 illustrate how the functional workflows specified in Table 3.1 (from intake and catalogue pricing to atomic billing, six-month reporting, and auditability) are exposed through a consistent web interface tailored to workshop staff roles.

## 4.4 Containerized Deployment: Demonstration Setup versus Production Hardening

To satisfy portability and single-command reproducibility (NFR-09), AutoServis Pro is packaged with a multi-stage Dockerfile based on Debian Slim Node.js 24 and a Docker Compose orchestration file pairing the Next.js production container with PostgreSQL 16 Alpine [17]. The build stage installs exact locked dependencies from the lockfile, generates the Prisma client, and compiles the production application bundle; the runtime stage copies the compiled artifacts and executes database migrations, an idempotent demonstration seed script, and the production server once PostgreSQL passes its readiness check.

In accordance with OWASP A02:2025 (Security Misconfiguration) and the container hardening guidelines in NIST SP 800-190 [22], [23], it is important to distinguish clearly between a locally deployable demonstration image and a hardened production deployment. The repository's default Docker Compose configuration is intentionally tuned so an evaluator or supervisor can launch and explore all three roles immediately over local loopback HTTP without TLS certificates or manual database setup: it runs the idempotent demo seed script on startup (creating documented demonstration accounts with known passwords), allows session cookies over plain HTTP on loopback, keeps proxy header trust disabled so untrusted forwarded headers are ignored on direct local connections, and maps the PostgreSQL port onto the host so local automated tests and benchmarks can connect directly to the isolated test database.

Deploying AutoServis Pro for live commercial workshop operation requires applying the production hardening controls summarized in Table 4.2.

Table 4.2: Comparison of Local Demonstration Defaults and Production Hardening Controls

| Configuration Aspect | Default Local Demonstration Setup | Required Production Hardening |
| :--- | :--- | :--- |
| Transport encryption and cookies | Plain HTTP on `localhost:3000` with `INSECURE_COOKIES=1` | Deploy behind HTTPS reverse proxy (Nginx or Caddy with TLS) and remove `INSECURE_COOKIES` so cookies enforce the `Secure` attribute [26] |
| Initial accounts and credentials | Idempotent seed creates documented demo accounts on container startup | Disable automatic demo seeding in container entrypoint; provision unique staff accounts with strong passwords |
| Database network exposure | PostgreSQL port `5432` published on host for local test and benchmark execution | Remove host port mapping so PostgreSQL is reachable only on an internal private Docker network |
| Database authentication and secrets | Default `autoservis` credentials defined in Compose file | Supply high-entropy credentials via environment secrets outside version control |
| Backup and recovery | Local Docker named volume (`db-data`) | Schedule automated encrypted `pg_dump` backups to off-host storage and test periodic restore drills |
| Reverse-proxy header trust | `TRUST_PROXY=0` (forwarded headers ignored; progressive backoff protects shared local bucket) | Deploy behind trusted reverse proxy (Nginx or Caddy), set `TRUST_PROXY=1`, and configure proxy to set `X-Real-IP` or append the real client IP to `X-Forwarded-For` |

*Source: Own elaboration based on [17], [22], [23], [26].*

Documenting the boundary in Table 4.2 supports rapid local evaluation while making the separation between demonstration conveniences and mandatory production hardening explicit. Chapter 5 evaluates the implemented system quantitatively through automated testing, live HTTP verification, concurrent load benchmarking, and a pilot usability study.
