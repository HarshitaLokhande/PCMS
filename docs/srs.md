# Software Requirements Specification (SRS)

**Project:** Intelligent Placement Cell Management Platform (PCMS)
**Version:** 1.0 (lite)
**Date:** 2 November 2026
**Source documents:** Final Synopsis (21 sections), CPC Student Placement Guidelines 2026-27, placement coordinator call notes.

---

## 1. Introduction

### 1.1 Purpose
This document lists what PCMS must do, in numbered, testable statements. It is the checklist for development, testing and the viva, and one chapter of the project report.

### 1.2 Scope
PCMS manages the university and department placement lifecycle: structure and roles, student profiles, company drives, eligibility and offer-policy rules, applications, offers, drive-day interview coordination, notifications, audit, analytics and a few preparation features. It does **not** include company or panel logins, automatic selection decisions, or inferred rejection reasons.

### 1.3 Definitions

| Term | Meaning |
| --- | --- |
| CPC | Centralized Placement Cell (university level) |
| PO | Department Placement Officer |
| Coordinator | Senior-batch student who runs drive operations |
| Volunteer | Junior-batch student who does tasks assigned by a coordinator |
| Drive | One company's recruitment event, with targets and criteria |
| Target | A department, programme and category group inside a drive, with its own criteria |
| Dream drive | A drive flagged by the CPC as a dream company |
| Normal drive | Any drive that is not a dream drive |
| Active offer | An offer that is not cancelled by the company (any offer status except CancelledByCompany) |
| Session | A placement season, for example 2026-27 |
| Assignment | A coordinator's or volunteer's duty on a drive (functions and scope) |

### 1.4 Priorities
P0 = core (must work). P1 = important. P2 = supporting (first to cut). Each module below carries one priority.

---

## 2. Overall Description

### 2.1 Product perspective
A web application (React client, Node/Express API, MongoDB) with real-time updates by Socket.io. Companies and interview panels stay outside the system.

### 2.2 User classes

| User | Description |
| --- | --- |
| Central Admin (CPC) | Routes university drives, designates dream companies, sets university policy |
| Placement Officer | Manages department drives and coordinators, confirms debarments |
| Placement Coordinator | Works on assigned drives and functions, assigns tasks to volunteers |
| Placement Volunteer | Does assigned tasks, mainly on drive day |
| Student | Maintains profile, applies, tracks status and offers |
| Training/Knowledge staff | Manages training sessions and moderates experiences |

### 2.3 Operating environment
Modern browsers on laptop and phone. Hosted API with WebSocket support, MongoDB Atlas, static host for the client.

### 2.4 Constraints
- MERN stack; build window of 12 days.
- Policy values must not be hard-coded.
- Dates are stored in UTC and shown in IST.

### 2.5 Assumptions
Rules come from the CPC guidelines and one coordinator. Four values are assumed and kept as settings: offer-choice deadline (3 days), debarment length (3 drives), cancelled offers unblock the student, dream drives stay open during an internship.

---

## 3. Functional Requirements

Format: **ID** (module code and number) and the requirement. "Shall" means mandatory.

### 3.1 Authentication, Roles and Permissions (P0), AUTH

| ID | Requirement |
| --- | --- |
| AUTH-1 | The system shall let students register with email and password. Accounts for PO, coordinator, volunteer and training staff shall be created by the admin or PO. |
| AUTH-2 | Passwords shall be stored hashed and never returned by any API. |
| AUTH-3 | Login shall return a token with an expiry. Wrong credentials shall return 401, and repeated attempts shall be rate-limited. |
| AUTH-4 | Registration and profile updates shall ignore any role value sent by the client. |
| AUTH-5 | Every protected route shall check authentication and role. |
| AUTH-6 | Every route tied to a drive shall also check the person's assignment (drive, function, student group). |
| AUTH-7 | No user shall be able to change the status of their own record. |
| AUTH-8 | Students shall access only their own profile, applications, offers and notifications. |
| AUTH-9 | The admin and PO shall create, deactivate and reassign coordinator and volunteer accounts. Coordinators shall assign tasks to volunteers. |
| AUTH-10 | Assignments shall be stored per drive with a list of functions, shall be changeable at any time, and every change shall be audited. |
| AUTH-11 | The system shall provide a basic password reset. |

### 3.2 Organization Structure (P0), ORG

| ID | Requirement |
| --- | --- |
| ORG-1 | The admin, and a PO within their own department, shall add, rename and deactivate departments, programmes and categories. |
| ORG-2 | Other records shall reference these by ID. Records in use shall be deactivated, never deleted. No fixed enums shall be used for them. |
| ORG-3 | Each programme shall store its duration in semesters and a placement start point (default: duration minus 2). |
| ORG-4 | A session record shall hold its name, eligible batches, dates and the guidelines version. |
| ORG-5 | Policy settings shall be stored as data, editable by authorized roles, audited, and effective without restarting the server. |

### 3.3 Student Profile (P0), STU

| ID | Requirement |
| --- | --- |
| STU-1 | A student profile shall store name, enrollment number, programme, category, batch, completed semesters, cumulative CGPA, 10th and 12th percentage, active backlogs, cleared backlogs, skills, projects, resume and links. |
| STU-2 | A student shall accept the season declaration (agree or do not agree) with a timestamp. Only students who agree shall be able to apply. |
| STU-3 | A coordinator or PO shall verify a profile. Editing CGPA, marks or backlogs shall reset the verified flag. |
| STU-4 | Staff shall import student lists from CSV or Excel, with a row-level error report. |
| STU-5 | Placement state shall be computed from offers, never typed in. |
| STU-6 | A student shall see their own applications, offers and status. |

### 3.4 Company and Drive Management (P0), DRV

| ID | Requirement |
| --- | --- |
| DRV-1 | Companies shall be stored as records with no login. |
| DRV-2 | The admin shall create university-level drives. The PO or admin shall create department-level drives. |
| DRV-3 | Only the admin shall be able to set the dream flag on a drive. |
| DRV-4 | A drive shall hold a list of targets, each with department, programme, category, year of passing, minimum CGPA, minimum 10th and 12th percentage, and maximum active backlogs. |
| DRV-5 | A drive shall move through Draft, Open, Closed, InProgress and Completed. A drive shall move from Closed to InProgress automatically when the first shortlist, assessment or round is recorded. |
| DRV-6 | The registration window shall default to 2 days and close automatically at the deadline. This shall work through both a scheduled job and a check when a request arrives. |
| DRV-7 | Registration shall not be reopened by default. If an admin enables reopening, only the PO may reopen it, with a recorded reason, and registered students shall be notified. |
| DRV-8 | Criteria shall be locked after publishing. The PO may unlock them with a reason, which is audited and sent to registered students. |
| DRV-9 | A drive shall hold instructions such as dress code and venue. |
| DRV-10 | Each PO and coordinator shall see only the targets and students in their own scope. |
| DRV-11 | A drive page shall offer a Copy WhatsApp message button. |
| DRV-12 | Deadlines entered in IST shall be stored and compared in UTC. |

### 3.5 Eligibility and Offer-Policy Rules Engine (P0), ENG

| ID | Requirement |
| --- | --- |
| ENG-1 | The engine shall return Eligible, Not Eligible or Requires Review, with a list of reasons. |
| ENG-2 | The engine shall be a deterministic function of student, drive, target and policy, and shall not read or write the database itself. |
| ENG-3 | Evaluation order: (1) semesters completed and declaration accepted, (2) not debarred, (3) profile verified, (4) company criteria for the student's target, (5) blocking rules. |
| ENG-4 | A failed company criterion shall be final and shall not be overridden by anyone. |
| ENG-5 | A student with any full-time offer that is not cancelled shall be blocked from normal drives. |
| ENG-6 | Dream drives shall be open to every otherwise eligible student, placed or not. |
| ENG-7 | Applications already in progress shall continue after a selection. |
| ENG-8 | A running internship shall block normal full-time drives but not dream drives. |
| ENG-9 | An unverified profile shall return Requires Review. A PO may resolve it with a recorded reason. |
| ENG-10 | All policy values shall come from settings, never from constants in code. |
| ENG-11 | The student shall be able to preview eligibility and reasons before applying. |

### 3.6 Application and Result Pipeline (P0), APP

| ID | Requirement |
| --- | --- |
| APP-1 | An eligible student shall apply to an open drive inside the registration window, once per drive. |
| APP-2 | A snapshot of the student's profile shall be stored on each application. |
| APP-3 | Stored application statuses: Applied, Shortlisted, InRound, Selected, Rejected, Withdrawn, NoShow. Eligible is computed by the engine and is not stored. Only allowed transitions shall be accepted (see `state_sequence.md`). |
| APP-4 | Every status change shall be appended to the history with who, when and a note. History shall never be overwritten. |
| APP-5 | A student shall withdraw an application. Withdrawing before the process starts has no penalty. After it starts, the system shall propose a debarment. The process starts when the drive becomes InProgress. |
| APP-6 | The assigned coordinator or PO shall record shortlists and results, with CSV or Excel import. |
| APP-7 | Round attendance shall be recorded. A no-show shall propose a debarment. |
| APP-8 | Offers shall have a type (full-time, internship or PPO), a joining date, and a status: Selected, OfferLetterReceived, Accepted, Declined, CancelledByCompany. Accepted shall only follow OfferLetterReceived. |
| APP-9 | When a student holds several offers, they shall choose one within the deadline (default 3 days after the second offer). Otherwise the offer with the earliest joining date shall become final. A coordinator may override, and the override shall be logged. |
| APP-10 | A declined offer shall leave the student placed and blocked. |
| APP-11 | When a company cancels an offer, the student shall be unblocked if no other offer remains. |
| APP-12 | The system shall propose debarments. The PO shall confirm, change or waive them with a reason. The default length is 3 drives. A drive counts toward a debarment when its registration closes and the student was blocked by it. The engine shall enforce confirmed debarments. |
| APP-13 | A placed student means a distinct student with at least one full-time offer that is not cancelled. Package and company figures shall use each student's final offer. |
| APP-14 | Company decisions shall be final. No appeal workflow shall exist. |
| APP-15 | Recording offers and results shall be done by the assigned coordinator, with PO override. |
| APP-16 | An application that gets Requires Review shall be saved with a pending review and held. A PO shall resolve it with a recorded reason: approving lets it continue, and rejecting sets the review and the application to Rejected. |

### 3.7 Notifications (P0 in-app, P1 email), NOT

| ID | Requirement |
| --- | --- |
| NOT-1 | The system shall provide in-app notifications that users can list and mark as read. |
| NOT-2 | Notifications shall fire for: new eligible drive, registration closing soon, application received, shortlist, interview scheduled, own queue status, result, offer-choice deadline near, fallback applied, debarment set, coordinator assignment, criteria unlocked. |
| NOT-3 | The system shall send email for drive, deadline and result events. |
| NOT-4 | Users shall see only their own notifications. |

### 3.8 Audit and Status History (P0), AUD

| ID | Requirement |
| --- | --- |
| AUD-1 | An audit entry (actor, action, entity, before, after, reason, time) shall be written for: rule and policy changes, eligibility reviews, application, offer and interview status changes, offer choices and fallbacks, debarments and waivers, registration reopenings, criteria unlocks, company cancellations, coordinator assignments and moderation. |
| AUD-2 | Audit entries shall not be editable or deletable through any API. |
| AUD-3 | Audit viewing shall be limited by scope: admin sees all, PO sees their scope, coordinator sees own actions. |

### 3.9 Offline Interview Coordination (P1), INT

| ID | Requirement |
| --- | --- |
| INT-1 | Coordinators shall create interview rounds with date, time, mode and location. |
| INT-2 | Coordinators shall create panels and rooms and assign students. Volunteers shall be assigned to panels. |
| INT-3 | Queue status flow: Not arrived, Called to waiting room, Ongoing, Completed, plus Absent. |
| INT-4 | A volunteer shall update status only for their assigned panel. A coordinator shall update status for assigned drives. |
| INT-5 | Status updates shall be saved and audited first, and only then broadcast in real time to authorized clients. |
| INT-6 | The real-time connection shall verify the token and allow a client into a room only if its role and assignment permit it. |
| INT-7 | If the real-time connection drops, the screen shall refetch the data. |
| INT-8 | A student shall see only their own interview status and queue position. |
| INT-9 | Two simultaneous updates shall not corrupt state. Updates shall be atomic with a check on the current status. |
| INT-10 | Companies and panels shall not need an account. |
| INT-11 | The volunteer queue screen shall be usable on a phone. |

### 3.10 Analytics and Dashboards (P1), ANA

| ID | Requirement |
| --- | --- |
| ANA-1 | The system shall show department, batch, company and drive-wise statistics, limited to the viewer's scope. |
| ANA-2 | The system shall show the funnel: eligible, applied, shortlisted, interviewed, selected. |
| ANA-3 | Placement percentage shall be placed students out of students who agreed to take part. |
| ANA-4 | POs and coordinators shall have a dashboard of drive progress. |
| ANA-5 | No rejection-reason analytics shall be produced. |

### 3.11 Resume Parsing and Job Match (P2), RES

| ID | Requirement |
| --- | --- |
| RES-1 | A student shall upload a PDF resume (size-capped). It shall be parsed in memory and not stored on disk. |
| RES-2 | Skills shall be detected from a keyword dictionary and confirmed or edited by the student. |
| RES-3 | The system shall show matched and missing skills against a drive's required skills. |
| RES-4 | Job match shall never affect eligibility. |

### 3.12 Interview Experience Archive (P2), EXP

| ID | Requirement |
| --- | --- |
| EXP-1 | Students shall submit company, role, year, rounds, topics and tips. |
| EXP-2 | A placement-side user shall approve, reject or anonymize submissions. |
| EXP-3 | Students shall see only approved entries, anonymized by default. |
| EXP-4 | Experiences shall not be presented as official results or rejection reasons. |

### 3.13 Training and Preparation Sessions (P2), TRN

| ID | Requirement |
| --- | --- |
| TRN-1 | Authorized staff shall create sessions with title, date, venue or link, and capacity. |
| TRN-2 | Students shall register for sessions and staff shall mark attendance. |
| TRN-3 | POs shall see summaries. |

---

## 4. External Interface Requirements

| ID | Requirement |
| --- | --- |
| EXT-1 | **User interface:** role-based menus, tables with filters and pagination, status badges, loading, empty and error states. |
| EXT-2 | **API:** JSON over HTTPS. One error format: code, message, details. |
| EXT-3 | **Real-time:** events `queue:updated`, `panel:updated`, `notification:new`. |
| EXT-4 | **Email:** SMTP through Nodemailer. |
| EXT-5 | **Files:** CSV or Excel import, PDF resume upload. |

---

## 5. Non-Functional Requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-1 | Security | Secrets shall be kept in environment variables and never committed. |
| NFR-2 | Security | All input shall be validated on every route, and NoSQL injection payloads shall be rejected. |
| NFR-3 | Security | The API shall use security headers, a CORS allowlist and login rate limits. |
| NFR-4 | Security | Error responses shall not leak stack traces or internals. |
| NFR-5 | Security | Resume upload shall accept PDF only within a size cap. |
| NFR-6 | Performance | List endpoints shall answer within about 500 ms on a seed of 500 students and 20 drives. |
| NFR-7 | Performance | Frequent queries shall be backed by indexes. |
| NFR-8 | Reliability | Registration closing and the offer fallback shall not depend only on a scheduled job. |
| NFR-9 | Reliability | The queue shall keep working through refetch if real-time is unavailable. |
| NFR-10 | Time | Dates shall be stored in UTC and shown in IST. |
| NFR-11 | Usability | Students and volunteers shall be able to use main screens on a phone. |
| NFR-12 | Maintainability | The rules engine shall have one unit test per rule. |
| NFR-13 | Auditability | Every status change shall be traceable to a person and time. |
| NFR-14 | Deployment | The app shall run over HTTPS with environment-based configuration, and a local copy shall run as backup. |

---

## 6. Business Rules

| ID | Rule | Source |
| --- | --- | --- |
| BR-1 | A student with any non-cancelled full-time offer cannot apply to normal drives. | CPC rules 1 and 10 |
| BR-2 | Dream companies are set only by the CPC and are open to all eligible students. | CPC rule 1 |
| BR-3 | Registration closes at the deadline and does not reopen by default. | CPC rule 2 |
| BR-4 | Eligibility follows company criteria: CGPA, records, course, year of passing. | CPC rule 4 |
| BR-5 | The backlog limit is set per company. | CPC rule 5, call |
| BR-6 | Company decisions are final. | CPC rule 7 |
| BR-7 | Selected candidates take part in all stages. Absence is flagged. | CPC rule 8 |
| BR-8 | Withdrawing mid-process proposes a debarment from the next 3 drives. | CPC rule 9, call |
| BR-9 | A rejected offer still counts as placed. | CPC rule 10, call |
| BR-10 | Joining dates are stored on offers. | CPC rule 13 |
| BR-11 | Misrepresentation is handled by the PO and logged. | CPC rule 15 |
| BR-12 | Several offers: choose within the deadline, else earliest joining date. | Call |
| BR-13 | Internships block normal drives while they run. | Call |
| BR-14 | Criteria do not change after publishing. | Call |
| BR-15 | Placement opens in the final year (duration minus 2 semesters). | Student statement, CPC rule 4 |

---

## 7. Data Requirements

Main entities: User, Department, Programme, Category, Session, StudentProfile, Company, Drive (with targets), PolicyRule, Application (with history and snapshot), Offer, Debarment, CoordinatorAssignment, InterviewRound, Panel, QueueEntry, Notification, InterviewExperience, TrainingSession, AuditLog. Full field lists are in the data model (synopsis section 15). All studentId fields hold the student's user id.

---

## 8. Open Points and Assumptions

| Point | Current handling |
| --- | --- |
| Offer-choice deadline in days | Default 3, a setting |
| Debarment length | Default 3 drives, a setting |
| Company cancels an offer | Student is unblocked |
| Dream drive during an internship | Allowed |
| Registration reopening | Off by default, a setting |
| Mass recruiters and special categories | Not modelled |
| Sample drive sheet | Not yet received. Import columns are assumed. |

---

## 9. Traceability

| Module | Requirements | Priority | Diagrams (steps 7 to 10) | Demo or test scenarios |
| --- | --- | --- | --- | --- |
| Authentication and roles | AUTH-1 to 11 | P0 | Use case, architecture | 9 |
| Organization structure | ORG-1 to 5 | P0 | DFD, data model | 10 |
| Student profile | STU-1 to 6 | P0 | Use case, DFD | 7 |
| Drives | DRV-1 to 12 | P0 | Use case, drive state | 8, 10 |
| Rules engine | ENG-1 to 11 | P0 | Sequence (apply) | 1, 2, 7 |
| Application pipeline | APP-1 to 16 | P0 | Application and offer states, sequence (offers) | 3 to 6 |
| Notifications | NOT-1 to 4 | P0 and P1 | DFD | Per trigger |
| Audit | AUD-1 to 3 | P0 | DFD | Per status change |
| Interview coordination | INT-1 to 11 | P1 | Queue state, sequence (queue) | 9, 11 |
| Analytics | ANA-1 to 5 | P1 | DFD | Seed data checks |
| Resume and match | RES-1 to 4 | P2 | Use case | Manual |
| Interview experiences | EXP-1 to 4 | P2 | Use case | Manual |
| Training | TRN-1 to 3 | P2 | Use case | Manual |
