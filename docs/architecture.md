# System Architecture (Step 9)

**Project:** PCMS
**Based on:** `srs.md`, `use_cases.md`, `dfd.md` and the final synopsis (sections 13 to 17).

This file explains how the system is built: the layers, the components, how a request travels, how real-time works, how it is deployed, and why each technology was chosen. Diagrams are Mermaid. Paste each block into mermaid.live to preview it.

---

## 1. Architecture at a Glance

PCMS is a **three-tier web application with a real-time channel**:

1. **Client:** a React single-page app, served as static files.
2. **Server:** one Node.js and Express application that holds the REST API, the Socket.io server and the scheduled jobs. It is a modular monolith, which is the simplest design that fits a 12-day build.
3. **Database:** MongoDB Atlas. MongoDB is the single source of truth.

**Design principles**
- **Thin controllers, fat services.** Business logic lives in services, never in routes or controllers.
- **Pure rules engine.** Eligibility is a function of its inputs with no database access of its own, so it is easy to test.
- **Database first, then broadcast.** A change is validated, saved and audited. Only then is it sent to other screens.
- **Policy as data.** Rules values come from the settings, not from code.
- **Scope on every route.** Authentication, role and assignment checks run before any controller.
- **No hidden dependencies on timers.** Anything a scheduled job does must also happen when a request arrives.

---

## 2. Layered Architecture

```mermaid
flowchart TB
  classDef client fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef server fill:#e6f4ea,stroke:#188038,color:#111
  classDef data fill:#fef7e0,stroke:#b06000,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111

  subgraph CLIENT["Client: React + Vite + Tailwind (static host)"]
    UI["Role-based pages"]:::client
    AC["Auth context<br/>(token, role)"]:::client
    API["API client<br/>(Bearer token, error handling)"]:::client
    SC["Socket client<br/>(live queue and notifications)"]:::client
    CH["Charts (Recharts)"]:::client
  end

  subgraph SERVER["Server: Node.js + Express (API host)"]
    MW["Middleware<br/>helmet, CORS, rate limit, authenticate,<br/>role, assignment scope, validate"]:::server
    RT["Routes"]:::server
    CT["Controllers (thin)"]:::server
    SV["Services<br/>offers, debarments, applications,<br/>notifications, analytics, audit, imports, resume"]:::server
    EN["Rules engine<br/>(pure function)"]:::server
    PC["Policy cache<br/>(refreshed on save)"]:::server
    SK["Socket.io server"]:::server
    JB["Scheduled jobs<br/>(registration close, offer fallback)"]:::server
    MD["Mongoose models"]:::server
  end

  DB[("MongoDB Atlas")]:::data
  MAIL["SMTP email service"]:::ext

  UI --> AC
  UI --> API
  UI --> SC
  UI --> CH
  API -->|"HTTPS, JSON"| MW
  SC -->|"WebSocket"| SK
  MW --> RT --> CT --> SV
  SV --> EN
  EN --> PC
  SV --> MD
  SK --> MD
  JB --> SV
  MD --> DB
  SV -->|"email"| MAIL
  SV -->|"emit after save"| SK
```

### 2.1 Layer rules (the dependency direction)

| Layer | May call | Must not |
| --- | --- | --- |
| Routes | Middleware, controllers | Contain logic |
| Controllers | Services | Query the database directly, contain rule logic |
| Services | Engine, models, other services, socket emitter | Read the HTTP request object |
| Rules engine | Nothing (inputs only) | Read or write the database, send events |
| Models | MongoDB | Contain business rules |
| Socket handlers | Services, models (for scope checks) | Change shared state without going through a service |
| Jobs | Services | Hold their own copy of the logic |

---

## 3. Components and Module Map

| Module | Client pages | API route group | Main service | Collections |
| --- | --- | --- | --- | --- |
| Authentication and roles | Login, register, accounts | `/api/auth`, `/api/users`, `/api/assignments` | authService, assignmentService | User, CoordinatorAssignment |
| Organization and policy | Structure, session, policy settings | `/api/org`, `/api/sessions`, `/api/policy` | orgService, policyService | Department, Programme, Category, Session, PolicyRule |
| Student profile | Profile, declaration, verification, import | `/api/students` | studentService, importService | StudentProfile |
| Drives | Drive list, drive editor, drive detail | `/api/companies`, `/api/drives` | driveService | Company, Drive |
| Rules engine | Eligibility preview | `/api/drives/:id/eligibility` | rulesEngine | reads several |
| Applications and offers | My applications, results, offers, debarments | `/api/applications`, `/api/offers`, `/api/debarments` | applicationService, offerService, debarmentService | Application, Offer, Debarment |
| Interview coordination | Rounds, panels, queue board, volunteer screen | `/api/interviews` + sockets | interviewService | InterviewRound, Panel, QueueEntry |
| Notifications | Notification bell and list | `/api/notifications` | notificationService | Notification |
| Audit | Audit viewer | `/api/audit` | auditService | AuditLog |
| Analytics | Dashboards | `/api/analytics` | analyticsService | reads several |
| Resume and match | Resume page | `/api/resume` | resumeService | StudentProfile (skills) |
| Interview experiences | Submit, moderate, browse | `/api/experiences` | experienceService | InterviewExperience |
| Training | Sessions, registration | `/api/training` | trainingService | TrainingSession |

Also: `GET /api/health` (no authentication) reports that the server and database are up.

**Offer and student routes:** `GET /api/students/:userId/offers` lists a student's offers (the student, or staff in scope). `PUT /api/offers/:id/status` changes an offer status and is checked against the offer transition map. `POST /api/offers/choose` records the student's choice among offers, and `POST /api/offers/:id/override` lets a coordinator override the final offer with a reason. In every `/api/students/:userId` route, and in every `studentId` field, the id is the student's user id.

---

## 4. Request Path (every API call)

```mermaid
flowchart LR
  classDef step fill:#e6f4ea,stroke:#188038,color:#111
  classDef bad fill:#fce8e6,stroke:#c5221f,color:#111

  A["Request"] --> B["helmet, CORS,<br/>rate limit"]:::step
  B --> C["Parse and sanitize<br/>body"]:::step
  C --> D{"Valid token?"}
  D -- "no" --> X1["401"]:::bad
  D -- "yes" --> E{"Role allowed?"}
  E -- "no" --> X2["403"]:::bad
  E -- "yes" --> F{"Drive route?<br/>Assigned to this<br/>drive and function?"}
  F -- "no" --> X3["403"]:::bad
  F -- "yes" --> G{"Input valid?<br/>(Zod)"}
  G -- "no" --> X4["400"]:::bad
  G -- "yes" --> H["Controller"]:::step
  H --> I["Service"]:::step
  I --> J["Engine and<br/>models"]:::step
  J --> K["Audit entry<br/>for changes"]:::step
  K --> L["Response"]:::step
  L --> M["Emit socket event<br/>if needed"]:::step
```

A global error handler converts any thrown error into one format: `{ code, message, details }`. In production it never returns stack traces.

---

## 5. Real-Time Design

```mermaid
flowchart LR
  classDef step fill:#e6f4ea,stroke:#188038,color:#111
  classDef bad fill:#fce8e6,stroke:#c5221f,color:#111

  V["Volunteer taps<br/>new status"] --> R["REST call"]:::step
  R --> A{"Assigned to<br/>this panel?"}
  A -- "no" --> X["403"]:::bad
  A -- "yes" --> U["Atomic update<br/>with current-status check"]:::step
  U --> L["Write audit entry"]:::step
  L --> E["Emit queue:updated<br/>to the panel and drive rooms"]:::step
  E --> C1["Coordinator screens"]:::step
  E --> C2["Student sees own status"]:::step
```

**Rules**
1. The socket **handshake verifies the token**. A client may join a room only if its role and assignment allow it. Student sockets join only their own user room.
2. Rooms: `drive:<id>`, `panel:<id>` and `user:<id>`.
3. Clients **never change shared state over the socket**. They call the REST API, and the server emits afterwards.
4. The update uses `findOneAndUpdate` with the expected current status in the filter, so two simultaneous updates cannot corrupt the queue. The loser gets a conflict response and refreshes.
5. If the socket drops, the screen **refetches** on reconnect, and a slow refetch also runs every few seconds while the board is open.
6. Socket.io has its own CORS setting, which must allow the client address, separately from Express.

---

## 6. Scheduled Work and the Lazy-Check Rule

Two behaviours depend on time: **registration closing** and the **offer-choice fallback**. Free hosts sleep, so a timer alone can miss them.

| Behaviour | Scheduled job | Lazy check (always applied) |
| --- | --- | --- |
| Registration closes | Every few minutes, mark drives Closed when the deadline has passed | Every apply or read of a drive compares the deadline with the current UTC time and treats the drive as closed |
| Offer-choice fallback | Every few minutes, resolve students whose deadline has passed | Every read or write of a student's offers resolves an expired choice first |
| Debarment proposals | Created at the moment of withdrawal or no-show | Not time-based |

The job and the lazy check call the **same service function**, so the logic exists once. Deadlines are stored in UTC and shown in IST.

---

## 7. Deployment Architecture

```mermaid
flowchart LR
  classDef host fill:#e8f0fe,stroke:#1a73e8,color:#111
  classDef data fill:#fef7e0,stroke:#b06000,color:#111
  classDef ext fill:#fff4e5,stroke:#e8710a,color:#111

  B["User browser<br/>(laptop or phone)"]
  S["Static host<br/>React build<br/>(SPA rewrite to index.html)"]:::host
  A["Node host<br/>Express + Socket.io + jobs<br/>(WebSocket support)"]:::host
  D[("MongoDB Atlas<br/>production cluster")]:::data
  M["SMTP provider"]:::ext
  L["Developer laptop<br/>local backup: client + server<br/>+ local MongoDB or dev cluster"]:::ext

  B -->|"HTTPS: load app"| S
  B -->|"HTTPS: REST with Bearer token"| A
  B -->|"WSS: live queue"| A
  A -->|"TLS"| D
  A -->|"SMTP"| M
  L -. "Plan B for the demo" .-> B
```

### 7.1 Environments

| Environment | Client | Server | Database | Purpose |
| --- | --- | --- | --- | --- |
| Local | Vite dev server | `npm run dev` | Local MongoDB or a dev Atlas cluster | Daily development and the demo backup |
| Production | Static host | Node host with WebSocket support | Atlas production cluster (separate from dev) | Live demo |

### 7.2 Configuration (environment variables)

| Variable | Where | Notes |
| --- | --- | --- |
| `NODE_ENV` | Server | `production` on the host |
| `PORT` | Server | Provided by the host |
| `MONGODB_URI` | Server | Dedicated database user with only the rights it needs |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Server | Long random secret |
| `CLIENT_URL` | Server | Used for both the Express and the Socket.io CORS allowlist |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Server | Email |
| `POLICY_CACHE_TTL_SECONDS` | Server | Safety expiry for the policy cache |
| `VITE_API_URL`, `VITE_SOCKET_URL` | Client | Baked in **at build time**, so set them before building |

A `.env.example` with placeholder names is committed. The real `.env` is in `.gitignore` before the first commit.

### 7.3 Deployment details that decide whether the demo works

- Set `trust proxy` in Express behind the host's proxy, otherwise the login rate limit sees every user as one address.
- Send the token in the `Authorization: Bearer` header, not in cookies, because the client and the API are on different domains.
- Add a single-page-app rewrite rule on the static host so a page refresh does not give 404.
- Allow the host's addresses to reach Atlas. For a student project, "allow from anywhere" is acceptable only with a strong database password and a least-privilege user.
- Parse resumes in memory, because the host's disk is wiped on restart.
- Free hosts sleep. Open the health URL a few minutes before the demo.
- Keep the local copy running as Plan B in case the venue network blocks WebSockets.

---

## 8. Cross-Cutting Design

### 8.1 Security architecture

| Concern | Control |
| --- | --- |
| Authentication | bcrypt password hashes, JWT with expiry, token in the Authorization header |
| Authorization | Role check, then assignment-scope check for drive routes, then ownership checks for student data |
| Mass assignment | Role and status fields are never taken from the request body |
| Injection | Zod validation on every route, schema types enforced, request sanitizing for NoSQL operators |
| Transport and headers | HTTPS, helmet, CORS allowlist (Express and Socket.io), login rate limit |
| Secrets | Environment variables only, `.env` ignored by Git, none in history |
| Errors | One format, no stack traces in production |
| Files | PDF only, size cap, parsed in memory |
| Audit | Append-only log with no edit or delete route |
| Dependencies | `npm audit` before release |

### 8.2 Caching and indexing

- **Policy settings** are cached in server memory. The cache is **refreshed whenever a setting is saved**, and expires after a short time as a safety net, so a changed rule takes effect without a restart.
- **Never cached:** queue entries, offers, applications and anything that must be current.
- No Redis. It adds a service and bugs for no gain at this size.
- **Indexes** (defined in the models): unique email, unique student and drive on Application, drive and status on Application, student on Offer, panel and status on QueueEntry, user and read flag on Notification, entity and time on AuditLog, student and status on Debarment, session and status on Drive.

### 8.3 Concurrency and consistency

- Status changes use atomic updates with the expected current status in the filter.
- Offers for one student are changed through one service function so that the blocking and the choice logic see a consistent state.
- A unique index prevents a duplicate application.

### 8.4 Time

All dates are stored as UTC. The client shows them in IST. A deadline typed in IST is converted to UTC before saving.

### 8.5 Validation, logging and errors

- Zod schemas sit next to each route group.
- A simple request logger records method, path, status and duration, but never passwords or tokens.
- The error handler maps known errors to a code and message, and everything else to a generic 500.

---

## 9. Technology Decisions

| Decision | Choice | Reason | Not chosen |
| --- | --- | --- | --- |
| API style | REST with JSON | Simple, testable with Postman, fits the module list | GraphQL (extra setup for no gain) |
| Database | MongoDB with Mongoose | Embedded history, targets and rounds fit documents, and the team knows it | A relational database (more schema work in 12 days) |
| Auth | JWT in the Authorization header | Works across different domains, stateless | Cookies (cross-site problems) |
| Real-time | Socket.io | Rooms, reconnects and fallbacks are built in | Raw WebSockets, Firebase |
| Frontend | React with Vite and Tailwind | Fast development, component libraries | Next.js (not needed) |
| Validation | Zod | One schema for types and checks | Manual checks |
| Charts | Recharts | React components | Chart.js (needs wrapping) |
| Email | Nodemailer over SMTP | Simple, provider-independent | Paid email APIs |
| Jobs | node-cron plus lazy checks | Enough at this size | A queue service (extra infrastructure) |
| Cache | In-memory for policy | No extra service, refreshed on change | Redis |
| Architecture | Modular monolith | One deployment, simple debugging | Microservices (far too heavy) |
| Resume parsing | pdf-parse with a keyword dictionary | No ML needed | A language model |

---

## 10. Failure Modes

| Situation | Effect | Handling |
| --- | --- | --- |
| Host is asleep | First request is slow | Wake it before the demo. Lazy checks cover missed jobs |
| WebSocket blocked on the network | No live updates | Screens refetch. Use the local copy as Plan B |
| Two people update one queue entry | One update loses | Atomic update rejects the second, which refreshes |
| Database unavailable | API errors | Generic error response, health endpoint reports it |
| Email provider fails | Email not sent | In-app notification still exists. Email failure is logged and does not roll back the action |
| Token expired | 401 | Client sends the user to login |
| Policy changed | Old cached value | Cache refreshes on save, short expiry as backup |
| Job missed a deadline | Late status change | Lazy check applies the correct state on the next request |

---

## 11. Quality Attributes

| Attribute | Related requirements | How the architecture delivers it |
| --- | --- | --- |
| Security | AUTH-5 to 8, NFR-1 to 5 | Layered middleware, scope checks, validation, header and CORS controls |
| Correctness | ENG-2, NFR-12 | Pure engine with one test per rule |
| Auditability | AUD-1, 2, NFR-13 | Audit write in the same service call as every status change |
| Reliability | NFR-8, 9 | Lazy checks, refetch fallback |
| Performance | NFR-6, 7 | Indexes, pagination, policy cache |
| Time correctness | DRV-12, NFR-10 | UTC storage |
| Maintainability | NFR-12 | Layer rules, services as the single home of logic |
| Deployability | NFR-14 | Environment-based config, separate production database, local backup |

---

## 12. Walk-Through: A Coordinator Updates a Queue Status

Done when you can explain this in your own words.

1. The coordinator's screen sends a REST request with the token in the header.
2. The server checks the headers and rate limit, parses the body, and verifies the token (401 if not).
3. It checks the role (403 if not allowed), then checks that the coordinator is assigned to this drive with the interview function (403 if not).
4. Zod checks the input (400 if invalid).
5. The controller passes the request to the interview service.
6. The service updates the queue entry atomically. The filter includes the current status, so a stale update fails.
7. The service writes an audit entry with who, before, after and time.
8. The service returns the response and emits `queue:updated` to the panel and drive rooms.
9. Other coordinators and the student see the change. If their connection had dropped, they see it after the next refetch.
