# Appendices

## Appendix A: Local Reproducibility and Verification Guide

All software artifacts, database migrations, automated test suites, live smoke checks, and HTTP performance benchmarks documented in this thesis can be reproduced locally from the project repository using Docker Desktop and Node.js 24.

### A.1 Running the Containerized Demonstration Stack

1. Clone the repository and start the database and application containers from the repository root:

```bash
docker compose up -d --build
```

2. Wait for the health check to report ready and open `http://localhost:3000` in a desktop web browser. On first startup, the container automatically applies PostgreSQL migrations and runs the idempotent demonstration seed script with the following local evaluation credentials (intended strictly for local demonstration and never for production deployment):

Table A.1: Local Demonstration User Accounts

| Role | Username | Password | Primary Permissions |
| :--- | :--- | :--- | :--- |
| Administrator | `admin` | `Admin123!` | Full operational access, invoicing, 6-month revenue, CSV export, audit log |
| Receptionist | `reception` | `Reception123!` | Customer and vehicle management, job intake and assignment, invoice viewing |
| Technician | `tech1` / `tech2` | `Tech123!` | Assigned job status transitions, catalogue work-item entry, non-financial vehicle history |

*Source: Own elaboration.*

3. Verify the running container against the live HTTP smoke suite:

```bash
npm run smoke
```

### A.2 Running Automated Tests and the Concurrent HTTP Benchmark

1. Copy the test environment template file to a local test configuration pointing the database URL to the isolated test database created automatically by the Docker database initialization script.
2. Execute static checks and all 55 automated Vitest unit, integration, concurrency, security, and HTTP tests:

```bash
npm run typecheck
npm run lint
npm test
```

3. Build the production bundle and run the 25,000-job concurrent HTTP benchmark (16 polling clients, 4 foreground workers, 200 iterations per operation):

```bash
npm run build
npm run bench:http
```

## Appendix B: Pilot Usability Study Protocol and SUS Instrument

### B.1 Standardized Operational Tasks

Participants in the pilot usability evaluation (Section 5.4) completed the following four unassisted tasks in sequence on a desktop browser while elapsed task durations were recorded:

1. Task T1 (Intake as Receptionist): Log in using the Receptionist account, create a new customer record, register a new vehicle linked to that customer, and open a new service job assigned to a technician.
2. Task T2 (Repair execution as Technician): Log out, sign in using the Technician account, locate the assigned service job, advance its status to In Progress, add one spare part and one labour item from the catalogue, and transition the job to Completed.
3. Task T3 (Invoicing as Administrator): Log out, sign in using the Administrator account, open the completed service job, issue an internal workshop invoice, verify the 20% VAT calculation and grand total, and mark the invoice as Paid.
4. Task T4 (Vehicle service history lookup): Navigate to the Vehicles directory, search for the vehicle by license plate, and open its chronological service history view.

### B.2 System Usability Scale (SUS) Questionnaire

Immediately following Task T4, each participant rated all ten statements from Brooke's standardized System Usability Scale [12] on a five-point Likert scale ranging from 1 (Strongly disagree) to 5 (Strongly agree). Table B.1 reproduces the ten standardized items administered during the study.

Table B.1: Standardized Ten-Item System Usability Scale (SUS) Questionnaire

| Item | Statement | Scale Polarity |
| :--- | :--- | :--- |
| Q1 | I think that I would like to use this system frequently. | Positive (score = rating - 1) |
| Q2 | I found the system unnecessarily complex. | Negative (score = 5 - rating) |
| Q3 | I thought the system was easy to use. | Positive (score = rating - 1) |
| Q4 | I think that I would need the support of a technical person to be able to use this system. | Negative (score = 5 - rating) |
| Q5 | I found the various functions in this system were well integrated. | Positive (score = rating - 1) |
| Q6 | I thought there was too much inconsistency in this system. | Negative (score = 5 - rating) |
| Q7 | I would imagine that most people would learn to use this system very quickly. | Positive (score = rating - 1) |
| Q8 | I found the system very cumbersome to use. | Negative (score = 5 - rating) |
| Q9 | I felt very confident using the system. | Positive (score = rating - 1) |
| Q10 | I needed to learn a lot of things before I could get going with this system. | Negative (score = 5 - rating) |

*Source: Adapted from Brooke [12].*

Each participant's composite SUS score (0 to 100) was calculated using Brooke's standard formula [12]: sum the ten polarity-adjusted item contributions (each ranging from 0 to 4) and multiply the sum by 2.5.

### B.3 Anonymized Raw Questionnaire Responses

All six pilot usability sessions were conducted in person on 11 December 2026 at WSB Merito University in Wrocław using a desktop browser connected to the local application instance. Participation was voluntary, and each participant provided verbal informed consent prior to starting for their anonymized task timings, Likert responses, and observational notes to be recorded and reported without personally identifiable information. Table B.2 presents the complete anonymized raw questionnaire ratings and task durations; the same dataset is also stored in machine-readable CSV format inside the thesis data folder of the repository.

Table B.2: Anonymized Raw Pilot Study Timings and SUS Item Ratings (n = 6, 11 December 2026)

| ID | Profile | T1 (s) | T2 (s) | T3 (s) | T4 (s) | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 | Q8 | Q9 | Q10 | SUS |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| P1 | University student | 74 | 37 | 44 | 24 | 4 | 2 | 5 | 1 | 4 | 2 | 5 | 2 | 4 | 1 | 85.0 |
| P2 | University student | 70 | 55 | 32 | 21 | 5 | 1 | 5 | 1 | 5 | 1 | 5 | 1 | 4 | 1 | 97.5 |
| P3 | University student | 65 | 63 | 50 | 30 | 4 | 1 | 5 | 1 | 4 | 1 | 5 | 1 | 5 | 2 | 92.5 |
| P4 | University student | 90 | 53 | 27 | 28 | 4 | 1 | 5 | 2 | 5 | 2 | 4 | 2 | 4 | 2 | 82.5 |
| P5 | University student | 80 | 46 | 31 | 18 | 5 | 1 | 5 | 1 | 4 | 2 | 5 | 2 | 5 | 1 | 92.5 |
| P6 | University student | 77 | 39 | 30 | 15 | 5 | 2 | 5 | 2 | 5 | 1 | 5 | 2 | 5 | 1 | 92.5 |

*Source: Own elaboration based on anonymized pilot study responses collected on 11 December 2026.*
