# PCMS Progress

## Status
Current day: 1 finished, Day 2 next
Calendar: Day 1 finished on 6 Nov (plan said 3 Nov). About 3 days behind the plan.
Spare days 15 and 16 Nov are already used up. See "Schedule risk" below.

## Day 0 (design): DONE
SRS, use cases, DFD, architecture, state and sequence, data model, testing roadmap,
security blueprint, AGENTS.md and WORKFLOW.md pushed to GitHub.

## Day 1 (setup, models, auth base): DONE
- Server foundation: config loader (aborts on missing variables), DB connection, error handler,
  validate middleware, request logger, Express app with helmet, CORS and trust proxy,
  GET /api/health (503 if the database is down).
- All 20 models with indexes from data_model.md, plus shared enums.
- Append-only audit service (model-level hooks, secrets stripped).
- Policy settings loader with cache and seed (16 settings).
- Auth: register (student only), login, me, JWT (HS256, 1 day), bcryptjs, login rate limit.
- Tests: 6 suites, 96 tests, all passing (health, models, audit, policy, auth, rate limit).
- Verified by hand: Atlas connection, seed (16 documents), rate limit (10 x 401 then 429).
- Decisions D1 to D25 are in decisions.md.

## Known gaps / next
- Password reset (AUTH-11) moves to Day 2 with its own rate limiter.
- Day 2 programme service must create and edit with find plus save, never updateOne (D20).
- Policy setter (Day 2) must audit POLICY_UPDATED and call refreshPolicyCache (D23).
- ESLint and Prettier skipped (optional prompt 12). Do on a spare day.
- Project folder is inside OneDrive. If EBUSY or EPERM errors appear, move it to C:\dev\PCMS.

## Day 2A (roles, scope, structure, accounts, seed): DONE
requireRole, self-mutation guard, requireAssignment and requirePanelAccess (tested with model-created
assignments); departments, categories, programmes (load+save, no delete routes); sessions with IST
date helper; policy setter (per-key validation, audited, cache refresh); staff accounts with temporary
passwords; password change and reset (dev-only mail log until Day 9); full seed (12 demo users,
structure, session); one shared in-memory test database. Tests: 16 suites, 377 tests, all passing.
Decisions D26 to D41 in decisions.md.
Known gaps: assignment CRUD routes (Day 4 and 7), real email (Day 9), student profiles (Day 3),
CoordinatorAssignment.scope filtering (Day 3 and 4).
Next: Day 2B (React shared components, login, layout, skeleton deploy).

## Day 2B (react shell, role menus, skeleton deploy): DONE
Vite + React + Tailwind client; shared UI components; API client with Bearer token; auth context;
login, register, change password; show/hide password; role-based sidebar from one routes file
(counts 11/15/14/7/2/2); placeholder pages; dashboard with server status; responsive at 375/768/1280.
Live: API https://pcms-api-ji6m.onrender.com (Render, Singapore, pcms_prod database),
client https://pcms-ruddy.vercel.app (Vercel, SPA rewrite). Live seed done (12 demo users).
Admin login on the live site worked (15 links). Live rate limit counted correctly (10 x 401, then 429).
Decisions D42 to D48 in decisions.md.
Not yet confirmed (check before the viva): rate limit separating two different networks on the live site;
volunteer and student logins on the live site; phone layout while logged in.
Known gaps: admin screens for organization, policy, accounts (API ready, use Postman);
reset password on the live site needs Day 9 email; optional demo-accounts list on the login page.
Next: Day 3 (student profile, declaration, verification, CSV import).

## Day 3A (student profile, declaration, verification, import, backend): DONE
Staff scope service (fail-closed for coordinators without a scope); student profile create, read, update
with the verified reset (D51) and http(s)-only links; season declaration with active-session lookup;
staff verification and student list; CSV import (100 rows, 207 with line numbers, temporary passwords
once, case-insensitive names); demo profiles in the seed. Tests: 20 suites, 581 tests, all passing.
Decisions D49 to D64 in decisions.md.
Known gaps: Excel import (CSV only), staff cannot edit a profile or unverify, resume text on Day 10,
assignment CRUD routes (Day 4 and 7), live database not yet re-seeded with profiles.
Next: Day 3B (student and staff screens), then Day 4 (companies and drives).

## Day 3B (student and staff screens, live re-seed): DONE
Shared Pagination, FileInput, RadioGroup; API client sends FormData and supports timeouts; student
profile page with create and edit, verification warning, safe links; dashboard checklist; declaration page;
staff student list with filters and a review dialog that verifies (no one-click verify); CSV import page
with template download, error report, one-time temporary passwords and a tab-close warning.
Live database re-seeded with the demo profiles. Decisions D65 to D78 in decisions.md.
Known gaps: no Excel import, staff cannot edit a profile or unverify, resume text on Day 10;
top bar name updates only on reload; no in-app navigation warning on the import page;
lost import passwords need a database fix until Day 9 email.
Next: Day 4 (companies and drives).

## Day 4A (companies and drives, backend): DONE
Companies; drives with targets (server-derived department and category), dream flag (admin only),
publish with criteria lock, close, reopen (setting-gated, reason, new close time), unlock and re-lock with
reason, complete; registration closing in one function used by a 5-minute job and by request-time lazy
checks; system user for automatic audit entries; role-scoped reads with target filtering (targetIndex kept);
demo companies and drives in the seed. Tests: 25 suites, 841 tests, all passing.
Decisions D79 to D97 in decisions.md.
Known gaps: notifications for publish, reopen, unlock (Day 5), assignment CRUD routes (Day 7),
frontend screens (Day 4B), live database not yet re-seeded with companies and drives.
Next: Day 4B (screens), then Day 5 (rules engine and applications).

## Day 4B (company and drive screens, live re-seed): DONE
API modules and IST date helpers (datetime-local input, +05:30 explicit); status tones; TagInput, Textarea,
Checkbox; companies page; drive list (staff table, student cards) and drive detail with targets and a Copy
WhatsApp message dialog; drive create and edit form with targets and locked mode; PO cannot delete targets
outside their scope (409); lifecycle buttons (publish, close, reopen, unlock, lock, complete) with reason
dialogs and a reload from the server after each action. Live database re-seeded with companies and drives.
Decisions D98 to D110 in decisions.md.
Known gaps: students cannot apply yet (Day 5); no notifications yet (Day 5); coordinators see no drives until
assignment routes exist (Day 7); ProfileForm still has its own tag input (polish).
Next: Day 5 (rules engine, applications, notifications).

## Day 5 (rules engine, applications, notifications): DONE
Pure rules engine (ENG-3 order, all reasons collected, NotEligible wins over RequiresReview, dream
exception, one-offer and internship blocking, policy-driven); evaluation service with bulk loading; eligibility
preview; apply with immutable profile snapshot, status history and audit; held applications (Requires Review)
with PO approve/reject and reason; withdraw (before InProgress); applicants list scoped by role; notifications
(service, API, triggers on publish, apply, review, unlock, reopen); student screens (eligibility card, apply,
my applications, bell, notifications page); staff screens (review cases, applicants table).
Tests: 30 suites, 1087 server tests passing. Decisions D111 to D134 in decisions.md.
Known gaps: withdrawing after InProgress and debarment proposals (Day 6); shortlist and result recording, offers
(Day 6); coordinator assignments and queue (Day 7); emails (Day 9); live demo of Day 5 not yet run.
Next: Day 6 (offers, debarment, fallback, results).

## Day 6 (results, offers, fallback, debarment): DONE
Server: shortlist, move to round and reject (first shortlist moves the drive to InProgress); select creates the offer
(fulltime, internship or ppo, with a compensating revert); offer status route (letter, accept, decline, cancel by company,
atomic, audited); student accept and decline; several offers with one choice deadline, choose, and the earliest-joining-date
fallback (one function, used by a 5-minute job and by every offer read or write); staff override of a fallback decision
(the only exception to the offer map); offer reads for the student and per drive; debarments (propose, PO confirm or waive
with a reason, student's own list, counting inside the one registration-close path, Expired at zero); withdraw after the
process started proposes a debarment; round attendance with no-show (NoShow terminal, debarment proposed); CSV import of
shortlists and results; notifications for all of these.
Screens: staff result actions and import on the drive applicants table; student offers page with choice; staff offers
section on the drive page; debarment page for admin and PO; debarments card for the student.
Tests: 38 server suites, 1304 tests, all passing. Client build and lint pass. Decisions D135 to D185 in decisions.md.
Known gaps: coordinator and volunteer assignment routes (Day 7), so coordinators cannot yet use these screens in the demo;
emails (Day 9); no seeded offers; the offer-choice deadline reminder is only sent when the deadline is set; a rare double
choose can leave no final offer (D159); counting of a drive is not retried if it failed (D165); Excel import; the Day 5 and
Day 6 live demo runs (do them before the viva).
Next: Day 7 (assignments, interview rounds, panels, queue over REST, volunteer queue screen).

## Day 7 (assignments, interviews, queue): DONE
Server: coordinator and volunteer assignments (admin, PO and coordinator rules, scope forced inside the PO's department
and category, ownership: a coordinator changes only the volunteers they assigned, candidates list for the picker);
interview rounds and panels (unique round name per drive, first round starts the drive); queue entries (add up to 100
shortlisted students, remove a NotArrived entry, unique per round); boards for panel and drive (volunteers see name,
enrollment number, status and position only); the student's own interview status with queue position; queue status
update (QUEUE_TRANSITIONS, atomic, own-record guard, drive must be InProgress, Called notifies the student); link to the
application pipeline (Ongoing moves Shortlisted to InRound, Completed records attendance Present).
Screens: Assignments section (assign, edit, deactivate, assigned-by grouping), Interviews section (rounds, panels, add
students), Queue page (phone-first board for volunteers and staff, 15 second refresh), Interview status page for
students, notification links.
Tests: 44 server suites, 1459 tests, all passing. Client build and lint pass. Decisions D186 to D215 in decisions.md.
Known gaps: no real-time yet (Day 8 adds Socket.io; until then the boards refetch every 15 seconds); queue position
cannot be reordered (only remove and add again); a queue Absent changes only the queue, no-show uses the Day 6 round
attendance; a Day 5 and Day 6 end-to-end live run is still outstanding (planned after Day 8); emails (Day 9).
Next: Day 8 (Socket.io with database first, full deployment, live scenario run).

## Day 8 (real-time): DONE
Server: Socket.io with the same token check as REST (token only in the handshake auth, HS256, expiry timer, identical
refusals), rooms drive, panel and user with strict join rules (volunteers only their own panels, students nothing),
join caps and a flood limit, 10 KB message limit, CORS from CLIENT_URL; events queue:updated, panel:updated and
notification:new are sent only after the saved, audited action and carry ids and a status word only; rooms and sockets
are removed when an assignment ends, a volunteer is removed from a panel or an account is deactivated.
Client: one socket per login (closed while the tab is hidden), reference-counted room hook, live Queue board, live
interview status, live notification bell and live Interviews section on the drive page; polling stays as the fallback
(60 seconds connected, 15 seconds otherwise; the student page always 15 seconds).
Tests: 46 server suites, 1511 tests, all passing. Client build and lint pass. Decisions D216 to D228 in decisions.md.
Known gaps: one server instance only (no adapter); Render free sleep drops sockets and clients reconnect and refetch;
the end-to-end live scenario run (apply, shortlist, interview, offer, debarment) and the live two-device queue test are
still to be done before the viva; emails and analytics (Day 9).
Next: Day 9 (analytics, email, audit viewer).

## Day 9 (analytics, audit viewer, email, reminders): DONE
Server: scoped analytics (placed students counted once, package from the final offer, placement percent over students who
agreed, funnel from application history, by department, batch and company, drive progress and drive detail, coordinator
workload); audit viewer with scope (admin all, PO their department's drives and people, coordinator own actions, secrets
scrubbed, no write route); Nodemailer email (one message per recipient, plain text, seven notification types, queue with a
daily cap, port 2525 for Render's free host, never sends to the pcms.demo demo addresses); password reset email with the
token in the link fragment; hourly reminders (registration closing within 24 hours, offer choice deadline within 24 hours,
one per person).
Screens: Analytics page (cards, Recharts charts with tables, drive progress with details, workload), Audit log page (filters,
table, details, read only), Audit history button on the drive page, forgot and reset password pages.
Tests: 53 server suites, 1674 tests, all passing. Client build and lint pass. Decisions D229 to D247 in decisions.md.
Known gaps: email needs the SMTP settings in Render and a real recipient address (the demo accounts are skipped); the
reminder job can miss a window while the free host sleeps; the closing reminder emails only the first 100 recipients of an
event; the full live scenario run is still to be done before the viva; Day 10 is next (resume, experiences, training).
Next: Day 10 (support modules).

## Day 10 (support modules): DONE
Server: interview experiences (students submit plain-text entries, moderators approve, reject or anonymize; students see
only approved entries; PO moderates only students in scope; audit EXPERIENCE_MODERATED); resume (PDF read in memory only,
2 MB, 10 pages, 10 second limit, 10 uploads an hour, text kept only on the student's own profile and never returned,
keyword and synonym skill detection as the synopsis says, skills confirmed by the student, job match against the drive's
required skills, never affects eligibility); training sessions (create and edit by admin and training, register and cancel
with an atomic seat limit, bulk attendance, PO counts limited to scope).
Screens: Interview experiences (browse, share, my entries, moderation), Resume and skills (upload, suggested skills,
confirm, delete, job match), Training sessions (student cards, staff table with attendees dialog, PO summary).
Tests: 60 server suites, 1740 tests, all passing. Client build passes. Decisions D249 to D266 in decisions.md.
Known gaps: resume detection can miss skills outside the dictionary (a pretrained model is the planned extension, D256);
no reordering or editing of submitted experiences; training has no notifications or audit; the full live scenario run
(apply, shortlist, interview, offer, debarment) is still to be done before the viva.
Next: Day 11 (hardening and security tests).
## Admin screens (A1 to A3) and follow-ups: DONE
Screens: Organization (departments, categories, programmes, sessions; a PO writes only programmes of their department),
Policy (16 settings in six groups, edit with a reason, fixed settings marked, history link to the audit log), Staff accounts
(create with a one-time temporary password, edit, deactivate; role never changes), Analytics session and batch selectors.
No placeholder pages are left. Decisions D267 to D274 in decisions.md.
Known gaps: four set-state-in-effect lint warnings (resume and training files); Excel import; the full live scenario run for
Days 5 to 10; the Day 11 and Day 12 work.
Next: Day 11 (hardening and security tests).

## Day 11 (hardening): DONE
Server: a general rate limit on every API route plus a registration limit; a route inventory test (every route needs a token);
operator and prototype injection tests, forbidden field tests, header, CORS and error sanitization tests; an IDOR sweep;
token tampering tests; a client safety scan; index usage tests (six indexes added); the 11 demo scenarios as one automated
suite; scripts for a secret scan, a load seed and a load test (development database only); Vercel security headers with a
report-only content security policy.
Weaknesses found and fixed: CORS reflection, silent query operators, a list route without a query schema, apply accepting
smuggled fields, a missing no-store header, leaking Mongoose messages, a case-sensitive Bearer scheme, combined
Authorization headers.
Tests: 75 server suites, 1806 tests, all passing. Decisions D275 to D289 in decisions.md.
Known gaps: a token stays valid after a password change until it expires; rate limit counters live per server instance; the
free host sleeps; the content security policy is report-only; the full live scenario run is still to be done.
Next: Day 12 (full run, offline Plan B, final documents, viva).