# 4. Database Design, Normalization & Indexing Strategy

## 4.1 Entity-Relationship Diagram (ERD)

The relational schema in `prisma/schema.prisma` comprises **13 tables** modeled for strict referential integrity, historical traceability, and multi-branch readiness:

```mermaid
erDiagram
    LOCATION ||--o{ USER : "employs"
    LOCATION ||--o{ SERVICE_JOB : "handles"
    USER ||--o{ SESSION : "authenticates"
    USER ||--o{ SERVICE_JOB : "creates (created_by)"
    USER ||--o{ SERVICE_JOB : "assigned (technician)"
    USER ||--o{ JOB_STATUS_HISTORY : "records"
    USER ||--o{ INVOICE : "issues"
    USER ||--o{ AUDIT_LOG : "performs"
    CUSTOMER ||--o{ VEHICLE : "owns"
    VEHICLE ||--o{ SERVICE_JOB : "receives"
    SERVICE_JOB ||--o{ JOB_LINE_ITEM : "contains"
    PART ||--o{ JOB_LINE_ITEM : "referenced by"
    SERVICE_JOB ||--o{ JOB_STATUS_HISTORY : "tracks"
    SERVICE_JOB ||--o{ INVOICE : "billed by (max 1 non-VOID)"
    INVOICE ||--o{ INVOICE_LINE : "itemizes"

    LOCATION {
        uuid id PK
        string name UK
        string address
    }
    USER {
        uuid id PK
        string username UK
        string full_name
        string password_hash
        enum role "ADMIN | RECEPTIONIST | TECHNICIAN"
        boolean is_active
        uuid location_id FK
    }
    SESSION {
        string id PK "sha256(token)"
        uuid user_id FK
        timestamp expires_at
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
        enum status
        int version "optimistic lock"
        int mileage
        timestamp created_at
    }
    JOB_LINE_ITEM {
        uuid id PK
        uuid job_id FK
        uuid part_id FK
        enum type "LABOR | PART"
        string description
        decimal quantity
        decimal unit_price "copied at insert"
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
        string number UK "INV-YYYY-NNNNNN"
        uuid job_id FK
        uuid issued_by_id FK
        string customer_name "snapshot"
        string vehicle_plate "snapshot"
        enum status "ISSUED | PAID | VOID"
        decimal subtotal
        decimal tax_rate
        decimal tax_amount
        decimal total
    }
    INVOICE_LINE {
        uuid id PK
        uuid invoice_id FK
        enum type
        string description "snapshot"
        decimal quantity
        decimal unit_price "snapshot"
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

---

## 4.2 Normalization Analysis (1NF → 3NF) & Intentional Denormalization

### First, Second, and Third Normal Form (3NF)
1. **1NF (Atomic Columns, No Repeating Groups):** Line items are not stored as JSON arrays inside `service_jobs` or `invoices`; instead they are modeled as dedicated child tables (`job_line_items`, `invoice_lines`) with typed columns. Status transitions are stored in `job_status_history` rather than overwritten timestamps.
2. **2NF (No Partial Dependencies):** All tables use surrogate primary keys (`uuid` / `year`), so every non-key attribute depends on the full primary key.
3. **3NF (No Transitive Dependencies):**
   - `service_jobs` references `vehicle_id` — it does **not** repeat `customer_id`, `customer_name`, `plate`, `brand`, or `model` (unlike the initial prototype's flat `mockData.ts`). A customer's phone or address update automatically reflects across all their vehicles and active jobs without update anomalies.
   - `users` references `location_id` rather than duplicating workshop address fields.

### Intentional Denormalization (Engineering Trade-Off)
Strict 3NF is **deliberately relaxed** in two financial/historical locations for business and legal correctness:
- **`JobLineItem.unit_price` & `description`:** When a catalogue part (`parts`) is added to a job, its current `unit_price` and `name` are copied onto `job_line_items`. If the workshop raises the price of 5W-30 oil next month, open and past service jobs keep the price quoted when the work was performed (`TC-JOB-04`).
- **`Invoice` (`customer_name`, `vehicle_plate`) & `InvoiceLine` (`description`, `unit_price`, `line_total`):** When an invoice is issued, all billing details are snapshotted onto the invoice tables. Even if a customer later updates their surname, sells the car, or catalogue prices change, issued invoices remain **legally and financially immutable historical documents**.

---

## 4.3 Engine-Level Constraints & Indexing Strategy

Several invariants are enforced directly in PostgreSQL (`prisma/migrations/20261203124722_init/migration.sql`) so data remains valid even outside the Node.js application layer:

| Mechanism | Definition | Purpose |
|---|---|---|
| **Partial Unique Index** | `CREATE UNIQUE INDEX "invoices_one_active_per_job" ON "invoices" ("job_id") WHERE "status" <> 'VOID'` | Prevents a job from having two active (`ISSUED` or `PAID`) invoices while preserving `VOID` invoices for the audit trail. |
| **Check Constraints** | `quantity > 0`, `unit_price >= 0`, `total = subtotal + tax_amount`, `version >= 1` | Rejects malformed quantities, negative prices, or inconsistent arithmetic at commit time. |
| **Composite B-Tree Indexes** | `(vehicle_id, created_at)`, `(location_id, status)`, `(technician_id, status)` on `service_jobs`; `(job_id, changed_at)` on `job_status_history`; `(status, issued_at)` on `invoices` | Supports O(log N) lookup for multi-year vehicle service histories, branch-scoped Kanban filters, and monthly financial summaries. |
| **Trigram GIN Indexes (`pg_trgm`)** | `customers_full_name_trgm`, `vehicles_plate_trgm` using `GIN (... gin_trgm_ops)` | Accelerates SQL `ILIKE '%substring%'` searches generated by Prisma `contains` filters without falling back to full table scans as the workshop grows over years. |
| **Gap-Free Counter Row** | `invoice_counters(year PK, last_number)` locked via `SELECT ... FOR UPDATE` | Guarantees sequential, gap-free `INV-YYYY-NNNNNN` numbers even under concurrent invoice creation (`TC-CONC-04`). |
