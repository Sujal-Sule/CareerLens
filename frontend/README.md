# CareerLens — Web Application (`frontend/`)

React 19 + Vite 8 web client for CareerLens, featuring the interactive 3D/GSAP landing page, evidence graph explorer, Job Inbox (List & Kanban Board), tabbed Job Detail workspace, Readiness Roadmap, Adaptive Assessments, Spoken & Written AI Mock Interviews, Market Intelligence, and real-time notifications.

## Prerequisites

- **Node.js** `>= 18`
- **`backend-api`** running on `http://localhost:3000` (API + Socket.IO + `/ws/interview-live`)

---

## How to Run

1. **Install dependencies:**
   ```bash
   cd frontend
   npm install
   ```

2. **Start the Vite development server:**
   ```bash
   npm run dev
   ```
   Open **[http://localhost:5173](http://localhost:5173)** in your browser.

3. **Other available scripts:**
   ```bash
   npm run build     # Production build to frontend/dist/
   npm run preview   # Preview the production build locally
   npm run lint      # Run Oxlint checks
   ```

---

## Routes & Modules

| Route | Page | Description |
| --- | --- | --- |
| `/` | `LandingPage.tsx` | Interactive Three.js & GSAP showcase explaining evidence-backed scoring |
| `/login` | `Login.jsx` | Sign in, Email OTP signup verification & Google OAuth login |
| `/dashboard` | `Dashboard.jsx` | Profile completeness, pipeline summary, recent activity & account deletion dialog |
| `/profile` | `Profile.jsx` | One-resume upload, project/skill editor, D3 Force Skill Graph, GitHub OAuth & Email Ingestion |
| `/jobs` | `Jobs.jsx` | Job Inbox with search/filters, Add Opportunity modal, List & 7-column Kanban Board |
| `/jobs/:id` | `JobDetail.jsx` | Compatibility index, role requirements, semantic overrides, JD source, sticky tracking rail |
| `/readiness` | `Readiness.jsx` | Career readiness evaluation, prioritized preparation roadmap & snapshots |
| `/assessments` | `Assessments.jsx` | Adaptive diagnostic assessments with dynamic difficulty & rubric scoring |
| `/interviews` | `Interviews.jsx` | Spoken AI Mock Interview (Gemini Live API multilingual voice + manual turn control) & Written Interview practice |
| `/intelligence` | `Intelligence.jsx` | Job discovery feed, market demand analytics & readiness/funnel history charts |
