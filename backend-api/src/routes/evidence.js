const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const {
  getStudentSkillGraph,
  syncUserEvidenceGraph,
  ingestManualSkillEvidence,
  ingestAdapterPayload,
  updateEvidenceItem,
  deleteEvidenceItem
} = require('../services/evidenceGraphService');
const { refreshReadinessIfInitialized } = require('../services/readinessService');
const eventBus = require('../services/eventBus');

router.get('/graph', auth, async (req, res, next) => {
  try {
    const graph = await getStudentSkillGraph(req.user._id);
    res.json({ success: true, ...graph });
  } catch (err) {
    next(err);
  }
});

router.post('/sync', auth, async (req, res, next) => {
  try {
    const graph = await syncUserEvidenceGraph(req.user._id);
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    eventBus.emitEvidenceUpdated(req.user._id, { action: 'SYNC' });
    res.json({ success: true, ...graph });
  } catch (err) {
    next(err);
  }
});

router.get('/skills/:skillId', auth, async (req, res, next) => {
  try {
    const graph = await getStudentSkillGraph(req.user._id, true);
    const skillNode = graph.skills.find(s => String(s._id) === String(req.params.skillId));
    if (!skillNode) {
      return res.status(404).json({ success: false, error: 'Skill not found' });
    }
    res.json({ success: true, skill: skillNode });
  } catch (err) {
    next(err);
  }
});

router.post('/', auth, async (req, res, next) => {
  try {
    const { adapter } = req.body;
    if (adapter && ['github', 'assessment', 'interview', 'project'].includes(adapter)) {
      const result = await ingestAdapterPayload(req.user._id, adapter, req.body);
      await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
      eventBus.emitEvidenceUpdated(req.user._id, { action: 'ADAPTER_INGEST', adapter });
      const graph = await getStudentSkillGraph(req.user._id, true);
      return res.status(201).json({ success: true, ...result, graph });
    }
    const result = await ingestManualSkillEvidence(req.user._id, req.body);
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    eventBus.emitEvidenceUpdated(req.user._id, { action: 'MANUAL_INGEST' });
    res.status(201).json({ success: true, skill: result.skill, evidence: result.evidence });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', auth, async (req, res, next) => {
  try {
    const updated = await updateEvidenceItem(req.user._id, req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Evidence item not found' });
    }
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    eventBus.emitEvidenceUpdated(req.user._id, { action: 'UPDATE', evidenceId: req.params.id });
    res.json({ success: true, ...updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', auth, async (req, res, next) => {
  try {
    const removed = await deleteEvidenceItem(req.user._id, req.params.id);
    if (!removed) {
      return res.status(404).json({ success: false, error: 'Evidence item not found' });
    }
    await refreshReadinessIfInitialized(req.user._id, { triggerReason: 'DATA_CHANGE' });
    eventBus.emitEvidenceUpdated(req.user._id, { action: 'DELETE', evidenceId: req.params.id });
    res.json({ success: true, ...removed });
  } catch (err) {
    next(err);
  }
});

router.get('/skill/:skillId/raw', auth, async (req, res, next) => {
  try {
    const [skill, evidence] = await Promise.all([
      Skill.findOne({ _id: req.params.skillId, user: req.user._id }),
      Evidence.find({ user: req.user._id, skill: req.params.skillId }).sort({ activityDate: -1 })
    ]);
    if (!skill) return res.status(404).json({ success: false, error: 'Skill not found' });
    res.json({ success: true, skill, evidence });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

