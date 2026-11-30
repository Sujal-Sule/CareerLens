const mongoose = require('mongoose');

const studentProfileSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  headline: {
    type: String
  },
  targetRoles: [{
    type: String
  }],
  education: [{
    institution: String,
    degree: String,
    field: String,
    year: String,
    score: String,
    startDate: Date,
    endDate: Date,
    current: Boolean
  }],
  experience: [{
    company: String,
    title: String,
    description: String,
    duration: String,
    startDate: Date,
    endDate: Date,
    current: Boolean
  }],
  projects: [{
    title: String,
    description: String,
    technologies: [{ type: String }],
    link: String,
    repository: String
  }]
}, { timestamps: true });

module.exports = mongoose.model('StudentProfile', studentProfileSchema);
