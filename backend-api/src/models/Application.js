const mongoose = require('mongoose');

const applicationSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  opportunity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Opportunity',
    required: true
  },
  status: {
    type: String,
    enum: ['DISCOVERED', 'SAVED', 'PREPARING', 'APPLIED', 'ASSESSMENT', 'INTERVIEW', 'INTERVIEWING', 'OFFER', 'REJECTED'],
    default: 'PREPARING'
  },
  appliedDate: {
    type: Date
  },
  notes: {
    type: String
  }
}, { timestamps: true });

module.exports = mongoose.model('Application', applicationSchema);
