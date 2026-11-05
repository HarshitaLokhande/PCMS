# Data Flow Design (Step 8)

**Project:** PCMS
**Based on:** `srs.md`, `use_cases.md` and the final synopsis.

This file has the context diagram (level 0), the main process diagram (level 1), two detailed diagrams (level 2) for the core processes, a data dictionary, and the checks that show the levels agree with each other. Diagrams are Mermaid, so paste each block into mermaid.live to preview it. If your college wants the classic Gane-Sarson look, you can redraw them in draw.io from the tables.

---

## 1. Notation

| Symbol | Meaning | In Mermaid |
| --- | --- | --- |
| Blue box | External entity (a person or system outside PCMS) | rectangle |
| Orange box | External party with no login (Company, Email service) | rectangle |
| Green rounded shape | Process | rounded rectangle or circle |
| Cylinder | Data store | cylinder |
| Arrow with label | Data flow | labelled arrow |

Rules used: a process always has at least one input and one output, a data store is only read or written by processes, and entities never talk directly to data stores.

---

## 2. Level 0: Context Diagram

```mermaid
flowchart LR
  classDef ent fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111
  classDef proc fill:#e6f4ea,stroke:#188038,color:#111

  Student["Student"]:::ent
  Admin["Central Admin"]:::ent
  PO["Placement Officer"]:::ent
  Coord["Coordinator"]:::ent
  Vol["Volunteer"]:::ent
  Train["Training staff"]:::ent
  Company["Company<br/>(no login)"]:::ext
  Mail["Email service"]:::ext

  PCMS(("0<br/>PCMS<br/>Placement Cell<br/>Management System")):::proc

  Student -- "registration, profile, declaration,<br/>applications, offer choices,<br/>resume, experiences, training sign-up" --> PCMS
  PCMS -- "eligibility results, drives, status,<br/>offers, queue position,<br/>notifications, preparation resources" --> Student

  Admin -- "structure, session, policy,<br/>accounts, university drives, dream flag" --> PCMS
  PCMS -- "analytics, audit log" --> Admin

  PO -- "department drives, assignments,<br/>debarment and review decisions" --> PCMS
  PCMS -- "dashboards, debarment proposals,<br/>audit log" --> PO

  Coord -- "verification, shortlists, results,<br/>offers, attendance, panels, queue status" --> PCMS
  PCMS -- "assigned drives, student lists,<br/>queue board, notifications" --> Coord

  Vol -- "queue status, attendance" --> PCMS
  PCMS -- "panel board, assignments" --> Vol

  Train -- "sessions, attendance,<br/>moderation decisions" --> PCMS
  PCMS -- "registrations, pending experiences" --> Train

  Company -. "drive details, shortlists, results, offers<br/>(received by staff, outside the system)" .-> PCMS
  PCMS -- "email messages" --> Mail
```

### 2.1 Level 0 flows in a table

| Entity | Input to PCMS | Output from PCMS |
| --- | --- | --- |
| Student | Registration, profile, declaration, applications, withdrawals, offer choices, resume, experiences, training registrations | Eligibility results and reasons, drive information, application status, offers, own queue position, notifications, approved experiences, job match |
| Central Admin | Structure, session, policy settings, accounts, university drives, dream flag | Analytics, audit log |
| Placement Officer | Department drives, duty assignments, debarment decisions, review decisions, moderation | Dashboards, debarment proposals, review cases, audit log, notifications |
| Coordinator | Profile verification, student import, shortlists, results, offers, attendance, rounds, panels, queue status, volunteer tasks | Assigned drives, student lists, live queue board, notifications |
| Volunteer | Queue status, attendance | Panel board, assigned tasks |
| Training staff | Sessions, attendance, moderation decisions | Registrations, pending experiences |
| Company (external) | Drive details, shortlists, results and offers, delivered to staff outside the system | Nothing (no login) |
| Email service (external) | None | Email messages |

---

## 3. Level 1: Main Processes

### 3.1 Processes and data stores

| ID | Process | Covers |
| --- | --- | --- |
| P1 | Manage access and structure | Accounts, roles, assignments, departments, programmes, categories, session, policy settings |
| P2 | Manage student data | Profile, declaration, verification, import |
| P3 | Manage companies and drives | Companies, drives, targets, registration window, publishing |
| P4 | Evaluate eligibility | The rules engine |
| P5 | Process applications and offers | Apply, withdraw, shortlists and results, offers, debarments |
| P6 | Coordinate interviews | Rounds, panels, queue, real-time status |
| P7 | Send notifications | In-app and email |
| P8 | Record audit | Append-only audit log |
| P9 | Produce analytics | Dashboards and statistics |
| P10 | Provide preparation support | Resume match, experiences, training |

| ID | Data store | Contents |
| --- | --- | --- |
| D1 | Users and assignments | Accounts, roles, coordinator and volunteer assignments |
| D2 | Organization and policy | Departments, programmes, categories, sessions, policy settings |
| D3 | Student profiles | Profiles, declarations, verification status, skills |
| D4 | Companies and drives | Companies, drives, targets, criteria |
| D5 | Applications | Applications, status history, profile snapshots, rounds |
| D6 | Offers and debarments | Offers, offer history, debarments |
| D7 | Interview data | Rounds, panels, queue entries |
| D8 | Notifications | In-app notifications |
| D9 | Audit log | Audit entries |
| D10 | Preparation data | Interview experiences, training sessions |

### 3.2 View A: access, student data, drives and eligibility (P1 to P4)

```mermaid
flowchart LR
  classDef ent fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef proc fill:#e6f4ea,stroke:#188038,color:#111
  classDef store fill:#fef7e0,stroke:#b06000,color:#111

  Admin["Central Admin"]:::ent
  PO["Placement Officer"]:::ent
  Coord["Coordinator"]:::ent
  Student["Student"]:::ent

  P1("P1 Manage access<br/>and structure"):::proc
  P2("P2 Manage<br/>student data"):::proc
  P3("P3 Manage companies<br/>and drives"):::proc
  P4("P4 Evaluate<br/>eligibility"):::proc

  D1[("D1 Users and<br/>assignments")]:::store
  D2[("D2 Organization<br/>and policy")]:::store
  D3[("D3 Student<br/>profiles")]:::store
  D4[("D4 Companies<br/>and drives")]:::store
  D6[("D6 Offers and<br/>debarments")]:::store

  Admin -->|"structure, session, policy, accounts"| P1
  PO -->|"accounts, duty assignments"| P1
  Coord -->|"volunteer tasks"| P1
  Student -->|"registration, login"| P1
  P1 -->|"token, access decision"| Student
  P1 <-->|"users, roles, assignments"| D1
  P1 <-->|"departments, programmes, categories, policy"| D2

  Student -->|"profile, declaration"| P2
  Coord -->|"verification, student import"| P2
  P2 -->|"profile and declaration status"| Student
  P2 <-->|"profiles, declarations"| D3

  Admin -->|"university drives, dream flag"| P3
  PO -->|"department drives, targets, unlock and reopen decisions"| P3
  P3 -->|"drive information"| Student
  P3 <-->|"companies, drives, targets"| D4

  P3 -->|"drive, target"| P4
  P4 -->|"eligible pool with reasons"| P3
  D2 -->|"policy, programme start point"| P4
  D3 -->|"profile, declaration"| P4
  D4 -->|"target criteria"| P4
  D6 -->|"offers, debarments"| P4
```

### 3.3 View B: applications, offers and drive day (P4 to P6)

```mermaid
flowchart LR
  classDef ent fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111
  classDef proc fill:#e6f4ea,stroke:#188038,color:#111
  classDef store fill:#fef7e0,stroke:#b06000,color:#111

  Student["Student"]:::ent
  Coord["Coordinator"]:::ent
  Vol["Volunteer"]:::ent
  PO["Placement Officer"]:::ent
  Company["Company"]:::ext

  P4("P4 Evaluate<br/>eligibility"):::proc
  P5("P5 Process applications<br/>and offers"):::proc
  P6("P6 Coordinate<br/>interviews"):::proc

  D5[("D5 Applications")]:::store
  D6[("D6 Offers and<br/>debarments")]:::store
  D7[("D7 Interview data")]:::store

  Student -->|"apply, withdraw, offer choice"| P5
  P5 -->|"status, offers, choice deadline"| Student
  P5 -->|"student, drive, target"| P4
  P4 -->|"result and reasons"| P5

  Company -. "shortlists, results, offers, outside the system" .-> Coord
  Coord -->|"shortlists, results, offers, attendance"| P5
  PO -->|"debarment and review decisions"| P5
  P5 -->|"debarment proposals, review cases"| PO
  P5 <-->|"applications, history, snapshots"| D5
  P5 <-->|"offers, debarments"| D6

  Coord -->|"rounds, panels, assignments, queue status"| P6
  Vol -->|"queue status, attendance"| P6
  P6 -->|"live queue board"| Coord
  P6 -->|"panel board"| Vol
  P6 -->|"live queue board"| PO
  P6 -->|"own queue status"| Student
  D5 -->|"shortlisted students"| P6
  P6 <-->|"rounds, panels, queue entries"| D7
```

### 3.4 View C: notifications, audit, analytics and preparation (P7 to P10)

```mermaid
flowchart LR
  classDef ent fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111
  classDef proc fill:#e6f4ea,stroke:#188038,color:#111
  classDef store fill:#fef7e0,stroke:#b06000,color:#111

  Users["Student and staff"]:::ent
  Admin["Central Admin"]:::ent
  PO["Placement Officer"]:::ent
  Student["Student"]:::ent
  Train["Training staff"]:::ent
  Mail["Email service"]:::ext

  OP["P1 to P6<br/>(all other processes)"]:::proc
  P7("P7 Send<br/>notifications"):::proc
  P8("P8 Record<br/>audit"):::proc
  P9("P9 Produce<br/>analytics"):::proc
  P10("P10 Provide preparation<br/>support"):::proc

  D3[("D3 Student profiles")]:::store
  D4[("D4 Companies and drives")]:::store
  D5[("D5 Applications")]:::store
  D6[("D6 Offers and debarments")]:::store
  D8[("D8 Notifications")]:::store
  D9[("D9 Audit log")]:::store
  D10[("D10 Preparation data")]:::store

  OP -->|"events"| P7
  P7 <-->|"notifications"| D8
  P7 -->|"in-app notifications"| Users
  P7 -->|"email messages"| Mail

  OP -->|"audit entries"| P8
  P8 <-->|"audit entries"| D9
  Admin -->|"audit query"| P8
  PO -->|"audit query"| P8
  P8 -->|"audit log, scoped"| Admin
  P8 -->|"audit log, scoped"| PO

  D3 -->|"profiles"| P9
  D4 -->|"drives"| P9
  D5 -->|"applications"| P9
  D6 -->|"offers"| P9
  P9 -->|"statistics, dashboards"| Admin
  P9 -->|"statistics, dashboards"| PO

  Student -->|"resume, experiences, training sign-up"| P10
  Train -->|"sessions, attendance, moderation"| P10
  PO -->|"moderation decisions"| P10
  P10 -->|"matched skills, approved experiences, sessions"| Student
  P10 <-->|"experiences, sessions"| D10
  P10 -->|"confirmed skills"| D3
  D4 -->|"required skills"| P10
```

---

## 4. Level 2: Core Processes

### 4.1 P4 Evaluate eligibility (the rules engine)

The engine is a pure function. It receives its inputs from the calling process, reads current data, and returns a result. It writes nothing.

```mermaid
flowchart LR
  classDef proc fill:#e6f4ea,stroke:#188038,color:#111
  classDef store fill:#fef7e0,stroke:#b06000,color:#111
  classDef ent fill:#e8f0fe,stroke:#1a73e8,color:#111

  Caller["P3 or P5<br/>(caller)"]:::ent
  D2[("D2 Organization<br/>and policy")]:::store
  D3[("D3 Student<br/>profiles")]:::store
  D4[("D4 Companies<br/>and drives")]:::store
  D6[("D6 Offers and<br/>debarments")]:::store

  P41("4.1 Check semesters<br/>and declaration"):::proc
  P42("4.2 Check<br/>debarment"):::proc
  P43("4.3 Check profile<br/>verified"):::proc
  P44("4.4 Check company<br/>criteria"):::proc
  P45("4.5 Check blocking<br/>rules"):::proc
  P46("4.6 Build result<br/>and reasons"):::proc

  Caller -->|"student, drive, target"| P41
  D2 -->|"programme start point"| P41
  D3 -->|"completed semesters, declaration"| P41
  P41 -->|"reasons so far"| P42
  D6 -->|"confirmed debarments"| P42
  P42 -->|"reasons so far"| P43
  D3 -->|"verified flag"| P43
  P43 -->|"reasons so far"| P44
  D4 -->|"target criteria"| P44
  D3 -->|"CGPA, marks, backlogs, batch"| P44
  P44 -->|"reasons so far"| P45
  D6 -->|"offers, running internship"| P45
  D2 -->|"policy settings"| P45
  D4 -->|"dream flag"| P45
  P45 -->|"all reasons"| P46
  P46 -->|"Eligible, Not Eligible or Requires Review, with reasons"| Caller
```

### 4.2 P5 Process applications and offers

```mermaid
flowchart LR
  classDef proc fill:#e6f4ea,stroke:#188038,color:#111
  classDef store fill:#fef7e0,stroke:#b06000,color:#111
  classDef ent fill:#e8f0fe,stroke:#1a73e8,color:#111

  Student["Student"]:::ent
  Coord["Coordinator"]:::ent
  PO["Placement Officer"]:::ent
  Sched["System scheduler"]:::ent
  P4("P4 Evaluate<br/>eligibility"):::proc
  P7("P7 Notifications<br/>and P8 Audit"):::proc

  D5[("D5 Applications")]:::store
  D6[("D6 Offers and<br/>debarments")]:::store
  D3[("D3 Student profiles")]:::store

  P51("5.1 Apply"):::proc
  P52("5.2 Withdraw"):::proc
  P53("5.3 Record shortlists<br/>and results"):::proc
  P54("5.4 Record offers"):::proc
  P55("5.5 Resolve<br/>multiple offers"):::proc
  P56("5.6 Manage<br/>debarments"):::proc

  Student -->|"apply request"| P51
  P51 -->|"student, drive, target"| P4
  P4 -->|"result and reasons"| P51
  D3 -->|"profile for snapshot"| P51
  P51 -->|"application, snapshot, history"| D5
  P51 -->|"status and reasons"| Student

  Student -->|"withdraw request"| P52
  D5 -->|"application"| P52
  P52 -->|"status Withdrawn, history"| D5
  P52 -->|"started process, no-show"| P56

  Coord -->|"shortlists, results, attendance"| P53
  PO -->|"shortlists, results"| P53
  D5 -->|"applications"| P53
  P53 -->|"status changes, rounds, history"| D5
  P53 -->|"no-show"| P56
  P53 -->|"selected students"| P54

  Coord -->|"offer details, joining date, decline, cancellation"| P54
  P54 -->|"offers, history"| D6
  P54 -->|"offers held"| P55

  Student -->|"offer choice"| P55
  Sched -->|"deadline passed"| P55
  Coord -->|"override with reason"| P55
  D6 -->|"offers"| P55
  P55 -->|"final offer, declined offers"| D6
  P55 -->|"final offer, choice deadline"| Student

  P56 -->|"debarment proposal"| PO
  PO -->|"confirm, change or waive, with reason"| P56
  P56 -->|"debarments"| D6

  P51 -->|"events and audit entries"| P7
  P53 -->|"events and audit entries"| P7
  P55 -->|"events and audit entries"| P7
  P56 -->|"events and audit entries"| P7
```

---

## 5. Data Dictionary (main flows)

| Data flow | Contents | From to |
| --- | --- | --- |
| Registration | Name, email, password | Student to P1 |
| Token | Signed login token with expiry | P1 to user |
| Profile | Enrollment number, programme, category, batch, completed semesters, CGPA, 10th and 12th percentage, active and cleared backlogs, skills, links | Student to P2 |
| Declaration | Session, choice (agree or do not agree), time | Student to P2 |
| Verification | Verified flag, verifier, time | Coordinator to P2 |
| Drive and targets | Company, level, dream flag, dates, instructions, list of targets with criteria | PO or Admin to P3 |
| Eligibility result | Status (Eligible, Not Eligible, Requires Review) and list of reasons | P4 to P3 or P5 |
| Application | Student, drive, target, status, history, profile snapshot, review, eligibility result | P5 to D5 |
| Shortlist and results | Student list per round, round results, attendance | Coordinator to P5 |
| Offer | Student, drive, type, joining date, choice deadline, status | P5 to D6 |
| Offer choice | Chosen offer | Student to P5 |
| Debarment proposal | Student, reason, proposed drives | P5 to PO |
| Debarment decision | Confirm, change or waive, with reason | PO to P5 |
| Rounds and panels | Date, time, mode, location, rooms, assigned students and volunteers | Coordinator to P6 |
| Queue status | Student, panel, new status | Volunteer or Coordinator to P6 |
| Event | Type, actor, student, drive | P1 to P6 to P7 |
| Audit entry | Actor, action, entity, before, after, reason, time | P1 to P6 to P8 |
| Notification | Recipient, type, message | P7 to user |
| Statistics | Counts and rates by department, batch, company, drive | P9 to Admin or PO |

---

## 6. Process and Data Store Matrix

R means the process reads the store. W means it writes. Blank means no access.

| Process | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | D9 | D10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 Access and structure | RW | RW | | | | | | | | |
| P2 Student data | | | RW | | | | | | | |
| P3 Companies and drives | | | | RW | | | | | | |
| P4 Eligibility | | R | R | R | R | R | | | | |
| P5 Applications and offers | | R | R | R | RW | RW | | | | |
| P6 Interviews | R | | | R | R | | RW | | | |
| P7 Notifications | R | | | | | | | RW | | |
| P8 Audit | | | | | | | | | RW | |
| P9 Analytics | | | R | R | R | R | R | | | |
| P10 Preparation | | | RW | R | | | | | | RW |

Check: every store has at least one writer (D1 P1, D2 P1, D3 P2 and P10, D4 P3, D5 P5, D6 P5, D7 P6, D8 P7, D9 P8, D10 P10) and at least one reader.

---

## 7. Balancing Check (level 0 and level 1 agree)

| Level 0 flow | Handled at level 1 by |
| --- | --- |
| Registration, login | P1 |
| Profile, declaration, verification, import | P2 |
| Drives, dream flag, targets, unlock and reopen decisions | P3 |
| Applications, withdrawals, offer choices | P5 |
| Shortlists, results, offers, attendance | P5 |
| Debarment and review decisions and proposals | P5 |
| Rounds, panels, queue status, live board | P6 |
| Notifications and email | P7 |
| Audit log | P8 |
| Analytics and dashboards | P9 |
| Resume, experiences, training | P10 |
| Structure, session, policy, accounts | P1 |

Each level 0 input and output appears on exactly one level 1 process or on the cross-cutting P7 and P8. P4 is internal: it has no direct connection to an external entity, only to P3 and P5.

---

## 8. Done-when Check

- Every process has at least one input and one output: yes (see the views and the level 2 diagrams).
- Every store is read and written by a process: yes (section 6).
- Level 1 matches level 0: yes (section 7).
- The data flows are named and defined: yes (section 5).
