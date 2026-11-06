# Decisions

| # | Decision |
|---|----------|
| D1 | Server code is CommonJS (require / module.exports). |
| D2 | Success: { data }. Register and login both return { data: { token, user } }. The user never includes passwordHash. |
| D3 | Errors: { code, message, details }. Codes: VALIDATION_ERROR 400, UNAUTHORIZED 401, FORBIDDEN 403, NOT_FOUND 404, CONFLICT 409, TOO_MANY_REQUESTS 429, SERVICE_UNAVAILABLE 503, INTERNAL_SERVER_ERROR 500. |
| D4 | Register ignores unknown fields (Zod strips them), so a role in the body is ignored and the role is always student (AUTH-4). The roadmap allows 400 or ignore; we ignore. |
| D5 | Login gives the same 401 message for unknown email, wrong password and inactive user. |
| D6 | JWT payload is { id, role } only. authenticate reloads the user from the database and uses the database role. Inactive or missing user gives 401. |
| D7 | Login rate limit: 10 failed attempts per 15 minutes per IP, successful logins not counted. Password reset route (AUTH-11) moves to Day 2. |
| D8 | Audit lives in services/auditService.js (the blueprint says auditHelper.js; AGENTS.md says services). It takes one object argument. AuditLog is append-only at model level. |
| D9 | Policy lives in services/policyService.js. policyDefaults.js is used only by the seed. The seed inserts missing keys and never overwrites. |
| D10 | Zod schemas sit next to route files. validate() puts parsed input in req.validated, and controllers read only from it. |
| D11 | Dev database pcms_dev on Atlas, user limited to readWrite on it, network 0.0.0.0/0. Production gets its own database and user later. |
| D12 | Extra libraries approved: cors, dotenv, mongodb-memory-server, nodemon, cross-env. A CSV parser will be approved on Day 3. |
| D13 | Debarment.drivesRemaining has no default and is not required in the model. It is set from the debarDrivesDefault setting when the PO confirms (Day 6). This avoids a constant in code (AGENTS rule 3). |
| D14 | GET /api/health returns 503 when the database is not connected. |
| D15 | A request body over the size limit returns 413 with code PAYLOAD_TOO_LARGE in the standard error format. |
| D16 | Jest runs mongoose through a test-only runtimeAdapters workaround in tests/dbSetup.js (MongoDB driver 7 uses dynamic import of os, which Jest blocks). jest.config.js testMatch uses <rootDir>/tests/**/*.test.js. Production code is unchanged. |
| D17 | PolicyRule.value is required but may be null, false or 0 (custom validator). Session.eligibleBatches must have at least one year. Embedded projects and contacts have no _id. StudentProfile.verified reset on mark change lives in the student service (Day 3), not in the model. |
| D18 | Drive.targets and Application.rounds have no _id. Applications refer to a target by targetIndex, so targets must never be reordered or removed once any application exists (Day 4 unlock edits change values only). A target with no maxActiveBacklogs uses the maxActiveBacklogsDefault setting. Drive.dates.registrationClosesAt is required, so the drive service sets it from registrationWindowDays before saving. |
| D19 | TrainingSession.attendees entries have no defaults; the training service sets registeredAt and attended. AuditLog.entityId has no ref because it points to different collections by entityType. |
| D20 | Programme.durationSemesters has min 1 and placementStartsAfterSemester has min 0. The placement-start default (durationSemesters - 2) is applied by a pre('validate') hook, which runs on save() and create() only. The Day 2 programme service must create and edit programmes with find plus save, never with updateOne or findOneAndUpdate, or the default and the validators are skipped. |
| D21 | Model tests use builders in tests/helpers/builders.js and call Model.init() in beforeAll so unique indexes exist before duplicate tests. Test cleanup uses the native collection deleteMany (bypasses model hooks on purpose). |
| D22 | AuditLog is append-only at model level only: Mongoose update and delete methods throw. bulkWrite and direct native-collection writes (or Compass) bypass the hooks. The real guarantees are: no API route edits or deletes audit entries (AUD-2), no code uses bulkWrite or the native collection on AuditLog, and the production database user gets only the rights it needs. Tests clean up with the native deleteMany on purpose. |
| D23 | policyService has no setter yet. The Day 2 setter must save through the model (so the D17 validator runs), write a POLICY_UPDATED audit entry, and call refreshPolicyCache() (AGENTS rule 16). getPolicy() returns a copy of the cache. _resetPolicyCacheForTests() exists for tests only and is never called by app code. policy.test.js keeps its own copy of the 16 defaults on purpose. |
| D24 | Register creates the user and then writes the USER_CREATED audit entry without a transaction (the in-memory test database has no transactions). If the audit write fails, the account still exists. JWT verification accepts HS256 only. req.user ids are strings. Email uniqueness is checked in the service and backed by the unique index. |
| D25 | The login limiter uses the in-memory store (10 failed attempts per 15 minutes per IP, successful logins skipped, standard RateLimit-* headers). Counts reset on restart and are per instance, which is acceptable for one free-tier instance. The limiter is applied before validate so malformed attempts count. resetLoginLimiterForTests() is test-only. Password reset (Day 2) will get its own limiter. |
