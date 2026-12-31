# Sahayak AI – Backend (Node.js + Express + MongoDB)

## Quick start
```bash
npm install
# edit .env  -> set MONGO_URI (Atlas). JWT_SECRET / AI_SERVICE_API_KEY / ENCRYPTION_KEY are pre-generated.
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='Strong#Pass1' npm run seed:admin
npm run dev            # http:localhost:5000/api/v1/api/v1/health
```
Import `docs/Sahayak-AI.postman_collection.json` into Postman (cookie auth is automatic after login).
Share `AI_SERVICE_API_KEY` with the Python teammate (header `x-service-api-key`). Never share `JWT_SECRET`.

## Bootstrapping order
1. Seed admin → login → create Department → create Category (has `departmentId`) → create officer + worker (`POST /admin/users`).
2. Citizen registers (`/auth/register`) and files complaints (`POST /complaints`).

## Implementation status (honest)
**Written and loads cleanly; smoke-tested without a database** (health, validation 400s, 401 auth/service-key checks, 404, NoSQL-operator stripping, AI-response validator, append-only AuditLog guard):
all modules in the prompt: auth/OTP, complaints, status workflow, officer, worker, notifications + Socket.IO, AI integration, incidents, audit, solutions, coupons, withdrawals/bank details, admin.

**NOT yet tested against a real MongoDB / Cloudinary / SMTP / the Python service.** Expect to fix small issues on first run. Run the Postman checklist (prompt §19).

**Not implemented:** salary PDF generation; Postman *tests/assertions* (collection has requests only); unit/integration test suite; cron for auto-ending leave (leave windows are enforced at assignment time instead).

## Decisions / assumptions you should review
- Public registration always creates `citizen`. Officers/workers/admins are created by admin (`POST /admin/users`, `PATCH /admin/users/:id` – extra endpoints).
- Complaint form fields are flat (`latitude, longitude, address, district, taluka, locality`) and stored under `location`. Use multipart `images` (max 3, 5 MB, jpeg/png/webp, signature-checked).
- `GET /complaints/categories` (extra) lists active categories for the form.
- Status workflow: `services/complaint.service.js → TRANSITIONS` (who may move what). AI can only do Submitted→AI_Processing→Pending_Review; it can never approve, reject, assign or close.
- Policy can only tighten: category `isSensitive / identityHiding / requiresHumanReview` and confidence < 0.6 force human review. AI priority is stored in `aiAssessment`, it does not overwrite `priority`.
- `identityHiding` complaints hide citizen identity/mobile from officers/workers/admin lists; sensitive views are written to AuditLog.
- Duplicates: AI candidates with similarity ≥ 0.8 are linked to an Incident (`INC-YYYY-0001`); complaints are never merged/closed.
- Salary is credited to worker `balance` when officer sets `Resolved` (amount set at approve/assign). Withdrawals hold funds immediately, refund on reject. Transactions are used where supported (Atlas); standalone local mongod falls back to non-transactional.
- Rewards: +10 points per rating; coupons cost `discountPercent × 10` points; 30-day expiry (constants in `config/constants.js`) – these numbers are my placeholders.
- Bank account numbers are AES-256-GCM encrypted; only masked values are returned.
- Optional `REQUIRE_EMAIL_VERIFICATION=true` forces OTP verification after registration.
- Extra files beyond your structure: `app.js`, `config/env.js`, `config/socket.js`, `middleware/rateLimit.middleware.js`, `services/audit.service.js`, `models/counter.model.js`, `utils/*` helpers, admin/internal controllers+routes, `scripts/seedAdmin.js`.

## AI contract (agree with the Python teammate)
Node → Python `POST {AI_SERVICE_URL}/analyze` with header `x-service-api-key`:
```json
{ "complaintId": "...", "description": "...", "language": "English",
  "location": { "district": "Nanded", "locality": "Vishnupuri" }, "categoryId": "..." }
```
Python → Node response (strictly validated, else complaint goes to human review with `aiAssessment.status = "failed"`):
```json
{ "success": true, "data": {
  "summary": "", "category": "", "priority": "Low|Medium|High|Critical", "confidence": 0.92,
  "departmentRecommendation": "", "isSensitive": false, "identityHiding": false, "requiresHumanReview": false,
  "duplicateCandidates": [ { "complaintId": "<ObjectId>", "similarity": 0.9 } ],
  "evidence": ["short strings, max 10"], "slaEstimate": { "estimatedHours": 48, "risk": "Low|Medium|High" } } }
```
Python may call back Node (all need `x-service-api-key`), so it never touches MongoDB:
- `GET  /api/v1/internal/ai/categories` – official category policies
- `POST /internal/ai/duplicate-check` – recent candidate complaints (no citizen PII)
- `POST /internal/ai/predict-sla` – historical resolution stats
- `POST /internal/ai/analyze` – webhook-style delivery of a result (same validation)
- `POST /internal/ai/execute-action` – allow-list: only `flag_human_review`

## Endpoints
Everything in the prompt §14, plus: `PATCH /worker/complaints/:id/start`, `PUT|GET /withdrawals/bank-details`, `POST /coupons/:code/redeem`,
`GET /admin/withdrawals/stats`, `GET /admin/audit-logs`, `POST|PATCH /admin/users`, `GET /officer/incidents[/:id]`, `GET /complaints/categories`.
Response format: `{ success, message, data }` / `{ success:false, message, errors[] }`.

## Socket.IO
Connect to the server origin with the login cookie (or `auth: { token }`); listen for `notification`. Each user only joins their own room.
