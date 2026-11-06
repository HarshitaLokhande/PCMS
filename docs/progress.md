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

## Schedule risk
Plan has Day 12 on 14 Nov. If Day 2 starts 7 Nov, Day 12 lands on 17 Nov.
Decide at the start of Day 2 which part to compress (see the cut order in building_plan.md).