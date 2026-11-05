# Use-Case Model (Step 7)

**Project:** PCMS
**Based on:** `srs.md` (functional requirements) and the final synopsis.

How to read this file: section 1 lists the actors, section 2 is the full use-case catalogue, section 3 gives the main use cases in detail, section 4 holds the diagrams (Mermaid, so they render on GitHub, in VS Code with a Mermaid extension, and at mermaid.live), and section 5 checks that every requirement is covered.

---

## 1. Actors

| Actor | Type | Description |
| --- | --- | --- |
| Central Admin (CPC) | Primary | Routes university drives, designates dream companies, sets university policy |
| Placement Officer (PO) | Primary | Manages department drives and coordinators, confirms debarments |
| Placement Coordinator | Primary | Runs drive operations on assigned drives and functions |
| Placement Volunteer | Primary | Does tasks assigned by a coordinator, mainly on drive day |
| Student | Primary | Maintains profile, applies, tracks status, chooses offers |
| Training/Knowledge staff | Primary | Manages training sessions and moderates experiences |
| System (scheduler) | Secondary | Runs automatic actions such as closing registration and proposing debarments |
| Company | External | Has no login. Sends shortlists and results outside the system |
| Email service | External | Delivers email notifications |

**Common to all logged-in actors:** UC-02 (log in and out). It is not drawn in every diagram.

---

## 2. Use-Case Catalogue

### 2.1 Authentication and roles (P0)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-01 | Register account | Student | AUTH-1, 2, 4 |
| UC-02 | Log in and out | All | AUTH-3 |
| UC-03 | Reset password | All | AUTH-11 |
| UC-04 | Manage coordinator and volunteer accounts | Admin, PO | AUTH-1, 9 |
| UC-05 | Assign duties for a drive | PO, Coordinator (for volunteers) | AUTH-9, 10 |

### 2.2 Organization and policy (P0)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-06 | Manage departments, programmes and categories | Admin, PO | ORG-1, 2, 3 |
| UC-07 | Manage placement session | Admin | ORG-4 |
| UC-08 | Manage policy settings | Admin, PO (where permitted) | ORG-5 |

### 2.3 Student profile (P0)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-09 | Maintain student profile | Student | STU-1 |
| UC-10 | Accept season declaration | Student | STU-2 |
| UC-11 | Verify student profile | Coordinator, PO | STU-3 |
| UC-12 | Import student list | Coordinator, PO | STU-4 |
| UC-13 | View own applications, offers and status | Student | STU-5, 6 |

### 2.4 Drives (P0)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-14 | Manage companies | Admin, PO | DRV-1 |
| UC-15 | Create drive with targets | Admin (university), PO (department) | DRV-2, 4, 5, 9 |
| UC-16 | Designate dream company | Admin | DRV-3 |
| UC-17 | Publish drive | Admin, PO | DRV-5, 8, 10 |
| UC-18 | Unlock criteria after publishing | PO | DRV-8 |
| UC-19 | Reopen registration (only if enabled) | PO | DRV-7 |
| UC-20 | Copy WhatsApp message for a drive | PO, Coordinator | DRV-11 |
| UC-54 | Close registration automatically | System (scheduler) | DRV-6, 12 |

### 2.5 Eligibility, applications and offers (P0)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-21 | View eligible drives and reasons | Student | ENG-11 |
| UC-22 | Apply to drive | Student | APP-1, 2 |
| UC-23 | Check eligibility | System (included in UC-22 and UC-21) | ENG-1 to 9 |
| UC-24 | Withdraw application | Student | APP-5 |
| UC-25 | Record shortlist and results | Coordinator, PO (Company provides data outside) | APP-3, 4, 6, 14 |
| UC-26 | Import shortlist from CSV or Excel | Coordinator, PO | APP-6 |
| UC-27 | Record round attendance | Coordinator, Volunteer | APP-7 |
| UC-28 | Record offer | Coordinator, PO | APP-8, 15 |
| UC-29 | Choose among offers | Student | APP-9 |
| UC-30 | Apply earliest-joining-date fallback | System, Coordinator (override) | APP-9 |
| UC-31 | Record offer decline | Coordinator, PO | APP-10 |
| UC-32 | Record company cancellation | Coordinator, PO | APP-11 |
| UC-33 | Propose debarment | System | APP-5, 7, 12 |
| UC-34 | Confirm, change or waive debarment | PO | APP-12 |
| UC-35 | Resolve Requires Review case | PO | ENG-9, APP-16 |

### 2.6 Offline interview coordination (P1)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-36 | Create interview round | Coordinator | INT-1 |
| UC-37 | Create panel and assign students | Coordinator | INT-2 |
| UC-38 | Assign volunteers to panel | Coordinator | INT-2, AUTH-9 |
| UC-39 | Update queue status | Volunteer, Coordinator | INT-3, 4, 5, 9 |
| UC-40 | View live queue board | PO, Coordinator, Volunteer | INT-5, 6, 7, 11 |
| UC-41 | View own interview status | Student | INT-8 |

### 2.7 Notifications, audit and analytics (P0 and P1)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-42 | Receive in-app notification | All | NOT-1, 2, 4 |
| UC-43 | Receive email alert | Student, staff (Email service) | NOT-3 |
| UC-44 | View audit log | Admin, PO, Coordinator (own actions) | AUD-1, 3 |
| UC-45 | View analytics dashboard | Admin, PO | ANA-1, 2, 3, 5 |
| UC-46 | View drive progress dashboard | PO, Coordinator | ANA-4 |

### 2.8 Supporting modules (P2)

| ID | Use case | Actors | Requirements |
| --- | --- | --- | --- |
| UC-47 | Upload resume and view job match | Student | RES-1 to 4 |
| UC-48 | Submit interview experience | Student | EXP-1 |
| UC-49 | Moderate experiences | PO, Training staff | EXP-2 |
| UC-50 | View approved experiences | Student | EXP-3, 4 |
| UC-51 | Manage training sessions | Training staff | TRN-1 |
| UC-52 | Register for training session | Student | TRN-2 |
| UC-53 | Mark training attendance | Training staff | TRN-2, 3 |

### 2.9 Include and extend relations

| Base use case | Relation | Related use case | Condition |
| --- | --- | --- | --- |
| UC-22 Apply to drive | include | UC-23 Check eligibility | Always |
| UC-21 View eligible drives | include | UC-23 Check eligibility | Always |
| UC-24 Withdraw application | extend | UC-33 Propose debarment | The selection process has already started |
| UC-27 Record round attendance | extend | UC-33 Propose debarment | The student is a no-show |
| UC-25 Record shortlist and results | extend | UC-26 Import from CSV | Staff choose to import |
| UC-29 Choose among offers | extend | UC-30 Fallback | The choice deadline has passed |
| UC-39 Update queue status | include | Broadcast update | Always, after the change is saved |
| UC-39 Update queue status | include | Write audit entry | Always |

Every use case that changes a status or a setting also writes an audit entry (AUD-1). This is shown once here and is not drawn on every diagram.

---

## 3. Main Use Cases in Detail

### UC-22 Apply to drive
- **Actor:** Student. **Priority:** P0.
- **Preconditions:** logged in, season declaration accepted with "agree", drive is Open and inside the registration window.
- **Main flow:** (1) The student opens the drive. (2) The system checks eligibility (UC-23) and shows the result with reasons. (3) The student confirms. (4) The system stores the application with a snapshot of the profile and the first status entry. (5) The system notifies the student and the assigned coordinators.
- **Alternate flows:** Not Eligible, so the apply button is disabled and reasons are shown. Requires Review, so the application is saved with a pending review and held for a PO decision (UC-35). Registration closed, so the system rejects the request. Duplicate application, so the system rejects it.
- **Postconditions:** application exists with status Applied, history and audit entries written.

### UC-24 Withdraw application
- **Actor:** Student.
- **Preconditions:** application exists and is not finished.
- **Main flow:** (1) The student withdraws. (2) If the process has not started, the application becomes Withdrawn with no penalty. (3) If the process has started (the drive is InProgress), the application becomes Withdrawn and the system proposes a debarment (UC-33).
- **Postconditions:** status history and audit entries written. A debarment proposal waits for the PO if the process had started.

### UC-29 Choose among offers
- **Actor:** Student. **Trigger:** the student holds two or more offers.
- **Main flow:** (1) The system starts a choice deadline (default 3 days after the second offer) and notifies the student. (2) The student chooses one offer before the deadline. (3) The chosen offer becomes final and the others are marked Declined.
- **Alternate flow:** the deadline passes with no choice. The system applies the earliest joining date (UC-30), notifies the student, and a coordinator may override with a logged reason.
- **Postconditions:** one final offer, audit entries written. The student stays placed and blocked.

### UC-39 Update queue status
- **Actors:** Volunteer (own panel), Coordinator (assigned drives).
- **Preconditions:** the user is assigned to the panel or drive, and the student is in the queue.
- **Main flow:** (1) The user selects a student and a new status (Not arrived, Called to waiting room, Ongoing, Completed or Absent). (2) The system checks the assignment and that the change is allowed from the current status. (3) The system saves the change atomically and writes an audit entry. (4) The system broadcasts the update to authorized screens.
- **Alternate flows:** not assigned, so 403. The status already changed, so the system rejects and asks the user to refresh. Real-time connection down, so other screens catch up by refetching.
- **Postconditions:** the queue board and the student's own status are current.

### UC-15 Create drive with targets
- **Actors:** Admin (university level), PO (department level).
- **Main flow:** (1) The user selects the company and level. (2) The user adds one or more targets, each with department, programme, category, year of passing and criteria (CGPA, 10th, 12th, active backlogs). (3) The user sets dates, the registration window and instructions. (4) The system saves the drive as Draft.
- **Alternate flows:** a PO cannot add targets outside their own department. Only the Admin can set the dream flag (UC-16).
- **Postconditions:** a Draft drive that can be published (UC-17), after which criteria are locked.

### UC-34 Confirm, change or waive debarment
- **Actor:** PO. **Trigger:** the system proposed a debarment (UC-33).
- **Main flow:** (1) The PO opens the proposal with the reason (withdrawal or no-show). (2) The PO confirms, changes the number of drives, or waives it, and records a reason. (3) The system saves the decision and notifies the student.
- **Postconditions:** a confirmed debarment is enforced by the engine on later drives. Audit entry written.

---

## 4. Diagrams

Actors are blue boxes. Use cases are ovals. Dotted lines show include, extend or external data.

### 4.1 Setup and administration

```mermaid
flowchart LR
  classDef actor fill:#e8f0fe,stroke:#1a73e8,color:#111
  Admin["Central Admin"]:::actor
  PO["Placement Officer"]:::actor
  Coord["Coordinator"]:::actor

  subgraph SYS["PCMS: setup and administration"]
    UC04(["UC-04 Manage coordinator and volunteer accounts"])
    UC05(["UC-05 Assign duties for a drive"])
    UC06(["UC-06 Manage departments, programmes and categories"])
    UC07(["UC-07 Manage placement session"])
    UC08(["UC-08 Manage policy settings"])
    UC14(["UC-14 Manage companies"])
  end

  Admin --> UC04
  Admin --> UC06
  Admin --> UC07
  Admin --> UC08
  Admin --> UC14
  PO --> UC04
  PO --> UC05
  PO --> UC06
  PO --> UC08
  PO --> UC14
  Coord --> UC05
```

### 4.2 Student journey

```mermaid
flowchart LR
  classDef actor fill:#e8f0fe,stroke:#1a73e8,color:#111
  Student["Student"]:::actor

  subgraph SYS["PCMS: student journey"]
    UC01(["UC-01 Register account"])
    UC09(["UC-09 Maintain student profile"])
    UC10(["UC-10 Accept season declaration"])
    UC21(["UC-21 View eligible drives and reasons"])
    UC22(["UC-22 Apply to drive"])
    UC23(["UC-23 Check eligibility"])
    UC24(["UC-24 Withdraw application"])
    UC33(["UC-33 Propose debarment"])
    UC29(["UC-29 Choose among offers"])
    UC30(["UC-30 Apply earliest-joining-date fallback"])
    UC13(["UC-13 View own applications, offers and status"])
    UC41(["UC-41 View own interview status"])
  end

  Student --> UC01
  Student --> UC09
  Student --> UC10
  Student --> UC21
  Student --> UC22
  Student --> UC24
  Student --> UC29
  Student --> UC13
  Student --> UC41
  UC21 -. "include" .-> UC23
  UC22 -. "include" .-> UC23
  UC24 -. "extend, process already started" .-> UC33
  UC29 -. "extend, deadline passed" .-> UC30
```

### 4.3 Drives, results and offers (staff side)

```mermaid
flowchart LR
  classDef actor fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111
  Admin["Central Admin"]:::actor
  PO["Placement Officer"]:::actor
  Coord["Coordinator"]:::actor
  Company["Company (external, no login)"]:::ext
  Sched["System scheduler"]:::actor

  subgraph SYS["PCMS: drives, results and offers"]
    UC11(["UC-11 Verify student profile"])
    UC12(["UC-12 Import student list"])
    UC15(["UC-15 Create drive with targets"])
    UC16(["UC-16 Designate dream company"])
    UC17(["UC-17 Publish drive"])
    UC18(["UC-18 Unlock criteria"])
    UC19(["UC-19 Reopen registration if enabled"])
    UC20(["UC-20 Copy WhatsApp message"])
    UC25(["UC-25 Record shortlist and results"])
    UC26(["UC-26 Import shortlist from CSV"])
    UC28(["UC-28 Record offer"])
    UC31(["UC-31 Record offer decline"])
    UC32(["UC-32 Record company cancellation"])
    UC33(["UC-33 Propose debarment"])
    UC34(["UC-34 Confirm, change or waive debarment"])
    UC35(["UC-35 Resolve Requires Review case"])
    UC54(["UC-54 Close registration automatically"])
  end

  Admin --> UC15
  Admin --> UC16
  Admin --> UC17
  PO --> UC15
  PO --> UC17
  PO --> UC18
  PO --> UC19
  PO --> UC20
  PO --> UC34
  PO --> UC35
  PO --> UC25
  PO --> UC28
  Coord --> UC11
  Coord --> UC12
  Coord --> UC20
  Coord --> UC25
  Coord --> UC28
  Coord --> UC31
  Coord --> UC32
  Sched --> UC54
  Sched --> UC33
  Company -. "sends shortlists and results outside the system" .-> UC25
  UC25 -. "extend" .-> UC26
```

### 4.4 Drive day

```mermaid
flowchart LR
  classDef actor fill:#e8f0fe,stroke:#1a73e8,color:#111
  Coord["Coordinator"]:::actor
  Vol["Volunteer"]:::actor
  PO["Placement Officer"]:::actor
  Student["Student"]:::actor

  subgraph SYS["PCMS: offline interview coordination"]
    UC36(["UC-36 Create interview round"])
    UC37(["UC-37 Create panel and assign students"])
    UC38(["UC-38 Assign volunteers to panel"])
    UC27(["UC-27 Record round attendance"])
    UC39(["UC-39 Update queue status"])
    UCB(["Broadcast update to authorized screens"])
    UCA(["Write audit entry"])
    UC33(["UC-33 Propose debarment"])
    UC40(["UC-40 View live queue board"])
    UC41(["UC-41 View own interview status"])
  end

  Coord --> UC36
  Coord --> UC37
  Coord --> UC38
  Coord --> UC27
  Coord --> UC39
  Coord --> UC40
  Vol --> UC27
  Vol --> UC39
  Vol --> UC40
  PO --> UC40
  Student --> UC41
  UC39 -. "include" .-> UCB
  UC39 -. "include" .-> UCA
  UC27 -. "extend, no-show" .-> UC33
```

### 4.5 Notifications, audit, analytics and preparation

```mermaid
flowchart LR
  classDef actor fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111
  Admin["Central Admin"]:::actor
  PO["Placement Officer"]:::actor
  Coord["Coordinator"]:::actor
  Student["Student"]:::actor
  Train["Training staff"]:::actor
  Mail["Email service"]:::ext

  subgraph SYS["PCMS: insight and support"]
    UC42(["UC-42 Receive in-app notification"])
    UC43(["UC-43 Receive email alert"])
    UC44(["UC-44 View audit log"])
    UC45(["UC-45 View analytics dashboard"])
    UC46(["UC-46 View drive progress dashboard"])
    UC47(["UC-47 Upload resume and view job match"])
    UC48(["UC-48 Submit interview experience"])
    UC49(["UC-49 Moderate experiences"])
    UC50(["UC-50 View approved experiences"])
    UC51(["UC-51 Manage training sessions"])
    UC52(["UC-52 Register for training session"])
    UC53(["UC-53 Mark training attendance"])
  end

  Admin --> UC44
  Admin --> UC45
  PO --> UC42
  PO --> UC44
  PO --> UC45
  PO --> UC46
  PO --> UC49
  Coord --> UC42
  Coord --> UC44
  Coord --> UC46
  Student --> UC42
  Student --> UC47
  Student --> UC48
  Student --> UC50
  Student --> UC52
  Train --> UC49
  Train --> UC51
  Train --> UC53
  UC43 -. "delivered by" .-> Mail
  Student --> UC43
```

---

## 5. Requirement Coverage Check

Done when every functional requirement is covered by a use case, or is a rule that applies to all use cases.

| Module | Requirements | Covered by |
| --- | --- | --- |
| Authentication | AUTH-1, 3, 9, 10, 11 | UC-01 to 05 |
| Authentication | AUTH-2, 4, 5, 6, 7, 8 | Rules that apply to every use case (access control and password handling) |
| Organization | ORG-1 to 5 | UC-06 to 08 |
| Student | STU-1 to 6 | UC-09 to 13 |
| Drives | DRV-1 to 12 | UC-14 to 20, UC-54 |
| Rules engine | ENG-1, 3 to 9, 11 | UC-21, 22, 23, 35 |
| Rules engine | ENG-2, 10 | Design rules for the engine (no use case) |
| Applications | APP-1 to 16 | UC-22 to 35. APP-4 (history) applies to every status change |
| Notifications | NOT-1 to 4 | UC-42, 43 |
| Audit | AUD-1, 3 | UC-44. AUD-2 (no edit or delete) is a rule on all audit data |
| Interviews | INT-1 to 11 | UC-36 to 41. INT-9 and INT-10 are design rules |
| Analytics | ANA-1 to 5 | UC-45, 46 |
| Resume | RES-1 to 4 | UC-47 |
| Experiences | EXP-1 to 4 | UC-48 to 50 |
| Training | TRN-1 to 3 | UC-51 to 53 |

Non-functional requirements (NFR-1 to 14) apply to all use cases and are checked in testing, not drawn here.
