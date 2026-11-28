const mongoose = require('mongoose');

const discoveredJobSchema = new mongoose.Schema({
  provider: {
    type: String,
    enum: ['REMOTIVE', 'ARBEITNOW', 'CAREERLENS_CURATED'],
    required: true
  },
  externalId: {
    type: String,
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  company: {
    type: String,
    required: true,
    trim: true
  },
  location: {
    type: String,
    default: 'Remote'
  },
  remote: {
    type: Boolean,
    default: false
  },
  jobType: {
    type: String,
    default: 'Full-Time'
  },
  url: {
    type: String,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  skills: [{
    type: String
  }],
  publishedAt: {
    type: Date,
    default: Date.now
  },
  fetchedAt: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

discoveredJobSchema.index({ provider: 1, externalId: 1 }, { unique: true });
discoveredJobSchema.index({ fetchedAt: -1 });

module.exports = mongoose.model('DiscoveredJob', discoveredJobSchema);
