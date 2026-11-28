# CareerLens — Backend API (`backend-api/`)

Node.js / Express 5 REST API, MongoDB data layer, Redis/BullMQ background processing worker, Socket.IO real-time server, and Gemini Live voice interview WebSocket relay.

## Responsibilities

- **Authentication & User Data**: JWT email/password auth with 6-digit OTP verification, Google OAuth2 sign-in, and confirmed full account data cascade deletion (`/api/auth`).
- **Ingestion & Worker Orchestration**: Accepts resumes and job descriptions (text, PDF, DOCX, TXT, images), persists `SourceDocument` & `ProcessingRun` records, and queues asynchronous work in Redis (`processing-queue`).
- **Evidence Graph & Matching**: Builds student skill/evidence graphs, invokes `backend-ml` for semantic matching, and tracks version hashes for stale recomputation.
- **GitHub & Email Connectors**: Handles GitHub OAuth/PAT sync & webhooks, Gmail OAuth2 sync, forwarding ingestion, and Chrome Extension webmail capture.
- **Assessments, Interviews & Intelligence**: Orchestrates adaptive diagnostic tests (`/api/assessments`), spoken (Gemini Live `/ws/interview-live`) + written AI mock interviews (`/api/interviews`), and market discovery/analytics (`/api/intelligence`).
- **Real-Time Events**: Pushes live processing progress and notifications to authenticated clients via Socket.IO + Redis pub/sub.

---

## Prerequisites

- **Node.js** `>= 18`
- **MongoDB** running locally or reachable via URI
- **Redis** running on `localhost:6379` (or via `REDIS_URL`)
- **`backend-ml`** running on `http://localhost:8000` for resume/JD extraction and semantic matching

---

## Environment Configuration

Create `backend-api/.env` with the following keys:

```env
PORT=3000
MONGODB_URI=mongodb://127.0.0.1:27017/careerlens
REDIS_URL=redis://127.0.0.1:6379
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
JWT_SECRET=your_jwt_secret_key

# Optional — GitHub OAuth flow
GITHUB_CLIENT_ID=your_github_oauth_client_id
GITHUB_CLIENT_SECRET=your_github_oauth_client_secret
GITHUB_CALLBACK_URL=http://localhost:3000/api/github/callback

# Optional — Google OAuth2 Login & Gmail Connector
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_AUTH_CALLBACK_URL=http://localhost:3000/api/auth/google/callback
GOOGLE_EMAIL_CALLBACK_URL=http://localhost:3000/api/email/gmail/callback

# Optional — SMTP for Email OTP signup verification
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_smtp_email
SMTP_PASS=your_app_password

# Required for Spoken AI Mock Interviews (Gemini Live API)
GEMINI_API_KEY=your_gemini_api_key
```

---

## How to Run

1. **Install dependencies:**
   ```bash
   cd backend-api
   npm install
   ```

2. **Start the API server & BullMQ worker:**
   ```bash
   node index.js
   ```
   The server listens on `http://localhost:3000` by default (plus `/ws/interview-live` for spoken interviews).

3. **Run verification checks (`tests/verify-all.js`):**
   ```bash
   npm test
   ```

4. **Verify health check:**
   ```bash
   curl http://localhost:3000/health
   ```
   Expected response shape:
   ```json
   {
     "status": "ok",
     "service": "CareerLens API",
     "mongoStatus": "connected",
     "redisStatus": "ready",
     "mlServiceStatus": "ok",
     "uptimeSeconds": 12,
     "timestamp": "2026-..."
   }
   ```

---

## Key Directory Layout

```text
backend-api/
├── index.js                  # Express + HTTP + Socket.IO + Gemini Live WS entrypoint
├── tests/verify-all.js       # Static contract & live integration checks (`npm test`)
├── uploads/                  # Temporary uploads (cleaned up after extraction)
└── src/
    ├── config/               # db.js (MongoDB), redis.js (IORedis/BullMQ), upload.js
    ├── middleware/           # auth.js (JWT), errorHandler.js
    ├── models/               # 19 Mongoose schemas (User, Opportunity, InterviewSession, AssessmentSession, ...)
    ├── routes/               # auth, profile, opportunities, skills, evidence, dashboard, github, email, readiness, assessments, interviews, intelligence, notifications
    └── services/             # processingWorker, geminiLiveService, assessmentService, interviewService, matchingService, readinessService, githubService, emailConnectorService, discoveryService, analyticsService, eventBus, socketService
```
