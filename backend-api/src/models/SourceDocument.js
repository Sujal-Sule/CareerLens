const mongoose = require('mongoose');

const sourceDocumentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  fileName: {
    type: String,
    required: true
  },
  fileType: {
    type: String, // e.g., 'PDF', 'DOCX'
    required: true
  },
  fileUrl: {
    type: String, // Path or cloud storage URL
    required: true
  },
  documentType: {
    type: String,
    enum: ['RESUME', 'JOB_DESCRIPTION', 'COVER_LETTER', 'TRANSCRIPT', 'OTHER'],
    default: 'RESUME'
  },
  processingStatus: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
    default: 'PENDING'
  },
  extractedData: {
    type: mongoose.Schema.Types.Mixed
  },
  parsedContent: {
    type: mongoose.Schema.Types.Mixed
  },
  errorDetail: {
    type: String,
    default: ''
  }
}, { timestamps: true });

// Reprocessing and Invalidation rule:
// If a source document (like a Resume) is deleted, we must remove all evidence derived from it
sourceDocumentSchema.pre('findOneAndDelete', async function(next) {
  const doc = await this.model.findOne(this.getQuery());
  if (doc) {
    await mongoose.model('Evidence').deleteMany({ 
      sourceReference: doc._id.toString(), 
      sourceType: 'RESUME' 
    });
  }
  next();
});

module.exports = mongoose.model('SourceDocument', sourceDocumentSchema);
