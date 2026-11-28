const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String
  },
  url: String,
  repositoryUrl: String,
  technologies: [{
    type: String
  }],
  source: {
    type: String,
    enum: ['MANUAL', 'GITHUB_SYNC', 'RESUME_EXTRACTION'],
    default: 'MANUAL'
  },
  sourceReference: String
}, { timestamps: true });

projectSchema.pre('findOneAndDelete', async function() {
  const doc = await this.model.findOne(this.getQuery());
  if (doc) {
    await mongoose.model('Evidence').deleteMany({ sourceReference: doc._id.toString(), sourceType: 'PROJECT' });
  }
});

module.exports = mongoose.model('Project', projectSchema);
