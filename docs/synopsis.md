# Intelligent Placement Cell Management Platform (PCMS)

*Final synopsis: a MERN-based platform for multi-level placement coordination, eligibility and offer-policy automation, offline interview coordination, placement knowledge and analytics*

*Final working version, built from the placement coordinator's call, the CPC Student Placement Guidelines (session 2026-27) and our design discussions. It is written for our own understanding, so it keeps the reasoning behind each decision, not only the decision.*

## 1. Introduction

University placement is not run by one person. A central placement body receives company information for the whole university and routes it to departments. Inside a department there can be separate Placement Officers (POs) for technical and management programmes. Placement Coordinators, who are senior students, do most of the ground work: company communication, student coordination, data checks, assessments, rooms and panels, and drive-day execution. Junior-batch volunteers help them and later become coordinators.

PCMS is a multi-level placement management system. It is not a job portal and not only a queue app. It carries a drive from the moment a company opportunity arrives, through eligibility checking, registration, shortlists, interviews, results and offers, to final placement records, analytics and an audit trail, while respecting who owns which students and which drive.

**One-line purpose:** *a centralized, role-aware platform that manages the university and department placement lifecycle, enforces company and institutional rules with explanations, and connects drive-day operations to the same record.*

## 2. Problem Statement

1.  **Multi-level ownership.** Opportunities arrive at university level or department level. Technical and management streams have separate POs and coordinators, and both can work on one drive. Ownership, visibility and access need to be clear.

2.  **Eligibility is more than CGPA.** Company criteria (programme, CGPA, 10th and 12th marks, year of passing, backlogs) combine with institutional policy (one student one offer, with a dream-company exception decided by the central cell). Today this is checked by hand.

3.  **Fragmented records.** Registrations (Google Forms), announcements (WhatsApp), shortlists, interview status (sheets) and offers live in different places.

4.  **Dynamic coordinator work.** The number of coordinators and volunteers changes, one person may do several tasks, and tasks change from drive to drive and even during a drive.

5.  **Lost placement knowledge.** Interview experiences and preparation material are not captured.

**What we do not claim:** that offline interviews are a broken process. Coordinators already run them with sheets and direct communication. Our claim is narrower: PCMS puts that work into the same connected record as applications, results, offers and analytics, with instant shared status and an audit trail.

## 3. Objectives

1.  Build a full-stack placement platform on the MERN stack.

2.  Model the real hierarchy: Central Placement Admin, Department PO, Placement Coordinator, Placement Volunteer, Student, plus permission-based Training/Knowledge staff.

3.  Support university-level, department-level and cross-department or cross-course drives, with different criteria per target group.

4.  Implement a configurable Eligibility and Offer-Policy Rules Engine that returns a result with reasons.

5.  Enforce one-student-one-offer and the CPC-designated dream-company exception through settings, not hard-coded values.

6.  Keep a centralized, verified student placement profile with a season declaration.

7.  Implement the application pipeline with a full status history, offer handling and debarment.

8.  Provide in-app and email notifications.

9.  Provide Offline Interview Coordination with panels, queue and real-time status, operated by coordinators and volunteers.

10. Provide assignment-based access so coordinator and volunteer duties can change per drive.

11. Provide preparation support: resume parsing and job match, interview experiences and training sessions.

12. Provide analytics and dashboards scoped to each viewer.

13. Maintain an audit log of important actions.

## 4. How Placement Actually Works

### 4.1 Observed process (coordinator call)

- **Central level:** the central placement cell (CPC) shares a company's drive in a main WhatsApp group. Departments forward it to their own groups. The company states whether the drive is for technical, management or both.

- **Department level:** each department has its own POs and coordinators, and can also bring its own companies. The PO's office adds the drive details.

- **Registration:** students register through a Google Form open for about 1 to 2 days. Coordinators re-check the entered data because many students fill it wrongly.

- **Eligibility:** companies state criteria (course, CGPA, 10th and 12th marks, backlogs). Criteria do not change after the drive is announced. CGPA means cumulative CGPA.

- **Selection:** the company runs its own assessment and interviews and shares results. Selection logic belongs to the company.

- **Offers:** a selected student can hold results from two or three companies and chooses one. If they do not choose in time, the offer with the closest joining date applies.

- **Drive day:** coordinators and volunteers seat students in a waiting room and call the next student. The panel does not announce it and does not use any system.

- **Withdrawal:** leaving before the process starts is fine. Leaving mid-process leads to debarment from the next 2 to 3 drives. Enforcement is lenient early in the season and stricter later.

- **Coordinators:** about 5 coordinators and 6 volunteers work in the placement cell. They are earlier-batch students, so they never apply to the drives they run.

### 4.2 CPC guidelines mapped to the system

| CPC rule | What it says                                                                                          | How PCMS handles it                                                                                                                                                                                |
|----------|-------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1        | One student, one offer. Dream companies are decided only by the CPC and open to all eligible students | Blocking rule in the engine. Dream flag on the drive, settable only by the Central Admin                                                                                                           |
| 2        | Accurate forms before the deadline. Forms are not reopened                                            | Registration closes automatically. It is not reopened by default. If an admin enables reopening, only the PO can do it, with a recorded reason. A snapshot of the profile is stored at application |
| 3        | Apply responsibly                                                                                     | The drive page shows criteria and the student's eligibility result with reasons before applying                                                                                                    |
| 4        | Meet company criteria: CGPA, records, course, year of passing                                         | Per-target criteria on the drive and matching profile fields                                                                                                                                       |
| 5        | Many companies need no active backlogs                                                                | Per-drive backlog limit, default 0 active backlogs                                                                                                                                                 |
| 6        | Keep an updated resume                                                                                | Resume upload and parser                                                                                                                                                                           |
| 7        | Company decisions are final                                                                           | Results are recorded as received. No appeal workflow                                                                                                                                               |
| 8        | Participate in all stages once selected                                                               | Round attendance is recorded and absence is flagged                                                                                                                                                |
| 9        | Withdrawal can lead to debarment                                                                      | Debarment records with a count of drives                                                                                                                                                           |
| 10       | Rejecting an offer still counts as placed                                                             | A declined offer keeps the student blocked                                                                                                                                                         |
| 11, 12   | Dress code, punctuality                                                                               | Shown as drive instructions. Arrival status is tracked in the queue                                                                                                                                |
| 13       | Follow company joining conditions                                                                     | Joining date stored on each offer                                                                                                                                                                  |
| 14       | Follow placement cell rules                                                                           | Rules and notices are delivered by notifications                                                                                                                                                   |
| 15       | Integrity                                                                                             | Coordinator verification, profile snapshot, audit log. Misrepresentation is handled by the PO and recorded                                                                                         |

## 5. Final Scope: 13 Modules

| \#  | Module                                                               | Priority            | Note                                  |
|-----|----------------------------------------------------------------------|---------------------|---------------------------------------|
| 1   | Authentication, roles and permissions (RBAC with assignment scope)   | P0                  | Locked core                           |
| 2   | Organization structure (university, department, programme, category) | P0                  | Locked core, editable records         |
| 3   | Student placement profile                                            | P0                  | Locked core                           |
| 4   | Company and placement drive management                               | P0                  | Locked core                           |
| 5   | Eligibility and offer-policy rules engine                            | P0                  | Locked core, main differentiator      |
| 6   | Application and result pipeline                                      | P0                  | Locked core                           |
| 7   | Notifications                                                        | P0 in-app, P1 email | Locked core                           |
| 8   | Audit and status history                                             | P0                  | Locked core                           |
| 9   | Offline interview coordination                                       | P1                  | Kept, coordinator-operated, real-time |
| 10  | Placement analytics and dashboards                                   | P1                  | Kept, scoped to the viewer            |
| 11  | Resume parsing and job match                                         | P2                  | Kept, preparation aid only            |
| 12  | Interview experience archive                                         | P2                  | Kept, moderated                       |
| 13  | Training and preparation sessions                                    | P2                  | Kept, lightweight                     |

The earlier Coordinator Operational Workspace module is merged into modules 1, 4, 6, 8 and 9. The coordinator role stays; only the standalone module is gone. The coordinator dashboard is built from what each person is assigned.

**Rule for the whole project:** every feature must strengthen the central workflow (drive, eligibility, application, interview, result, offer, record). Anything that does not is cut or merged. P0 alone is a complete, defensible project.

## 6. Roles, Permissions and Assignments

### 6.1 Three separate ideas

| Concept            | Question it answers                  | Example                                               |
|--------------------|--------------------------------------|-------------------------------------------------------|
| Role               | Who is this person in the hierarchy? | Placement Coordinator                                 |
| Permission         | What can this role do?               | Update interview status, verify registrations         |
| Assignment (scope) | Where and for what, right now?       | Drive TCS, technical students, function: registration |

Effective access = role permissions that also fall inside the person's assignment scope.

### 6.2 Roles

- **Central Placement Admin (CPC):** routes university-level drives, designates dream companies (only the CPC can), sets university-level policy, sees cross-department data.

- **Department Placement Officer (per category):** creates and manages department drives, applies permitted rules, creates coordinator accounts and assigns them, confirms debarments, reopens registration only if the admin has enabled it, with a reason, views reports for the scope.

- **Placement Coordinator:** an individual account, usually a senior-batch student. Works only inside assigned drives, student groups and functions. Assigns tasks to volunteers.

- **Placement Volunteer:** a junior-batch student who does the tasks a coordinator assigns for a drive and later becomes a coordinator.

- **Student:** own profile, eligible drives, applications, offers, status and preparation resources. Must accept the season declaration before applying.

- **Training/Knowledge Staff (permission-based):** manages training sessions and moderates knowledge content.

- **Company/Recruiter:** no login. An external stakeholder stored as a company record.

### 6.3 Coordinator and volunteer design

- Every coordinator and volunteer has an individual account, never a shared one, so the audit log says who did what.

- The number of coordinators and volunteers is not fixed. The PO or admin creates and removes accounts.

- Responsibilities are not hard-coded. They are assigned per drive and can change at any time, even during a drive. One person can hold several functions, and a large drive can spread functions over many people.

- Functions come from a configurable list: registration and verification, assessment coordination, interview and room coordination, student movement and attendance, result and status updates, company communication.

- **Volunteers** do the tasks a coordinator assigns, such as room duty, calling students, queue status, attendance and help with registration checks. They see only the drives, rooms and students assigned to them. They cannot change rules, create or edit drives, record offers or final results, set debarments or reopen registration.

- Coordinators and volunteers belong to earlier batches, so they are never candidates in the drives they run. A small safeguard still blocks anyone from changing the status of their own record.

<!-- -->

```
Technical PO
| creates coordinator accounts and assigns functions per drive
v
Drive: TCS Drive: Deloitte
Coordinator A: registration Coordinator A: interviews
Coordinator B: assessment Coordinator B: registration
Coordinator C: interviews (can change mid-drive)
Volunteers 1-2: Room A, Room B
```

### 6.4 Permission matrix

| Action                                           | Admin            | PO               | Coordinator             | Volunteer         | Student          |
|--------------------------------------------------|------------------|------------------|-------------------------|-------------------|------------------|
| Create university drive, designate dream company | Yes              | No               | No                      | No                | No               |
| Create department drive                          | Yes              | Yes              | No                      | No                | No               |
| Edit eligibility rules and policy                | Yes (university) | Yes (permitted)  | No                      | No                | No               |
| Create accounts, assign functions                | Yes              | Yes              | Assigns volunteers only | No                | No               |
| View students                                    | All              | Own category     | Assigned group          | Assigned, minimal | Self             |
| Verify student data                              | Yes              | Yes              | Yes, if assigned        | No                | No               |
| Record shortlists, results, offers               | Yes              | Yes              | Yes, if assigned        | No                | No               |
| Update queue and interview status                | Yes              | Yes              | Yes, if assigned        | Yes, if assigned  | View own         |
| Set debarment, reopen registration (only if enabled), override     | Yes              | Yes, with reason | No                      | No                | No               |
| Apply and withdraw                               | No               | No               | No                      | No                | Yes, if eligible |
| View analytics                                   | All              | Own scope        | Assigned drive summary  | No                | No               |
| View audit log                                   | All              | Own scope        | Own actions             | No                | No               |

### 6.5 Organization structure (editable)

Departments, programmes and categories (technical, management or any other) are records that the Central Admin, and a PO within their own department, can add, rename or deactivate. Other records point to them by ID, so renaming never breaks anything. Records in use are deactivated, never deleted, so old data and reports stay correct. The schemas use no fixed enums for these values.

## 7. Student Data, Placement Session and Declaration

### 7.1 Placement session

A session record (for example 2026-27) holds the eligible batches (graduation years), the dates, and the version of the CPC guidelines. A student is part of the session when their batch is listed. Placement is open to final-year students, meaning those with one year left. Each programme stores its duration in semesters, and the start point is the duration minus 2: 8 completed semesters for the 5-year integrated programme and 2 for a 2-year master's course. The start point can be overridden per programme if the college says otherwise. A drive's year-of-passing criterion then decides eligibility for that drive, and the start semester comes from the programme record, not from code.

### 7.2 Student profile

Name, enrollment number, programme, category, batch, completed semesters, cumulative CGPA, 10th and 12th percentage, active backlogs, cleared backlogs, skills, projects, certifications, resume, links, and a verified flag. Placement state is computed from offers, never typed in.

### 7.3 Season declaration

The student reads the guidelines and chooses agree or do not agree to take part in the session, as in the CPC declaration form. The choice and its time are stored. Only students who agree can apply.

### 7.4 Verification and trust

- Students enter their own data. Coordinators verify it, because many students enter it wrongly.

- Editing CGPA, marks or backlogs resets the verified flag.

- An unverified profile gets Requires Review from the engine until a coordinator verifies it.

- A snapshot of the profile is stored on each application, so later edits cannot change what the decision was based on.

- Misrepresentation is handled by the PO (disqualification or debarment) and recorded in the audit log.

- Staff can import student lists from CSV or Excel to avoid typing every row. Valid rows are imported, and invalid rows are reported with their line numbers.

## 8. Eligibility and Offer-Policy Rules Engine (primary differentiator)

### 8.1 Why it exists

The real process combines company criteria with institutional policy, and the college enforces one-student-one-offer with a dream-company exception. That gives the engine a real purpose, unlike a plain CGPA filter.

### 8.2 Two rule layers

1.  **Company rules (hard):** programme, CGPA, 10th and 12th percentage, year of passing, backlog limit. A failure here is final and nobody can override it.

2.  **Institutional policy rules (configurable):** one offer, dream exception, internship blocking, debarment. They are stored as data, so values change without redeploying.

The engine returns `Eligible`, `Not Eligible` or `Requires Review`, together with a list of reasons.

### 8.3 Offer lifecycle

`Selected → OfferLetterReceived → Accepted / Declined / CancelledByCompany`. Every offer has a type (full-time, internship or PPO) and a joining date.

### 8.4 Final rules

| Rule                         | Decision                                                                                                                                                  | Basis                          |
|------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------|
| When a student is blocked    | A student with any full-time offer that is not CancelledByCompany cannot apply to new normal drives                                                       | CPC rules 1 and 10, call       |
| Dream company                | Flag on the drive, set only by the Central Admin. Every eligible student, placed or not, may apply. No limit on dream offers by default                   | CPC rule 1, call               |
| Running applications         | Applications already in progress continue after a selection                                                                                               | Call                           |
| Several offers               | The student chooses within 3 days of the second offer. If not, the offer with the earliest joining date becomes final. A coordinator can override, logged | Call, deadline is our decision |
| Declining an offer           | The student stays placed and blocked                                                                                                                      | CPC rule 10, call              |
| Company cancels an offer     | The student is unblocked if no other offer remains. Logged                                                                                                | Our decision                   |
| Internship                   | Blocks normal full-time drives while it runs. Dream drives stay open. A PPO creates a full-time offer. Internship-only students are not counted as placed | Call, rest is our decision     |
| Withdrawal                   | Before the process starts: no penalty. After: a debarment is proposed for the next 3 drives and the PO confirms, changes or waives it with a reason. A drive counts toward the debarment when its registration closes and the student was blocked by it       | Call, CPC rule 9               |
| No-show at a round           | Flagged and a debarment is proposed in the same way. The PO decides                                                                                       | CPC rule 8, call               |
| Registration                 | Open for 2 days by default and closes automatically. Not reopened by default. If an admin enables it, only the PO can reopen, with a recorded reason      | Call, CPC rule 2               |
| Criteria after publishing    | Locked. The PO can unlock with a reason, which is logged and sent to registered students                                                                  | Call                           |
| CGPA and backlogs            | Cumulative CGPA. Active backlog limit set per drive, default 0. Cleared backlogs are stored and do not block unless the drive says so                     | CPC rule 5, call               |
| Recording offers and results | By the coordinator assigned that function, with PO override                                                                                               | Call                           |
| Company decisions            | Final. No appeal workflow                                                                                                                                 | CPC rule 7                     |

### 8.5 Evaluation order

1.  Has the student completed the semesters their programme requires (final year: duration minus 2, so 8 for the 5-year programme and 2 for a 2-year programme) and accepted the season declaration with agree?

2.  Is the student debarred for this drive?

3.  Is the profile verified? If not, the result is Requires Review.

4.  Company criteria for the student's target group: programme, CGPA, 10th and 12th percentage, year of passing, backlogs.

5.  Blocking: an offer that is not cancelled, or a running internship, blocks the student unless the drive is a dream drive.

6.  Return the result with the reasons.

<!-- -->

```
Student: CGPA 9.3 | Integrated M.Tech | 0 backlogs | already selected elsewhere
Company criteria -> PASSED
Institution policy -> one-offer restriction triggered
Drive is a CPC dream company -> exception applies
Result: ELIGIBLE (reason: dream company exception)
```

A PO can resolve Requires Review cases with a recorded reason. A failed company criterion is never overridden. An application with Requires Review is saved with a pending review and held until the PO decides.

### 8.6 Policy settings

Public placement policies of several Indian institutes differ widely. A dream company can be a label, a package threshold, a multiple of the current offer, or allowed only after a share of the batch is placed. So nothing is hard-coded, and this institution is one configuration of the same engine.

| Setting                                                            | Default                                   |
|--------------------------------------------------------------------|-------------------------------------------|
| `onePerOffer`                  | true                                      |
| `blockTrigger`                 | selection (fixed in version 1) |
| `dreamMode`                    | cpcFlag                                   |
| `maxDreamOffers`               | unlimited                                 |
| `rejectedOfferStillPlaced`     | true                                      |
| `companyCancelUnblocks`        | true                                      |
| `internshipBlocksFullTime`     | true                                      |
| `dreamAllowedDuringInternship` | true                                      |
| `offerChoiceDeadlineDays`      | 3                                         |
| `multiOfferFallback`           | earliestJoiningDate                       |
| `debarDrivesDefault`           | 3                                         |
| `autoProposeDebarment`         | true                                      |
| `registrationWindowDays`       | 2                                         |
| `criteriaLockAfterPublish`     | true                                      |
| `registrationReopen`           | never (an admin can switch it to poOnly)  |
| `maxActiveBacklogsDefault`     | 0                                         |

### 8.7 Statistics

A placed student is a distinct student with at least one full-time offer that is not cancelled, counted once even with two or three offers. Package and company figures use each student's final offer. A student who declined everything counts as placed but has no package.

### 8.8 Implementation

Write the engine as a pure function `evaluate(student, drive, target, policy) -> { status, reasons[] }` with one unit test per rule. It is easy to test and easy to explain, and it is the part examiners will probe.

## 9. Drives and Application Pipeline

### 9.1 Company and drive

A company is a record, not a user. A drive belongs to a company and a placement session, has a level (university or department), a dream flag, dates, instructions (dress code, venue) and a status: Draft, Open, Closed, InProgress, Completed. It holds a list of targets, so one drive can serve several departments and courses with different criteria.

```
Drive.targets = [
{ departmentId, programmeId, categoryId, yearOfPassing,
minCgpa, minTenth, minTwelfth, maxActiveBacklogs },
{ ...another target with its own criteria }
]
```

Example: for the same company, technical students need 7.0 CGPA and management students need 6.5. Each PO and coordinator sees only the targets and students in their own scope.

### 9.2 Registration

The system replaces the Google Form. When a drive opens, the engine builds the eligible pool with reasons and notifies those students. Registration runs for the window (default 2 days) and closes automatically. Students can see why they are or are not eligible before applying.

### 9.3 Application pipeline

Stored statuses: Applied, Shortlisted, InRound, Selected, Rejected, Withdrawn, NoShow. Eligible is computed by the rules engine and is not stored. The selection process counts as started when the drive is InProgress, which happens automatically when the first shortlist, assessment or round is recorded. Every transition is appended to a status history (status, by whom, when, note). Nothing is overwritten. The allowed transitions for applications, offers, drives, queue entries and debarments, the debarment counting rule, and the handling of Requires Review are defined in the state and sequence model.

- Company shortlists and results arrive outside the system. The assigned coordinator records them, or imports them from CSV or Excel.

- Round attendance is recorded for each stage, which feeds no-show handling.

- After a selection, an Offer record is created and the offer rules in section 8 apply.

## 10. Offline Interview Coordination

### 10.1 What it is

Digital handling of drive-day operations by the placement team. The company panel conducts interviews as usual and has no PCMS account.

```
Placement Officer -> approves the interview arrangement
Coordinators -> create panels and rooms, assign students, assign volunteers
Volunteers -> seat students in the waiting room, call the next student,
update status for their room
Company panel -> conducts the interview (external, no login)

TCS Drive
|-- Panel 1 (Room A): 101 Completed | 102 Ongoing | 103 Called to waiting room
|-- Panel 2 (Room B): 201 Completed | 202 Ongoing
`-- Panel 3 (Room C): 301 Not arrived
```

### 10.2 Scope

**Included:** interview rounds with date, time, mode and location; panels and rooms; student assignment; queue; status flow Not arrived, Called to waiting room, Ongoing, Completed, plus Absent; real-time propagation to authorized users; link to the application pipeline; history and audit.

**Excluded:** panel or company login, interviewer-controlled queues, automatic decisions about who goes where, and PCMS conducting interviews.

### 10.3 Real-time design

- Socket.io rooms per drive and per panel.

- The socket handshake verifies the JWT. A client joins a room only if its role and assignment allow it.

- MongoDB is the single source of truth. An action goes through the REST API, is validated and saved, an audit entry is written, and then the server emits the update. Clients never change shared state over the socket.

- If the socket drops, the screen refetches, so the feature degrades gracefully.

- A student sees only their own status and queue position. Coordinators and POs see the panel board for their scope.

**Honest framing:** the existing process works. PCMS connects it to the rest of the lifecycle, makes status visible to everyone who needs it immediately, and keeps a complete record.

## 11. Notifications and Audit

- **Triggers:** new eligible drive, registration about to close, application received, shortlist, interview scheduled, own queue status, result, offer-choice deadline near, fallback applied, debarment set, coordinator assignment, criteria unlocked.

- **Channels:** in-app first, then email through Nodemailer. Drives are shared on WhatsApp today, so each drive page has a Copy WhatsApp message button. Staff can keep forwarding while the record stays in PCMS.

- **Audit log:** who, what, when, which drive and student, old and new value. It covers rule and policy changes, eligibility reviews, application, offer and interview status changes, offer choices and fallbacks, debarments and waivers, registration reopenings, criteria unlocks, company cancellations, coordinator assignments and moderation.

## 12. Supporting Modules

### 12.1 Resume parsing and job match (P2)

Extract text from a PDF resume (`pdf-parse`), detect skills with a bounded keyword and synonym dictionary, let the student confirm or edit, then compare with a drive's required skills to show matched and missing skills. It is a preparation aid and never affects eligibility. Heavy NLP or an LLM is out of scope.

### 12.2 Interview experience archive (P2)

Students submit company, role, batch year, rounds, topics and tips. A placement-side user moderates (approve, reject, anonymize). Students see only approved entries, anonymized by default. An experience is one student's account, not an official result, and it is never turned into analytics about why companies reject.

### 12.3 Training and preparation sessions (P2, lightweight)

Authorized staff create sessions (title, date, venue or link, capacity), students register, staff mark attendance, and POs see summaries. No LMS features.

## 13. Analytics and Dashboards

All views are limited to the viewer's authority.

- Department, batch, company and drive-wise statistics.

- Application funnel: eligible, applied, shortlisted, interviewed, selected.

- Placement percentage (placed students out of students who agreed to take part), and package figures from final offers.

- Drive progress and coordinator workload for POs.

- A basic PO and coordinator dashboard is part of P0. Charts and year-wise comparison are P1.

- No rejection-reason analytics, because there is no reliable official feedback.

## 14. System Architecture

```
+---------------------------- React (Vite) -----------------------------+
| Student | Central Admin | Dept PO | Coordinator/Volunteer | Analytics |
+---------------------------- REST + Socket.io ------------------------+
|
+------------------------ Node.js + Express ---------------------------+
| Auth + RBAC + assignment scope | Org structure | Drives | Rules engine |
| Applications + Offers | Interviews + queue | Notifications | Audit |
| Resume/Match | Experiences | Training | Analytics |
+-------------------------------- Mongoose ----------------------------+
|
+------------------------------- MongoDB -----------------------------+

Company -> Drive (central or department) -> targets and criteria
-> eligibility engine -> eligible pool notified -> students register
-> shortlist recorded -> interview rounds -> panels and queue (real time)
-> result -> offer and offer rules -> placement state
-> notifications + analytics + audit
```

**Request path:** JWT, then role check, then assignment-scope check (is this person assigned to this drive and function?), then controller, then audit write.

## 15. Data Model

The number of collections follows the relationships, not the number of modules.

| Collection                        | Key fields and relations                                                                                                                                                                                                           |
|-----------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| User                              | name, email, passwordHash, role (admin, po, coordinator, volunteer, student, training), departmentId, categoryId, active                                                                                                           |
| Department, Programme, Category   | name, parent links, active (editable records). Programme also stores durationSemesters and placementStartsAfterSemester (default: durationSemesters minus 2, so 8 for the 5-year programme and 2 for a 2-year programme)           |
| Session                           | name, eligibleBatches, dates, guidelinesVersion                                                                                                                                                                                    |
| StudentProfile                    | userId, enrollmentNo, programmeId, categoryId, batch, completedSemesters, cgpa, tenthPercent, twelfthPercent, activeBacklogs, clearedBacklogs, skills, projects, resume, verified, verifiedBy, declaration {sessionId, choice, at} |
| Company                           | name, details, contacts                                                                                                                                                                                                            |
| Drive                             | companyId, sessionId, level, isDream, status, dates, instructions, registrationWindow, targets[], criteriaLocked                                                                                                                 |
| PolicyRule                        | key, value, scope, active                                                                                                                                                                                                          |
| Application                       | studentId, driveId, targetIndex, status, statusHistory[], eligibilityResult {status, reasons[]}, profileSnapshot, review {status, decidedBy, reason}, rounds[] {name, result, attendance}                                    |
| Offer                             | studentId, driveId, type, status, joiningDate, choiceDeadline, isFinal, recordedBy, history[]                                                                                                                                                    |
| Debarment                         | studentId, reason, drivesRemaining, status (proposed, confirmed, waived, expired), decidedBy                                                                                                                                       |
| CoordinatorAssignment             | userId, driveId, functions[], scope, assignedBy, active                                                                                                                                                                          |
| InterviewRound, Panel, QueueEntry | round (driveId, name, mode, dateTime, location), panel (roundId, name, room, volunteerIds), entry (studentId, panelId, status, position, updatedBy)                                                                                |
| Notification                      | userId, type, message, read, createdAt                                                                                                                                                                                             |
| InterviewExperience               | authorId, company, role, year, rounds, topics, tips, moderationStatus, anonymous                                                                                                                                                   |
| TrainingSession                   | title, schedule, venue, capacity, attendees[], createdBy                                                                                                                                                                         |
| AuditLog                          | actorId, action, entityType, entityId, driveId, before, after, reason, at                                                                                                                                                          |

All `studentId` fields hold the student's user id, and in routes such as `/api/students/:userId` the id is the user id.

## 16. API Outline

| Group                           | Main endpoints                                                                                     |
|---------------------------------|----------------------------------------------------------------------------------------------------|
| Auth                            | login, me, register (student), password reset                                                      |
| Organization                    | CRUD for departments, programmes, categories, sessions                                             |
| Users                           | create coordinators and volunteers, assignments                                                    |
| Students                        | profile, verify, declaration, CSV import                                                           |
| Companies and drives            | CRUD, targets, publish, reopen registration, unlock criteria, eligibility preview, apply, withdraw |
| Applications                    | status updates, round results, CSV shortlist import                                                |
| Offers                          | record, list a student's offers, status changes (decline, cancel), choose, override, resolve fallback                                                  |
| Debarments                      | propose, confirm, waive                                                                            |
| Interviews                      | rounds, panels, queue entries, status updates                                                      |
| Notifications, audit, analytics | list, read, filtered queries                                                                       |
| Support                         | resume parse and match, experiences, training                                                      |

Socket events: `queue:updated`, `panel:updated`, `notification:new`.

## 17. Technology Stack

| Layer      | Technology                                                                     | Purpose                                    |
|------------|--------------------------------------------------------------------------------|--------------------------------------------|
| Frontend   | React with Vite, Tailwind CSS, a component library                             | Role-specific dashboards and forms         |
| Backend    | Node.js and Express                                                            | REST APIs, rules engine, workflow services |
| Database   | MongoDB with Mongoose                                                          | All collections above                      |
| Auth       | JWT and bcrypt                                                                 | Login, role and scope middleware           |
| Validation | Zod or Joi                                                                     | Input validation on every route            |
| Real-time  | Socket.io                                                                      | Queue and live notifications               |
| Email      | Nodemailer                                                                     | Drive, deadline, result alerts             |
| Charts     | Recharts                                                                       | Analytics                                  |
| Resume     | pdf-parse and a keyword dictionary                                             | Skill extraction                           |
| Testing    | Jest and Supertest, Postman                                                    | Engine unit tests, RBAC and API checks     |
| Deployment | MongoDB Atlas, a Node host for API and Socket.io, a static host for the client | Online demo, with a local demo as backup   |

## 18. Build Plan, Testing and Deployment

### 18.1 Twelve-day schedule

| Days         | Goal            | Result at the end                                                                                                    |
|--------------|-----------------|----------------------------------------------------------------------------------------------------------------------|
| 1-2          | Foundation           | All models, login, role and scope middleware, audit helper, seed data, skeleton deployment |
| 3-5          | Core flow            | Profiles, drives with targets, rules engine with tests, applications, in-app notifications, basic dashboards |
| 6-7          | Offers and drive day | Results, offers and debarment (Day 6), coordinator assignment, panels and queue over REST (Day 7) |
| 8            | Real-time and deploy | Socket.io real-time queue, live student status, full deployment |
| 9            | Insight              | Analytics charts, email notifications, audit viewer |
| 10           | Support modules      | Resume and job match, experiences, training, as thin slices |
| 11-12        | Finish               | Integration and security checks, bug fixing, report, README, demo script |
| Spare 2 days | Buffer               | Only for delays. No new features |

**Daily rules:** finish one feature fully (API, screen, test) before the next. Commit to GitHub every day. Review everything the coding assistant writes for rules, permissions and scope, because those are the parts examiners will probe. If behind by day 7, cut Training first, then Resume and job match.

### 18.2 Seed data for the demo

One admin, a technical PO and a management PO, three coordinators, two volunteers, about 30 students across two programmes, five companies, and drives of three kinds: a normal drive, a dream drive and a cross-category drive.

### 18.3 Scenarios the demo and tests must cover

1.  A selected student is blocked from a normal drive but can apply to a dream drive.

2.  An application already in progress continues after a selection.

3.  With two offers and no choice by the deadline, the earliest joining date wins.

4.  A student who declines an offer stays placed and blocked.

5.  A company cancelling an offer unblocks the student.

6.  Withdrawing mid-process proposes a debarment that the PO confirms.

7.  An unverified profile returns Requires Review.

8.  Registration closes automatically at the deadline.

9.  A coordinator is denied access outside their assignment.

10. One cross-category drive shows different criteria for technical and management students.

11. A queue status change reaches an authorized second screen in real time.

## 19. Scope, Limitations, Risks and Decisions

### 19.1 Limitations

- Companies stay external, so staff record shortlists and results. CSV import reduces the typing.

- Interview panels are not system users.

- Resume and job match results never affect eligibility.

- Resume skill extraction is keyword-based, so it can miss skills that are not in the dictionary.

- No rejection reasons are inferred.

- Policy is configurable. People keep the decisions that should not be automated.

### 19.2 Risks

- **Evidence base:** the rules come from the university's written CPC guidelines and one coordinator. Every rule is a setting for this reason.

- **Real-time queue:** the existing sheet-based process works. Its value is instant shared status and one record, not fixing a broken process.

- **Novelty:** typical student-built placement portals offer role-based login and basic eligibility filters. Our contribution is scope-aware access, the configurable policy engine, dynamic coordinator assignment and the audit trail.

- **Scope:** 13 modules in 12 days is tight. The P0 to P2 order protects the core.

### 19.3 Decisions on previously open points

| Open point                             | Final decision                                                                                                                                                                                                                      | Basis                          |
|----------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------|
| When is a student blocked              | At selection                                                                                                                                                                                                                        | CPC rules 1 and 10, call       |
| Several offers                         | Choose within 3 days, else earliest joining date                                                                                                                                                                                    | Call, deadline is our decision |
| Company cancels an offer               | Student is unblocked                                                                                                                                                                                                                | Our decision                   |
| Internship                             | Blocks normal drives, dream drives stay open, PPO becomes a full-time offer                                                                                                                                                         | Call, rest is our decision     |
| Limit on dream offers                  | None by default, available as a setting                                                                                                                                                                                             | CPC rule 1, other institutes   |
| Debarment length                       | 3 drives by default, PO can change or waive                                                                                                                                                                                         | Call                           |
| Debarment trigger                      | System proposes, the PO confirms                                                                                                                                                                                                    | Call, our decision             |
| Backlogs                               | Per-drive active limit, default 0. Cleared ones are stored                                                                                                                                                                          | CPC rule 5                     |
| When placement opens for a programme   | Placement opens for final-year students, after duration minus 2 semesters (8 for the 5-year programme, 2 for a 2-year one), stored per programme. The session's batches and the drive's year of passing then decide who is eligible | CPC rule 4, our decision       |
| Mass recruiters and special categories | Not modelled. A future setting                                                                                                                                                                                                      | Not in the policy              |
| Who records offers and results         | The assigned coordinator, PO override                                                                                                                                                                                               | Call                           |
| Volunteer limits                       | Assigned tasks only, no rules, offers, results, debarments or reopening                                                                                                                                                             | Call, limits are our decision  |
| Panels and company login               | None                                                                                                                                                                                                                                | Call                           |
| Real-time queue                        | Kept, with a REST fallback                                                                                                                                                                                                          | Our decision                   |
| Criteria after publishing              | Locked, PO unlock with reason                                                                                                                                                                                                       | Call                           |
| Shortlist entry                        | By staff, with CSV import                                                                                                                                                                                                           | Our decision                   |
| Misrepresentation                      | Handled manually by the PO and logged                                                                                                                                                                                               | CPC rule 15                    |

### 19.4 Still to confirm with the coordinator (does not block building)

The offer-choice deadline in days, the exact debarment length, and whether company-cancelled offers and dream drives during an internship behave as assumed. Each is a setting, so a different answer changes a value, not the code.

## 20. Likely Viva Questions

| Question                                            | Short answer                                                                                                                                                 |
|-----------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Why not just use Google Forms and Sheets?           | They cannot enforce one-offer and dream rules, scope access by role, keep status history, or connect registration, interviews and offers in one record       |
| What is new here?                                   | Scope-aware roles with dynamic coordinator assignment, a configurable policy engine that explains its results, and an audit trail across the whole lifecycle |
| How does it fit other colleges?                     | Policy values, departments, programmes and categories are data, so another institution changes settings, not code                                            |
| Why do coordinators run the queue, not the company? | That is how the process works, and it avoids forcing companies onto the system                                                                               |
| How is access restricted?                           | Role permissions are checked together with the person's assignment to a drive, function and student group                                                    |
| What if a company changes its criteria?             | Criteria are locked after publishing. Changes need the PO, a reason and a notice to registered students                                                      |
| Why Socket.io?                                      | For instant shared queue status. The database stays the source of truth and the screen falls back to refetching                                              |
| What are the limits?                                | Staff enter company outcomes, panels are external, and data quality depends on verification                                                                  |

## 21. Conclusion

PCMS models the multi-level structure the institution actually uses: central routing, department POs per course category, and individually accountable coordinators and volunteers whose duties are assigned per drive. Its strongest technical contribution is the policy-aware Eligibility and Offer-Policy Rules Engine, built from the university's own CPC guidelines and a real coordinator's process. Offline interview coordination with real-time status ties drive-day work to the same record without forcing companies to use the system. Preparation, training and analytics complete it as one coherent product.
