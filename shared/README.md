# CareerLens — Shared Contracts (`shared/`)

Shared event names and JSON Schema payload definitions used as the contract boundary between `backend-api` (Node/Express) and `backend-ml` (Python/FastAPI).

## Contents

- [`contracts/events.js`](./contracts/events.js): Defines canonical `EVENTS` constants (`DOCUMENT_UPLOADED`, `DOCUMENT_PROCESSED`, `GITHUB_SYNC_REQUESTED`, `EVIDENCE_UPDATED`, `OPPORTUNITY_ADDED`, `MATCH_RECALCULATION_REQUESTED`, `ASSESSMENT_COMPLETED`, `READINESS_UPDATED`, `APPLICATION_STATUS_CHANGED`).
- [`contracts/payloads.json`](./contracts/payloads.json): JSON Schema contracts for `ExtractionPayload` and `AnalysisPayload`.

## Usage

This folder is a library/contract module rather than a standalone runnable server. Import `EVENTS` in Node services via:

```js
const { EVENTS } = require('../../shared/contracts/events');
```
