const fs = require('fs');
const path = require('path');
const { Worker } = require('bullmq');
const connection = require('../config/redis').connection;
const axios = require('axios');
const { mlUrl, mlHeaders } = require('../config/ml');
const { traceAiOperation } = require('../instrumentation');
const SourceDocument = require('../models/SourceDocument');
const { refreshReadinessIfInitialized } = require('./readinessService');
const eventBus = require('./eventBus');

const processingWorker = new Worker('processing-queue', async job => {
  if (job.name === 'RESUME_EXTRACTION') {
    const { documentId, userId } = job.data;
    const ProcessingRun = require('../models/ProcessingRun');

    const sourceDoc = await SourceDocument.findById(documentId);
    if (!sourceDoc) throw new Error('Document not found');
    const fileUrl = sourceDoc.fileUrl || job.data.filePath;

    await SourceDocument.findByIdAndUpdate(documentId, { processingStatus: 'PROCESSING', errorDetail: '' });
    const run = await ProcessingRun.findOneAndUpdate(
      { jobId: job.id },
      { status: 'PROCESSING', progress: 15, $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );

    eventBus.emitRunProgress({
      userId,
      runId: run?._id,
      jobId: String(job.id),
      taskType: 'RESUME_EXTRACTION',
      progress: 20,
      stage: 'PARSING',
      message: 'Extracting text and skill entities from resume...',
      targetEntity: { entityModel: 'SourceDocument', entityId: documentId }
    });

    try {
      const path = require('path');
      const absolutePath = path.resolve(__dirname, '../../', fileUrl);

      const response = await traceAiOperation(
        {
          name: 'api.resume.extract',
          feature: 'resume-parse',
          userId: String(userId),
          sessionId: String(documentId),
          input: { documentId: String(documentId), fileName: sourceDoc.fileName }
        },
        async (span) => {
          const res = await axios.post(
            mlUrl(`/extract/resume?file_path=${encodeURIComponent(absolutePath)}`),
            null,
            { headers: mlHeaders(userId, documentId) }
          );
          span.update({
            output: {
              skillsCount: (res.data?.skills || []).length,
              projectsCount: (res.data?.projects || []).length
            }
          });
          return res;
        }
      );
      const extractedData = response.data;

      await SourceDocument.findByIdAndUpdate(documentId, {
        processingStatus: 'COMPLETED',
        parsedContent: extractedData,
        extractedData,
        errorDetail: ''
      });

      eventBus.emitRunProgress({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'RESUME_EXTRACTION',
        progress: 60,
        stage: 'SYNTHESIZING',
        message: 'Reconciling profile, project, and skill evidence graph...',
        targetEntity: { entityModel: 'SourceDocument', entityId: documentId }
      });
      
      const StudentProfile = require('../models/StudentProfile');
      const Skill = require('../models/Skill');
      const Project = require('../models/Project');
      
      let profile = await StudentProfile.findOne({ user: userId });
      if (!profile) {
        profile = new StudentProfile({ user: userId });
      }
      
      if (extractedData.headline && extractedData.headline !== 'Failed to read file path') {
        profile.headline = extractedData.headline;
      }
      if (extractedData.targetRoles && extractedData.targetRoles.length > 0) {
        profile.targetRoles = extractedData.targetRoles;
      }
      if (extractedData.experience && extractedData.experience.length > 0) {
        profile.experience = extractedData.experience;
      }
      if (extractedData.education && extractedData.education.length > 0) {
        profile.education = extractedData.education;
      }
      if (extractedData.projects && extractedData.projects.length > 0) {
        profile.projects = extractedData.projects;
      }
      await profile.save();

      const normList = extractedData.normalizedSkills || [];
      if (normList.length > 0) {
        for (const item of normList) {
          try {
            await Skill.findOneAndUpdate(
              { user: userId, name: item.canonical },
              {
                $set: { category: item.category },
                $setOnInsert: { user: userId, name: item.canonical, confidenceScore: 0 }
              },
              { upsert: true }
            );
          } catch (e) {
            console.error(`Error saving skill ${item.canonical}:`, e.message);
          }
        }
      } else if (extractedData.skills && extractedData.skills.length > 0) {
        for (const skillName of extractedData.skills) {
          try {
            await Skill.findOneAndUpdate(
              { user: userId, name: skillName },
              { $setOnInsert: { user: userId, name: skillName, confidenceScore: 0 } },
              { upsert: true }
            );
          } catch (e) {
            console.error(`Error saving skill ${skillName}:`, e.message);
          }
        }
      }

      const { adaptResumeExtraction, adaptProject } = require('./evidenceAdapters');
      const { replaceSourceTypeEvidence, reconcileSourceEvidence, removeSourceEvidence } = require('./evidenceGraphService');

      const resumeEvidenceItems = adaptResumeExtraction({
        documentId,
        fileName: sourceDoc.fileName,
        extractedData,
        activityDate: new Date()
      });
      await replaceSourceTypeEvidence(userId, 'RESUME', resumeEvidenceItems);

      if (extractedData.projects && extractedData.projects.length > 0) {
        const extractedTitles = new Set(extractedData.projects.map(p => p.title).filter(Boolean));
        const oldResumeProjects = await Project.find({ user: userId, source: 'RESUME_EXTRACTION' });
        for (const oldProj of oldResumeProjects) {
          if (!extractedTitles.has(oldProj.title)) {
            await Project.findByIdAndDelete(oldProj._id);
            await removeSourceEvidence(userId, 'PROJECT', oldProj._id.toString());
          }
        }
        for (const proj of extractedData.projects) {
          try {
            const projDoc = await Project.findOneAndUpdate(
              { user: userId, title: proj.title },
              {
                $set: {
                  user: userId,
                  title: proj.title,
                  description: proj.description || '',
                  technologies: proj.technologies || [],
                  source: 'RESUME_EXTRACTION'
                }
              },
              { upsert: true, returnDocument: 'after' }
            );
            const projItems = adaptProject({ project: projDoc, activityDate: projDoc.updatedAt || new Date() });
            await reconcileSourceEvidence(userId, 'PROJECT', projDoc._id.toString(), projItems);
          } catch (e) {
            console.error(`Error saving project ${proj.title}:`, e.message);
          }
        }
      }
      
      await ProcessingRun.findOneAndUpdate(
        { jobId: job.id },
        { status: 'COMPLETED', progress: 100, completedAt: new Date() }
      );
      if (fileUrl) {
        const uploadsRoot = path.resolve(__dirname, '../../uploads');
        const resolvedUpload = path.resolve(__dirname, '../../', fileUrl);
        if (resolvedUpload.startsWith(uploadsRoot) && fs.existsSync(resolvedUpload)) {
          try {
            fs.unlinkSync(resolvedUpload);
          } catch {}
        }
      }
      await refreshReadinessIfInitialized(userId, { triggerReason: 'DATA_CHANGE' });

      eventBus.emitRunCompleted({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'RESUME_EXTRACTION',
        resultPayload: { fileName: sourceDoc.fileName },
        targetEntity: { entityModel: 'SourceDocument', entityId: documentId }
      });

      eventBus.emitEvidenceUpdated(userId, {
        source: 'RESUME',
        documentId: String(documentId)
      });

      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_COMPLETE',
        category: 'EVIDENCE',
        title: 'Resume Processed',
        message: `Extracted profile and evidence from ${sourceDoc.fileName}.`,
        actionUrl: '/profile',
        metadata: { documentId: String(documentId), fileName: sourceDoc.fileName },
        dedupKey: `resume_extraction_${documentId}`
      });
    } catch (err) {
      console.error(`Failed to process document ${documentId}:`, err.message);
      await SourceDocument.findByIdAndUpdate(documentId, {
        processingStatus: 'FAILED',
        errorDetail: err.message
      });
      await ProcessingRun.findOneAndUpdate(
        { jobId: job.id },
        { status: 'FAILED', errorDetail: err.message }
      );

      eventBus.emitRunFailed({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'RESUME_EXTRACTION',
        errorDetail: err.message,
        targetEntity: { entityModel: 'SourceDocument', entityId: documentId }
      });

      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_FAILED',
        category: 'PROCESSING',
        title: 'Resume Extraction Failed',
        message: err.message,
        actionUrl: '/profile',
        metadata: { documentId: String(documentId) }
      });
      throw err;
    }
  }

  if (job.name === 'JD_EXTRACTION') {
    const { opportunityId, documentId, filePath, text, url, userId, preserveMetadata = {} } = job.data;
    const Opportunity = require('../models/Opportunity');
    const ProcessingRun = require('../models/ProcessingRun');

    const opportunity = await Opportunity.findById(opportunityId);
    if (!opportunity) throw new Error('Opportunity not found');

    await Opportunity.findByIdAndUpdate(opportunityId, {
      processingStatus: 'PROCESSING',
      processingError: ''
    });
    const run = await ProcessingRun.findOneAndUpdate(
      { jobId: job.id },
      { status: 'PROCESSING', progress: 20, $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );
    if (documentId) {
      await SourceDocument.findByIdAndUpdate(documentId, { processingStatus: 'PROCESSING', errorDetail: '' });
    }

    eventBus.emitRunProgress({
      userId,
      runId: run?._id,
      jobId: String(job.id),
      taskType: 'JD_EXTRACTION',
      progress: 25,
      stage: 'PARSING',
      message: 'Extracting job description requirements...',
      targetEntity: { entityModel: 'Opportunity', entityId: opportunityId }
    });

    eventBus.emitOpportunityUpdated(userId, {
      opportunityId: String(opportunityId),
      processingStatus: 'PROCESSING',
      title: opportunity.title,
      company: opportunity.company
    });

    try {
      const path = require('path');
      const mlPayload = {
        text: text || opportunity.rawText || '',
        url: url || opportunity.url || ''
      };
      if (filePath) {
        mlPayload.file_path = path.resolve(__dirname, '../../', filePath);
      }

      const response = await traceAiOperation(
        {
          name: 'api.jd.extract',
          feature: 'jd-extract',
          userId: String(userId),
          sessionId: String(opportunityId),
          input: { opportunityId: String(opportunityId), textLength: mlPayload.text.length, hasFile: Boolean(mlPayload.file_path) }
        },
        async (span) => {
          const res = await axios.post(mlUrl('/extract/job-description'), mlPayload, {
            headers: mlHeaders(userId, opportunityId)
          });
          span.update({
            output: {
              isValidJd: Boolean(res.data?.is_valid_jd),
              skillsCount: (res.data?.skills || []).length,
              requirementsCount: (res.data?.requirements || []).length
            }
          });
          return res;
        }
      );
      const jdData = response.data;

      if (!jdData.is_valid_jd) {
        const errorMsg = jdData.validation_error || 'Invalid or unparseable job description';
        await Opportunity.findByIdAndUpdate(opportunityId, {
          processingStatus: 'FAILED',
          processingError: errorMsg
        });
        if (documentId) {
          await SourceDocument.findByIdAndUpdate(documentId, {
            processingStatus: 'FAILED',
            errorDetail: errorMsg
          });
        }
        await ProcessingRun.findOneAndUpdate(
          { jobId: job.id },
          { status: 'FAILED', errorDetail: errorMsg }
        );

        eventBus.emitRunFailed({
          userId,
          runId: run?._id,
          jobId: String(job.id),
          taskType: 'JD_EXTRACTION',
          errorDetail: errorMsg,
          targetEntity: { entityModel: 'Opportunity', entityId: opportunityId }
        });

        eventBus.emitOpportunityUpdated(userId, {
          opportunityId: String(opportunityId),
          processingStatus: 'FAILED',
          processingError: errorMsg
        });

        await eventBus.notifyUser(userId, {
          type: 'PROCESSING_FAILED',
          category: 'PROCESSING',
          title: 'Job Extraction Needs Review',
          message: errorMsg,
          actionUrl: `/jobs/${opportunityId}`,
          metadata: { opportunityId: String(opportunityId) },
          dedupKey: `jd_extraction_fail_${opportunityId}`
        });
        return;
      }

      const hasRealTitle = opportunity.title && !['Analyzing Opportunity...', 'Untitled Role'].includes(opportunity.title);
      const hasRealCompany = opportunity.company && !['Analyzing Company...', 'Unknown Company'].includes(opportunity.company);
      const resolvedTitle =
        (preserveMetadata.title && hasRealTitle ? opportunity.title : null) ||
        jdData.title ||
        (hasRealTitle ? opportunity.title : 'Untitled Role');
      const resolvedCompany =
        (preserveMetadata.company && hasRealCompany ? opportunity.company : null) ||
        jdData.company ||
        (hasRealCompany ? opportunity.company : 'Unknown Company');
      const resolvedLocation =
        (preserveMetadata.location ? opportunity.location : null) || jdData.location || opportunity.location || null;
      const resolvedUrl =
        (preserveMetadata.url ? opportunity.url : null) || jdData.source_url || opportunity.url || null;
      const resolvedDeadline =
        (preserveMetadata.deadline ? opportunity.deadline : null) || jdData.application_deadline || opportunity.deadline || null;

      await Opportunity.findByIdAndUpdate(opportunityId, {
        title: resolvedTitle,
        company: resolvedCompany,
        location: resolvedLocation,
        sourceUrl: resolvedUrl || opportunity.sourceUrl || null,
        url: resolvedUrl,
        deadline: resolvedDeadline,
        description: jdData.description || opportunity.description || '',
        rawText: jdData.raw_text || opportunity.rawText || '',
        skills: jdData.skills || [],
        normalizedSkills: jdData.normalizedSkills || [],
        nontechnicalSkills: jdData.nontechnicalSkills || [],
        responsibilities: jdData.responsibilities || [],
        experienceRequirements: jdData.experienceRequirements || [],
        educationRequirements: jdData.educationRequirements || [],
        requirements: jdData.requirements || [],
        processingStatus: 'PROCESSING',
        processingError: ''
      });

      eventBus.emitRunProgress({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'JD_EXTRACTION',
        progress: 75,
        stage: 'MATCHING',
        message: 'Computing compatibility against student evidence graph...',
        targetEntity: { entityModel: 'Opportunity', entityId: opportunityId }
      });

      let matchScore = null;
      try {
        const { computeOpportunityMatch } = require('./matchingService');
        const matchRes = await computeOpportunityMatch(userId, opportunityId);
        matchScore = matchRes?.overallScore ?? null;
      } catch (matchErr) {
        console.error(`Semantic match precompute skipped for ${opportunityId}:`, matchErr.message);
      }

      await Opportunity.findByIdAndUpdate(opportunityId, {
        processingStatus: 'COMPLETED',
        processingError: ''
      });

      if (documentId) {
        await SourceDocument.findByIdAndUpdate(documentId, {
          processingStatus: 'COMPLETED',
          extractedData: jdData,
          errorDetail: ''
        });
      }

      await ProcessingRun.findOneAndUpdate(
        { jobId: job.id },
        { status: 'COMPLETED', progress: 100, completedAt: new Date() }
      );
      await refreshReadinessIfInitialized(userId, { triggerReason: 'DATA_CHANGE' });

      eventBus.emitRunCompleted({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'JD_EXTRACTION',
        resultPayload: { matchScore },
        targetEntity: { entityModel: 'Opportunity', entityId: opportunityId }
      });

      eventBus.emitOpportunityUpdated(userId, {
        opportunityId: String(opportunityId),
        processingStatus: 'COMPLETED',
        title: resolvedTitle,
        company: resolvedCompany,
        matchScore,
        requirementsCount: (jdData.requirements || []).length
      });

      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_COMPLETE',
        category: 'MATCH',
        title: `Analyzed: ${resolvedTitle}`,
        message: `${resolvedCompany} requirements extracted and compatibility scored.`,
        actionUrl: `/jobs/${opportunityId}`,
        metadata: { opportunityId: String(opportunityId), matchScore, title: resolvedTitle, company: resolvedCompany },
        dedupKey: `jd_extraction_${opportunityId}`
      });
    } catch (err) {
      console.error(`Failed to process opportunity ${opportunityId}:`, err.message);
      await Opportunity.findByIdAndUpdate(opportunityId, {
        processingStatus: 'FAILED',
        processingError: err.message
      });
      if (documentId) {
        await SourceDocument.findByIdAndUpdate(documentId, {
          processingStatus: 'FAILED',
          errorDetail: err.message
        });
      }
      await ProcessingRun.findOneAndUpdate(
        { jobId: job.id },
        { status: 'FAILED', errorDetail: err.message }
      );

      eventBus.emitRunFailed({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'JD_EXTRACTION',
        errorDetail: err.message,
        targetEntity: { entityModel: 'Opportunity', entityId: opportunityId }
      });

      eventBus.emitOpportunityUpdated(userId, {
        opportunityId: String(opportunityId),
        processingStatus: 'FAILED',
        processingError: err.message
      });

      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_FAILED',
        category: 'PROCESSING',
        title: 'Job Processing Failed',
        message: err.message,
        actionUrl: `/jobs/${opportunityId}`,
        metadata: { opportunityId: String(opportunityId) },
        dedupKey: `jd_fail_${opportunityId}`
      });
      throw err;
    }
  }

  if (job.name === 'GITHUB_SYNC') {
    const { userId, mode = 'full' } = job.data;
    const ProcessingRun = require('../models/ProcessingRun');
    const { syncUserGitHubRepositories } = require('./githubService');

    const run = await ProcessingRun.findOneAndUpdate(
      { jobId: String(job.id) },
      { status: 'PROCESSING', progress: 15, $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );

    eventBus.emitRunProgress({
      userId,
      runId: run?._id,
      jobId: String(job.id),
      taskType: 'GITHUB_SYNC',
      progress: 20,
      stage: 'FETCHING',
      message: 'Fetching GitHub repositories and activity...',
      targetEntity: { entityModel: 'User', entityId: userId }
    });

    try {
      const result = await syncUserGitHubRepositories(userId, { mode });
      const { syncStats, isPartial, partialReason } = result;

      await ProcessingRun.findOneAndUpdate(
        { jobId: String(job.id) },
        {
          status: 'COMPLETED',
          progress: 100,
          completedAt: new Date(),
          resultPayload: syncStats,
          ...(isPartial ? { errorDetail: partialReason } : {})
        }
      );
      await refreshReadinessIfInitialized(userId, { triggerReason: 'DATA_CHANGE' });

      eventBus.emitRunCompleted({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'GITHUB_SYNC',
        resultPayload: syncStats,
        targetEntity: { entityModel: 'User', entityId: userId }
      });

      eventBus.emitEvidenceUpdated(userId, {
        source: 'GITHUB',
        syncStats
      });

      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_COMPLETE',
        category: 'EVIDENCE',
        title: isPartial ? 'GitHub Sync Partial' : 'GitHub Repositories Synced',
        message: isPartial
          ? partialReason
          : `Synced ${syncStats.totalRepos} repos, ${syncStats.authoredCommitsTotal} authored commits, and ${syncStats.githubEvidenceCount} skill evidence records.`,
        actionUrl: '/profile?tab=github',
        metadata: { syncStats },
        dedupKey: `github_sync_${userId}`
      });
    } catch (err) {
      await ProcessingRun.findOneAndUpdate(
        { jobId: String(job.id) },
        { status: 'FAILED', errorDetail: err.message }
      );

      eventBus.emitRunFailed({
        userId,
        runId: run?._id,
        jobId: String(job.id),
        taskType: 'GITHUB_SYNC',
        errorDetail: err.message,
        targetEntity: { entityModel: 'User', entityId: userId }
      });

      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_FAILED',
        category: 'PROCESSING',
        title: 'GitHub Sync Failed',
        message: err.message,
        actionUrl: '/profile?tab=github',
        metadata: { error: err.message },
        dedupKey: `github_sync_fail_${userId}`
      });
      throw err;
    }
  }
}, { connection });

processingWorker.on('failed', (job, err) => {
  console.error(`Job ${job.id} failed with error ${err.message}`);
});

module.exports = processingWorker;
