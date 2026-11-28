# CareerLens — Chrome Extension (`chrome-extension/`)

Manifest V3 browser extension for detecting job postings on live career sites, capturing placement emails from Gmail Web & Outlook Web, extracting structured role details, running immediate compatibility analysis against your CareerLens profile, and prompting assisted application status updates.

## Supported Job Sites & Webmail

- **Built-in Job Adapters (14 platforms):** LinkedIn, Indeed, Greenhouse, Lever, Workday (`workday.com` / `myworkdayjobs.com`), SmartRecruiters, Ashby, Glassdoor, ZipRecruiter, Y Combinator (`workatastartup.com`), Wellfound, Internshala, Unstop, and Naukri.
- **Webmail Capture:** Gmail (`mail.google.com`) and Outlook Web (`outlook.live.com`, `outlook.office.com`, `outlook.office365.com`) message ingestion into the Email Pipeline (`/api/email/ingest/extension`).
- **Universal Fallbacks:**
  - **Extract Page** button inside the popup for unsupported career pages.
  - **Right-click Context Menu (`Analyze selected text in CareerLens`)** for highlighted JD snippets anywhere on the web.

---

## Prerequisites

- Google Chrome, Brave, or any Chromium-based browser.
- CareerLens **`backend-api`** running on `http://localhost:3000` and **`frontend`** on `http://localhost:5173` (configurable in the extension settings if hosted elsewhere).

---

## How to Load & Run

1. Open your browser and navigate to **`chrome://extensions/`** (or `brave://extensions/`).
2. Toggle **Developer mode** ON (top-right corner).
3. Click **Load unpacked** and select the **`chrome-extension/`** folder from this repository.
4. Pin the **CareerLens** icon to your browser toolbar.
5. **Sign in:**
   - Click the extension icon and sign in with your CareerLens email & password (or link your active web session token).
6. **Capture a job:**
   - Visit any supported job posting (e.g., LinkedIn, Wellfound, Internshala, Greenhouse).
   - The extension badge updates automatically (`JOB`).
   - Open the popup to review the detected **Role Title**, **Employer**, **Location**, and **Description**, then click **Analyze & Save to CareerLens**.
   - View your match score, strong/weak/missing skills, and open the full opportunity directly in the CareerLens Job Inbox.

---

## Key Files

```text
chrome-extension/
├── manifest.json            # Manifest V3 config, permissions & host matches
├── background.js            # Auth state, API sync, context menu & status handlers
├── content/
│   └── jobDetector.js       # 14 site-specific DOM adapters + application detection
├── popup/
│   ├── popup.html           # Extension UI
│   ├── popup.css            # Styling aligned with CareerLens theme
│   └── popup.js             # Detection preview, analysis trigger & stage confirmation
└── icons/                   # Extension toolbar icons (16, 48, 128)
```
