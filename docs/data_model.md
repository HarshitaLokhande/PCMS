# Data Model (Step 11)

**Project:** PCMS
**Based on:** `synopsis.md` (section 15), `srs.md`, `state_sequence.md`, `architecture.md` and `security_and_deployment_blueprint.md`.

This is the source of truth for **field names, types, required flags, enums and indexes**. The agent must build the Mongoose schemas from this file and must not invent fields. Where this file adds a field that the synopsis table does not list, it is marked **(added)** and explained in section 4.

---

## 1. Conventions

- Every collection has `_id`, `createdAt` and `updatedAt` (Mongoose `timestamps: true`), except **AuditLog**, which has only `at`.
- References are `ObjectId` with `ref`. Names below say which collection they point to.
- **`studentId` always holds the student's user id** (a `User` `_id`), never the profile id.
- All dates are stored in UTC. Percentages are numbers from 0 to 100. CGPA is a number from 0 to 10.
- Strings are trimmed. Emails are stored in lowercase.
- Status values are written exactly as listed in section 2 (PascalCase). Allowed changes between them are in `state_sequence.md`.
- Departments, programmes and categories are records, never enums.
- Never store a placed flag or an "Eligible" status. Placement state is computed from offers.

---

## 2. Enumerations

| Name | Values |
| --- | --- |
| User.role | `admin`, `po`, `coordinator`, `volunteer`, `student`, `training` |
| Drive.level | `university`, `department` |
| Drive.status | `Draft`, `Open`, `Closed`, `InProgress`, `Completed` |
| Application.status | `Applied`, `Shortlisted`, `InRound`, `Selected`, `Rejected`, `Withdrawn`, `NoShow` |
| Application.review.status | `NotRequired` (default), `Pending`, `Approved`, `Rejected` |
| EligibilityResult.status | `Eligible`, `NotEligible`, `RequiresReview` |
| Round.result | `Pending`, `Cleared`, `Rejected` |
| Round.attendance | `NotRecorded`, `Present`, `Absent` |
| Offer.type | `fulltime`, `internship`, `ppo` |
| Offer.status | `Selected`, `OfferLetterReceived`, `Accepted`, `Declined`, `CancelledByCompany` |
| Debarment.status | `Proposed`, `Confirmed`, `Waived`, `Expired` |
| Debarment.reason | `withdrawal`, `no_show`, `misrepresentation`, `other` |
| QueueEntry.status | `NotArrived`, `CalledToWaitingRoom`, `Ongoing`, `Completed`, `Absent` |
| InterviewRound.mode | `online`, `offline`, `hybrid` |
| StudentProfile.declaration.choice | `agree`, `do_not_agree` |
| CoordinatorAssignment.functions[] | `registration_verification`, `assessment`, `interview_rooms`, `movement_attendance`, `results_status`, `company_communication` |
| InterviewExperience.moderationStatus | `Pending`, `Approved`, `Rejected` |
| Notification.type | `drive_new`, `registration_closing`, `application_received`, `shortlist`, `interview_scheduled`, `queue_status`, `result`, `offer_choice_deadline`, `offer_fallback_applied`, `debarment_set`, `assignment`, `criteria_unlocked`, `review_pending` |

The transition maps for Application, Offer, Drive, QueueEntry and Debarment are in `state_sequence.md` ("Allowed-Transition Maps") and are the only allowed changes.

---

## 3. Collections

### 3.1 User

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | yes | |
| email | String | yes | Unique, lowercase, valid format |
| passwordHash | String | yes | bcrypt hash. `select: false`. Never returned by any API |
| role | String enum | yes | See section 2. Never taken from a request body |
| departmentId | ObjectId (ref Department) | no | PO, coordinator, volunteer, student |
| categoryId | ObjectId (ref Category) | no | PO category (technical, management, and so on) |
| active | Boolean | yes | Default `true` |
| resetTokenHash | String | no | **(added)** Password reset. `select: false` |
| resetTokenExpires | Date | no | **(added)** |

### 3.2 Department, Programme, Category (editable records)

**Department**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | yes | Unique |
| active | Boolean | yes | Default `true`. Deactivate, never delete, if in use |

**Category**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | yes | Unique. For example technical, management |
| active | Boolean | yes | Default `true` |

**Programme**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | yes | Unique within a department |
| departmentId | ObjectId (ref Department) | yes | |
| categoryId | ObjectId (ref Category) | yes | |
| durationSemesters | Number | yes | For example 10 for the 5-year programme, 4 for a 2-year master's |
| placementStartsAfterSemester | Number | yes | Default on create: `durationSemesters - 2`. Can be overridden |
| active | Boolean | yes | Default `true` |

### 3.3 Session

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | yes | Unique. For example `2026-27` |
| eligibleBatches | [Number] | yes | Graduation years, for example `[2027]` |
| startDate | Date | yes | |
| endDate | Date | yes | |
| guidelinesVersion | String | no | |
| active | Boolean | yes | Default `true` |

### 3.4 StudentProfile

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| userId | ObjectId (ref User) | yes | Unique |
| enrollmentNo | String | yes | Unique |
| programmeId | ObjectId (ref Programme) | yes | |
| categoryId | ObjectId (ref Category) | yes | |
| departmentId | ObjectId (ref Department) | yes | **(added)** Copied from the programme, for scope filters |
| batch | Number | yes | Graduation year |
| completedSemesters | Number | yes | Used with `placementStartsAfterSemester` |
| cgpa | Number | yes | Cumulative, 0 to 10 |
| tenthPercent | Number | yes | 0 to 100 |
| twelfthPercent | Number | yes | 0 to 100 |
| activeBacklogs | Number | yes | Default 0 |
| clearedBacklogs | Number | yes | Default 0 |
| skills | [String] | no | Confirmed by the student |
| projects | [{ title, description, link }] | no | |
| links | [String] | no | |
| resume | { text, parsedAt } | no | **(added)** Extracted text only. The PDF file is never stored |
| verified | Boolean | yes | Default `false`. Reset to `false` when CGPA, marks or backlogs change |
| verifiedBy | ObjectId (ref User) | no | |
| verifiedAt | Date | no | **(added)** |
| declaration | { sessionId, choice, at } | no | `sessionId` refs Session. Only `agree` can apply |

### 3.5 Company

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | yes | Unique |
| details | String | no | |
| contacts | [{ name, email, phone }] | no | |

A company has no login.

### 3.6 Drive

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| companyId | ObjectId (ref Company) | yes | |
| sessionId | ObjectId (ref Session) | yes | |
| level | String enum | yes | `university` or `department` |
| ownerDepartmentId | ObjectId (ref Department) | no | **(added)** Required when `level` is `department`. Used for PO scope |
| createdBy | ObjectId (ref User) | yes | **(added)** |
| roleTitle | String | no | **(added)** Job role |
| location | String | no | **(added)** |
| packageLpa | Number | no | **(added)** For display and statistics hints |
| requiredSkills | [String] | no | **(added)** Used by the job match |
| isDream | Boolean | yes | Default `false`. Only an admin can set it |
| status | String enum | yes | Default `Draft` |
| dates | { registrationOpensAt, registrationClosesAt, driveDate } | yes | UTC. `registrationClosesAt` defaults to open time plus `registrationWindowDays` |
| instructions | { dressCode, venue, notes } | no | |
| criteriaLocked | Boolean | yes | Default `false`. Set `true` on publish |
| publishedAt | Date | no | **(added)** |
| targets | [Target] | yes | At least one to publish |

**Target** (embedded in `Drive.targets`)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| departmentId | ObjectId (ref Department) | yes | |
| programmeId | ObjectId (ref Programme) | yes | |
| categoryId | ObjectId (ref Category) | yes | |
| yearOfPassing | Number | yes | Matches the student's `batch` |
| minCgpa | Number | no | |
| minTenth | Number | no | |
| minTwelfth | Number | no | |
| maxActiveBacklogs | Number | no | Default from the `maxActiveBacklogsDefault` setting |

Applications refer to a target by its position (`targetIndex`). Targets cannot change after publishing unless the PO unlocks the criteria.

### 3.7 PolicyRule

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| key | String | yes | Unique. See section 5 |
| value | Mixed | yes | Boolean, Number, String or `null` |
| scope | String | yes | Default `global` |
| active | Boolean | yes | Default `true` |

Saving a setting must refresh the in-memory policy cache.

### 3.8 Application

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| studentId | ObjectId (ref User) | yes | |
| driveId | ObjectId (ref Drive) | yes | One application per student per drive |
| targetIndex | Number | yes | Position in `Drive.targets` |
| status | String enum | yes | Starts at `Applied` |
| statusHistory | [{ status, by, at, note }] | yes | Append only. `by` refs User |
| eligibilityResult | { status, reasons: [String] } | yes | Result at the time of applying |
| profileSnapshot | Mixed | yes | Copy of programme, batch, completedSemesters, cgpa, tenthPercent, twelfthPercent, activeBacklogs, verified at apply time. Never changed |
| review | { status, decidedBy, reason, decidedAt } | yes | Default `{ status: 'NotRequired' }` |
| rounds | [{ name, result, attendance }] | no | Defaults `Pending` and `NotRecorded` |
| appliedAt | Date | yes | **(added)** |

### 3.9 Offer

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| studentId | ObjectId (ref User) | yes | |
| driveId | ObjectId (ref Drive) | yes | |
| applicationId | ObjectId (ref Application) | yes | **(added)** |
| type | String enum | yes | `fulltime`, `internship`, `ppo` |
| status | String enum | yes | Starts at `Selected` |
| role | String | no | **(added)** |
| packageLpa | Number | no | **(added)** Used for package statistics |
| joiningDate | Date | no | Required before `OfferLetterReceived` |
| startDate, endDate | Date | no | **(added)** Internship period. Blocking applies while it runs |
| choiceDeadline | Date | no | Set on all active offers when the student has two or more |
| isFinal | Boolean | yes | Default `false` |
| recordedBy | ObjectId (ref User) | yes | |
| history | [{ status, by, at, note }] | yes | Append only |

### 3.10 Debarment

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| studentId | ObjectId (ref User) | yes | |
| driveId | ObjectId (ref Drive) | no | **(added)** The drive that caused it |
| reason | String enum | yes | See section 2 |
| status | String enum | yes | Starts at `Proposed` |
| drivesRemaining | Number | yes | Set when confirmed. Default from `debarDrivesDefault` (3) |
| countedDriveIds | [ObjectId] | no | **(added)** Drives already counted, so none is counted twice |
| proposedAt | Date | yes | **(added)** |
| decidedBy | ObjectId (ref User) | no | |
| decidedAt | Date | no | **(added)** |
| decisionReason | String | no | **(added)** Required when confirming, changing or waiving |

A drive counts toward a debarment when its registration closes and the student was blocked from it by that debarment.

### 3.11 CoordinatorAssignment

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| userId | ObjectId (ref User) | yes | A coordinator or volunteer |
| driveId | ObjectId (ref Drive) | yes | |
| functions | [String enum] | yes | See section 2 |
| scope | { departmentId, categoryId, programmeIds: [ObjectId] } | no | Which student group |
| assignedBy | ObjectId (ref User) | yes | |
| active | Boolean | yes | Default `true` |

### 3.12 InterviewRound, Panel, QueueEntry

**InterviewRound**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| driveId | ObjectId (ref Drive) | yes | |
| name | String | yes | |
| mode | String enum | yes | |
| dateTime | Date | yes | |
| location | String | no | |
| createdBy | ObjectId (ref User) | yes | |

**Panel**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| roundId | ObjectId (ref InterviewRound) | yes | |
| driveId | ObjectId (ref Drive) | yes | **(added)** Copied from the round |
| name | String | yes | |
| room | String | yes | |
| volunteerIds | [ObjectId (ref User)] | no | |
| createdBy | ObjectId (ref User) | yes | |

**QueueEntry**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| studentId | ObjectId (ref User) | yes | |
| panelId | ObjectId (ref Panel) | yes | |
| roundId | ObjectId (ref InterviewRound) | yes | **(added)** |
| driveId | ObjectId (ref Drive) | yes | **(added)** |
| status | String enum | yes | Starts at `NotArrived` |
| position | Number | yes | |
| updatedBy | ObjectId (ref User) | no | |

### 3.13 Notification

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| userId | ObjectId (ref User) | yes | |
| type | String enum | yes | See section 2 |
| message | String | yes | |
| data | Mixed | no | **(added)** For example `{ driveId, applicationId }` |
| read | Boolean | yes | Default `false` |

### 3.14 InterviewExperience

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| authorId | ObjectId (ref User) | yes | |
| company | String | yes | |
| role | String | yes | |
| year | Number | yes | |
| rounds | [String] | no | |
| topics | [String] | no | |
| tips | String | no | |
| moderationStatus | String enum | yes | Default `Pending`. Students see only `Approved` |
| anonymous | Boolean | yes | Default `true` |
| moderatedBy | ObjectId (ref User) | no | **(added)** |

### 3.15 TrainingSession

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| title | String | yes | |
| schedule | { start, end } | yes | |
| venue | String | yes | Place or link |
| capacity | Number | yes | |
| attendees | [{ userId, registeredAt, attended }] | no | |
| createdBy | ObjectId (ref User) | yes | |

### 3.16 AuditLog

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| actorId | ObjectId (ref User) | yes | |
| action | String | yes | Uppercase code, for example `OFFER_STATUS_CHANGED` |
| entityType | String | yes | For example `Offer` |
| entityId | ObjectId | yes | |
| driveId | ObjectId (ref Drive) | no | |
| before | Mixed | no | |
| after | Mixed | no | |
| reason | String | no | Required for overrides, waivers, reopening and unlocking |
| at | Date | yes | Default now |

No route may update or delete an audit entry.

Suggested action codes: `USER_CREATED`, `PROFILE_VERIFIED`, `POLICY_UPDATED`, `DRIVE_PUBLISHED`, `REGISTRATION_CLOSED_AUTO`, `REGISTRATION_REOPENED`, `CRITERIA_UNLOCKED`, `ELIGIBILITY_REVIEWED`, `APPLICATION_STATUS_CHANGED`, `OFFER_STATUS_CHANGED`, `OFFER_CHOSEN`, `OFFER_FALLBACK_APPLIED`, `OFFER_OVERRIDDEN`, `COMPANY_OFFER_CANCELLED`, `DEBARMENT_PROPOSED`, `DEBARMENT_DECIDED`, `ASSIGNMENT_CHANGED`, `QUEUE_STATUS_CHANGED`, `EXPERIENCE_MODERATED`.

---

## 4. Fields Added in This Step

The synopsis table lists the main fields. These are needed by logic that the SRS and the state model already require, so they are marked **(added)** above:

1. **User:** password reset fields (AUTH-11).
2. **StudentProfile:** `departmentId` for scope filters, `resume.text`, `verifiedAt`.
3. **Drive:** `ownerDepartmentId` and `createdBy` (PO scope), `roleTitle`, `location`, `packageLpa`, `requiredSkills` (job match, RES-3), `publishedAt`.
4. **Application:** `appliedAt`, and the values of round result and attendance.
5. **Offer:** `applicationId`, `role`, `packageLpa` (package statistics), `startDate` and `endDate` (internship blocking).
6. **Debarment:** `driveId`, `countedDriveIds`, `proposedAt`, `decidedAt`, `decisionReason`.
7. **Panel and QueueEntry:** `driveId` and `roundId` copied for fast, scoped queries.
8. **Notification:** `data`. **InterviewExperience:** `moderatedBy`.

---

## 5. Policy Settings (PolicyRule records)

Seed these on first run. Values are read from the database, and the cache refreshes when one is saved.

| key | value | Default |
| --- | --- | --- |
| onePerOffer | Boolean | `true` |
| blockTrigger | String | `selection` (fixed in version 1) |
| dreamMode | String | `cpcFlag` |
| maxDreamOffers | Number or `null` | `null` (unlimited) |
| rejectedOfferStillPlaced | Boolean | `true` |
| companyCancelUnblocks | Boolean | `true` |
| internshipBlocksFullTime | Boolean | `true` |
| dreamAllowedDuringInternship | Boolean | `true` |
| offerChoiceDeadlineDays | Number | `3` |
| multiOfferFallback | String | `earliestJoiningDate` |
| debarDrivesDefault | Number | `3` |
| autoProposeDebarment | Boolean | `true` |
| registrationWindowDays | Number | `2` |
| criteriaLockAfterPublish | Boolean | `true` |
| registrationReopen | String | `never` (an admin can set `poOnly`) |
| maxActiveBacklogsDefault | Number | `0` |

---

## 6. Indexes

| Collection | Index | Why |
| --- | --- | --- |
| User | `{ email: 1 }` unique | Login and uniqueness |
| Programme | `{ departmentId: 1, name: 1 }` unique | No duplicate programme names in a department |
| StudentProfile | `{ userId: 1 }` unique, `{ enrollmentNo: 1 }` unique, `{ programmeId: 1, batch: 1 }`, `{ departmentId: 1, categoryId: 1 }` | Lookups and PO scope |
| Drive | `{ sessionId: 1, status: 1 }`, `{ ownerDepartmentId: 1, status: 1 }` | Lists and scope |
| Application | `{ studentId: 1, driveId: 1 }` unique, `{ driveId: 1, status: 1 }` | One application per drive, fast drive lists |
| Offer | `{ studentId: 1, status: 1 }`, `{ studentId: 1, driveId: 1 }` unique | Blocking checks, one offer per drive |
| Debarment | `{ studentId: 1, status: 1 }` | Eligibility check |
| CoordinatorAssignment | `{ userId: 1, driveId: 1 }` unique | Scope check on every request |
| Panel | `{ roundId: 1 }` | Board loading |
| QueueEntry | `{ panelId: 1, status: 1, position: 1 }` | Panel board |
| Notification | `{ userId: 1, read: 1 }` | Unread list |
| InterviewExperience | `{ moderationStatus: 1, company: 1 }` | Browse approved |
| AuditLog | `{ entityType: 1, entityId: 1, at: -1 }`, `{ driveId: 1, at: -1 }` | History per entity and per drive |

---

## 7. Relationship Diagram

```mermaid
erDiagram
  DEPARTMENT ||--o{ PROGRAMME : has
  CATEGORY ||--o{ PROGRAMME : groups
  DEPARTMENT ||--o{ USER : "staff and students"
  USER ||--o| STUDENTPROFILE : "has (students)"
  PROGRAMME ||--o{ STUDENTPROFILE : enrolls
  SESSION ||--o{ DRIVE : "runs in"
  COMPANY ||--o{ DRIVE : "recruits through"
  DRIVE ||--o{ APPLICATION : receives
  USER ||--o{ APPLICATION : "applies (studentId)"
  APPLICATION ||--o| OFFER : "may lead to"
  USER ||--o{ OFFER : "holds (studentId)"
  DRIVE ||--o{ OFFER : "produces"
  USER ||--o{ DEBARMENT : "may have (studentId)"
  USER ||--o{ COORDINATORASSIGNMENT : "assigned (userId)"
  DRIVE ||--o{ COORDINATORASSIGNMENT : "staffed by"
  DRIVE ||--o{ INTERVIEWROUND : schedules
  INTERVIEWROUND ||--o{ PANEL : "split into"
  PANEL ||--o{ QUEUEENTRY : queues
  USER ||--o{ QUEUEENTRY : "waits (studentId)"
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ INTERVIEWEXPERIENCE : writes
  USER ||--o{ AUDITLOG : "acts (actorId)"
```

---

## 8. Done-When Check

- Every collection in synopsis section 15 appears here with fields, types and requirements.
- Every status, role and type value used in the SRS, the state model and the tests is listed in section 2.
- Every unique rule from the SRS (one application per drive, one offer per drive) is backed by a unique index.
- Every field the logic needs is present, and every extra field is marked **(added)** and listed in section 4.
