const mongoose = require('mongoose');
const Opportunity = require('../models/Opportunity');
const Application = require('../models/Application');
const eventBus = require('./eventBus');

async function promoteSavedOpportunityToPreparing(userId, { targetType, targetKey, triggerLabel = 'interview/assessment' } = {}) {
  if (targetType !== 'OPPORTUNITY' || !targetKey || !mongoose.Types.ObjectId.isValid(String(targetKey))) {
    return null;
  }

  try {
    const opportunity = await Opportunity.findOne({ _id: targetKey, user: userId });
    if (!opportunity || opportunity.status !== 'SAVED') {
      return null;
    }

    if (!Array.isArray(opportunity.statusHistory)) {
      opportunity.statusHistory = [];
    }

    opportunity.statusHistory.push({
      fromStatus: 'SAVED',
      toStatus: 'PREPARING',
      changedAt: new Date(),
      note: `Auto-moved on starting ${triggerLabel}`,
      source: 'SYSTEM'
    });
    opportunity.status = 'PREPARING';
    await opportunity.save();

    await Application.findOneAndUpdate(
      { user: userId, opportunity: opportunity._id },
      { $set: { status: 'PREPARING' } },
      { upsert: true, new: true }
    );

    eventBus.emitOpportunityUpdated(userId, {
      opportunityId: String(opportunity._id),
      status: 'PREPARING',
      fromStatus: 'SAVED',
      title: opportunity.title,
      company: opportunity.company
    });

    return opportunity;
  } catch {
    return null;
  }
}

module.exports = {
  promoteSavedOpportunityToPreparing
};
