/**
 * CareerLens Shared Event Contracts
 * This defines the standard events that the Node API and FastAPI emit/consume.
 */
const EVENTS = {
  // Document Processing
  DOCUMENT_UPLOADED: 'document.uploaded',
  DOCUMENT_PROCESSED: 'document.processed',
  
  // GitHub Sync
  GITHUB_SYNC_REQUESTED: 'github.sync_requested',
  EVIDENCE_UPDATED: 'evidence.updated',
  
  // Opportunities & Matching
  OPPORTUNITY_ADDED: 'opportunity.added',
  MATCH_RECALCULATION_REQUESTED: 'match.recalculation_requested',
  
  // Readiness & Practice
  ASSESSMENT_COMPLETED: 'assessment.completed',
  INTERVIEW_COMPLETED: 'interview.completed',
  READINESS_UPDATED: 'readiness.updated',
  
  // Email & Applications
  EMAIL_INGESTED: 'email.ingested',
  APPLICATION_STATUS_CHANGED: 'application.status_changed'
};

module.exports = { EVENTS };
