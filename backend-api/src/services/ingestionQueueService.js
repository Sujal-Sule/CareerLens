const ProcessingRun = require('../models/ProcessingRun');
const { processingQueue } = require('../config/redis');
const eventBus = require('./eventBus');

async function enqueueOpportunityProcessing({
  userId,
  opportunityId,
  documentId = null,
  filePath = null,
  text = '',
  url = '',
  preserveMetadata = {}
}) {
  const job = await processingQueue.add('JD_EXTRACTION', {
    userId,
    opportunityId,
    documentId,
    filePath,
    text,
    url,
    preserveMetadata
  });

  const run = await ProcessingRun.create({
    user: userId,
    jobId: job.id,
    taskType: 'JD_EXTRACTION',
    status: 'QUEUED',
    targetEntity: {
      entityModel: 'Opportunity',
      entityId: opportunityId
    }
  });

  eventBus.emitRunProgress({
    userId,
    runId: run._id,
    jobId: String(job.id),
    taskType: 'JD_EXTRACTION',
    progress: 5,
    stage: 'QUEUED',
    message: 'Job extraction queued for analysis...',
    targetEntity: { entityModel: 'Opportunity', entityId: opportunityId }
  });

  eventBus.emitOpportunityUpdated(userId, {
    opportunityId: String(opportunityId),
    processingStatus: 'PENDING'
  });

  return { job, run };
}

module.exports = {
  enqueueOpportunityProcessing
};
