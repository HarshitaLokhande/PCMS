**PCMS Building Plan**

Intelligent Placement Cell Management Platform

The 30 development steps in detail, and the 12-day schedule from 3 to 14 November 2026, with 2 November as the design day. The 15 and 16 November are spare days.

## How to use this document

- Part 1 lists the 30 steps every developer goes through. Each step says what to do, what you produce, how you know it is done, and what it means for PCMS.
- Part 2 puts those steps on the calendar, day by day.
- The appendices give a folder structure, a starter for the Cursor rules file, the demo scenarios, and a definition of done for a feature.
- Rule for everything: finish one feature completely before starting the next, commit to GitHub every day, and review everything Cursor writes for rules, permissions and scope.

## The plan at a glance

| **Step** | **Name**                           | **When**                                                           |
|----------|------------------------------------|--------------------------------------------------------------------|
| 1        | Idea and problem definition        | Done (confirm on 2 Nov).                                           |
| 2        | Feasibility study                  | Done.                                                              |
| 3        | Requirement gathering              | Done. Send the remaining questions to the coordinator at any time. |
| 4        | Requirement analysis and SRS       | 2 Nov.                                                             |
| 5        | Users, roles and permissions       | Done.                                                              |
| 6        | Workflows and business rules       | Done.                                                              |
| 7        | Use-case modelling                 | 2 Nov.                                                             |
| 8        | Data flow design (DFD)             | 2 Nov.                                                             |
| 9        | System architecture                | 2 Nov.                                                             |
| 10       | State and sequence modelling       | 2 Nov.                                                             |
| 11       | Database design                    | 2 Nov evening, finished on the morning of 3 Nov.                   |
| 12       | API design                         | Outline on the morning of 3 Nov. Details added per feature.        |
| 13       | UI/UX design                       | 3 to 4 Nov. Sketch each screen just before building it.            |
| 14       | Technology choice and project plan | Done.                                                              |
| 15       | Project setup                      | 3 Nov.                                                             |
| 16       | Database and backend foundation    | 3 Nov.                                                             |
| 17       | Authentication and authorization   | 3 to 4 Nov.                                                        |
| 18       | Feature development, one at a time | 4 to 12 Nov.                                                       |
| 19       | Frontend development               | Alongside step 18.                                                 |
| 20       | Integration                        | Continuous; main pass on 13 Nov.                                   |
| 21       | Advanced features                  | 6 to 11 Nov, with real-time on 10 Nov.                             |
| 22       | Unit testing                       | 7 to 8 Nov, then ongoing.                                          |
| 23       | Integration and system testing     | 13 Nov.                                                            |
| 24       | Security testing and hardening     | Ongoing; final pass on 13 Nov.                                     |
| 25       | Performance testing                | 13 Nov.                                                            |
| 26       | User acceptance testing            | 13 to 14 Nov.                                                      |
| 27       | Deployment                         | 4, 10 and 13 Nov.                                                  |
| 28       | Documentation                      | Continuous; main writing on 14 Nov.                                |
| 29       | Demo and viva preparation          | 14 Nov and the spare days.                                         |
| 30       | Maintenance and monitoring         | After submission.                                                  |

# Part 1: The 30 steps in detail

## Stage A: Planning and analysis (steps 1 to 6)

Decide what to build and why, and collect the rules. These steps are mostly complete.

### Step 1: Idea and problem definition

**Purpose:** Decide which problem you solve, for whom, and what is outside the scope.

**What to do:**

- Pick a problem that a real stakeholder confirmed, not an invented one.
- Write the problem statement and the objectives.
- Write what you do NOT claim, so you can defend it in the viva.

**Output:** Problem statement, objectives, one-line purpose.

**Tools:** Any document editor.

**Done when:** You can explain the problem and your solution in one sentence.

**For PCMS:** Done. PCMS manages the multi-level placement lifecycle with policy-aware eligibility. We do not claim offline interviews are broken; we connect them to the same record.

**When:** Done (confirm on 2 Nov).

### Step 2: Feasibility study

**Purpose:** Check that the project can be finished with the time, skills and data you have.

**What to do:**

- Technical: confirm your team knows MERN and the extra pieces (Socket.io, Nodemailer, pdf-parse).
- Data: confirm realistic seed data can demonstrate every feature.
- Time: give each module a priority (P0, P1, P2) and keep a cut order.
- List the main risks and a fallback for each.

**Output:** Feasibility section, module priorities, cut order.

**Tools:** None.

**Done when:** The scope fits the schedule with a buffer, and P0 alone is a complete project.

**For PCMS:** Done. 13 modules with priorities. P0 is the core (auth, structure, profiles, drives, rules engine, applications, notifications, audit). If time runs short, cut Training first, then Resume and job match.

**When:** Done.

### Step 3: Requirement gathering

**Purpose:** Collect real rules from real people and real documents.

**What to do:**

- Talk to the real users (placement coordinator) and read the written policy.
- Ask for sample sheets or forms, because they show the real columns and statuses.
- Keep a list of assumptions and open questions. Do not wait for every answer before building.

**Output:** Call notes, CPC guidelines, assumption list.

**Tools:** Notes, the policy PDF.

**Done when:** Every rule in the system can be traced to a source: the call, the policy, or a stated decision.

**For PCMS:** Done. Four points are still assumptions: the offer-choice deadline (3 days), the debarment length (3 drives), cancelled offers unblocking the student, and dream drives during an internship. Each is a setting, so a new answer changes a value, not the code. A sample drive sheet is still missing.

**When:** Done. Send the remaining questions to the coordinator at any time.

### Step 4: Requirement analysis and SRS

**Purpose:** Turn the idea into a numbered, testable list of what the system must do. The SRS is also a report chapter.

**What to do:**

- Write purpose, scope, user classes, and the operating environment.
- List functional requirements per module with numbers (FR-1, FR-2, and so on), each one testable.
- List non-functional requirements: security, performance, usability, reliability, audit completeness.
- Write the main use cases in short form (actor, steps, result).
- Add assumptions, constraints, and a traceability table (requirement, module, test).

**Output:** SRS-lite of about 10 to 15 pages.

**Tools:** Word or Google Docs. Claude drafts it from the synopsis; you review.

**Done when:** All 13 modules have numbered requirements and each requirement can be checked by a test or a demo step.

**For PCMS:** Draft from synopsis sections 6 to 12. Example non-functional targets: a coordinator can never read data outside their assignment, every status change is written to the audit log, and list APIs answer within 500 ms on the seed data.

**When:** 2 Nov.

### Step 5: Users, roles and permissions

**Purpose:** Define who uses the system and what each person may do and see.

**What to do:**

- List the roles: Central Admin, Placement Officer, Placement Coordinator, Placement Volunteer, Student, Training staff. The company is an external record with no login.
- Write the permission matrix.
- Define assignment scope: access equals role permissions that also fall inside the assigned drive, function and student group.
- Add the safeguard that nobody changes the status of their own record.

**Output:** Role list and permission matrix.

**Tools:** Table in the SRS.

**Done when:** For every route you can say which roles may call it and inside what scope.

**For PCMS:** Done (synopsis section 6). Coordinators and volunteers are earlier-batch students who never apply to the drives they run.

**When:** Done.

### Step 6: Workflows and business rules

**Purpose:** Write down the processes and the exact rules, so the code has nothing to guess.

**What to do:**

- Describe the end-to-end flow: company, drive, eligibility, registration, shortlist, interview, result, offer, placement state.
- List each rule with its source and decide which ones become settings.
- List edge cases: two offers, declined offers, cancelled offers, internships, withdrawal, no-shows.

**Output:** Rules table, evaluation order, policy settings table.

**Tools:** Synopsis sections 8 to 10.

**Done when:** Each rule is unambiguous enough to write as one unit test.

**For PCMS:** Done. A student with any offer that is not cancelled is blocked from normal drives, dream drives stay open, running applications continue, several offers are resolved by choice or earliest joining date, and a declined offer still counts as placed.

**When:** Done.

## Stage B: Design (steps 7 to 13)

Describe the system on paper before coding. Database and API design (steps 11 and 12) must be ready before Day 1.

### Step 7: Use-case modelling

**Purpose:** Show visually who does what with the system.

**What to do:**

- List the actors and their use cases, grouped by module.
- Draw one overall use-case diagram, plus a small one for drive day.
- Use include and extend only where they make things clearer (for example, Apply includes Check Eligibility).
- Check that every functional requirement appears in at least one use case.

**Output:** Use-case diagrams.

**Tools:** Mermaid or draw.io. Claude can give the diagram code.

**Done when:** Every requirement maps to a use case.

**For PCMS:** Actors: Central Admin, PO, Coordinator, Volunteer, Student, Training staff. The company appears only as an external party.

**When:** 2 Nov.

### Step 8: Data flow design (DFD)

**Purpose:** Show how data moves between users, processes and storage.

**What to do:**

- Level 0 (context): the system in the middle, with Students, PO, Admin, Coordinators and volunteers, the Company, and the email service around it.
- Level 1: split into main processes: manage structure, manage profiles, manage drives, evaluate eligibility, process applications and offers, run interviews, notify, analyse, audit.
- Add the data stores each process reads and writes.
- Check that the inputs and outputs of Level 1 match Level 0.

**Output:** DFD Level 0 and Level 1.

**Tools:** Mermaid or draw.io.

**Done when:** No process without an input and an output, and no data store without a reader and a writer.

**For PCMS:** Key flows: company details go in through staff, the profile snapshot goes into each application, offers feed the placement state, and every change feeds the audit store.

**When:** 2 Nov.

### Step 9: System architecture

**Purpose:** Fix the technical structure before coding, so the pieces fit.

**What to do:**

- Draw the layers: React client, Express API with Socket.io, MongoDB, email service, hosting.
- Show the request path: token check, role check, assignment-scope check, controller, audit write.
- Draw the deployment view: Atlas database, Node host for API and sockets, static host for the client.
- Fix the main decisions: REST plus Socket.io, JWT, MongoDB as the single source of truth.

**Output:** Architecture diagram and a half-page explanation.

**Tools:** Mermaid or draw.io.

**Done when:** You can explain what happens, layer by layer, when a coordinator updates a queue status.

**For PCMS:** Redraw the draft in synopsis section 14 cleanly. Socket updates are sent only after the REST action is saved and audited.

**When:** 2 Nov.

### Step 10: State and sequence modelling

**Purpose:** Pin down the allowed status changes and the order of calls for the hard flows.

**What to do:**

- State diagrams: Application (Applied, Shortlisted, InRound, Selected, Rejected, Withdrawn, NoShow; Eligible is computed and not stored), Offer (Selected, OfferLetterReceived, Accepted, Declined, CancelledByCompany), Drive (Draft, Open, Closed, InProgress, Completed), Queue entry (Not arrived, Called to waiting room, Ongoing, Completed, Absent).
- Sequence diagrams: apply with eligibility check, offer resolution with the fallback, and a queue update with the socket broadcast.
- Mark who may trigger each transition.

**Output:** 3 to 4 diagrams.

**Tools:** Mermaid or draw.io.

**Done when:** Every transition is either allowed or rejected by a rule that you can test.

**For PCMS:** These diagrams become your test cases in step 22.

**When:** 2 Nov.

### Step 11: Database design

**Purpose:** Decide the collections, fields and relations. This step blocks coding, so finish it first.

**What to do:**

- Turn entities from the requirements into collections.
- Choose embedding or references: embed statusHistory, rounds and targets; reference users, drives and companies.
- Add indexes: unique email, unique student and drive on Application, plus drive, status and department lookups.
- Keep departments, programmes and categories as editable records referenced by ID, with no fixed enums.
- Draw the ER diagram and plan the seed data.

**Output:** ER diagram and Mongoose schemas.

**Tools:** Mermaid or draw.io; Mongoose.

**Done when:** Every field in the requirements has a home, and each query in the API list has an index or a reason not to.

**For PCMS:** Collections: User, Department, Programme, Category, Session, StudentProfile, Company, Drive (with targets), PolicyRule, Application (with history, snapshot and review), Offer, Debarment, CoordinatorAssignment, InterviewRound, Panel, QueueEntry, Notification, InterviewExperience, TrainingSession, AuditLog.

**When:** 2 Nov evening, finished on the morning of 3 Nov.

### Step 12: API design

**Purpose:** Agree the contract between the client and the server.

**What to do:**

- List routes per module with method, path, who may call it, and the scope check.
- Fix conventions: nouns in paths, standard status codes, pagination, and one error format (code, message, details).
- Write a request and response example for the hard routes (eligibility preview, apply, offers).
- List the socket events.

**Output:** Route list and a Postman collection that grows as you build.

**Tools:** Markdown table, Postman.

**Done when:** The frontend can be built against the list without asking the backend what a route returns.

**For PCMS:** Groups: auth, organization, users and assignments, students, companies and drives, applications, offers, debarments, interviews, notifications, analytics, audit, support. Socket events: queue:updated, panel:updated, notification:new.

**When:** Outline on the morning of 3 Nov. Details added per feature.

### Step 13: UI/UX design

**Purpose:** Decide how each role moves through the app before building screens.

**What to do:**

- List the screens per role and the menu for each role.
- Sketch low-fidelity wireframes for the 6 key screens on paper or Excalidraw.
- Choose a component library and reuse the same patterns: tables, forms, status badges, empty and error states.
- Make the student screens mobile-friendly, and keep forms labelled with clear errors.

**Output:** Screen list and wireframes. No full Figma design.

**Tools:** Paper, Excalidraw, a component library (for example shadcn/ui or Material UI).

**Done when:** Each role can complete its main task by following the wireframes.

**For PCMS:** Key screens: student dashboard with drive eligibility and reasons, PO drive creation with targets, coordinator verification and results, queue board, analytics, admin structure and policy settings.

**When:** 3 to 4 Nov. Sketch each screen just before building it.

## Stage C: Plan and setup (steps 14 to 17)

Fix the tools, create the project, and build the base every feature depends on.

### Step 14: Technology choice and project plan

**Purpose:** Fix the tools and the schedule, and agree how you work.

**What to do:**

- Confirm the stack and versions: Node LTS, Express, MongoDB with Mongoose, React with Vite, Tailwind, a component library, Socket.io, Nodemailer.
- Fix tooling: Git, ESLint and Prettier, Postman, Jest and Supertest.
- Write the plan with dates, risks and the definition of done for a feature.
- Decide how to use Cursor: it writes routine code, and you write and review rules, permissions and scope.

**Output:** Stack table and this plan.

**Tools:** This document.

**Done when:** Everyone knows the stack, the dates and the cut order.

**For PCMS:** Done. Never cut: the rules engine, roles and scope, applications and offers, the audit log, and the queue.

**When:** Done.

### Step 15: Project setup

**Purpose:** Create a clean base so later work is fast and safe.

**What to do:**

- Create a private GitHub repo with a README and a .gitignore.
- Create folders. server: src with config, models, middleware, routes, controllers, services, utils and tests. client: src with api, components, pages, hooks and context.
- Add .env.example, scripts for dev and test, ESLint and Prettier.
- Create a MongoDB Atlas cluster, add a database user, and allow your IP.
- Add the Cursor rules file with the project rules and the policy settings (see Appendix B).
- Add a health endpoint, then make the first commit.

**Output:** Running skeleton of client and server, first commit.

**Tools:** Git, Node, Atlas, Cursor.

**Done when:** Both apps start with one command and the health endpoint answers from a database-connected server.

**For PCMS:** The skeleton is deployed on 4 Nov so deployment problems appear early (step 27).

**When:** 3 Nov.

### Step 16: Database and backend foundation

**Purpose:** Build the shared base that every feature uses.

**What to do:**

- Database connection and a config loader that reads environment variables.
- A global error handler, an async wrapper, a standard response and error format, and a simple logger.
- Zod (or Joi) validation middleware.
- All Mongoose models with indexes.
- The audit helper: audit(actor, action, entity, before, after, reason).
- The policy settings loader, so rules read values from data.
- A seed script skeleton.

**Output:** Models, middleware, helpers, seed skeleton.

**Tools:** Express, Mongoose, Zod.

**Done when:** The seed script runs and a wrong request returns the standard error format.

**For PCMS:** The audit helper is used from the very first feature, so you never have to retrofit it.

**When:** 3 Nov.

### Step 17: Authentication and authorization

**Purpose:** Make sure every person sees and does only what they are allowed to.

**What to do:**

- Register (students) and admin-created accounts (PO, coordinators, volunteers).
- Login with bcrypt-hashed passwords and a JWT with an expiry.
- Middleware: authenticate, requireRole, and requireAssignment(drive, function) for scope.
- Basic password reset and a rate limit on login.
- Write tests proving that each role is blocked from other roles' routes and outside its assignment.

**Output:** Auth module, middleware and tests.

**Tools:** jsonwebtoken, bcrypt, express-rate-limit, Jest and Supertest.

**Done when:** Scope-blocking tests pass, including a coordinator denied on a drive they are not assigned to.

**For PCMS:** This is a showpiece for the viva. Demo scenario 9 depends on it.

**When:** 3 to 4 Nov.

## Stage D: Development (steps 18 to 21)

Build features one at a time, then connect and extend them.

### Step 18: Feature development, one at a time

**Purpose:** Build the modules in a safe order and finish each completely.

**What to do:**

- For every feature, repeat: requirement lines, API with validation, test, screen, connect, manual check, audit entries, commit.
- Order: structure, students, drives, rules and applications, offers and debarment, interviews, analytics, support modules.
- A feature is done only when the API, the screen and the test all work.
- Ask Cursor for routine parts, and review every change for rules, permissions and scope before accepting it.

**Output:** Working modules, committed daily.

**Tools:** Cursor, Postman, Git.

**Done when:** The day's "done when" line in the schedule is true.

**For PCMS:** Scheduled across 4 to 12 Nov. Keep a feature list on one page and tick items off.

**When:** 4 to 12 Nov.

### Step 19: Frontend development

**Purpose:** Build the screens that let each role use the features.

**What to do:**

- Layout and a role-based menu.
- An API client that attaches the token and handles errors in one place.
- Forms with validation, tables with filters and pagination, status badges, and loading, empty and error states.
- Student views that show eligibility results with reasons.
- The queue board and its socket client.

**Output:** React screens for all roles.

**Tools:** React, Vite, Tailwind, a component library.

**Done when:** Each role can finish its main task through the UI without Postman.

**For PCMS:** Build screens right after their APIs, in the same day.

**When:** Alongside step 18.

### Step 20: Integration

**Purpose:** Make the client and server work together under real conditions.

**What to do:**

- Set CORS, environment URLs, and a shared error format.
- Run each real flow through the UI end to end.
- Fix any mismatch between the frontend and the API.
- Check roles through the UI, not only through Postman.
- Make sure the seed data supports every demo flow.

**Output:** A system that works end to end.

**Tools:** Browser, Postman.

**Done when:** All demo scenarios run through the UI.

**For PCMS:** Do small integration checks daily and the full pass on 13 Nov.

**When:** Continuous; main pass on 13 Nov.

### Step 21: Advanced features

**Purpose:** Add the features that need extra technology.

**What to do:**

- Socket.io: JWT handshake, rooms per drive and panel, events after saved actions, and a refetch fallback if the connection drops.
- Email with Nodemailer: templates for drive, deadline and result; use a test inbox during development.
- Scheduled jobs for registration auto-close and the offer-choice fallback (node-cron), plus a check when a request arrives so nothing depends only on the job.
- CSV or Excel import for students and shortlists.
- Resume parsing with pdf-parse and a keyword dictionary.
- Charts for analytics.

**Output:** Real-time queue, email, scheduled rules, imports, charts.

**Tools:** Socket.io, Nodemailer, node-cron, a CSV parser, pdf-parse, Recharts.

**Done when:** Two browsers see a queue change instantly, and an offer falls back by joining date after the deadline.

**For PCMS:** The database stays the source of truth. The socket only broadcasts what was already saved.

**When:** 6 to 11 Nov, with real-time on 10 Nov.

## Stage E: Testing (steps 22 to 26)

Check correctness, security, speed, and real-user usability.

### Step 22: Unit testing

**Purpose:** Prove that the rules behave exactly as decided.

**What to do:**

- Write one test per engine rule: declaration, semesters completed, debarment, verified profile, company criteria, blocking, dream exception, internship, cancelled offer, and fallback.
- Test the helper functions and the offer resolution.
- Use test data builders so tests stay short.
- Aim for close to full coverage of the engine.

**Output:** Jest test suite.

**Tools:** Jest.

**Done when:** All engine tests pass and each rule from the rules table has a test.

**For PCMS:** Write the engine as a pure function evaluate(student, drive, target, policy). It is easy to test and easy to explain in the viva.

**When:** 7 to 8 Nov, then ongoing.

### Step 23: Integration and system testing

**Purpose:** Test whole flows across the API and the database.

**What to do:**

- Write API tests with Supertest and an in-memory MongoDB.
- Turn the 11 demo scenarios into end-to-end tests or a manual checklist.
- Test roles and scope on every route.
- Run the whole set before every deploy.

**Output:** Integration tests and a manual checklist per role.

**Tools:** Supertest, mongodb-memory-server, Postman.

**Done when:** All 11 scenarios pass on the deployed site.

**For PCMS:** Scenarios are listed in Appendix C.

**When:** 13 Nov.

### Step 24: Security testing and hardening

**Purpose:** Remove obvious weaknesses before anyone else finds them.

**What to do:**

- Validate input on every route, and sanitize against NoSQL injection.
- Use helmet, a CORS allowlist, and rate limits.
- Keep secrets in environment variables and never in the repo.
- Limit file uploads (PDF only, size cap).
- Check that error messages do not leak internals.
- Audit the route table: every route has an auth and scope check.
- Run npm audit and update risky packages.

**Output:** Hardened API and a short security checklist for the report.

**Tools:** helmet, express-rate-limit, express-mongo-sanitize, npm audit.

**Done when:** The checklist is complete and no route is unprotected by mistake.

**For PCMS:** Do the checks while building. Use 13 Nov for a final pass.

**When:** Ongoing; final pass on 13 Nov.

### Step 25: Performance testing

**Purpose:** Check that the app stays fast with realistic data.

**What to do:**

- Seed a larger data set (for example 500 students and 20 drives).
- Run a light load test on login, the eligible list and analytics.
- Check indexes and add pagination where lists are slow.
- Test the sockets with 20 to 50 connected clients.

**Output:** A small table of results for the report.

**Tools:** autocannon or k6.

**Done when:** List endpoints answer in under about 500 ms on the seed data.

**For PCMS:** Keep it light. One table in the report is enough.

**When:** 13 Nov.

### Step 26: User acceptance testing

**Purpose:** Let real people try the system and tell you what confuses them.

**What to do:**

- Write a short task script for each role.
- Ask the coordinator or a volunteer to try the live site, or let classmates play the roles.
- Watch without helping, note where they get stuck, and fix the serious problems.
- Record the results for the report.

**Output:** Feedback notes and fixes.

**Tools:** The deployed site.

**Done when:** Each role completes its main tasks without help.

**For PCMS:** Real coordinator feedback also makes the report stronger.

**When:** 13 to 14 Nov.

## Stage F: Release and wrap-up (steps 27 to 30)

Deploy, document, and prepare to present.

### Step 27: Deployment

**Purpose:** Put the system online so it can be demonstrated anywhere.

**What to do:**

- Use a separate production database on Atlas.
- Deploy the API and Socket.io on a Node host that supports WebSockets, and the client on a static host.
- Set environment variables, CORS and HTTPS, then run the seed script on the live database.
- Smoke-test login, one drive flow and real-time.
- Note that free hosting may sleep; wake it before the demo.
- Keep a local copy as a backup, and redeploy the previous commit if something breaks.

**Output:** A live URL and demo logins.

**Tools:** MongoDB Atlas, a Node host, a static host.

**Done when:** The live site passes the smoke test from another device.

**For PCMS:** Deploy three times: a skeleton on 4 Nov, the full app on 10 Nov, the final version on 13 Nov.

**When:** 4, 10 and 13 Nov.

### Step 28: Documentation

**Purpose:** Make the project understandable and submittable.

**What to do:**

- README: setup steps, environment variables, seed logins, scripts.
- API documentation: the route table or an exported Postman collection.
- Report: synopsis, SRS, diagrams, schema, screenshots, test results, limitations and future work.
- A one-page user guide per role.
- Comments on the rules engine, and screenshots collected during the build.

**Output:** README, API docs, report, user guides.

**Tools:** Word or Google Docs, Postman.

**Done when:** Someone else can set up and run the project from the README alone.

**For PCMS:** Take screenshots as each feature is finished, so the final day is not spent on that.

**When:** Continuous; main writing on 14 Nov.

### Step 29: Demo and viva preparation

**Purpose:** Prepare to present the project clearly and defend it.

**What to do:**

- Write the demo script: the scenarios in order, about one minute each.
- Prepare demo accounts and a backup plan (local run, screenshots or a short video).
- Prepare a 2-minute explanation of the rules engine.
- Practice the viva questions, and practice the demo twice.

**Output:** Demo script and viva notes.

**Tools:** Synopsis section 20 (viva questions).

**Done when:** You can run the demo without looking at notes and answer the main questions.

**For PCMS:** Strongest moments to show: a blocked placed student, the dream exception, and a coordinator denied outside their assignment.

**When:** 14 Nov and the spare days.

### Step 30: Maintenance and monitoring

**Purpose:** Keep the system working after release. In industry this never ends.

**What to do:**

- Fix bugs, keep logs, take database backups, update dependencies.
- For the project, write it as future work in the report.

**Output:** A future-work section.

**Tools:** Logs, Atlas backups.

**Done when:** Not required for submission.

**For PCMS:** Future ideas: special categories such as mass recruiters, an alumni module, and WhatsApp integration.

**When:** After submission.

# Part 2: The 12-day schedule

Dates run from Monday 2 November (design day) to Saturday 14 November. Sunday 15 and Monday 16 November are spare days for delays only. Do not plan new features into them.

| **Date**     | **Day** | **Focus**                               | **Steps**                |
|--------------|---------|-----------------------------------------|--------------------------|
| Mon 2 Nov    | 0       | Design documents, start database design | 1 to 10, start 11        |
| Tue 3 Nov    | 1       | Setup and foundation                    | 11, 12, 15, 16, start 17 |
| Wed 4 Nov    | 2       | Roles, structure, skeleton deploy       | 13, 17, 18, 19, 27       |
| Thu 5 Nov    | 3       | Students                                | 18, 19                   |
| Fri 6 Nov    | 4       | Companies and drives                    | 18, 19                   |
| Sat 7 Nov    | 5       | Rules engine and applications           | 18, 19, 22               |
| Sun 8 Nov    | 6       | Offers and debarment                    | 18, 19, 21, 22           |
| Mon 9 Nov    | 7       | Drive day over REST                     | 18, 19                   |
| Tue 10 Nov   | 8       | Real-time and full deploy               | 21, 27                   |
| Wed 11 Nov   | 9       | Analytics and email                     | 21, 20                   |
| Thu 12 Nov   | 10      | Support modules                         | 18, 19, 21               |
| Fri 13 Nov   | 11      | Test and harden                         | 20, 23, 24, 25, 26, 27   |
| Sat 14 Nov   | 12      | Documentation and viva                  | 26, 28, 29               |
| 15 to 16 Nov | Spare   | Buffer for delays                       | Any                      |

## Day 0: Monday 2 November (design day, steps 1 to 10)

**Focus:** Finish the design documents. Step 11 (database design) starts tonight because Day 1 needs it.

**Tasks:**

- Confirm the synopsis and the P0 to P2 priorities (20 minutes).
- SRS-lite: Claude drafts, you review (about 1 hour).
- Use-case diagram (30 minutes), DFD level 0 and 1 (45 minutes), architecture diagram (30 minutes), state and sequence diagrams (1 hour).
- Start the ER diagram and the Mongoose schemas (about 1 hour), and the route outline if time allows.
- Prepare accounts: GitHub, MongoDB Atlas, Cursor Pro, and the hosting accounts.
- Send the remaining questions to the coordinator.

**Done when:** SRS draft, the diagrams and the ER draft exist. If something slips, the diagrams can finish in the evenings of 3 and 4 Nov because they are needed for the report, not for coding. The schemas cannot slip.

**Commit message:** docs: add SRS and design diagrams

## Day 1: Tuesday 3 November (setup and foundation)

**Focus:** Steps 11 and 12 finalized, 15, 16, and the start of 17.

**Tasks:**

- Morning: finalize the schemas and the route outline.
- Create the repo, folders, environment files, Atlas cluster and base packages. Add the Cursor rules file.
- Build the config, error handler, validation middleware, logger and all models.
- Build the audit helper and the policy settings loader.
- Register and login with JWT and bcrypt.

**Done when:** You can log in through Postman, the models exist, and the seed skeleton runs.

**Commit message:** feat: project setup, models, auth base

## Day 2: Wednesday 4 November (roles, structure, early deploy)

**Focus:** Steps 13, 17, the first part of 18 and 19, and a skeleton deployment (27).

**Tasks:**

- Role and assignment-scope middleware, with tests.
- Editable departments, programmes (duration and placement start) and categories.
- Create coordinators and volunteers, and write the seed script.
- Sketch the layout and menu wireframes. Build the React login, layout and role-based menus.
- Deploy the skeleton: login page and health check on the live hosts.

**Done when:** Seeded users log in and see only their own menus, one test proves scope blocking, and the live site answers.

**Commit message:** feat: roles, scope middleware, structure, skeleton deploy

## Day 3: Thursday 5 November (students)

**Focus:** Student module (steps 18 and 19).

**Tasks:**

- Placement session record and student profile.
- Season declaration (agree or do not agree).
- Coordinator verification, with the verified flag reset when marks change.
- Student CSV import.
- Student and coordinator screens.

**Done when:** A student fills the profile, accepts the declaration, and a coordinator verifies it.

**Commit message:** feat: student profile, declaration, verification

## Day 4: Friday 6 November (companies and drives)

**Focus:** Drive module.

**Tasks:**

- Companies and drives with targets and per-target criteria.
- Dream flag (admin only), publish, and criteria lock after publishing.
- Registration window that closes automatically (lazy check plus scheduled job).
- PO drive screens and the student drive list.

**Done when:** A PO creates a cross-category drive, and registration opens and closes on time.

**Commit message:** feat: companies, drives, targets, registration window

## Day 5: Saturday 7 November (rules engine and applications)

**Focus:** The core of the project.

**Tasks:**

- Engine as a pure function with one test per rule.
- Eligibility preview with reasons.
- Apply and withdraw, the pipeline with status history, and the profile snapshot.
- Basic in-app notifications.
- Student drive screen that shows the result and the reasons.

**Done when:** All engine tests pass, and demo scenarios 1, 2, 7 and 8 work.

**Commit message:** feat: rules engine, applications, notifications

## Day 6: Sunday 8 November (offers and debarment)

**Focus:** Result handling.

**Tasks:**

- Record shortlists and results, with CSV import. The first shortlist moves the drive to InProgress automatically.
- Round attendance and no-show handling.
- Offers: record, choose, decline, cancel, and the earliest-joining-date fallback with the scheduled job.
- Debarment proposals with PO confirm, change or waive.
- Coordinator screens for results and offers.

**Done when:** Demo scenarios 3 to 6 work.

**Commit message:** feat: results, offers, fallback, debarment

## Day 7: Monday 9 November (drive day over REST)

**Focus:** Interview coordination without real-time first.

**Tasks:**

- Function-based coordinator and volunteer assignments.
- Interview rounds, panels, and queue entries with the status flow.
- Queue board and the volunteer view.
- Scope checks so volunteers only reach their own panel.

**Done when:** A coordinator runs a panel, and a volunteer updates statuses only within their assignment.

**Commit message:** feat: assignments, rounds, panels, queue

## Day 8: Tuesday 10 November (real-time and full deploy)

**Focus:** Step 21 real-time and step 27 deployment.

**Tasks:**

- Socket.io with the JWT handshake, rooms per drive and panel, and events after saved actions.
- A refetch fallback if the connection drops.
- Live student status screen.
- Deploy the full app and run the seed on the live database.

**Done when:** Two browsers on the live site see queue changes instantly.

**Commit message:** feat: socket.io real-time, full deploy

## Day 9: Wednesday 11 November (analytics and email)

**Focus:** Insight and communication.

**Tasks:**

- Scoped analytics queries and charts.
- Email with Nodemailer and the remaining notification triggers.
- A basic audit log viewer.
- A small integration pass over the work so far.

**Done when:** Dashboards match the seed data, and an email arrives when a drive opens.

**Commit message:** feat: analytics, email, audit viewer

## Day 10: Thursday 12 November (support modules)

**Focus:** Three thin slices, in this order of value: interview experiences, resume and job match, training.

**Tasks:**

- Interview experiences with moderation (about half a day).
- Resume upload, parse and job match (about half a day).
- Training sessions with registration and attendance (about 2 hours).

**Done when:** Each of the three works end to end, even if simple.

**Commit message:** feat: support modules

## Day 11: Friday 13 November (test and harden)

**Focus:** Steps 20, 23, 24, 25 and the start of 26.

**Tasks:**

- Full integration pass through the UI.
- Integration tests for roles and the 11 scenarios.
- Security checklist and rate limits on every route.
- Light load test.
- Bug fixing and UI polish.
- Final seed data, redeploy, and the first user test.

**Done when:** All 11 scenarios pass on the live site.

**Commit message:** fix: hardening, tests, final seed

## Day 12: Saturday 14 November (documentation and viva)

**Focus:** Steps 26, 28 and 29.

**Tasks:**

- Finish the report: synopsis, SRS, diagrams, schema, screenshots, test and load results, limitations, future work.
- README with demo logins.
- Demo script and a full run on the live site.
- Prepare the backup demo and practice the viva questions.

**Done when:** Someone can run the project from the README, and you can run the demo twice without notes.

**Commit message:** docs: report, README, demo script

## Daily routine

- Start of day: write the 2 or 3 tasks for the day.
- For each feature: requirement lines, API with validation, test, screen, connect, manual check.
- Before accepting any Cursor change: check rules, permissions, scope and audit entries.
- End of day: commit and push, and check that the day's "done when" line is true.

## Checkpoints

| **End of** | **Check**                                              | **If it is not true**                                                 |
|------------|--------------------------------------------------------|-----------------------------------------------------------------------|
| Day 2      | Login and scope blocking work and the skeleton is live | Fix before anything else, since every module depends on it            |
| Day 5      | Engine tests pass and apply works                      | Drop the support modules on Day 10 and use the time to catch up       |
| Day 8      | Full app deployed and the queue is real-time           | Keep the REST queue with refetch and move Socket.io to the spare days |
| Day 10     | All modules exist                                      | Stop building. Use Days 11 and 12 for testing and documents only      |

## If you fall behind: cut in this order

- 1\. Training sessions
- 2\. Resume and job match
- 3\. Interview experiences
- 4\. Email (keep in-app notifications only)
- 5\. Analytics charts (show plain numbers)

Never cut: the rules engine, roles and scope, applications and offers, the audit log, and the interview queue.

# Appendix A: Folder structure

| **Path**                     | **Contents**                                                                     |
|------------------------------|----------------------------------------------------------------------------------|
| server/src/config            | Environment loader, database connection, policy settings loader                  |
| server/src/models            | Mongoose schemas                                                                 |
| server/src/middleware        | auth, requireRole, requireAssignment, validate, error handler, rate limit        |
| server/src/routes            | One route file per module                                                        |
| server/src/controllers       | Request handlers, thin                                                           |
| server/src/services          | Business logic: rulesEngine, offers, debarments, notifications, analytics, audit |
| server/src/sockets           | Socket.io setup, rooms, events                                                   |
| server/src/jobs              | Scheduled jobs: registration close, offer fallback                               |
| server/src/utils             | Helpers and the response and error format                                        |
| server/tests                 | Unit tests (engine) and integration tests                                        |
| server/scripts               | Seed script                                                                      |
| client/src/api               | API client with token and error handling                                         |
| client/src/components        | Shared components: tables, forms, badges                                         |
| client/src/pages             | Screens grouped by role                                                          |
| client/src/hooks and context | Auth context, socket hook, data hooks                                            |
| docs                         | SRS, diagrams, API list, report drafts                                           |

# Appendix B: Cursor rules file (starter)

Put these points in a rules file in the repo root so Cursor follows them on every request.

- Stack: Node.js, Express, MongoDB with Mongoose, React with Vite, Tailwind. No other frameworks.
- Every route must have authentication, a role check and, where a drive is involved, an assignment-scope check.
- Departments, programmes and categories are database records referenced by ID. Never use fixed enums for them.
- Policy values (one offer, dream mode, internship blocking, choice deadline, debarment length, registration window, criteria lock) come from settings, never from constants in code.
- Eligibility is a pure function evaluate(student, drive, target, policy) that returns status and reasons. Do not put rule logic in controllers.
- A student with an active offer (any offer not cancelled) is blocked from normal drives. Dream drives stay open. Running applications continue.
- Every status change appends to the status history and writes an audit entry with actor, before, after and reason.
- Nobody may change the status of their own record.
- Validate all input with Zod. Return errors in one format: code, message, details.
- Socket events are emitted only after the REST action is saved and audited. The database is the source of truth.
- Send the token in the Authorization Bearer header, never in cookies. Never read role, status, verified or isFinal from a request body.
- Set trust proxy on the server. Configure CORS for both Express and Socket.io from the CLIENT_URL setting.
- Time-based rules (registration closing, offer-choice fallback) must also run as a check on every request, not only in a scheduled job.
- Allowed status changes come from the transition maps in the state and sequence model. Anything else returns 409.
- The student id in routes and in studentId fields is the student's user id.
- Write a test for every new rule. Do not remove or weaken existing tests.

# Appendix C: Demo and test scenarios

- 1\. A selected student is blocked from a normal drive but can apply to a dream drive.
- 2\. An application already in progress continues after a selection.
- 3\. With two offers and no choice by the deadline, the earliest joining date wins.
- 4\. A student who declines an offer stays placed and blocked.
- 5\. A company cancelling an offer unblocks the student.
- 6\. Withdrawing mid-process proposes a debarment that the PO confirms.
- 7\. An unverified profile returns Requires Review.
- 8\. Registration closes automatically at the deadline.
- 9\. A coordinator is denied access outside their assignment.
- 10\. One cross-category drive shows different criteria for technical and management students.
- 11\. A queue status change reaches a second authorized screen in real time.

# Appendix D: Definition of done for a feature

- The requirement line is written and the behaviour matches it.
- The API validates input and checks role and scope.
- At least one test passes, and tests for new rules pass.
- The screen works with loading, empty and error states.
- Status changes are in the history and the audit log.
- A seed example exists so the feature can be demonstrated.
- The code is reviewed and committed with a clear message.
