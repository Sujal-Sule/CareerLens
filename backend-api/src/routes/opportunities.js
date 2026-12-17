const express = require('express');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const router = express.Router();
const auth = require('../middleware/auth');
const aiQuotaLimiter = require('../middleware/aiQuotaLimiter');
const upload = require('../config/upload');
const Opportunity = require('../models/Opportunity');
const SourceDocument = require('../models/SourceDocument');
const ProcessingRun = require('../models/ProcessingRun');
const MatchResult = require('../models/MatchResult');
const Notification = require('../models/Notification');
const Application = require('../models/Application');
const { computeOpportunityMatch, getOrComputeOpportunityMatch, makeOverrideKey } = require('../services/matchingService');
const { queryOpportunitiesInbox, getOpportunityFullDetail } = require('../services/opportunityQueryService');
const { processingQueue } = require('../config/redis');
const { refreshReadinessIfInitialized } = require('../services/readinessService');
const { enqueueOpportunityProcessing } = require('../services/ingestionQueueService');
const eventBus = require('../services/eventBus');

router.get('/', auth, async (req, res, next) => {
  try {
    const inbox = await queryOpportunitiesInbox(req.user._id, req.query);
    res.json({ success: true, ...inbox });
  } catch (err) {
    next(err);
  }
});

router.get('/runs/recent', auth, async (req, res, next) => {
  try {
    const limit = Math.min(30, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const runs = await ProcessingRun.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(limit);
    res.json({ success: true, runs });
  } catch (err) {
    next(err);
  }
});

router.post('/reprocess-failed', auth, aiQuotaLimiter('JD_ANALYSIS', 25), async (req, res, next) => {
  try {
    const failedOpps = await Opportunity.find({
      user: req.user._id,
      processingStatus: 'FAILED',
      archived: { $ne: true }
    }).populate('sourceDocument');

    const queuedIds = [];
    for (const opp of failedOpps) {
      await Opportunity.findByIdAndUpdate(opp._id, {
        processingStatus: 'PENDING',
        processingError: ''
      });
      await enqueueOpportunityProcessing({
        userId: req.user._id,
        opportunityId: opp._id,
        documentId: opp.sourceDocument ? opp.sourceDocument._id : null,
        filePath: opp.sourceDocument ? opp.sourceDocument.fileUrl : null,
        text: opp.rawText || '',
        url: opp.url || opp.sourceUrl || ''
      });
      queuedIds.push(opp._id);
    }

    res.status(202).json({
      success: true,
      queuedCount: queuedIds.length,
      queuedOpportunityIds: queuedIds
    });
  } catch (err) {
    next(err);
  }
});

router.post('/recompute-stale', auth, aiQuotaLimiter('JD_ANALYSIS', 25), async (req, res, next) => {
  try {
    const staleMatches = await MatchResult.find({
      user: req.user._id,
      isStale: true
    }).select('opportunity');

    const oppIds = staleMatches.map(m => m.opportunity);
    const completedOpps = oppIds.length > 0
      ? await Opportunity.find({
          _id: { $in: oppIds },
          user: req.user._id,
          processingStatus: 'COMPLETED'
        }).select('_id')
      : [];

    let recomputedCount = 0;
    for (const opp of completedOpps) {
      await computeOpportunityMatch(req.user._id, opp._id);
      recomputedCount += 1;
    }

    res.json({ success: true, recomputedCount });
  } catch (err) {
    next(err);
  }
});

router.get('/candidate-matches', auth, async (req, res, next) => {
  try {
    const { company, url, title } = req.query;
    const filters = { user: req.user._id, archived: { $ne: true } };

    const escapeRegexStr = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const orConditions = [];

    if (url && String(url).trim()) {
      orConditions.push({ url: String(url).trim() });
      orConditions.push({ sourceUrl: String(url).trim() });
    }
    if (company && String(company).trim()) {
      orConditions.push({ company: { $regex: new RegExp(escapeRegexStr(company.trim()), 'i') } });
    }
    if (title && String(title).trim()) {
      orConditions.push({ title: { $regex: new RegExp(escapeRegexStr(title.trim()), 'i') } });
    }

    if (orConditions.length > 0) {
      filters.$or = orConditions;
    }

    const candidates = await Opportunity.find(filters)
      .sort({ updatedAt: -1 })
      .limit(10)
      .select('_id title company status location url sourceUrl appliedAt matchScore processingStatus');

    res.json({ success: true, candidates });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/detail', auth, async (req, res, next) => {
  try {
    const detail = await getOpportunityFullDetail(req.user._id, req.params.id, {
      refreshMatch: req.query.refresh === 'true'
    });
    if (!detail) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }
    res.json({ success: true, ...detail });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', auth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }
    const opportunity = await Opportunity.findOne({
      _id: req.params.id,
      user: req.user._id
    }).populate('sourceDocument');

    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    eventBus.emitOpportunityUpdated(req.user._id, {
      opportunityId: String(opportunity._id),
      status: opportunity.status,
      title: opportunity.title,
      company: opportunity.company
    });

    res.json({ success: true, opportunity });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/opportunities/ingest
// @desc    Ingest opportunity via pasted JD text or file upload (PDF/DOCX/TXT/Images)
// @access  Private
router.post('/ingest', auth, aiQuotaLimiter('JD_ANALYSIS', 25), upload.single('document'), async (req, res, next) => {
  try {
    const { text, title, company, url, location } = req.body;
    const file = req.file;

    if (!file && (!text || text.trim().length < 15)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide either pasted job description text or upload a document file.'
      });
    }

    // Duplicate check: check if already exists for this user by URL or title/company
    if (url) {
      const existing = await Opportunity.findOne({ user: req.user._id, url });
      if (existing) {
        return res.status(200).json({
          success: true,
          message: 'Opportunity already exists with this URL.',
          opportunity: existing,
          isDuplicate: true
        });
      }
    }

const escapeRegex = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (title && company) {
      const existing = await Opportunity.findOne({
        user: req.user._id,
        title: { $regex: new RegExp(`^${escapeRegex(title.trim())}$`, 'i') },
        company: { $regex: new RegExp(`^${escapeRegex(company.trim())}$`, 'i') }
      });
      if (existing) {
        return res.status(200).json({
          success: true,
          message: 'Opportunity already exists with this title and company.',
          opportunity: existing,
          isDuplicate: true
        });
      }
    }

    let sourceDoc = null;
    if (file) {
      sourceDoc = await SourceDocument.create({
        user: req.user._id,
        fileName: file.originalname,
        fileType: file.mimetype,
        fileUrl: file.path,
        documentType: 'JOB_DESCRIPTION',
        processingStatus: 'PENDING'
      });
    }

    const opportunity = await Opportunity.create({
      user: req.user._id,
      title: title || (file ? `Document: ${file.originalname}` : 'Analyzing Opportunity...'),
      company: company || 'Analyzing Company...',
      url: url || '',
      sourceUrl: url || '',
      location: location || null,
      rawText: text || '',
      source: req.body.source || (file && text ? 'HYBRID_IMPORT' : file ? 'FILE_IMPORT' : 'MANUAL_PASTE'),
      sourceDocument: sourceDoc ? sourceDoc._id : null,
      status: 'SAVED',
      processingStatus: 'PENDING'
    });

    const { run } = await enqueueOpportunityProcessing({
      userId: req.user._id,
      opportunityId: opportunity._id,
      documentId: sourceDoc ? sourceDoc._id : null,
      filePath: file ? file.path : null,
      text: text || '',
      url: url || '',
      preserveMetadata: {
        title: Boolean(title && String(title).trim()),
        company: Boolean(company && String(company).trim()),
        location: Boolean(location && String(location).trim()),
        url: Boolean(url && String(url).trim())
      }
    });

    res.status(202).json({
      success: true,
      message: 'Job description ingested and queued for extraction.',
      opportunity,
      runId: run._id
    });
  } catch (err) {
    next(err);
  }
});

const ALLOWED_PIPELINE_STATUSES = [
  'DISCOVERED',
  'SAVED',
  'PREPARING',
  'APPLIED',
  'ASSESSMENT',
  'INTERVIEW',
  'INTERVIEWING',
  'OFFER',
  'REJECTED',
  'ANALYZING',
  'MATCHED'
];

router.patch('/:id/status', auth, async (req, res, next) => {
  try {
    const { status, note, source, appliedAt, interviewDate, assessmentDate, detectedMetadata } = req.body;
    if (!ALLOWED_PIPELINE_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid opportunity status' });
    }

    const opportunity = await Opportunity.findOne({
      _id: req.params.id,
      user: req.user._id
    }).populate('sourceDocument');

    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    const fromStatus = opportunity.status;

    if (!Array.isArray(opportunity.statusHistory)) {
      opportunity.statusHistory = [];
    }

    opportunity.statusHistory.push({
      fromStatus,
      toStatus: status,
      changedAt: new Date(),
      note: note || '',
      source: source || 'MANUAL',
      detectedMetadata: detectedMetadata || null
    });

    opportunity.status = status;

    if (status === 'APPLIED') {
      if (appliedAt) {
        opportunity.appliedAt = new Date(appliedAt);
      } else if (!opportunity.appliedAt) {
        opportunity.appliedAt = new Date();
      }
    }

    if (interviewDate !== undefined) {
      opportunity.interviewDate = interviewDate ? new Date(interviewDate) : null;
    }
    if (assessmentDate !== undefined) {
      opportunity.assessmentDate = assessmentDate ? new Date(assessmentDate) : null;
    }

    await opportunity.save();

    await Application.findOneAndUpdate(
      { user: req.user._id, opportunity: opportunity._id },
      {
        $set: {
          status,
          appliedDate: opportunity.appliedAt,
          notes: opportunity.preparationNotes || ''
        }
      },
      { upsert: true, new: true }
    );

    eventBus.emitOpportunityUpdated(req.user._id, {
      opportunityId: String(opportunity._id),
      status: opportunity.status,
      fromStatus,
      title: opportunity.title,
      company: opportunity.company,
      appliedAt: opportunity.appliedAt,
      interviewDate: opportunity.interviewDate
    });

    if (fromStatus !== status) {
      await eventBus.notifyUser(req.user._id, {
        title: `Stage Changed: ${opportunity.title}`,
        message: `Application moved from ${fromStatus} to ${status} at ${opportunity.company}.`,
        category: 'APPLICATION',
        type: 'APPLICATION_UPDATE',
        actionUrl: `/jobs/${opportunity._id}`
      });
    }

    res.json({ success: true, opportunity });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/status-history', auth, async (req, res, next) => {
  try {
    const opportunity = await Opportunity.findOne({
      _id: req.params.id,
      user: req.user._id
    }).select('status statusHistory appliedAt interviewDate assessmentDate title company').lean();

    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    res.json({
      success: true,
      currentStatus: opportunity.status,
      history: opportunity.statusHistory || [],
      appliedAt: opportunity.appliedAt,
      interviewDate: opportunity.interviewDate,
      assessmentDate: opportunity.assessmentDate
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/application-details', auth, async (req, res, next) => {
  try {
    const { preparationNotes, preparationChecklist, contacts, interviewDate, assessmentDate, appliedAt, salary, notes } = req.body;
    const updates = {};
    if (preparationNotes !== undefined) updates.preparationNotes = preparationNotes;
    if (preparationChecklist !== undefined) updates.preparationChecklist = preparationChecklist;
    if (contacts !== undefined) updates.contacts = contacts;
    if (interviewDate !== undefined) updates.interviewDate = interviewDate ? new Date(interviewDate) : null;
    if (assessmentDate !== undefined) updates.assessmentDate = assessmentDate ? new Date(assessmentDate) : null;
    if (appliedAt !== undefined) updates.appliedAt = appliedAt ? new Date(appliedAt) : null;
    if (salary !== undefined) updates.salary = salary;
    if (notes !== undefined) updates.notes = notes;
    if (req.body.employerAssessment !== undefined) {
      updates.employerAssessment = req.body.employerAssessment;
      if (req.body.employerAssessment?.deadline && !updates.assessmentDate) {
        updates.assessmentDate = new Date(req.body.employerAssessment.deadline);
      }
    }

    const opportunity = await Opportunity.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: updates },
      { returnDocument: 'after' }
    ).populate('sourceDocument');

    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    eventBus.emitOpportunityUpdated(req.user._id, {
      opportunityId: String(opportunity._id),
      ...updates
    });

    res.json({ success: true, opportunity });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', auth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    const allowedFields = ['title', 'company', 'location', 'deadline', 'url', 'sourceUrl', 'rawText', 'description', 'notes', 'archived', 'status'];
    const updates = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        if (key === 'status' && !ALLOWED_PIPELINE_STATUSES.includes(req.body[key])) {
          return res.status(400).json({ success: false, error: 'Invalid opportunity status' });
        }
        updates[key] = req.body[key];
      }
    }
    if (updates.url !== undefined && updates.sourceUrl === undefined) {
      updates.sourceUrl = updates.url;
    }

    const opportunity = await Opportunity.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: updates },
      { returnDocument: 'after' }
    ).populate('sourceDocument');

    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    if (updates.rawText !== undefined || updates.title !== undefined || updates.company !== undefined) {
      await MatchResult.updateOne(
        { user: req.user._id, opportunity: opportunity._id },
        { $set: { isStale: true } }
      );
    }

    res.json({ success: true, opportunity });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', auth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }
    const opportunity = await Opportunity.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id
    });

    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    await Promise.all([
      MatchResult.deleteMany({ user: req.user._id, opportunity: opportunity._id }),
      Application.deleteMany({ user: req.user._id, opportunity: opportunity._id })
    ]);

    if (opportunity.sourceDocument) {
      const removedDoc = await SourceDocument.findOneAndDelete({
        _id: opportunity.sourceDocument,
        user: req.user._id
      });
      if (removedDoc?.fileUrl) {
        const uploadsRoot = path.resolve(__dirname, '../../uploads');
        const resolvedPath = path.resolve(removedDoc.fileUrl);
        if (resolvedPath.startsWith(uploadsRoot) && fs.existsSync(resolvedPath)) {
          fs.unlinkSync(resolvedPath);
        }
      }
    }

    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });

    eventBus.emitOpportunityUpdated(req.user._id, {
      opportunityId: String(opportunity._id),
      deleted: true
    });

    res.json({ success: true, message: 'Opportunity deleted successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/match', auth, async (req, res, next) => {
  try {
    const matchResult = await getOrComputeOpportunityMatch(req.user._id, req.params.id, false);
    res.json({ success: true, match: matchResult });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/match', auth, aiQuotaLimiter('JD_ANALYSIS', 25), async (req, res, next) => {
  try {
    const matchResult = await computeOpportunityMatch(req.user._id, req.params.id);
    res.json({ success: true, match: matchResult });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/match-override', auth, async (req, res, next) => {
  try {
    const { requiredSkill, matchedCanonical, decision } = req.body;
    if (!requiredSkill || !['CONFIRMED', 'REJECTED', 'NONE'].includes(decision)) {
      return res.status(400).json({ success: false, error: 'Invalid override parameters' });
    }

    let matchResult = await MatchResult.findOne({
      opportunity: req.params.id,
      user: req.user._id
    });

    if (!matchResult) {
      matchResult = await computeOpportunityMatch(req.user._id, req.params.id);
    }

    const key = makeOverrideKey(requiredSkill, matchedCanonical);
    if (!matchResult.semanticOverrides) {
      matchResult.semanticOverrides = new Map();
    }
    if (decision === 'NONE') {
      matchResult.semanticOverrides.delete(key);
    } else {
      matchResult.semanticOverrides.set(key, decision);
    }
    await matchResult.save();

    const updatedMatch = await computeOpportunityMatch(req.user._id, req.params.id);
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    res.json({ success: true, match: updatedMatch });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/requirements/:reqId', auth, async (req, res, next) => {
  try {
    const { importance, canonicalSkill, category, userVerified } = req.body;
    const opportunity = await Opportunity.findOne({ _id: req.params.id, user: req.user._id });
    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    const reqItem = opportunity.requirements.id(req.params.reqId);
    if (!reqItem) {
      return res.status(404).json({ success: false, error: 'Requirement not found' });
    }

    if (importance) reqItem.importance = importance;
    if (canonicalSkill) {
      reqItem.canonicalSkill = canonicalSkill;
      reqItem.skill = canonicalSkill;
    }
    if (category) reqItem.category = category;
    if (typeof userVerified === 'boolean') {
      reqItem.userVerified = userVerified;
      if (userVerified) reqItem.isUncertain = false;
    }

    await opportunity.save();

    let updatedMatch = null;
    try {
      updatedMatch = await computeOpportunityMatch(req.user._id, opportunity._id);
    } catch (e) {}
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });

    const refreshedOpp = await Opportunity.findById(opportunity._id).populate('sourceDocument');
    res.json({ success: true, opportunity: refreshedOpp, match: updatedMatch });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/requirements/:reqId', auth, async (req, res, next) => {
  try {
    const opportunity = await Opportunity.findOne({ _id: req.params.id, user: req.user._id });
    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    opportunity.requirements.pull({ _id: req.params.reqId });
    await opportunity.save();

    let updatedMatch = null;
    try {
      updatedMatch = await computeOpportunityMatch(req.user._id, opportunity._id);
    } catch (e) {}
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });

    const refreshedOpp = await Opportunity.findById(opportunity._id).populate('sourceDocument');
    res.json({ success: true, opportunity: refreshedOpp, match: updatedMatch });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reprocess', auth, aiQuotaLimiter('JD_ANALYSIS', 25), async (req, res, next) => {
  try {
    const opportunity = await Opportunity.findOne({ _id: req.params.id, user: req.user._id }).populate('sourceDocument');
    if (!opportunity) {
      return res.status(404).json({ success: false, error: 'Opportunity not found' });
    }

    const corrections = {};
    const body = req.body || {};
    const nextText = body.rawText !== undefined ? body.rawText : body.text;
    if (nextText !== undefined) corrections.rawText = nextText;
    if (body.title !== undefined && String(body.title).trim()) corrections.title = String(body.title).trim();
    if (body.company !== undefined && String(body.company).trim()) corrections.company = String(body.company).trim();
    if (body.location !== undefined) corrections.location = body.location;
    if (body.deadline !== undefined) corrections.deadline = body.deadline;
    if (body.url !== undefined) {
      corrections.url = body.url;
      corrections.sourceUrl = body.url;
    }

    const updatedOpp = await Opportunity.findByIdAndUpdate(
      opportunity._id,
      {
        $set: {
          ...corrections,
          processingStatus: 'PENDING',
          processingError: ''
        }
      },
      { returnDocument: 'after' }
    ).populate('sourceDocument');

    const { run } = await enqueueOpportunityProcessing({
      userId: req.user._id,
      opportunityId: opportunity._id,
      documentId: updatedOpp.sourceDocument ? updatedOpp.sourceDocument._id : null,
      filePath: updatedOpp.sourceDocument ? updatedOpp.sourceDocument.fileUrl : null,
      text: updatedOpp.rawText || '',
      url: updatedOpp.url || updatedOpp.sourceUrl || '',
      preserveMetadata: {
        title: Boolean(corrections.title),
        company: Boolean(corrections.company),
        location: corrections.location !== undefined,
        deadline: corrections.deadline !== undefined,
        url: corrections.url !== undefined
      }
    });

    res.status(202).json({
      success: true,
      message: 'Reprocessing queued.',
      opportunity: updatedOpp,
      runId: run._id
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
