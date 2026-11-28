# CareerLens — Backend API (`backend-api/`)

Node.js / Express 5 REST API, MongoDB data layer, Redis/BullMQ background processing worker, and Socket.IO real-time server.

## Responsibilities

- **Authentication & User Data**: JWT registration/login (`/api/auth`) and per-user data isolation.
- **Ingestion & Worker Orchestration**: Accepts resumes and job descriptions (text, PDF, DOCX, TXT, images), persists `SourceDocument` & `ProcessingRun` records, and queues asynchronous work in Redis (`processing-queue`).
- **Evidence Graph & Matching**: Builds student skill/evidence graphs, invokes `backend-ml` for semantic matching, and tracks version hashes for stale recomputation.
- **GitHub Integration**: Handles OAuth/PAT connection, repository/commit/README sync, and webhook events.
- **Real-Time Events**: Pushes live processing progress and notifications to authenticated clients via Socket.IO.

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

# Optional — required only for GitHub OAuth flow
GITHUB_CLIENT_ID=your_github_oauth_client_id
GITHUB_CLIENT_SECRET=your_github_oauth_client_secret
GITHUB_CALLBACK_URL=http://localhost:3000/api/github/callback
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
   The server listens on `http://localhost:3000` by default.

3. **Verify health check:**
   ```bash
   curl http://localhost:3000/health
   ```
   Expected response:
   ```json
   {
     "status": "ok",
     "service": "CareerLens API",
     "redisStatus": "ready"
   }
   ```

---

## Key Directory Layout

```text
backend-api/
├── index.js                  # Express + HTTP + Socket.IO entrypoint
├── test-db.js                # Quick MongoDB sanity check script
├── uploads/                  # Uploaded resumes & job documents (Multer)
└── src/
    ├── config/               # db.js (MongoDB), redis.js (IORedis/BullMQ), upload.js
    ├── middleware/           # auth.js (JWT), errorHandler.js
    ├── models/               # 15 Mongoose schemas (User, Opportunity, Evidence, MatchResult, ...)
    ├── routes/               # auth, profile, opportunities, skills, evidence, dashboard, github, readiness, notifications
    └── services/             # processingWorker, matchingService, readinessService, githubService, eventBus, socketService
```
