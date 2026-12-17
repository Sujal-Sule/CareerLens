const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const auth = require('../middleware/auth');
const aiQuotaLimiter = require('../middleware/aiQuotaLimiter');
const upload = require('../config/upload');
const StudentProfile = require('../models/StudentProfile');
const SourceDocument = require('../models/SourceDocument');
const ProcessingRun = require('../models/ProcessingRun');
const Project = require('../models/Project');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const MatchResult = require('../models/MatchResult');
const { processingQueue } = require('../config/redis');
const { adaptProject } = require('../services/evidenceAdapters');
const {
  reconcileSourceEvidence,
  removeSourceEvidence,
  ingestManualSkillEvidence
} = require('../services/evidenceGraphService');
const { refreshReadinessIfInitialized } = require('../services/readinessService');

// @route   GET /api/profile
// @desc    Get current user's profile and projects
// @access  Private
router.get('/', auth, async (req, res, next) => {
  try {
    let profile = await StudentProfile.findOne({ user: req.user._id });
    
    if (!profile) {
      // If profile doesn't exist, create an empty one
      profile = await StudentProfile.create({ user: req.user._id });
    }

    let projects = await Project.find({ user: req.user._id });
    if ((!projects || projects.length === 0) && profile.projects && profile.projects.length > 0) {
      projects = profile.projects;
    }
    const Skill = require('../models/Skill');
    const [skills, sourceDocuments] = await Promise.all([
      Skill.find({ user: req.user._id }),
      SourceDocument.find({ user: req.user._id, documentType: 'RESUME' }).sort({ createdAt: -1 }).limit(5)
    ]);

    res.json({ success: true, profile, projects, skills, sourceDocuments });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/profile
// @desc    Update profile (onboarding, education, experience, target roles)
// @access  Private
router.put('/', auth, async (req, res, next) => {
  try {
    const profile = await StudentProfile.findOneAndUpdate(
      { user: req.user._id },
      { $set: req.body },
      { returnDocument: 'after', upsert: true }
    );
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'ROLE_CHANGE' });
    res.json({ success: true, profile });
  } catch (err) {
    next(err);
  }
});

router.post('/projects', auth, async (req, res, next) => {
  try {
    const project = await Project.create({
      ...req.body,
      user: req.user._id,
      source: 'MANUAL'
    });
    const projItems = adaptProject({ project, activityDate: project.updatedAt || new Date() });
    await reconcileSourceEvidence(req.user._id, 'PROJECT', project._id.toString(), projItems);
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    res.status(201).json({ success: true, project });
  } catch (err) {
    next(err);
  }
});

router.put('/projects/:projectId', auth, async (req, res, next) => {
  try {
    const project = await Project.findOneAndUpdate(
      { _id: req.params.projectId, user: req.user._id },
      { $set: req.body },
      { returnDocument: 'after' }
    );
    if (!project) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }
    const projItems = adaptProject({ project, activityDate: new Date() });
    await reconcileSourceEvidence(req.user._id, 'PROJECT', project._id.toString(), projItems);
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    res.json({ success: true, project });
  } catch (err) {
    next(err);
  }
});

router.delete('/projects/:projectId', auth, async (req, res, next) => {
  try {
    const deleted = await Project.findOneAndDelete({ _id: req.params.projectId, user: req.user._id });
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }
    await removeSourceEvidence(req.user._id, 'PROJECT', req.params.projectId);
    await StudentProfile.updateOne(
      { user: req.user._id },
      { $pull: { projects: { title: deleted.title } } }
    );
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    res.json({ success: true, deletedProjectId: req.params.projectId });
  } catch (err) {
    next(err);
  }
});

router.post('/skills', auth, async (req, res, next) => {
  try {
    const result = await ingestManualSkillEvidence(req.user._id, {
      skillName: req.body.name || req.body.skillName,
      category: req.body.category,
      description: req.body.description,
      verified: req.body.verified,
      evidenceKind: req.body.evidenceKind,
      sourceType: req.body.sourceType,
      activityDate: req.body.activityDate
    });
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    res.status(201).json({ success: true, skill: result.skill, evidence: result.evidence });
  } catch (err) {
    next(err);
  }
});

router.delete('/skills/:skillId', auth, async (req, res, next) => {
  try {
    const deleted = await Skill.findOneAndDelete({ _id: req.params.skillId, user: req.user._id });
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Skill not found' });
    }
    await Evidence.deleteMany({ user: req.user._id, skill: req.params.skillId });
    await MatchResult.updateMany({ user: req.user._id }, { $set: { isStale: true } });
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    res.json({ success: true, deletedSkillId: req.params.skillId });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/profile/resume
// @desc    Upload resume and trigger extraction pipeline
// @access  Private
router.post('/resume', [auth, aiQuotaLimiter('RESUME_PARSE', 15), upload.single('resume')], async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400);
      throw new Error('Please upload a resume file (PDF or DOCX)');
    }

    const oldResumes = await SourceDocument.find({
      user: req.user._id,
      documentType: 'RESUME'
    }).select('_id fileUrl').lean();

    const uploadsRoot = path.resolve(__dirname, '../../uploads');
    for (const oldDoc of oldResumes) {
      if (oldDoc.fileUrl) {
        const resolvedOld = path.resolve(oldDoc.fileUrl);
        if (resolvedOld.startsWith(uploadsRoot) && fs.existsSync(resolvedOld)) {
          try {
            fs.unlinkSync(resolvedOld);
          } catch {}
        }
      }
      await SourceDocument.findOneAndDelete({ _id: oldDoc._id, user: req.user._id });
    }

    const document = await SourceDocument.create({
      user: req.user._id,
      fileName: req.file.originalname,
      fileType: req.file.mimetype,
      fileUrl: req.file.path,
      documentType: 'RESUME',
      processingStatus: 'PENDING'
    });

    // 2. Queue the task to BullMQ (which will eventually be picked up by FastAPI/Worker)
    const job = await processingQueue.add('RESUME_EXTRACTION', {
      userId: req.user._id,
      documentId: document._id,
      filePath: req.file.path
    });

    // 3. Create the ProcessingRun to track the status
    const run = await ProcessingRun.create({
      user: req.user._id,
      jobId: job.id,
      taskType: 'RESUME_EXTRACTION',
      status: 'QUEUED',
      targetEntity: {
        entityModel: 'SourceDocument',
        entityId: document._id
      }
    });

    res.status(202).json({ 
      success: true, 
      message: 'Resume uploaded and extraction queued',
      documentId: document._id,
      runId: run._id
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resume/:docId/reprocess', auth, aiQuotaLimiter('RESUME_PARSE', 15), async (req, res, next) => {
  try {
    const document = await SourceDocument.findOne({
      _id: req.params.docId,
      user: req.user._id,
      documentType: 'RESUME'
    });
    if (!document) {
      return res.status(404).json({ success: false, error: 'Resume document not found' });
    }

    const uploadsRoot = path.resolve(__dirname, '../../uploads');
    const resolvedFile = document.fileUrl ? path.resolve(document.fileUrl) : '';
    if (!resolvedFile || !resolvedFile.startsWith(uploadsRoot) || !fs.existsSync(resolvedFile)) {
      return res.status(400).json({
        success: false,
        error: 'Raw resume file was cleaned up after extraction. Please upload your resume again.'
      });
    }

    await SourceDocument.findByIdAndUpdate(document._id, {
      processingStatus: 'PENDING',
      errorDetail: ''
    });

    const job = await processingQueue.add('RESUME_EXTRACTION', {
      userId: req.user._id,
      documentId: document._id,
      filePath: document.fileUrl
    });

    const run = await ProcessingRun.create({
      user: req.user._id,
      jobId: job.id,
      taskType: 'RESUME_EXTRACTION',
      status: 'QUEUED',
      targetEntity: {
        entityModel: 'SourceDocument',
        entityId: document._id
      }
    });

    res.status(202).json({
      success: true,
      message: 'Resume reprocessing queued',
      documentId: document._id,
      runId: run._id
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
