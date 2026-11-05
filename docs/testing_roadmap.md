# PCMS Master Testing & Quality Assurance Roadmap

**Intelligent Placement Cell Management Platform**
*Daily Automated Test Specifications (Days 1 to 12) for Jest, Supertest & Deployment Verification*

---

## 1. Testing Philosophy & Stack

```
┌────────────────────────────────────────────────────────────────────┐
│                     TESTING STACK ARCHITECTURE                     │
├────────────────────────────────────────────────────────────────────┤
│ Layer 1: Unit Tests (Pure Jest)       → In-memory pure functions   │
│ Layer 2: API Integration (Supertest)  → Express routes + in-memory DB │
│ Layer 3: Visual & Demo Smoke Tests    → Postman & Browser live checks │
└────────────────────────────────────────────────────────────────────┘
```

- **No Skipped Days:** Every feature built on Day N has its automated test written and passing on Day N.
- **Pure Engine vs. End-to-End Separation:** Day 5 strictly tests the pure mathematical rules function `evaluate()` in memory without database dependencies. The Day 5 items that need a database (snapshot, duplicate, closed registration, Requires Review) run as API tests. End-to-end multi-module flows (real-time sockets, fallbacks, debarments) are validated via API integration tests.
- **Supertest as the Automated Workhorse:** All route checks run headlessly inside `npm test`. Postman is reserved for quick manual inspection and live viva demonstrations.

---

## 2. Complete Day-by-Day Testing Matrix

| Day | Module / Focus | Test Type | Specific Automated Test Cases | Expected Result / Status |
| --- | --- | --- | --- | --- |
| 1 | **Auth & Foundation** | API (Supertest) | 1. Register student with valid fields.<br>2. **Mass Assignment Check:** Register payload containing `{ role: "admin" }`.<br>3. Login with correct password.<br>4. Login with wrong password.<br>5. Missing/invalid email format.<br>6. Server health endpoint `GET /api/health`. | `201 Created`<br>**Rejected with `400` or forced to `student`**<br>`200 OK` + JWT Bearer token<br>`401 Unauthorized`<br>`400 Bad Request` (Zod standard error format)<br>`200 OK` |
| 2 | **Roles, Scope & Skeleton Deploy** | API (Supertest) + Smoke | 1. Request admin route without Bearer token.<br>2. Request admin route with student token.<br>3. Coordinator accessing drive outside their assignment.<br>4. Volunteer accessing panel/room outside assigned panelId.<br>5. **Deploy Smoke Test:** Ping deployed skeleton URL on Render & Vercel. | `401 Unauthorized`<br>`403 Forbidden`<br>`403 Forbidden`<br>`403 Forbidden`<br>`200 OK` on `/api/health` |
| 3 | **Student Profile & Verification** | API (Supertest) | 1. Student A queries Student B's profile via IDOR (`GET /api/students/:userId`).<br>2. Student updating CGPA or backlogs.<br>3. Student updates extracurricular skills/projects.<br>4. CSV Student Import with a malformed row (invalid email/CGPA).<br>5. Placement Officer queries a student outside their own department. | `403 Forbidden`<br>`200 OK` & **verified flag automatically resets to `false`**<br>`200 OK` (`verified` flag remains unchanged)<br>`207 Multi-Status` (valid rows imported; invalid rows reported with exact line number)<br>`403 Forbidden` |
| 4 | **Companies & Placement Drives** | API (Supertest) | 1. Create drive with multi-department targets (different CGPA per course).<br>2. Attempt to modify drive criteria after `status === 'Open'` (published).<br>3. Registration window expiry check: evaluate drive with deadline in the past.<br>4. **IST Timezone Check:** Date input in IST (`+05:30`) correctly parses and compares against current UTC time.<br>5. Reopen a Closed drive while `registrationReopen` is `never`.<br>6. Placement Officer (not admin) tries to set the dream flag on a drive. | `201 Created`<br>`409 Conflict` (Locked; requires PO unlock with reason)<br>`status: Closed` (Registration blocked)<br>Deadline accurately fires at exact UTC second<br>`409 Conflict` (Reopening disabled by default)<br>`403 Forbidden` |
| 5 | **Rules Engine Core (Pure Function)** | Unit (Jest in-memory) + API (Supertest) for items 10 to 13 | **Isolated tests for `evaluate(student, drive, target, policy)`:**<br>1. Declaration check: `choice === 'do_not_agree'`.<br>2. Semester check: completed semesters < required start semester.<br>3. Active debarment check: student has active debarment on drive.<br>4. Profile verification check: `verified === false`.<br>5. Target company criteria: CGPA, 10th, 12th, backlogs.<br>6. Institutional 1-offer policy: student with active non-cancelled offer.<br>7. Dream company exception: placed student on `isDream: true` drive.<br>8. Internship blocking: active internship blocks normal full-time drive.<br>9. Cancelled offer rule: offer cancelled by company.<br>10. **Application Snapshot Check (API):** Applying creates immutable profile snapshot.<br>11. **Duplicate Application (API):** Apply twice to the same drive.<br>12. **Closed Registration (API):** Apply after the deadline.<br>13. **Requires Review (API):** Apply with an unverified profile. | `Not Eligible` (Reason: Declaration missing)<br>`Not Eligible` (Reason: Incomplete semesters)<br>`Not Eligible` (Reason: Debarment active)<br>`Requires Review` (Reason: Profile unverified)<br>`Eligible` or `Not Eligible` with reason list<br>`Not Eligible` (Reason: One-student-one-offer policy)<br>`Eligible` (Reason: Dream company exception applied)<br>`Not Eligible` (Reason: Internship in progress)<br>`Eligible` (Unblocked since no other active offer)<br>Snapshot matches profile at application time<br>`409 Conflict` (Duplicate application)<br>`409 Conflict` (Registration closed)<br>`201 Created` with a pending review (PO notified) |
| 6 | **Offers, Debarment & Fallbacks** | API (Supertest) + Concurrency | 1. Offer state machine transition: `Selected → OfferLetterReceived → Accepted` / `Declined` / `CancelledByCompany`.<br>2. Invalid transition: attempt to transition from `Declined` directly to `Accepted`, or from `Selected` directly to `Accepted`.<br>3. Student declines offer.<br>4. Company cancels offer.<br>5. Student withdraws after process starts.<br>6. **Lazy-Check Fallback:** Two offers held past 3-day deadline without student choice.<br>7. **Atomic Concurrency Test:** Two concurrent requests setting `Declined` and `CancelledByCompany` on the same offer simultaneously.<br>8. Student chooses one of two offers before the deadline.<br>9. Coordinator overrides the final offer after the fallback.<br>10. PO confirms, changes and waives a debarment.<br>11. Confirmed debarment blocks a drive.<br>12. Debarment drive count reaches 0.<br>13. Record the first shortlist on a Closed drive. | `200 OK` (Status updated + history appended)<br>`409 Conflict` (Invalid state transition)<br>Student remains placed & blocked from normal drives<br>Student unblocked if no other active offer<br>Debarment proposed for next 3 drives for PO review<br>**Earliest joining date selected automatically on query** (zero dependency on cron running)<br>MongoDB atomic precondition ensures only one succeeds<br>Chosen offer final, other `Declined`<br>Final offer changes; reason in audit log<br>Correct state; audit entry with reason<br>`Not Eligible` (Reason: Debarment active)<br>Debarment `Expired`; student can apply again<br>Drive becomes `InProgress` |
| 7 | **Offline Queue (REST)** | API (Supertest) | 1. Volunteer updates status for a student in their assigned room.<br>2. Volunteer attempts to update status for another room's queue.<br>3. **Self-Mutation Guard:** A user changes the status of their own record (for example their own application, offer or queue entry).<br>4. Queue status sequence check: `Not Arrived → CalledToWaitingRoom → Ongoing → Completed`.<br>5. **Concurrency:** Two simultaneous updates on the same queue entry.<br>6. Update a queue entry from `Completed` to `Ongoing`. | `200 OK`<br>`403 Forbidden`<br>`403 Forbidden` (Cannot modify own record)<br>`200 OK` + audit log entry created<br>One `200 OK`, one `409 Conflict`<br>`409 Conflict` |
| 8 | **Real-Time WebSockets & Cloud Staging** | Socket Integration + Cloud Smoke | 1. Socket handshake with expired/tampered JWT.<br>2. Socket handshake with valid coordinator JWT.<br>3. Volunteer joining unauthorized panel room.<br>4. Queue update via REST triggers `queue:updated` event to authorized room sockets only.<br>5. **DB-First Verification:** Verify database write succeeds *before* WebSocket broadcast is emitted.<br>6. **Staging Smoke Test:** Test WebSocket connection and CORS on live cloud URL. | Handshake rejected with `401`<br>Handshake accepted<br>Join room rejected with `403`<br>Authorized socket client receives real-time payload<br>Data in DB matches socket payload exactly<br>WSS connection established without CORS error |
| 9 | **Analytics & Notifications** | API (Supertest) | 1. Management PO queries batch analytics.<br>2. Placement percentage calculation.<br>3. Notification trigger on drive published.<br>4. Notification trigger on shortlist recorded. | Response excludes Technical department student records<br>Distinct placed students / students agreed to declaration<br>Eligible student pool receives in-app notification<br>Shortlisted students receive notification |
| 10 | **Support Modules (Resume & Archive)** | API (Supertest) | 1. Unmoderated interview experience queried by student.<br>2. Placement staff approves experience.<br>3. Resume upload with `.exe` or `.png` file, or a PDF over the size cap.<br>4. Resume upload with valid `.pdf` (in-memory buffer parsing). | Empty array (Hidden from students)<br>`200 OK` (Now visible to students anonymously)<br>`400 Bad Request` (PDF format only and size cap enforced)<br>`200 OK` + keyword skills extracted in memory |
| 11 | **Full Audit & Hardening** | Security Suite (Automated) | 1. **Run All 11 Scenarios** (Appendix C) end-to-end.<br>2. **NoSQL Injection:** Send `{ "email": { "$gt": "" } }` on login.<br>3. **Rate Limiting:** Send 11 rapid failed login requests from same IP.<br>4. **JWT Tampering:** Send request with modified token signature, or with an expired token.<br>5. **Dependency Audit:** Run `npm audit`.<br>6. **Git History Scan:** Verify no `.env` or credentials ever committed.<br>7. **Light Load Test:** 50 concurrent requests on `/api/drives`. | All 11 scenarios pass<br>`400 Bad Request` (Zod rejects operator)<br>`429 Too Many Requests`<br>`401 Unauthorized`<br>0 High / Critical vulnerabilities<br>Clean git log (Zero secrets)<br>Latency < 500 ms; 0 dropped requests |
| 12 | **UAT & Regression** | Manual Walkthrough | 1. Full end-to-end drive walkthrough by an independent peer.<br>2. Verify Localhost Plan B on port 5173/5000 offline. | Zero unhandled UI exceptions<br>Fully demonstrable without internet connection |

---

## 3. High-Stakes Tests Explained

### 3.1 Mass Assignment Prevention (Day 1)

```javascript
// Test: Prevent student from escalating privileges on registration
it('should reject or ignore role: "admin" during registration', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Sneaky Student',
      email: 'student@college.edu',
      password: 'Password123!',
      role: 'admin' // Attempted privilege escalation
    });

  if (res.status === 201) {
    // If accepted, role MUST be overridden to 'student'
    expect(res.body.data.user.role).toBe('student');
  } else {
    // Or rejected by Zod schema validation
    expect(res.status).toBe(400);
  }
});
```

### 3.2 Lazy-Check Expiration & Fallback (Day 4 & Day 6)

```javascript
// Test: Offer fallback resolves even if scheduled cron never executed
it('should resolve multi-offer fallback on query if deadline has passed', async () => {
  // Simulate 2 offers whose stored choice deadline has already passed
  const pastDate = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
  await Offer.updateMany({ studentId }, { choiceDeadline: pastDate });

  // Querying student applications triggers lazy evaluation
  const res = await request(app)
    .get(`/api/students/${studentId}/offers`)
    .set('Authorization', `Bearer ${studentToken}`);

  expect(res.status).toBe(200);
  // Verify earliest joining date offer is automatically marked as final
  const finalOffer = res.body.data.find(o => o.isFinal === true);
  expect(finalOffer).toBeDefined();
});
```

### 3.3 Atomic Concurrency Check (Day 6)

```javascript
// Test: Prevent race conditions when updating status
it('should atomically update status and prevent race conditions', async () => {
  const update1 = request(app)
    .put(`/api/offers/${offerId}/status`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'Declined' });

  const update2 = request(app)
    .put(`/api/offers/${offerId}/status`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'CancelledByCompany' });

  const [res1, res2] = await Promise.all([update1, update2]);

  // Exactly one update must succeed; the other must be rejected
  const statuses = [res1.status, res2.status];
  expect(statuses).toContain(200);
  expect(statuses).toContain(409);
});
```

---

## 4. How to Execute Tests Daily

Inside the `server/` directory:

```bash
# Run the entire test suite
npm test

# Run tests for a specific day/module
npm test auth.test.js
npm test rulesEngine.test.js
npm test offers.test.js

# Run tests with coverage report
npm test -- --coverage
```

Every feature is marked **Done** only when all test cases for that day pass green (`PASS`).
