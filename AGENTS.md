# PCMS: instructions for the coding agent

Project: Intelligent Placement Cell Management Platform (MERN with Socket.io).
Read these instructions before every task. Keep changes small and do one task at a time.

## Source of truth (read the relevant ones before coding)

- `docs/synopsis.md`: rules, roles, data model (section 15), API outline (section 16), policy settings (section 8.6).
- `docs/srs.md`: numbered requirements (AUTH, ORG, STU, DRV, ENG, APP, NOT, AUD, INT, ANA, RES, EXP, TRN, NFR).
- `docs/state_sequence.md`: the ONLY allowed status changes (transition maps), plus sequence diagrams and test cases.
- `docs/architecture.md`: layers, module map, routes, request path, real-time design, deployment.
- `docs/security_and_deployment_blueprint.md`: security controls, indexes, caching, cloud traps.
- `docs/testing_roadmap.md`: the tests to write for each day.
- `docs/use_cases.md` and `docs/dfd.md`: context for who does what and where data flows.
- `docs/building_plan.md`: the day-by-day plan. Work only on the current day's task.

If two documents disagree, or a document disagrees with these instructions, stop and ask. Do not guess and do not invent fields, routes or statuses that are not in the documents.

## Stack

Backend: Node.js, Express, MongoDB with Mongoose, Zod, Socket.io, Nodemailer, node-cron, pdf-parse, multer (memory storage), bcryptjs, jsonwebtoken, helmet, express-rate-limit, Jest and Supertest, cors, dotenv, mongodb-memory-server, nodemon, cross-env, csv-parse.
Frontend: React with Vite (JavaScript), Tailwind CSS, react-router-dom, Recharts. Socket.io client comes on Day 8.
Do not add other frameworks or libraries without asking.Real-time: socket.io on the server (installed) and socket.io-client on the client (added on Day 8) and as a server devDependency for the socket tests only. Both use the same major version.

## Folder layout

- `server/index.js`: entry point. Creates the HTTP server and Socket.io and imports the Express app.
- `server/src/app.js`: exports the Express app (so tests can import it).
- `server/src/`: `config`, `models`, `middleware`, `routes`, `controllers` (thin), `services` (business logic, including `rulesEngine`), `sockets`, `jobs`, `utils`.
- `server/tests/` and `server/scripts/` (seed script).
- `client/src/`: `api`, `components`, `pages`, `hooks`, `context`.
- `docs/`: the documents above. Do not edit them.

## Rules

1. Every route has authentication, a role check and, where a drive is involved, an assignment-scope check.
2. Departments, programmes and categories are database records referenced by ID. Never use fixed enums for them.
3. Policy values (one offer, dream mode, internship blocking, choice deadline, debarment length, registration window, criteria lock, registration reopen) come from settings, never from constants in code.
4. Eligibility is a pure function `evaluate(student, drive, target, policy)` that returns status and reasons. It never reads or writes the database. Do not put rule logic in controllers.
5. A student with an active offer (any offer that is not CancelledByCompany) is blocked from normal drives. Dream drives stay open. Running applications continue.
6. Every status change appends to the status history and writes an audit entry with actor, before, after and reason.
7. Nobody may change the status of their own record.
8. Validate all input with Zod. Return errors in one format: `{ code, message, details }`. Successful responses use `{ data }`.
9. Socket events are emitted only after the REST action is saved and audited. MongoDB is the source of truth. Clients never change shared state over the socket.
10. Send the token in the `Authorization: Bearer` header, never in cookies. Never read role, status, verified or isFinal from a request body.
11. Set `trust proxy` on the server. Configure CORS for both Express and Socket.io from the `CLIENT_URL` setting. The Socket.io handshake verifies the same token.
12. Time-based rules (registration closing, offer-choice fallback) must also run as a check on every request, not only in a scheduled job.
13. Allowed status changes come from the transition maps in `docs/state_sequence.md`. Anything else returns 409.
14. The student id in routes and in `studentId` fields is the student's user id.
15. Store all dates in UTC. Convert deadlines entered in IST before saving.
16. Never cache queue entries, offers or applications. Policy settings are cached and refreshed whenever a setting is saved.
17. Write a test for every new rule. Do not remove or weaken existing tests.

## Working style

- Before coding, name the document sections you are following.
- Run `npm test` in `server/` after changes and report the result.
- Keep controllers thin and put logic in services.
- Never commit secrets. Never edit `.env`. Only `.env.example` holds placeholder keys.
- Do not run `git commit` or `git push`. The user commits from VS Code.

## Versions and conventions (added Day 2)
- Installed: Express 5, Mongoose 9, Zod 4, express-rate-limit 8, Jest 30. Use only syntax for these versions.
- Mongoose hooks are async functions or plain functions that throw; never use the next callback. Hooks do not run on updateOne or findOneAndUpdate, so load the document and call save().
- Zod 4: read errors from error.issues. Express 5: req.body can be undefined, never assign to req.query, use app.use for the not-found handler.
- Reuse the existing helpers: AppError helpers, asyncHandler, ok(), audit(), validate() (read input only from req.validated), authenticate.
- Tests run on an in-memory database that is emptied after every test. Each test creates what it needs. Reset caches and rate limiters in beforeEach.
- Test-only routes live in tests, never in the real app. Never run npm run seed.
- When a prompt names a decision (D1, D2, ...), read docs/decisions.md.

## Client conventions (added Day 2B)
- Plain JavaScript with function components and hooks. No TypeScript, no UI library, no axios. Style with Tailwind classes only.
- Every page uses the shared components in client/src/components/ui. Do not hand-style buttons, inputs, cards, tables, badges or modals inside pages.
- All server calls go through client/src/api/client.js. The token is sent only in the Authorization header. Never log tokens, passwords or request bodies.
- Never use dangerouslySetInnerHTML. Render text through JSX only.
- Menus and route guards only hide things. The server is the real guard.
- Every screen has a title, a loading state, an empty state ("Nothing here yet") and a clear error message.
- Every screen must be responsive and work at 375px (phone), 768px (tablet) and 1280px (laptop) wide. Build mobile-first with Tailwind breakpoints (base styles for phones, then md: and lg:).
- The page itself never scrolls sideways. Wide content (tables, long text, charts) scrolls inside its own container. Buttons and links are at least 40px tall, form inputs use text-base (16px) so phones do not zoom, forms are one column on phones, and dialogs fit the screen height and scroll inside.
- Do not create .env or .env.local files. Only client/.env.example holds placeholder names.
- Installed: React 19, Vite 8, Tailwind CSS 4 (use Tailwind 4 class names), react-router-dom 7, oxlint. Add socket.io-client on Day 8 only.

## Student module conventions (added Day 3)
- A student's id in routes and in studentId fields is the student's user id.
- departmentId and categoryId of a profile and of the student's user record are derived from the programme on the server. Never read them, or verified, verifiedBy, verifiedAt, role or declaration time, from a request body.
- Staff reach student records only through services/studentScopeService.js. Do not write scope checks anywhere else.
- Any URL stored from user input must be http or https (reject javascript: and other schemes).
- Responses that contain temporary passwords set Cache-Control: no-store, and the passwords are never logged or audited.

## Client conventions (added Day 3B)
- Show every date and time in IST (Asia/Kolkata) through client/src/utils/dates.js. Never convert to the browser's local time.
- Render a user-supplied link as a clickable anchor only after checking that it starts with http:// or https:// (add rel="noopener noreferrer" and target="_blank"); otherwise show it as plain text.
- Never put passwords, tokens or personal data into localStorage, sessionStorage, URLs or console output. Temporary passwords live only in component state.
- When unsure about a response shape, read the server code in server/src (do not change it).

## Drive module conventions (added Day 4)
- Drive status changes only through utils/transitions.js (DRIVE_TRANSITIONS). Every transition is one atomic update with the old status in the filter; a failed precondition is 409.
- Deadlines (registration open and close, the new close time on reopen) are full date and time values; no offset means IST; stored and compared in UTC. Functions take the current time as a parameter (now = new Date()) so tests can control it.
- Registration closing lives in ONE place (closeExpiredDrives and closeIfExpired in the drive service), used by the scheduled job and by request-time lazy checks. Never copy that logic.
- Automatic actions write audit entries with the system user (services/systemUser.js) as the actor.
- A target is addressed by its position (targetIndex). Every drive response that shows targets includes targetIndex, also when the targets are filtered by scope. The server derives a target's departmentId and categoryId from its programme.
- Drive visibility, ownership and target filtering live in services/driveAccess.js. Do not write role checks for drives anywhere else.
- Scheduled jobs start in index.js only, never in app.js or in tests.
- Scope service and driveAccess functions that read the database are async: always await them.

## Drive screen conventions (added Day 4B)
- Date and time inputs use type="datetime-local" (wall-clock text with no time zone). Never create a Date from that text. Convert only with toIstInputValue and istInputToIso in utils/dates.js, which work on the text and add +05:30 explicitly. Show every stored time through formatDateTime or formatDate.
- Status badges take their tone from utils/statusTones.js. Pages do not choose tones themselves.
- What a user may do with a drive is decided by utils/driveRights.js (same rules as the server). Buttons mirror those rules, but the server stays the authority: always show its message when it refuses.
- Coordinators and volunteers cannot call the companies or policy endpoints (403). Do not call them from screens those roles can open.
- The WhatsApp message is plain text built in the browser. Never put HTML or personal data in it.

## Engine conventions (added Day 5)
- services/rulesEngine.js is a pure function: it requires no models, no database, no logger and does not read the clock. The time comes in as student.now.
- Policy values are read by setting name from the policy argument. A missing required setting throws an Error.
- Reasons are objects { code, message }.