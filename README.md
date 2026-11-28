<div align="center">

# ◈ CareerLens

### **Proof Over Keywords — Event-Driven Career Intelligence Platform**

[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite-61DAFB?style=for-the-badge&logo=react&logoColor=0A1128)](./frontend/README.md)
[![Backend API](https://img.shields.io/badge/API-Node.js%20%2B%20Express%205-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](./backend-api/README.md)
[![Intelligence Engine](https://img.shields.io/badge/AI%2FML-FastAPI%20%2B%20Python-009688?style=for-the-badge&logo=fastapi&logoColor=white)](./backend-ml/README.md)
[![Database](https://img.shields.io/badge/Database-MongoDB%20%2B%20Redis-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](./backend-api/README.md)
[![Chrome Extension](https://img.shields.io/badge/Extension-Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](./chrome-extension/README.md)

**CareerLens** continuously builds an evidence-backed student skill profile from resumes, projects, and authorized GitHub activity—then compares it against real job descriptions to produce explainable match scores, prioritized gap roadmaps, real-time notifications, and lifecycle application tracking.

[Architecture](#-system-architecture) • [Core Features](#-core-features) • [Quick Start](#-quick-start-run-everything-locally) • [Repository Map](#-repository-structure--folder-guides) • [API & Models](#-data-models--api-reference) • [Roadmap](#-implementation-status)

</div>

---

## 💡 Why CareerLens?

Traditional resume parsers and ATS keyword matchers treat `"React"` on a PDF the same way whether a student wrote a tutorial once or shipped production repositories. **CareerLens** replaces keyword guessing with **traceable career evidence**:

- **Evidence over claims**: Separates self-reported/resume claims from observed GitHub commits, repositories, and project proof.
- **No fabricated data**: Missing job locations, deadlines, or unverified skills stay explicitly marked as unknown or unverified rather than invented.
- **Real-time & event-driven**: Asynchronous OCR, resume extraction, GitHub syncing, and match scoring push live updates directly to the UI over WebSockets.
- **Built into your workflow**: Capture live job descriptions straight from LinkedIn, Indeed, Greenhouse, Lever, Wellfound, Internshala, Unstop, Naukri, and more via the Chrome Extension.

---

## 🏗 System Architecture

```mermaid
flowchart LR
    subgraph Client["Client Surfaces"]
        WEB["React 19 Web App\n(localhost:5173)"]
        EXT["Chrome Extension MV3\n(Job Detector + Popup)"]
    end

    subgraph Core["Orchestration Layer (localhost:3000)"]
        API["Express 5 REST API"]
        WS["Socket.IO Server"]
        QUEUE["Redis + BullMQ\nProcessing Worker"]
    end

    subgraph Intel["Intelligence Engine (localhost:8000)"]
        ML["FastAPI Service"]
        OCR["PDF / DOCX / OCR\n(pdfplumber + Tesseract)"]
        CAT["Canonical Skill Catalog\n& Semantic Matcher"]
    end

    subgraph Storage["Persistence & External"]
        DB[("MongoDB\n15 Collections")]
        GH["GitHub OAuth &\nWebhooks"]
    end

    WEB <-->|REST + JWT| API
    WEB <-->|Live Events| WS
    EXT -->|Capture & Status Sync| API
    API -->|Enqueue Jobs| QUEUE
    API <--> DB
    QUEUE -->|Process Tasks| ML
    ML --> OCR
    ML --> CAT
    QUEUE -->|Emit Updates| WS
    API <-->|OAuth + Repo Sync| GH
```

### How an Opportunity Flows End-to-End

```mermaid
sequenceDiagram
    actor Student
    participant Ext as Chrome Extension / Web UI
    participant API as Node/Express API
    participant Redis as BullMQ Worker
    participant ML as FastAPI Engine
    participant DB as MongoDB
    participant Socket as Socket.IO

    Student->>Ext: Clicks "Analyze Job" (or uploads PDF/Image/Text)
    Ext->>API: POST /api/opportunities/ingest
    API->>DB: Save Opportunity (PENDING) + SourceDocument + ProcessingRun
    API->>Redis: Enqueue JD_EXTRACTION job
    API-->>Ext: 202 Accepted (with immediate metadata)
    Redis->>ML: POST /extract/job-description (text / OCR)
    ML-->>Redis: Normalized skills, requirements, experience, supporting quotes
    Redis->>ML: POST /match/semantic (vs Student Skill Graph)
    ML-->>Redis: Fit score, strengths, weak areas, semantic transfers, gaps
    Redis->>DB: Persist MatchResult + update Opportunity (COMPLETED)
    Redis->>Socket: Emit opportunity_updated + notification_received
    Socket-->>Ext: Live toast, Job Inbox refresh & Notification drawer update
```

---

## ✨ Core Features

### 1. Student Profile, Resume & Evidence Graph
- **Multi-format Resume Ingestion**: Upload PDF or DOCX resumes (`pdfplumber`, `python-docx`, and `Tesseract` OCR fallback for scanned documents) to extract skills, education, experience, and projects.
- **Interactive D3 Force Skill Graph**: Inspect skill nodes, confidence scores, provenance (`RESUME`, `PROJECT`, `GITHUB`, `MANUAL`), and latest activity dates.
- **In-place Review & Correction**: Add, edit, or delete profile projects and skills; replacing a resume recalculates derived evidence cleanly without stale leftovers.

### 2. GitHub OAuth Connector
- **Authorized Sync**: Connect GitHub via OAuth (`/api/github/connect`) or personal access token to inspect owned repositories, languages, READMEs, dependency manifests, commits, pull requests, and issues.
- **Contribution Awareness**: Distinguishes original student commits and authored dependencies from forks/templates.
- **Webhook & Manual Sync**: Supports incremental refreshes and registered webhook updates (`/api/github/webhook`).

### 3. Multi-Source Opportunity Ingestion & Semantic Matching
- **4 Ingestion Paths**: Paste raw JD text, upload documents/screenshots (`PDF`, `DOCX`, `TXT`, `PNG`, `JPG`, `WEBP`), or capture directly via the Chrome Extension.
- **Canonical Skill Normalization**: Maps variants (e.g., `React.js` → `React`, `Node` → `Node.js`, `Postgres` → `PostgreSQL`) using a curated catalog (`backend-ml/skill_catalog.py`).
- **Explainable Compatibility Index**:
  - Visualizes **Verified Strengths**, **Weak/Unverified Areas**, **Semantic Transfers** (e.g., `MongoDB → PostgreSQL`), and **Missing Gaps**.
  - Distinguishes `REQUIRED` vs `NICE_TO_HAVE` requirements with interactive priority overrides and confirm/reject controls on semantic links.
  - Preserves `profileVersion` and `jobVersion` hashes to flag and recompute stale matches when your profile evolves.

### 4. Career Readiness & Preparation Roadmap
- Evaluate readiness against any saved job opportunity or curated target-role profiles (independent from match percentages).
- Generates prioritized roadmap steps (`TODO` / `IN_PROGRESS` / `DONE`), tracks historical readiness snapshots (`ReadinessSnapshot`), and recomputes when new evidence arrives.

### 5. Job Inbox, Kanban Pipeline & Assisted Tracking
- **Dual Views**: Switch between a searchable/filterable **List View** and a 7-column **Kanban Board** (`Saved` → `Preparing` → `Applied` → `Assessment` → `Interview` → `Offer` → `Rejected`).
- **Job Detail Workspace**: Tabbed layout (`Match & Skills Fit`, `Role Requirements`, `Semantic Transfer`, `Source & Runs`) paired with a sticky action rail for dates, preparation checklist, employer assessment tracking, notes, and timestamped stage audit history.
- **Follow-up Alerts**: Automatically flags applications inactive for 7+ days (`Follow-up Due`).

### 6. Chrome Extension (Manifest V3)
- Detects supported job boards automatically, extracts structured role/employer/location/description, and lets you analyze & save to your Job Inbox in one click.
- Includes **Page Text Extraction** and **Right-Click / Selection Fallback** for unsupported layouts, plus **assisted application status prompts** with explicit user confirmation.

<details>
<summary><strong>Supported Job Boards in Chrome Extension (14 Built-in Adapters + Fallback)</strong></summary>

| Platform | Auto-Detection | Platform | Auto-Detection |
| --- | :---: | --- | :---: |
| LinkedIn (`linkedin.com`) | ✅ | Glassdoor (`glassdoor.com`, `.co.in`) | ✅ |
| Indeed (`indeed.com`) | ✅ | ZipRecruiter (`ziprecruiter.com`) | ✅ |
| Greenhouse (`greenhouse.io`) | ✅ | Y Combinator (`workatastartup.com`) | ✅ |
| Lever (`lever.co`) | ✅ | Wellfound (`wellfound.com`) | ✅ |
| Workday (`workday.com`, `myworkdayjobs.com`) | ✅ | Internshala (`internshala.com`) | ✅ |
| SmartRecruiters (`smartrecruiters.com`) | ✅ | Unstop (`unstop.com`) | ✅ |
| Ashby (`ashbyhq.com`) | ✅ | Naukri (`naukri.com`) | ✅ |
| *Any Other Website* | Selection / Full-Page Fallback | | |

</details>

### 7. Real-Time Updates & Notifications
- **Socket.IO Live Sync**: Authenticated user rooms (`user:<id>`) receive instant events when background resume parsing, GitHub syncs, JD extraction, or match recalculations finish.
- **Notification Center & Live Toast**: Filterable notification drawer (`All`, `Unread`, `Matches`, `Runs`, `Readiness`) with unread counts, reconnect state sync (`/api/notifications/sync-state`), and floating live progress cards.

---

## 📁 Repository Structure & Folder Guides

Each sub-project has its own dedicated `README.md` with setup, environment variables, and run commands:

| Folder | Role | Stack | Run Guide |
| --- | --- | --- | --- |
| [`backend-api/`](./backend-api/) | Core REST API, JWT auth, MongoDB models, BullMQ worker, Socket.IO server | Node.js, Express 5, Mongoose 9, BullMQ, IORedis | [📖 backend-api/README.md](./backend-api/README.md) |
| [`backend-ml/`](./backend-ml/) | Document OCR, resume/JD entity extraction, skill catalog & semantic matching | Python 3, FastAPI, Uvicorn, pdfplumber, Tesseract | [📖 backend-ml/README.md](./backend-ml/README.md) |
| [`frontend/`](./frontend/) | Main web application, 3D/GSAP landing page, D3 skill graph, Inbox, Readiness | React 19, Vite 8, React Router 7, D3, Three.js | [📖 frontend/README.md](./frontend/README.md) |
| [`chrome-extension/`](./chrome-extension/) | Browser job detector, one-click analysis popup, selection fallback & stage sync | Chrome Manifest V3, Vanilla JS/CSS | [📖 chrome-extension/README.md](./chrome-extension/README.md) |
| [`shared/`](./shared/) | Shared event names & JSON payload contracts across Node & Python services | JavaScript, JSON Schema | [📖 shared/README.md](./shared/README.md) |
| [`landingPage/`](./landingPage/) | Standalone TypeScript landing page preview & academic documentation archive | React 19, TypeScript, Vite 7, GSAP, Three.js | [📖 landingPage/README.md](./landingPage/README.md) |

---

## 🚀 Quick Start (Run Everything Locally)

### Prerequisites
- **Node.js** `>= 18` & `npm`
- **Python** `>= 3.10` (`python3-venv` / `pip`)
- **MongoDB** (local instance or MongoDB Atlas URI)
- **Redis** (`localhost:6379` for BullMQ background jobs)
- **Tesseract OCR** (`sudo apt install tesseract-ocr` on Ubuntu/Debian for screenshot & scanned PDF OCR)

### 1. Start Backing Services
Ensure MongoDB and Redis are running locally (or point `.env` to hosted instances):
```bash
sudo systemctl start mongod redis-server
```

### 2. Start the FastAPI Intelligence Engine (`:8000`)
```bash
cd backend-ml
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Start the Node/Express API & Worker (`:3000`)
Configure `backend-api/.env` (see [`backend-api/README.md`](./backend-api/README.md)), then run:
```bash
cd backend-api
npm install
node index.js
```

### 4. Start the React Web App (`:5173`)
```bash
cd frontend
npm install
npm run dev
```
Open **[http://localhost:5173](http://localhost:5173)** in your browser.

### 5. Load the Chrome Extension (Optional)
1. Open `chrome://extensions/` (or `brave://extensions/`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `chrome-extension/` directory.
4. Click the CareerLens extension icon and sign in with your account.

---

## 🗄 Data Models & API Reference

<details>
<summary><strong>MongoDB Collections (15 Mongoose Models in <code>backend-api/src/models/</code>)</strong></summary>

| Model | Purpose |
| --- | --- |
| `User` | Account credentials, roles, authentication metadata |
| `StudentProfile` | Headline, education, experience, target roles, interests, raw resume summary |
| `Skill` | Canonical & normalized skills tracked per student |
| `Evidence` | Provenance-linked proof items (`RESUME`, `PROJECT`, `GITHUB`, `MANUAL`) with confidence & dates |
| `Project` | Student projects with tech stacks, URLs, and descriptions |
| `ConnectorAccount` | OAuth tokens & sync metadata (GitHub connection state) |
| `GitHubRepository` | Synced repository metadata, languages, README signals, dependency manifests, commits |
| `Opportunity` | Captured JDs, extracted requirements, pipeline stage, dates, checklist, notes, status audit trail |
| `SourceDocument` | Uploaded files (resumes, PDFs, DOCX, images) and extracted text artifacts |
| `MatchResult` | Explainable compatibility score, strengths, weak areas, semantic transfers, gaps, user overrides |
| `ReadinessResult` | Target-role / opportunity readiness breakdown and prioritized roadmap steps |
| `ReadinessSnapshot` | Historical readiness scores over time |
| `Application` | Application tracking state synchronized with Opportunity lifecycle |
| `ProcessingRun` | Durable job run log (`RESUME_EXTRACTION`, `JD_EXTRACTION`, `GITHUB_SYNC`, etc.) |
| `Notification` | Persistent user notifications with read state, category, and deep action links |

</details>

<details>
<summary><strong>REST API Route Surface (<code>http://localhost:3000/api/*</code>)</strong></summary>

| Prefix | Key Endpoints |
| --- | --- |
| `/api/auth` | `POST /register`, `POST /login`, `GET /me`, `PATCH /me` |
| `/api/profile` | `GET /`, `PUT /`, CRUD `/projects`, CRUD `/skills`, `POST /resume`, `POST /resume/:docId/reprocess` |
| `/api/opportunities` | `GET /`, `POST /ingest`, `GET /:id/detail`, `PATCH /:id`, `DELETE /:id`, `PATCH /:id/status`, `PATCH /:id/application-details`, `POST /:id/match`, `PATCH /:id/match-override`, `PATCH /:id/requirements/:reqId`, `POST /:id/reprocess`, `POST /reprocess-failed`, `POST /recompute-stale` |
| `/api/evidence` | `GET /graph`, `POST /sync`, `GET /skills/:skillId`, `POST /`, `PATCH /:id`, `DELETE /:id` |
| `/api/skills` | `GET /catalog`, `POST /normalize` |
| `/api/github` | `GET /status`, `GET /connect`, `GET /callback`, `POST /connect-token`, `GET /repositories`, `POST /sync`, `POST /webhooks/register`, `POST /webhook`, `POST /disconnect` |
| `/api/readiness` | `GET /`, `POST /evaluate`, `PATCH /roadmap/:stepKey`, `GET /snapshots` |
| `/api/dashboard` | `GET /summary`, `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| `/api/notifications` | `GET /`, `GET /unread-count`, `GET /sync-state`, `PATCH /:id/read`, `PATCH /read-all`, `DELETE /:id`, `DELETE /clear-read` |

</details>

<details>
<summary><strong>FastAPI Endpoints (<code>http://localhost:8000</code>)</strong></summary>

| Method & Path | Purpose |
| --- | --- |
| `GET /health` | Service health check |
| `GET /skills/catalog` | Returns canonical skill taxonomy, aliases, and categories |
| `POST /skills/normalize` | Normalizes a list of raw skill strings to canonical nodes |
| `POST /extract/resume` | Parses PDF/DOCX/TXT resumes via text extraction & Tesseract OCR |
| `POST /extract/job-description` | Extracts job entities, skills, responsibilities, requirements & quotes |
| `POST /match/semantic` | Evaluates student skill graph against job requirements with semantic transfer logic |

</details>

---

## 📋 Implementation Status

Based on [`CAREERLENS_PROJECT_PLAN.md`](./CAREERLENS_PROJECT_PLAN.md):

| Scope | Parts | Status | Highlights |
| --- | --- | :---: | --- |
| **Foundation & Contracts** | Parts 1–3 | ✅ Implemented | Auth, MongoDB schemas, BullMQ queue, shared event contracts |
| **Profile, Ingestion & Skill Graph** | Parts 4–7 | ✅ Implemented | Resume/JD parsing + OCR, canonical skill catalog, D3 skill evidence graph |
| **Matching, Inbox & Dashboard** | Parts 8–9 | ✅ Implemented | Explainable compatibility index, Job Inbox, tabbed Job Detail, dashboard |
| **GitHub OAuth & Readiness** | Parts 10–11 | ✅ Implemented | GitHub OAuth/PAT sync, webhook route, readiness graph & prioritized roadmap |
| **Extension, Live Sync & Tracking** | Parts 12–14 | ✅ Implemented | MV3 extension (14 adapters), Socket.IO notifications, 7-stage Kanban & audit trail |
| **Email, Adaptive Tests, AI Interviews & Discovery** | Parts 15–18 | 🗓 Planned | Email connectors (Gmail/Outlook/Forwarding), adaptive assessments, AI interview practice, market analytics |

---

## 👥 Team

Built by CSE students at **Sushila Devi Bansal College of Technology**:

| Member | Focus Area |
| --- | --- |
| **Sujal** | Platform integration, Node/Express API, Auth, MongoDB/BullMQ/WebSockets, GitHub OAuth, Chrome Extension |
| **Rishi** | FastAPI Intelligence Engine, OCR/NLP extraction, canonical skill catalog, semantic matching & readiness scoring |
| **Sahil** | Dashboard, Job Inbox/Detail UI, Kanban & Application Tracker, Notification UX, documentation & QA |
