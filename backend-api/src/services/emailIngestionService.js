const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const User = require('../models/User');
const Opportunity = require('../models/Opportunity');
const SourceDocument = require('../models/SourceDocument');
const EmailIngestionRecord = require('../models/EmailIngestionRecord');
const { enqueueOpportunityProcessing } = require('./ingestionQueueService');
const eventBus = require('./eventBus');

const UPLOAD_DIR = path.join(__dirname, '../../uploads');
const SUPPORTED_ATTACHMENT_EXTS = new Set([
  '.pdf', '.docx', '.doc', '.txt', '.md', '.png', '.jpg', '.jpeg', '.webp'
]);
const SUPPORTED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
  'text/markdown',
  'image/png',
  'image/jpeg',
  'image/webp'
]);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function getIngestDomain() {
  return (process.env.EMAIL_INGEST_DOMAIN || 'ingest.careerlens.app').trim().toLowerCase();
}

function buildIngestionAddress(token) {
  return `jobs+${token}@${getIngestDomain()}`;
}

async function ensureUserIngestionAddress(userId, forceRegenerate = false) {
  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  if (!user.ingestionToken || forceRegenerate) {
    user.ingestionToken = crypto.randomBytes(8).toString('hex');
    user.ingestionUpdatedAt = new Date();
    await user.save();
  }

  return {
    token: user.ingestionToken,
    address: buildIngestionAddress(user.ingestionToken),
    updatedAt: user.ingestionUpdatedAt || user.updatedAt
  };
}

function extractTokenFromRecipient(recipientRaw = '') {
  const text = String(recipientRaw || '');
  const match = text.match(/jobs\+([a-f0-9]{8,32})@/i);
  return match ? match[1].toLowerCase() : null;
}

async function resolveUserByIngestionAddress(recipientRaw) {
  const token = extractTokenFromRecipient(recipientRaw);
  if (!token) return null;
  return User.findOne({ ingestionToken: token });
}

function stripHtmlToText(html = '') {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|br)\s*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function decodeQuotedPrintable(str = '') {
  const cleaned = str.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(cleaned.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function decodeBodyPart(rawBody, encoding = '') {
  const enc = String(encoding || '').trim().toLowerCase();
  if (enc === 'base64') {
    return Buffer.from(rawBody.replace(/\s+/g, ''), 'base64');
  }
  if (enc === 'quoted-printable') {
    return Buffer.from(decodeQuotedPrintable(rawBody), 'utf8');
  }
  return Buffer.from(rawBody, 'utf8');
}

function parseHeadersBlock(headerRaw = '') {
  const unfolded = headerRaw.replace(/\r?\n([ \t]+)/g, ' ');
  const headers = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (headers[key]) {
      headers[key] = `${headers[key]}, ${val}`;
    } else {
      headers[key] = val;
    }
  }
  return headers;
}

function extractHeaderParam(headerVal = '', paramName) {
  const regex = new RegExp(`${paramName}\\s*=\\s*(?:"([^"]+)"|([^;\\s]+))`, 'i');
  const match = String(headerVal).match(regex);
  return match ? (match[1] || match[2] || '').trim() : '';
}

function parseMimeEntity(rawStr, collector) {
  const splitMatch = rawStr.match(/\r?\n\r?\n/);
  if (!splitMatch) return;
  const splitIdx = splitMatch.index;
  const headers = parseHeadersBlock(rawStr.slice(0, splitIdx));
  const bodyStr = rawStr.slice(splitIdx + splitMatch[0].length);

  const contentType = headers['content-type'] || 'text/plain';
  const mimeType = contentType.split(';')[0].trim().toLowerCase();
  const encoding = headers['content-transfer-encoding'] || '';
  const disposition = headers['content-disposition'] || '';

  if (mimeType.startsWith('multipart/')) {
    const boundary = extractHeaderParam(contentType, 'boundary');
    if (!boundary) return;
    const escaped = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = bodyStr.split(new RegExp(`--${escaped}(?:--)?\\r?\\n?`));
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed || trimmed === '--') continue;
      parseMimeEntity(part, collector);
    }
    return;
  }

  const fileName =
    extractHeaderParam(disposition, 'filename') ||
    extractHeaderParam(contentType, 'name');
  const isAttachment =
    disposition.toLowerCase().includes('attachment') ||
    Boolean(fileName);

  const decodedBuffer = decodeBodyPart(bodyStr, encoding);

  if (isAttachment && fileName) {
    collector.attachments.push({
      originalname: fileName,
      mimetype: mimeType,
      buffer: decodedBuffer,
      size: decodedBuffer.length
    });
    return;
  }

  if (mimeType === 'text/plain' && !collector.text) {
    collector.text = decodedBuffer.toString('utf8').trim();
  } else if (mimeType === 'text/html' && !collector.html) {
    collector.html = decodedBuffer.toString('utf8').trim();
  }
}

function parseEmlBuffer(buffer) {
  const rawStr = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer || '');
  const splitMatch = rawStr.match(/\r?\n\r?\n/);
  const headerRaw = splitMatch ? rawStr.slice(0, splitMatch.index) : rawStr;
  const headers = parseHeadersBlock(headerRaw);

  const collector = {
    text: '',
    html: '',
    attachments: []
  };

  parseMimeEntity(rawStr, collector);

  const bodyText = collector.text || (collector.html ? stripHtmlToText(collector.html) : '');

  return {
    from: headers['from'] || '',
    to: headers['to'] || headers['delivered-to'] || headers['x-original-to'] || '',
    subject: headers['subject'] || '',
    date: headers['date'] || '',
    messageId: (headers['message-id'] || '').replace(/[<>]/g, '').trim(),
    text: bodyText,
    html: collector.html,
    attachments: collector.attachments
  };
}

function cleanSubjectToTitle(subject = '') {
  return String(subject || '')
    .replace(/^(?:\s*(?:fwd?|re|fw)\s*:\s*)+/gi, '')
    .replace(/\[(?:placement|careers?|jobs?|hiring|urgent|campus)[^\]]*\]/gi, '')
    .trim();
}

function extractSenderDomainCompany(sender = '') {
  const emailMatch = String(sender).match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
  if (!emailMatch) return '';
  const domain = emailMatch[1].toLowerCase();
  const freeProviders = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'protonmail.com', 'live.com']);
  if (freeProviders.has(domain) || /\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/i.test(domain) || /tpo|placement/i.test(sender)) {
    return '';
  }
  const root = domain.split('.')[0];
  return root.charAt(0).toUpperCase() + root.slice(1);
}

function extractEmailEntitiesFromText(bodyText = '', subject = '', sender = '') {
  const body = String(bodyText || '');
  const roleMatch = body.match(
    /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Job\s+Profile|Profile|Job\s+Role|Role|Position|Job\s+Title|Designation|Opening)\s*[:\-–]\s*([^\n]{2,120})/i
  );
  const title = roleMatch?.[1] ? roleMatch[1].trim() : cleanSubjectToTitle(subject);

  let company = '';
  const companyLabel = body.match(
    /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Company\s+Name|Company|Employer|Organi[sz]ation)\s*[:\-–]\s*([^\n]{2,80})/i
  );
  if (companyLabel?.[1]) {
    company = companyLabel[1].trim();
  }
  if (!company) {
    const aboutMatch = body.match(/(?:^|\n)\s*About\s+([A-Z][A-Za-z0-9&.,' \-]{1,50}?)\s*:/);
    if (aboutMatch?.[1] && !/^(?:the\s+role|the\s+job|us|this|opportunity|internship|company)$/i.test(aboutMatch[1].trim())) {
      company = aboutMatch[1].trim();
    }
  }
  if (!company) {
    const driveBy = body.match(
      /(?:recruitment\s+drive|campus\s+drive|hiring\s+drive|drive|opening|opportunity)\s+by\s+([A-Z][A-Za-z0-9&.,' \-]{1,50}?)(?=\s+(?:for|on|at|to|with|in)\b|[.,;\n]|$)/i
    );
    if (driveBy?.[1]) company = driveBy[1].trim();
  }
  if (!company && subject.includes('|')) {
    const segs = subject
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 50 && !/registration|recruitment|drive|batch|branch|b\.tech|bba|mba|eligible|placement/i.test(s));
    if (segs.length > 0) company = segs[0];
  }
  if (!company) company = extractSenderDomainCompany(sender);

  const locMatch = body.match(
    /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Job\s+Location|Work\s+Location|Office\s+Location|Location|Locations|Venue|Work\s*Mode|Mode\s+of\s+Work)\s*[:\-–]\s*([^\n]{2,110})/i
  );
  const location = locMatch?.[1] ? locMatch[1].trim() : '';

  return { title, company, location };
}

function looksLikeJobOrPlacementEmail({ subject = '', bodyText = '', attachmentNames = [] }) {
  const combined = `${subject}\n${bodyText}`.trim();
  if (attachmentNames.length > 0 && combined.length >= 10) {
    return { valid: true };
  }
  if (combined.length < 40) {
    return { valid: false, reason: 'Email content is too short and contains no supported JD attachments.' };
  }

  const noiseSignals = /\b(one-time password|otp\b|verification code|password reset|payment receipt|invoice #|order confirmed|delivered today|unsubscribe from this newsletter)\b/i;
  const jobSignals = /\b(job|intern(ship)?|role|opening|position|hiring|apply|placement|campus|recruit(ment|er)?|developer|engineer|analyst|designer|architect|requirements?|responsibilit(y|ies)|qualifications?|ctc|stipend|package|salary|eligibility|resume|skills?|full[- ]?time|part[- ]?time|remote|hybrid|jd\b)\b/i;

  if (noiseSignals.test(combined) && !jobSignals.test(combined)) {
    return { valid: false, reason: 'Email appears to be a transactional notification or newsletter rather than a job posting.' };
  }
  if (!jobSignals.test(combined)) {
    return { valid: false, reason: 'No job description, hiring, or placement signals detected in email content.' };
  }
  return { valid: true };
}

function computeContentHash({ sender = '', subject = '', bodyText = '' }) {
  const normalized = [
    String(sender).trim().toLowerCase(),
    cleanSubjectToTitle(subject).toLowerCase(),
    String(bodyText).replace(/\s+/g, ' ').trim().slice(0, 900).toLowerCase()
  ].join('|');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function persistAttachmentsToDisk(attachments = []) {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }

  const savedFiles = [];
  const summary = [];

  for (const att of attachments) {
    const fileName = att.originalname || att.filename || 'attachment';
    const mimeType = (att.mimetype || att.contentType || '').toLowerCase();
    const ext = path.extname(fileName).toLowerCase();
    const size = att.size || (att.buffer ? att.buffer.length : 0);

    if (ext === '.eml' || mimeType === 'message/rfc822') {
      continue;
    }

    const isSupported =
      SUPPORTED_ATTACHMENT_EXTS.has(ext) ||
      SUPPORTED_ATTACHMENT_MIMES.has(mimeType);

    if (!isSupported) {
      summary.push({
        fileName,
        mimeType,
        size,
        status: 'UNSUPPORTED',
        error: `Unsupported attachment type (${ext || mimeType || 'unknown'}).`
      });
      continue;
    }

    if (size > MAX_ATTACHMENT_BYTES) {
      summary.push({
        fileName,
        mimeType,
        size,
        status: 'FAILED',
        error: 'Attachment exceeds 10MB size limit.'
      });
      continue;
    }

    try {
      let diskPath = att.path;
      if (!diskPath) {
        const rawBuf = Buffer.isBuffer(att.buffer)
          ? att.buffer
          : att.content
          ? Buffer.from(att.content, att.encoding === 'base64' ? 'base64' : 'utf8')
          : null;

        if (!rawBuf || rawBuf.length === 0) {
          summary.push({
            fileName,
            mimeType,
            size: 0,
            status: 'FAILED',
            error: 'Attachment body was empty or unreadable.'
          });
          continue;
        }

        const safeName = `email-att-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext || '.bin'}`;
        diskPath = path.join(UPLOAD_DIR, safeName);
        fs.writeFileSync(diskPath, rawBuf);
      }

      const relativePath = path.isAbsolute(diskPath)
        ? path.relative(path.join(__dirname, '../..'), diskPath)
        : diskPath;

      savedFiles.push({
        fileName,
        mimeType: mimeType || 'application/octet-stream',
        filePath: relativePath
      });
      summary.push({
        fileName,
        mimeType: mimeType || 'application/octet-stream',
        size,
        status: 'PARSED',
        error: ''
      });
    } catch (err) {
      summary.push({
        fileName,
        mimeType,
        size,
        status: 'FAILED',
        error: err.message || 'Failed to store attachment.'
      });
    }
  }

  return { savedFiles, summary };
}

async function ingestEmailPayload({
  user,
  channel = 'FORWARDED',
  sender = '',
  subject = '',
  bodyText = '',
  htmlBody = '',
  messageId = '',
  threadId = '',
  receivedAt = null,
  attachments = [],
  sourceUrl = '',
  hintTitle = '',
  hintCompany = '',
  hintLocation = ''
}) {
  const normalizedBody = (bodyText && bodyText.trim())
    ? bodyText.trim()
    : (htmlBody ? stripHtmlToText(htmlBody) : '');

  const cleanMsgId = String(messageId || '').replace(/[<>]/g, '').trim();
  const contentHash = computeContentHash({ sender, subject, bodyText: normalizedBody });

  const duplicateOpp = await Opportunity.findOne({
    user: user._id,
    $or: [
      ...(cleanMsgId ? [{ 'emailMetadata.messageId': cleanMsgId }] : []),
      { 'emailMetadata.contentHash': contentHash }
    ]
  });

  if (duplicateOpp) {
    const dupRecord = await EmailIngestionRecord.create({
      user: user._id,
      channel,
      sender,
      subject,
      messageId: cleanMsgId,
      contentHash,
      receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
      status: 'DUPLICATE_SKIPPED',
      opportunity: duplicateOpp._id,
      reason: 'Matching email was already ingested into Job Inbox.',
      rawPreview: normalizedBody.slice(0, 280)
    });

    return {
      success: true,
      isDuplicate: true,
      status: 'DUPLICATE_SKIPPED',
      message: 'This email opportunity is already saved in your Job Inbox.',
      opportunity: duplicateOpp,
      record: dupRecord
    };
  }

  const { savedFiles, summary } = persistAttachmentsToDisk(attachments);
  const parsedAttachmentNames = savedFiles.map((f) => f.fileName);

  const relevance = looksLikeJobOrPlacementEmail({
    subject,
    bodyText: normalizedBody,
    attachmentNames: parsedAttachmentNames
  });

  if (!relevance.valid) {
    const hasFailedAttachments = summary.some((a) => a.status === 'FAILED' || a.status === 'UNSUPPORTED');
    const skipStatus = hasFailedAttachments && normalizedBody.length < 40
      ? 'FAILED_ATTACHMENT'
      : 'UNRELATED_SKIPPED';

    const skipRecord = await EmailIngestionRecord.create({
      user: user._id,
      channel,
      sender,
      subject,
      messageId: cleanMsgId,
      contentHash,
      receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
      status: skipStatus,
      attachmentSummary: summary,
      reason: relevance.reason,
      rawPreview: normalizedBody.slice(0, 280)
    });

    await eventBus.notifyUser(user._id, {
      type: 'PROCESSING_FAILED',
      category: 'PROCESSING',
      title: skipStatus === 'FAILED_ATTACHMENT'
        ? 'Email Attachment Could Not Be Parsed'
        : 'Email Skipped (Not a Job Posting)',
      message: `${subject || 'Forwarded Email'}: ${relevance.reason}`,
      actionUrl: '/profile?tab=Email',
      metadata: { recordId: String(skipRecord._id), channel }
    });

    return {
      success: false,
      skipped: true,
      status: skipStatus,
      error: relevance.reason,
      record: skipRecord
    };
  }

  let sourceDoc = null;
  const primaryAttachment = savedFiles[0] || null;
  if (primaryAttachment) {
    sourceDoc = await SourceDocument.create({
      user: user._id,
      fileName: primaryAttachment.fileName,
      fileType: primaryAttachment.mimeType,
      fileUrl: primaryAttachment.filePath,
      documentType: 'JOB_DESCRIPTION',
      processingStatus: 'PENDING'
    });
  }

  const parsedEntities = extractEmailEntitiesFromText(normalizedBody, subject, sender);
  const cleanedTitle = (hintTitle || '').trim() || parsedEntities.title;
  const resolvedCompanyHint = (hintCompany || '').trim() || parsedEntities.company;
  const resolvedLocationHint = (hintLocation || '').trim() || parsedEntities.location || null;

  const contextHeader = [
    sender ? `Email From: ${sender}` : '',
    subject ? `Email Subject: ${subject}` : '',
    parsedAttachmentNames.length > 0 ? `Attachments: ${parsedAttachmentNames.join(', ')}` : ''
  ].filter(Boolean).join('\n');

  const combinedText = [contextHeader, normalizedBody].filter(Boolean).join('\n\n');

  const opportunity = await Opportunity.create({
    user: user._id,
    title: cleanedTitle || 'Analyzing Opportunity...',
    company: resolvedCompanyHint || 'Analyzing Company...',
    location: resolvedLocationHint,
    url: sourceUrl || '',
    sourceUrl: sourceUrl || '',
    rawText: combinedText,
    source: 'EMAIL_INGESTION',
    emailMetadata: {
      channel,
      sender,
      subject,
      messageId: cleanMsgId,
      threadId: String(threadId || ''),
      receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
      attachmentNames: summary.map((a) => a.fileName),
      contentHash
    },
    sourceDocument: sourceDoc ? sourceDoc._id : null,
    status: 'SAVED',
    statusHistory: [{
      fromStatus: null,
      toStatus: 'SAVED',
      changedAt: new Date(),
      note: `Ingested via ${channel === 'WEBMAIL_CAPTURE' ? 'Extension Webmail Capture' : 'Forward-to-CareerLens'} (${sender || 'unknown sender'})`,
      source: 'EMAIL'
    }],
    processingStatus: 'PENDING'
  });

  const { run } = await enqueueOpportunityProcessing({
    userId: user._id,
    opportunityId: opportunity._id,
    documentId: sourceDoc ? sourceDoc._id : null,
    filePath: primaryAttachment ? primaryAttachment.filePath : null,
    text: combinedText,
    url: sourceUrl || '',
    preserveMetadata: {
      title: Boolean(hintTitle && hintTitle.trim()),
      company: Boolean(hintCompany && hintCompany.trim()),
      location: Boolean(hintLocation && hintLocation.trim()),
      url: Boolean(sourceUrl && sourceUrl.trim())
    }
  });

  const record = await EmailIngestionRecord.create({
    user: user._id,
    channel,
    sender,
    subject,
    messageId: cleanMsgId,
    contentHash,
    receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
    status: 'INGESTED',
    opportunity: opportunity._id,
    attachmentSummary: summary,
    reason: 'Queued for JD extraction and skill compatibility scoring.',
    rawPreview: normalizedBody.slice(0, 280)
  });

  return {
    success: true,
    isDuplicate: false,
    status: 'INGESTED',
    message: 'Email ingested and queued for JD extraction.',
    opportunity,
    runId: run._id,
    record
  };
}

module.exports = {
  ensureUserIngestionAddress,
  resolveUserByIngestionAddress,
  parseEmlBuffer,
  stripHtmlToText,
  ingestEmailPayload
};
