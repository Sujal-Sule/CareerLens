# CareerLens — Standalone Landing Page (`landingPage/`)

Standalone React + TypeScript + Vite 7 version of the CareerLens interactive landing page, along with archived college academic documentation under `docs/academic/`.

> **Note:** The main web application in [`../frontend/`](../frontend/) already bundles the landing page at route `/`. Use this folder if you want to run or build the standalone landing page preview independently.

---

## Prerequisites

- **Node.js** `>= 18`

---

## How to Run

1. **Install dependencies:**
   ```bash
   cd landingPage
   npm install
   ```

2. **Start the development server:**
   ```bash
   npm run dev
   ```
   Vite will print the local URL (typically `http://localhost:5173` if port 5173 is free, or the next available port such as `5174`).

3. **Typecheck & build for production:**
   ```bash
   npm run typecheck
   npm run build
   npm run preview
   ```

---

## Directory Layout

```text
landingPage/
├── index.html
├── src/
│   ├── App.tsx           # Interactive Three.js orbital & GSAP scroll experience
│   ├── styles.css
│   ├── components/
│   └── hooks/
└── docs/
    └── academic/         # Presentation I brief, Synopsis draft & documentation tracker
```
