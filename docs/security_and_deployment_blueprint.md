# PCMS Security, Performance & Deployment Master Blueprint

**Intelligent Placement Cell Management Platform**
*Unified Reference Guide for Engineering, Cloud Deployment, and Academic Viva Defense*

---

## 1. Executive Summary

This document consolidates every security control, architectural safeguard, performance optimization, and cloud deployment safeguard planned for the Intelligent Placement Cell Management Platform (PCMS). It is organized to serve as both an **engineering checklist during development** and **Chapter 5 (Security, Quality & Deployment)** of the final academic project report.

---

## 2. The 19-Point Core Security Specification

The system implements a defense-in-depth model across five architectural layers:

```
┌──────────────────────────────────────────────────────────────────────────┐
│                          DEFENSE-IN-DEPTH MODEL                          │
├──────────────────────────────────────────────────────────────────────────┤
│ Layer 1: Environment & Secrets   │ .env, .gitignore, Git history audit   │
│ Layer 2: Network & Transport     │ Helmet headers, strict CORS, HTTPS    │
│ Layer 3: Authentication & Scope  │ JWT expiry, bcrypt, RBAC + Scope      │
│ Layer 4: Data Validation & Sanit │ Zod schemas, NoSQL injection guard    │
│ Layer 5: Monitoring & Auditing   │ Immutable AuditLog, Day 11 Audit      │
└──────────────────────────────────────────────────────────────────────────┘
```

### Layer 1: Environment, Secrets & Git Hygiene

1. **Zero Secrets in Git History:**
   - `.gitignore` is initialized **prior to the initial git commit**, explicitly blocking `.env`, `node_modules/`, and build artifacts.
   - Only `.env.example` (containing empty placeholder keys) is tracked in version control.
   - If a credential is ever staged inadvertently, it must be untracked (`git rm --cached .env`) and rotated immediately on MongoDB Atlas.
2. **Environment Variable Validation:**
   - Environment variables are parsed on startup via a central config loader (`config.js`). Missing critical keys (`JWT_SECRET`, `MONGODB_URI`, `CLIENT_URL`) abort process boot immediately with a clear terminal diagnostic.
3. **Exposed File Protection:**
   - Static asset servers are restricted to the public bundle. Files like `.DS_Store`, local test logs, and database dumps are explicitly blocked by `.gitignore`.

### Layer 2: Network, Headers & Transport Security

4. **Security Headers (HTTP Hardening):**
   - Express utilizes `helmet()` to enforce standard HTTP response headers:
     - `X-Frame-Options: DENY` (prevents clickjacking attacks).
     - `X-Content-Type-Options: nosniff` (prevents MIME-type confusion).
     - Strict Content Security Policy (CSP).
5. **Reverse Proxy Trust (`trust proxy`):**
   - Express must configure `app.set('trust proxy', 1)` on Day 1. Because cloud providers like Render and Railway route traffic through reverse proxies, failing to set this causes `req.ip` to resolve to the load balancer's IP, which would inadvertently cause `express-rate-limit` to throttle all global traffic simultaneously.
6. **Cross-Origin Resource Sharing (CORS) Restriction:**
   - Express and Socket.io are configured from Day 1 with a strict origin whitelist matching `process.env.CLIENT_URL`. Wildcard (`*`) CORS is strictly disallowed in production.
7. **Rate Limiting & Brute-Force Defense:**
   - Sensitive endpoints (specifically `/api/auth/login` and password reset triggers) are wrapped in `express-rate-limit` (maximum 10 failed attempts per 15-minute window per client IP; successful logins are not counted) returning `HTTP 429 Too Many Requests`.
8. **Debug Mode & Stack Trace Sanitization:**
   - A centralized global error handler catches all operational errors. When `NODE_ENV === 'production'`, database error details, stack traces, and internal schema shapes are stripped, returning a sanitized response:

   ```json
   { "code": "INTERNAL_SERVER_ERROR", "message": "An unexpected error occurred." }
   ```

### Layer 3: Authentication, Authorization & Access Isolation

9. **Cryptographic Password Hashing:**
   - User passwords are encrypted with `bcryptjs` using 10 salt rounds before storage. Raw passwords never touch database logs or responses.
10. **Bearer Token Authentication (Header-Based):**
    - Access tokens use standard `Authorization: Bearer <token>` HTTP headers rather than cross-site cookies. This eliminates third-party cookie-blocking and SameSite issues across different hosting subdomains (`pcms.vercel.app` vs. `pcms-api.onrender.com`).
    - Tokens are signed using a 256-bit secret with an explicit expiration (`expiresIn: '1d'`). Token payloads store only non-sensitive identity metadata (`id`, `role`).
    - Because the token is kept in the browser's local storage, XSS prevention (item 16) is essential.
11. **Role-Based Access Control (RBAC):**
    - Route middleware `requireRole(['admin', 'po'])` guards all institutional routes. Unauthorized roles receive an immediate `403 Forbidden`.
12. **Assignment-Scope Authorization (ABAC):**
    - For coordinators and volunteers, role alone is insufficient. `requireAssignment(driveId, function)` validates that the caller is actively assigned to that specific drive and duty (e.g., registrations vs. room queue).
    - The Socket.io handshake verifies the same token, and a client can join a room only if its role and assignment allow it.
13. **Insecure Direct Object Reference (IDOR) & Student Isolation:**
    - Routes retrieving student profiles, snapshots, and resumes enforce ownership:

    ```javascript
    if (req.user.role === 'student' && req.user.id !== requestedStudentId) {
      return res.status(403).json({ message: "Access denied: cannot view another student's record" });
    }
    ```

    - Staff access is limited in the same way to their own department, category and assigned drives. In routes, the student id is the user id.
14. **Self-Status Mutation Safeguard:**
    - Middleware blocks any user from altering the status of their own record (their own application, offer or queue entry).

### Layer 4: Input Sanitization & Data Integrity

15. **Strict Schema Sanitization (NoSQL Injection Defense):**
    - Incoming HTTP request bodies (`req.body`), queries (`req.query`), and URL parameters are validated against strict **Zod schemas**. Malformed objects containing MongoDB query operators (e.g., `{"$gt": ""}`) are rejected with `400 Bad Request`.
    - Server-controlled fields (role, status, verified, isFinal) are never read from the request body, so a user cannot make themselves an admin by adding a role field (mass-assignment protection).
16. **Cross-Site Scripting (XSS) Prevention:**
    - User input is stored as raw strings and rendered safely using React's native JSX data-binding (which automatically HTML-escapes content). Raw `dangerouslySetInnerHTML` is prohibited.
17. **Immutable Audit Trail:**
    - Sensitive operational actions (policy overrides, status updates, debarments, criteria unlocking) invoke `auditHelper.js`, appending an append-only document to the `AuditLog` collection.
    - Offer choices and automatic fallbacks, registration reopenings and company cancellations are also recorded. No API route can edit or delete audit entries.

### Layer 5: Maintenance, Auditing & Dependency Hygiene

18. **Dependency Vulnerability Management:**
    - Regular execution of `npm audit` to identify and patch vulnerable sub-dependencies. The project dependencies are kept minimal.
19. **Day 11 Full Security Audit Pass:**
    - Dedicated testing milestone to verify route closures, payload attacks, IDOR checks, and git commit history.

---

## 3. Database Performance, Indexing & Caching Strategy

```
┌───────────────────────────────────────────────────────────────────────┐
│                       DATABASE READ OPTIMIZATION                      │
├───────────────────────────────────────────────────────────────────────┤
│ Compound Mongoose Indexes  → Eliminates full collection scans         │
│ In-Memory Policy Loader    → Eliminates repeated DB policy fetches    │
│ Strict Non-Caching Policy  → Guarantees real-time queue consistency   │
└───────────────────────────────────────────────────────────────────────┘
```

### 3.1 Explicit Compound Indexes

MongoDB only indexes `_id` by default. To prevent slow collection scans (`COLLSCAN`), targeted indexes are defined in Mongoose schemas:

```javascript
// Application Collection: Guarantees 1 application per student per drive & fast lookups
applicationSchema.index({ studentId: 1, driveId: 1 }, { unique: true });
applicationSchema.index({ driveId: 1, status: 1 });

// User Collection: Fast lookups and uniqueness
userSchema.index({ email: 1 }, { unique: true });

// Drive Collection: Fast session and status queries
driveSchema.index({ sessionId: 1, status: 1 });

// QueueEntry Collection: Fast panel board rendering
queueEntrySchema.index({ panelId: 1, status: 1, position: 1 });

// Offer Collection: Fast lookups of a student's offers
offerSchema.index({ studentId: 1, status: 1 });

// Debarment Collection: Fast check of a student's debarments
debarmentSchema.index({ studentId: 1, status: 1 });

// Notification Collection: Fast unread lists
notificationSchema.index({ userId: 1, read: 1 });

// AuditLog Collection: Fast history per entity
auditLogSchema.index({ entityType: 1, entityId: 1, at: -1 });
```

### 3.2 Selective In-Memory Caching & Invalidation (Policy Loader)

- **What IS Cached:** Institutional policy rules (`onePerOffer`, `dreamMode`, `debarDrivesDefault`). Because policies are read thousands of times during batch eligibility checks, they are kept in an in-memory object in Node.js.
- **Cache Invalidation:** To prevent stale settings, **any POST/PUT mutation in `policyController` immediately triggers `refreshPolicyCache()`**, reloading the latest values from MongoDB into memory without requiring a server reboot.
- **Safety Expiry:** A short expiry (`POLICY_CACHE_TTL_SECONDS`) also reloads the cache as a safety net.
- **What is NEVER Cached:**
  - **Interview Queue Status:** Must always reflect real-time coordinator actions.
  - **Offer Status & Fallbacks:** Must always query directly from MongoDB to avoid stale state.

---

## 4. The 7 Cloud Deployment Traps & Mitigations

```
┌──────────────────────────────────────────────────────────────────────────┐
│                      CLOUD & HOSTING DEFENSE MATRIX                      │
├──────────────────────────────────────────────────────────────────────────┤
│ 1. Free-Tier Server Sleep       → Pre-demo warm-up protocol              │
│ 2. React SPA Refresh 404        → vercel.json rewrite rule               │
│ 3. Atlas Dynamic IP Lockout     → Allow Access from Anywhere (0.0.0.0)   │
│ 4. Socket.io CORS Handshake     → Explicit Socket server CORS init       │
│ 5. Ephemeral Disk File Loss     → In-memory PDF parsing (RAM)            │
│ 6. Timezone Offset Drift        → Universal ISO 8601 UTC storage         │
│ 7. College Wi-Fi Firewall Block → Localhost Plan B on port 5173/5000     │
└──────────────────────────────────────────────────────────────────────────┘
```

1. **Free-Tier Server Inactivity Sleep (Cold Starts):**
   - *Problem:* Free cloud instances on Render/Railway sleep after 15 minutes of inactivity. First login takes 50–90 seconds.
   - *Mitigation:* The backend health endpoint (`/api/health`) is triggered 10 minutes prior to demonstrations to warm up the container. Time-based rules (registration closing and the offer-choice fallback) also run as a check on every request, so a sleeping server cannot miss a deadline.
2. **React SPA Page Refresh 404 Error:**
   - *Problem:* Refreshing `/student/dashboard` on Vercel/Netlify produces an HTTP 404 because the file does not exist on disk.
   - *Mitigation:* A `vercel.json` file is added to the client root:

   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```

   Set `VITE_API_URL` and `VITE_SOCKET_URL` in the host's environment before building, because Vite bakes them into the client at build time.
3. **MongoDB Atlas IP Lockout:**
   - *Problem:* Dynamic cloud IPs from Render cannot connect to an Atlas cluster restricted to a home IP.
   - *Mitigation:* Network Access on Atlas is configured to `0.0.0.0/0` **(Allow Access from Anywhere)** with strong password credentials. The database user has only the rights it needs.
4. **Socket.io Handshake CORS Failure:**
   - *Problem:* Express CORS settings do not apply to WebSocket connection handshakes.
   - *Mitigation:* Socket server initializes with its own explicit CORS block:

   ```javascript
   const io = new Server(httpServer, {
     cors: { origin: process.env.CLIENT_URL, methods: ["GET", "POST"] }
   });
   ```

5. **Ephemeral Filesystem (Lost Resumes):**
   - *Problem:* Render deletes uploaded files in `/uploads/` whenever the container restarts.
   - *Mitigation:* Resume parsing uses `multer.memoryStorage()`. The PDF text is processed in server RAM using `pdf-parse` without writing temporary files to disk. Uploads accept PDF only, within a size cap.
6. **Timezone Offset Discrepancies (UTC vs. IST):**
   - *Problem:* Cloud servers operate in UTC, causing registration windows to close 5.5 hours early if parsed carelessly.
   - *Mitigation:* Dates are stored strictly in UTC ISO 8601 (`toISOString()`). Date formatting and countdowns are calculated on the frontend in the user's local browser timezone. A deadline typed in IST is converted to UTC before it is saved.
7. **Institutional Wi-Fi Firewall Restrictions (Demo-Day Plan B):**
   - *Problem:* University Wi-Fi networks frequently block WebSocket ports or external database connections.
   - *Mitigation:* A complete local replica is kept on the laptop (`localhost:5000` + `localhost:5173`) with seed data, ready to run offline without internet connectivity.

---

## 5. Day-by-Day Implementation Roadmap

| Day | Milestone | Security & Reliability Implementations |
| --- | --- | --- |
| Day 1 | Foundation & Setup | `.gitignore`, `.env`, Helmet, CORS, centralized error handler, Atlas `0.0.0.0/0`, bcrypt hashing, JWT auth, rate limiter on `/login`, Mongoose compound indexes. |
| Day 2 | Roles & Skeleton Deploy | `requireRole` and `requireAssignment` middleware, self-mutation guard, `vercel.json` SPA rewrite rule, initial cloud deployment. |
| Day 3 | Student Profile & Scope | IDOR checks (`req.user.id === studentId`), Zod validation on profile forms, verified profile state handling. |
| Day 4 | Drives & Targets | Criteria lock enforcement, UTC timestamp handlers for registration windows, registration closes through a scheduled job plus a check on every request. |
| Day 5 | Rules Engine & Snapshot | Profile snapshotting on application create, immutable status history array, pure function engine tests. |
| Day 6 | Offers & Debarment | State transition validation map, atomic updates on offer choices, debarment confirmation workflow. |
| Day 7 | Offline Queue (REST) | Scope checks on volunteer room assignments, atomic updates for queue positions. |
| Day 8 | Real-Time & Full Deploy | Socket.io production CORS handshake, socket token check and room scope, full staging deploy. |
| Day 9 | Analytics & Notifications | Scoped analytics queries (aggregations never return out-of-scope departments), email notification triggers. |
| Day 10 | Support Modules | Input sanitization on interview experience submissions, content moderation flags, in-memory PDF parsing (`multer.memoryStorage`), PDF only with a size cap. |
| Day 11 | Full Security Audit & Polish | Execution of `npm audit`, injection payload testing, IDOR test pass, rate limit testing, JWT tampering and expiry tests, git log secret scan. |
| Day 12 | Documentation & Viva Prep | Verification of Localhost Plan B, final demo seed data loading, presentation rehearsals. |

---

## 6. Viva Defense Quick-Reference (Examiner Q&A)

- **Q: "How do you protect against NoSQL Injection if someone submits `{ $gt: '' }` in the password or email field?"**
  - *Answer:* "Every API route validates payloads against strict Zod schemas before reaching the database layer. Any non-string or operator object is rejected with an HTTP 400 Bad Request."
- **Q: "How do you prevent a coordinator from tampering with interview statuses of students outside their assigned drive?"**
  - *Answer:* "Access requires both a verified role and an active drive-function assignment. Furthermore, our self-mutation middleware blocks any coordinator or volunteer from altering their own record or records outside their assigned room."
- **Q: "Why didn't you use Redis for caching?"**
  - *Answer:* "For our institutional scale of ~500 students and dozens of drives, Redis introduces deployment overhead and cache invalidation risks. Instead, we use an in-memory policy loader for static rules, compound indexes in MongoDB to eliminate collection scans, and bypass caching on queue statuses to guarantee zero-latency real-time consistency."
- **Q: "What prevents your cloud deployment from losing uploaded resumes when the server sleeps?"**
  - *Answer:* "Cloud hosting containers use ephemeral storage. Rather than saving files to the container disk, we process resumes in memory buffers via `multer.memoryStorage()`, extract keyword skills on the fly, and store the text profile in MongoDB."
