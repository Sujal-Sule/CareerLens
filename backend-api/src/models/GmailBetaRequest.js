const mongoose = require('mongoose');

const gmailBetaRequestSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    trim: true,
    default: ''
  },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  note: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ''
  },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED'],
    default: 'PENDING'
  },
  approvalToken: {
    type: String,
    index: true,
    default: null
  },
  approvedAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

gmailBetaRequestSchema.index({ userId: 1, email: 1 }, { unique: true });
gmailBetaRequestSchema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.model('GmailBetaRequest', gmailBetaRequestSchema);
