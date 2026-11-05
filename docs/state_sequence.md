# State and Sequence Modelling (Step 10)

**Project:** PCMS
**Based on:** `srs.md`, `use_cases.md`, `dfd.md`, `architecture.md` and the final synopsis.

Part A defines every status and the changes allowed between statuses. Part B shows the order of calls for the hardest flows. Part C turns both into test cases. Diagrams are Mermaid, so paste each block into mermaid.live to preview it.

Every allowed transition below also writes an audit entry and, where stated, appends to the status history. Notifications are sent after the change is saved.

---

## Part A: State Models

### A.1 Application

The engine computes who is **Eligible**. An application record is created only when the student applies, so the stored statuses start at **Applied**. (This clarifies APP-3 in the SRS, which now says the same.)

"Process started" means the drive is **InProgress**. A drive becomes InProgress automatically when the first shortlist, assessment or round is recorded.

```mermaid
stateDiagram-v2
  [*] --> Applied : student applies (eligible)
  Applied --> Shortlisted : shortlist recorded
  Applied --> Rejected : result recorded, not shortlisted
  Applied --> Withdrawn : student withdraws
  Applied --> NoShow : absent at first stage
  Shortlisted --> InRound : first round begins
  Shortlisted --> Selected : selected directly (no interview rounds)
  Shortlisted --> Rejected : result recorded
  Shortlisted --> Withdrawn : student withdraws
  Shortlisted --> NoShow : absent
  InRound --> Selected : final result recorded
  InRound --> Rejected : result recorded
  InRound --> Withdrawn : student withdraws
  InRound --> NoShow : absent at a round
  Selected --> [*]
  Rejected --> [*]
  Withdrawn --> [*]
  NoShow --> [*]
```

| From | To | Who | Guard | Side effects |
| --- | --- | --- | --- | --- |
| (none) | Applied | Student | Drive Open, inside the window, engine says Eligible (or Requires Review, see A.1.1), declaration accepted | Snapshot stored, history entry |
| Applied | Shortlisted | Coordinator or PO (assigned) | Drive Closed or InProgress | History entry. If the drive is Closed, it becomes InProgress |
| Applied, Shortlisted, InRound | Rejected | Coordinator or PO (assigned) | None | History entry |
| Shortlisted | InRound | Coordinator or PO (assigned) | Drive InProgress | History entry |
| Shortlisted, InRound | Selected | Coordinator or PO (assigned) | Drive InProgress | Offer record created with status Selected, student becomes blocked for normal drives |
| Applied, Shortlisted, InRound | Withdrawn | Student (own application) | None | If the drive is InProgress, a debarment is proposed |
| Applied, Shortlisted, InRound | NoShow | Coordinator or Volunteer (assigned) | Attendance recorded as absent | A debarment is proposed |
| Selected, Rejected, Withdrawn, NoShow | (any) | Nobody | Terminal | Rejected with 409 |

#### A.1.1 Requires Review

If the engine returns Requires Review (for example an unverified profile), the application is saved with a **review** field set to Pending and is held. A PO resolves it with a reason. Approving lets it continue as Applied. Rejecting sets the review to Rejected and the application to Rejected. Company criteria failures never reach this path, because they are Not Eligible.

### A.2 Offer

```mermaid
stateDiagram-v2
  [*] --> Selected : student selected
  Selected --> OfferLetterReceived : letter recorded
  Selected --> Declined : declined or not chosen
  Selected --> CancelledByCompany : company cancels
  OfferLetterReceived --> Accepted : student accepts
  OfferLetterReceived --> Declined : declined or not chosen
  OfferLetterReceived --> CancelledByCompany : company cancels
  Accepted --> Declined : declined or not chosen
  Accepted --> CancelledByCompany : company cancels
  Declined --> [*]
  CancelledByCompany --> [*]
```

An offer also carries a **joining date**, a type (full-time, internship or PPO), and an **isFinal** flag. Choosing among several offers sets isFinal on the chosen one. It does not change the lifecycle status except that unchosen offers become Declined.

| From | To | Who | Guard | Side effects |
| --- | --- | --- | --- | --- |
| (none) | Selected | System, on application Selected | Not already an offer for this drive | Student blocked for normal drives. If two or more active offers exist, the choice deadline starts and is stored on the active offers (`choiceDeadline`) |
| Selected | OfferLetterReceived | Coordinator or PO | Joining date entered | Notification |
| OfferLetterReceived | Accepted | Student, or Coordinator on their behalf | None | Statistics use this as the final offer if chosen |
| Selected, OfferLetterReceived, Accepted | Declined | Student choice (not chosen), Coordinator recording a decline, or the fallback | Reason recorded | **Student stays placed and blocked** (CPC rule 10) |
| Selected, OfferLetterReceived, Accepted | CancelledByCompany | Coordinator or PO | Reason recorded | If no other offer remains that is not cancelled, the student is unblocked |
| Declined, CancelledByCompany | (any) | Nobody | Terminal | Rejected with 409 |

**Blocking rule from the offer states:** a student is blocked from normal drives while **any** full-time offer is not CancelledByCompany. An internship offer blocks while it is running. Dream drives are always open.

### A.3 Drive

```mermaid
stateDiagram-v2
  [*] --> Draft : created
  Draft --> Open : publish
  Open --> Closed : deadline passes or PO closes
  Closed --> Open : reopen (only if enabled)
  Closed --> InProgress : first shortlist, assessment or round recorded (automatic)
  InProgress --> Completed : PO completes
  Completed --> [*]
```

| From | To | Who | Guard | Side effects |
| --- | --- | --- | --- | --- |
| Draft | Open | Admin (university drives), PO (department drives) | At least one target, valid dates | Criteria locked, eligible pool computed, notifications sent |
| Open | Closed | System at the deadline, or PO | None | Applications stop. Lazy check applies the same rule |
| Closed | Open | PO | Setting `registrationReopen` is enabled, reason recorded | Registered students notified |
| Closed | InProgress | System | The first shortlist, assessment or round is recorded | "Process started" begins |
| InProgress | Completed | PO | None | Drive appears in final statistics |
| Draft | Closed or later | Nobody | Rejected with 409 | |

**Criteria lock** is a flag, not a state. It is set on publishing and can be lifted by the PO with a reason (audited, registered students notified).

### A.4 Queue Entry

```mermaid
stateDiagram-v2
  state "Not arrived" as NotArrived
  state "Called to waiting room" as Called
  [*] --> NotArrived : student assigned to panel
  NotArrived --> Called : volunteer calls student
  NotArrived --> Absent : marked absent
  Called --> Ongoing : interview starts
  Called --> Absent : did not come
  Ongoing --> Completed : interview ends
  Absent --> Called : arrives late and is called
  Completed --> [*]
```

| From | To | Who | Guard | Side effects |
| --- | --- | --- | --- | --- |
| (none) | Not arrived | Coordinator | Student shortlisted for the round | Entry created |
| Not arrived | Called to waiting room | Volunteer (own panel) or Coordinator | Assigned to the panel | Real-time update, student notified |
| Not arrived, Called | Absent | Volunteer or Coordinator | Assigned | Attendance recorded, no-show flow starts if it was the last chance |
| Called | Ongoing | Volunteer or Coordinator | Assigned | Real-time update |
| Ongoing | Completed | Volunteer or Coordinator | Assigned | Round attendance recorded as present |
| Absent | Called to waiting room | Volunteer or Coordinator | Assigned | Real-time update |
| Completed | (any) | Nobody | Terminal | Rejected with 409 |

Each change is saved with a filter on the **current status**, so a stale update fails with 409 and the screen refetches. Nobody may change the status of their own record.

### A.5 Debarment

```mermaid
stateDiagram-v2
  [*] --> Proposed : system proposes
  Proposed --> Confirmed : PO confirms or changes length
  Proposed --> Waived : PO waives
  Confirmed --> Waived : PO waives later
  Confirmed --> Expired : drives used up
  Waived --> [*]
  Expired --> [*]
```

| From | To | Who | Guard | Side effects |
| --- | --- | --- | --- | --- |
| (none) | Proposed | System | Withdrawal after the process started, or a no-show | PO notified |
| Proposed | Confirmed | PO | Reason recorded, drives count set (default 3) | Student notified, engine blocks matching drives |
| Proposed, Confirmed | Waived | PO | Reason recorded | Student notified |
| Confirmed | Expired | System | Remaining drives reach 0 | Student can apply again |

**Counting rule (our decision):** a drive counts as used when its registration closes and the student was blocked from it by this debarment.

### A.6 Profile Verification and Declaration

```mermaid
stateDiagram-v2
  [*] --> Unverified : profile created
  Unverified --> Verified : coordinator or PO verifies
  Verified --> Unverified : CGPA, marks or backlogs edited
```

| Declaration state | Meaning | Who changes it |
| --- | --- | --- |
| Not declared | Student has not chosen. Cannot apply | Student |
| Agree | Can apply to drives | Student |
| Do not agree | Cannot apply | Student |

---

## Allowed-Transition Maps (for the code)

Use these as the single source of truth in the services. Anything not listed is rejected with 409.

```js
const APPLICATION_TRANSITIONS = {
  Applied: ['Shortlisted', 'Rejected', 'Withdrawn', 'NoShow'],
  Shortlisted: ['InRound', 'Selected', 'Rejected', 'Withdrawn', 'NoShow'],
  InRound: ['Selected', 'Rejected', 'Withdrawn', 'NoShow'],
  Selected: [], Rejected: [], Withdrawn: [], NoShow: [],
};

const OFFER_TRANSITIONS = {
  Selected: ['OfferLetterReceived', 'Declined', 'CancelledByCompany'],
  OfferLetterReceived: ['Accepted', 'Declined', 'CancelledByCompany'],
  Accepted: ['Declined', 'CancelledByCompany'],
  Declined: [], CancelledByCompany: [],
};

const DRIVE_TRANSITIONS = {
  Draft: ['Open'],
  Open: ['Closed'],
  Closed: ['InProgress', 'Open'], // Open only if registrationReopen is enabled
  InProgress: ['Completed'],
  Completed: [],
};

const QUEUE_TRANSITIONS = {
  NotArrived: ['CalledToWaitingRoom', 'Absent'],
  CalledToWaitingRoom: ['Ongoing', 'Absent'],
  Ongoing: ['Completed'],
  Absent: ['CalledToWaitingRoom'],
  Completed: [],
};

const DEBARMENT_TRANSITIONS = {
  Proposed: ['Confirmed', 'Waived'],
  Confirmed: ['Expired', 'Waived'],
  Waived: [], Expired: [],
};
```

---

## Part B: Sequence Diagrams

### B.1 Apply to a drive

```mermaid
sequenceDiagram
  autonumber
  actor S as Student
  participant API as API (middleware)
  participant AS as ApplicationService
  participant EN as Rules engine
  participant DB as MongoDB
  participant AU as Audit
  participant NO as Notifications

  S->>API: POST apply (token, drive, target)
  API->>API: authenticate, role Student, validate input
  API->>AS: apply(student, drive, target)
  AS->>DB: load drive
  AS->>AS: lazy deadline check
  alt registration closed
    AS-->>S: 409 registration closed
  else open
    AS->>DB: load profile, offers, debarments
    AS->>EN: evaluate(student, drive, target, policy)
    EN-->>AS: status and reasons
    alt Not Eligible
      AS-->>S: 403 with reasons
    else Eligible or Requires Review
      AS->>DB: insert application with snapshot and first history entry
      Note over AS,DB: unique index stops a duplicate application
      AS->>AU: write audit entry
      AS->>NO: notify student and assigned coordinators
      opt Requires Review
        AS->>NO: notify PO that a review is pending
      end
      AS-->>S: 201 application
    end
  end
```

### B.2 Several offers: choice, fallback and override

```mermaid
sequenceDiagram
  autonumber
  actor C as Coordinator
  actor ST as Student
  participant API as API
  participant OS as OfferService
  participant DB as MongoDB
  participant SC as Scheduler or lazy check
  participant AU as Audit
  participant NO as Notifications

  C->>API: POST offer (second offer)
  API->>OS: recordOffer
  OS->>DB: insert offer
  OS->>DB: count offers not cancelled
  OS->>DB: set choiceDeadline on the active offers (now + 3 days)
  OS->>AU: write audit entry
  OS->>NO: notify student of choice and deadline

  alt student chooses in time
    ST->>API: POST choose offer
    API->>OS: choose(offerId)
    OS->>DB: atomic update: chosen isFinal, others Declined
    OS->>AU: write audit entry
    OS->>NO: confirm to student
  else deadline passes
    SC->>OS: resolveExpired (job or any read or write)
    OS->>DB: pick earliest joining date as final, others Declined
    OS->>AU: write audit entry (automatic fallback)
    OS->>NO: notify student
    opt coordinator overrides
      C->>API: POST override (offerId, reason)
      API->>OS: override
      OS->>DB: change final offer
      OS->>AU: write audit entry with reason
    end
  end
```

### B.3 Queue status update with real-time broadcast

```mermaid
sequenceDiagram
  autonumber
  actor V as Volunteer
  participant API as API (middleware)
  participant IS as InterviewService
  participant DB as MongoDB
  participant AU as Audit
  participant IO as Socket.io server
  participant CS as Coordinator screens
  participant SS as Student screen

  V->>API: PATCH queue entry (new status, token)
  API->>API: authenticate, role, assignment to this panel, validate
  alt not assigned
    API-->>V: 403
  else assigned
    API->>IS: updateStatus(entry, newStatus)
    IS->>IS: check transition is allowed
    IS->>DB: findOneAndUpdate with current status in the filter
    alt no match (someone changed it first)
      IS-->>V: 409 conflict, screen refetches
    else updated
      IS->>AU: write audit entry
      IS-->>V: 200 updated entry
      IS->>IO: emit queue:updated
      IO-->>CS: update to panel and drive rooms
      IO-->>SS: update to the student's own room
    end
  end
```

### B.4 Withdrawal after the process starts, and the debarment decision

```mermaid
sequenceDiagram
  autonumber
  actor ST as Student
  actor PO as Placement Officer
  participant API as API
  participant AS as ApplicationService
  participant DS as DebarmentService
  participant DB as MongoDB
  participant AU as Audit
  participant NO as Notifications

  ST->>API: POST withdraw (application)
  API->>AS: withdraw(application)
  AS->>DB: load application and drive
  alt drive is InProgress
    AS->>DB: status Withdrawn, history entry
    AS->>DS: proposeDebarment(student, reason withdrawal)
    DS->>DB: insert debarment as Proposed
    DS->>NO: notify PO
  else process not started
    AS->>DB: status Withdrawn, history entry, no penalty
  end
  AS->>AU: write audit entry
  AS-->>ST: 200 withdrawn

  PO->>API: POST decision (confirm with N drives, or waive, with reason)
  API->>DS: decide(debarment, decision, reason)
  DS->>DB: Confirmed with drivesRemaining, or Waived
  DS->>AU: write audit entry with reason
  DS->>NO: notify student
```

### B.5 Lazy deadline check when the scheduled job was missed

```mermaid
sequenceDiagram
  autonumber
  actor ST as Student
  participant API as API
  participant DR as DriveService
  participant DB as MongoDB
  participant AU as Audit

  Note over API: Host was asleep, so the scheduled job did not run
  ST->>API: GET drive
  API->>DR: getDrive(id)
  DR->>DB: load drive (status Open, deadline in the past)
  DR->>DR: compare deadline with current UTC time
  DR->>DB: update status to Closed (filter: status is still Open)
  DR->>AU: write audit entry (automatic close)
  DR-->>ST: drive shown as Closed, apply disabled
```

---

## Part C: Test Cases Derived from the Models

| ID | Test | Expected |
| --- | --- | --- |
| T-A1 | Move an application along each allowed transition in the map | 200, history entry and audit entry written |
| T-A2 | Try each transition that is not in the map (for example Rejected to Selected) | 409 |
| T-A3 | Student tries to set Shortlisted or Selected | 403 |
| T-A4 | Student withdraws before the drive is InProgress | Withdrawn, no debarment |
| T-A5 | Student withdraws when the drive is InProgress | Withdrawn and a Proposed debarment |
| T-A6 | Coordinator marks a student absent at a round | NoShow and a Proposed debarment |
| T-A7 | Apply with Requires Review | Application saved with a pending review, PO notified |
| T-O1 | Selection creates an offer and blocks the student from a normal drive | Normal drive returns Not Eligible with reason, dream drive stays Eligible |
| T-O2 | Decline an offer | Student stays blocked |
| T-O3 | Company cancels the only offer | Student unblocked |
| T-O4 | Company cancels one of two offers | Student stays blocked |
| T-O5 | Two offers, student chooses before the deadline | Chosen is final, other Declined |
| T-O6 | Two offers, deadline passes, scheduled job did not run | Earliest joining date becomes final on the next read |
| T-O7 | Coordinator override after the fallback | Final offer changes, reason in audit |
| T-O8 | Try Accepted from Selected (skipping the letter) | 409 |
| T-D1 | Publish a drive with no targets | 400 |
| T-D2 | Deadline passes, no job, student opens the drive | Drive Closed, apply rejected |
| T-D3 | Closed to Open with reopening disabled | 409 |
| T-D4 | Closed to Open with reopening enabled, by PO, with reason | 200, students notified |
| T-D5 | Edit criteria after publishing | 409 until the PO unlocks with a reason |
| T-D6 | Record the first shortlist on a Closed drive | Drive becomes InProgress |
| T-Q1 | Volunteer updates a student in their own panel | 200 and a real-time event reaches a second client |
| T-Q2 | Volunteer updates a student in another panel | 403 |
| T-Q3 | Two updates at the same moment on one entry | One 200, one 409 |
| T-Q4 | Try Completed to Ongoing | 409 |
| T-Q5 | Volunteer changes the status of their own record | 403 |
| T-B1 | PO confirms, changes and waives a debarment | Correct state, audit entry with reason |
| T-B2 | Confirmed debarment blocks a drive | Not Eligible with reason |
| T-B3 | Debarment drive count reaches 0 | Expired, student can apply |
| T-P1 | Edit CGPA on a verified profile | Verified resets to Unverified |

---

## Done-When Check

- Every status has a diagram and a transition table: yes (A.1 to A.6).
- Every transition is allowed or rejected by a rule that can be tested: yes (maps and Part C).
- The three hard flows have sequence diagrams: apply (B.1), offers (B.2), queue (B.3), plus withdrawal (B.4) and the lazy check (B.5).

### Decisions made in this step

These are my choices where the earlier documents were silent. Tell me if any is wrong:
1. "Eligible" is computed and not stored. Applications start at Applied.
2. "Process started" means the drive is InProgress, and a drive becomes InProgress automatically when the first shortlist, assessment or round is recorded.
3. A Shortlisted student can be Selected directly when there are no interview rounds.
4. Requires Review saves the application with a pending review that the PO resolves.
5. Accepted can only follow OfferLetterReceived.
6. A debarment drive is counted when registration closes and the student was blocked by it.
7. Absent students can be called again if they arrive late.
