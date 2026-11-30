const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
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
    .replace(/^(?:\s*(?:fwd?|re|fw|email\s+subject|job\s+alert)\s*:\s*)+/gi, '')
    .replace(/\[(?:placement|careers?|jobs?|hiring|urgent|campus)[^\]]*\]/gi, '')
    .replace(/\s*\|\s*linkedin\s*$/i, '')
    .trim();
}

function parseTitleCompanyLocationFromSubject(subject = '') {
  const cleaned = cleanSubjectToTitle(subject);
  const atInMatch = cleaned.match(/^(.{2,90}?)\s+at\s+([A-Z0-9][A-Za-z0-9&.,'()\- ]{1,60}?)\s+in\s+([A-Za-z0-9,.\- ]{2,50})$/i);
  if (atInMatch) {
    return {
      title: atInMatch[1].trim(),
      company: atInMatch[2].trim(),
      location: atInMatch[3].trim()
    };
  }
  const atMatch = cleaned.match(/^(.{2,90}?)\s+at\s+([A-Z0-9][A-Za-z0-9&.,'()\- ]{1,60})$/i);
  if (atMatch) {
    return {
      title: atMatch[1].trim(),
      company: atMatch[2].trim(),
      location: ''
    };
  }
  return { title: cleaned, company: '', location: '' };
}

function extractSenderDomainCompany(sender = '') {
  const emailMatch = String(sender).match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
  if (!emailMatch) return '';
  const domain = emailMatch[1].toLowerCase();
  const freeProviders = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'protonmail.com', 'live.com']);
  const aggregators = new Set(['linkedin.com', 'naukri.com', 'internshala.com', 'unstop.com', 'indeed.com', 'glassdoor.com']);
  if (freeProviders.has(domain) || aggregators.has(domain) || /\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/i.test(domain) || /tpo|placement/i.test(sender)) {
    return '';
  }
  const root = domain.split('.')[0];
  return root.charAt(0).toUpperCase() + root.slice(1);
}

function extractJobUrlsFromEmail({ htmlBody = '', bodyText = '', sourceUrl = '' }) {
  const rawSources = [String(sourceUrl || ''), String(htmlBody || ''), String(bodyText || '')].join('\n');
  const rawUrls = rawSources.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
  const linkedinJobIds = [];
  const seenLinkedin = new Set();
  const portalUrls = [];
  const seenPortal = new Set();

  for (const raw of rawUrls) {
    const cleaned = raw.replace(/&amp;/gi, '&').replace(/[.,;]+$/, '');
    const liMatch = cleaned.match(/linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)/i);
    if (liMatch) {
      const id = liMatch[1];
      if (!seenLinkedin.has(id)) {
        seenLinkedin.add(id);
        linkedinJobIds.push(id);
      }
      continue;
    }
    if (
      /(?:internshala\.com\/internship\/detail\/|unstop\.com\/(?:jobs|internships)\/|boards\.greenhouse\.io\/|jobs\.lever\.co\/|myworkdayjobs\.com\/|indeed\.com\/viewjob|naukri\.com\/job-listings)/i.test(cleaned)
      && !seenPortal.has(cleaned)
    ) {
      seenPortal.add(cleaned);
      portalUrls.push(cleaned);
    }
  }

  return {
    linkedinUrls: linkedinJobIds.map((id) => ({
      id,
      canonicalUrl: `https://www.linkedin.com/jobs/view/${id}/`,
      guestApiUrl: `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`
    })),
    portalUrls
  };
}

function parseJsonLdJobPosting(html = '') {
  const scripts = String(html || '').match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const tag of scripts) {
    const inner = tag.replace(/^<script[^>]*>|<\/script>$/gi, '').trim();
    try {
      const parsed = JSON.parse(inner);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item && item['@type'] === 'JobPosting') {
          const locObj = item.jobLocation?.address || (Array.isArray(item.jobLocation) ? item.jobLocation[0]?.address : null);
          const locParts = locObj
            ? [locObj.addressLocality, locObj.addressRegion, locObj.addressCountry].filter(Boolean)
            : [];
          return {
            title: String(item.title || '').trim(),
            company: String(item.hiringOrganization?.name || '').trim(),
            location: locParts.join(', '),
            description: stripHtmlToText(item.description || '')
          };
        }
      }
    } catch {}
  }
  return null;
}

function extractTextBetweenClass(html = '', classRegex) {
  const match = String(html || '').match(new RegExp(`<([a-z0-9]+)[^>]*class=["'][^"']*${classRegex}[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
  return match?.[2] ? stripHtmlToText(match[2]) : '';
}

async function fetchExternalJobPostingDetails({ htmlBody = '', bodyText = '', sourceUrl = '', subject = '' }) {
  const { linkedinUrls, portalUrls } = extractJobUrlsFromEmail({ htmlBody, bodyText, sourceUrl });
  const headers = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml',
    'Accept-Language': 'en-US,en;q=0.9'
  };

  for (const li of linkedinUrls.slice(0, 2)) {
    for (const targetUrl of [li.guestApiUrl, li.canonicalUrl]) {
      try {
        const res = await axios.get(targetUrl, {
          headers,
          timeout: 6500,
          maxRedirects: 5,
          validateStatus: (s) => s >= 200 && s < 500
        });
        if (res.status !== 200 || typeof res.data !== 'string') continue;
        const html = res.data;
        if (/authwall|security check|captcha|sign in to linkedin/i.test(html) && !/show-more-less-html__markup|description__text/i.test(html)) {
          continue;
        }
        const jsonLd = parseJsonLdJobPosting(html);
        if (jsonLd && jsonLd.description && jsonLd.description.length >= 80) {
          return {
            fetched: true,
            url: li.canonicalUrl,
            title: jsonLd.title,
            company: jsonLd.company,
            location: jsonLd.location,
            description: jsonLd.description
          };
        }
        const title =
          extractTextBetweenClass(html, 'top-card-layout__title|topcard__title') ||
          (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ? stripHtmlToText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)[1]) : '');
        const company = extractTextBetweenClass(html, 'topcard__org-name-link|top-card-layout__first-subline');
        const location = extractTextBetweenClass(html, 'topcard__flavor--bullet');
        const descMatch = html.match(/<div[^>]*class=["'][^"']*(?:show-more-less-html__markup|description__text)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
        const description = descMatch?.[1] ? stripHtmlToText(descMatch[1]) : '';
        if (description && description.length >= 80) {
          return {
            fetched: true,
            url: li.canonicalUrl,
            title: title || '',
            company: company || '',
            location: location || '',
            description
          };
        }
      } catch {}
    }
    return { fetched: false, url: li.canonicalUrl, title: '', company: '', location: '', description: '' };
  }

  for (const pUrl of portalUrls.slice(0, 1)) {
    try {
      const res = await axios.get(pUrl, {
        headers,
        timeout: 6500,
        maxRedirects: 5,
        validateStatus: (s) => s >= 200 && s < 500
      });
      if (res.status === 200 && typeof res.data === 'string') {
        const jsonLd = parseJsonLdJobPosting(res.data);
        if (jsonLd && jsonLd.description && jsonLd.description.length >= 80) {
          return { fetched: true, url: pUrl, ...jsonLd };
        }
      }
    } catch {}
    return { fetched: false, url: pUrl, title: '', company: '', location: '', description: '' };
  }

  return { fetched: false, url: sourceUrl || '', title: '', company: '', location: '', description: '' };
}

function extractEmailEntitiesFromText(bodyText = '', subject = '', sender = '') {
  const body = String(bodyText || '');
  const subjParsed = parseTitleCompanyLocationFromSubject(subject);
  const roleMatch = body.match(
    /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Job\s+Profile|Profile|Job\s+Role|Role|Position|Job\s+Title|Designation|Opening)\s*[:\-–]\s*([^\n]{2,120})/i
  );
  const title = roleMatch?.[1] ? roleMatch[1].trim() : subjParsed.title;

  let company = '';
  const companyLabel = body.match(
    /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Company\s+Name|Company|Employer|Organi[sz]ation)\s*[:\-–]\s*([^\n]{2,80})/i
  );
  if (companyLabel?.[1]) {
    company = companyLabel[1].trim();
  }
  if (!company && subjParsed.company) {
    company = subjParsed.company;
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
      .filter((s) => s.length >= 2 && s.length <= 50 && !/registration|recruitment|drive|batch|branch|b\.tech|bba|mba|eligible|placement|linkedin/i.test(s));
    if (segs.length > 0) company = segs[0];
  }
  if (!company) company = extractSenderDomainCompany(sender);

  const locMatch = body.match(
    /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Job\s+Location|Work\s+Location|Office\s+Location|Location|Locations|Venue|Work\s*Mode|Mode\s+of\s+Work)\s*[:\-–]\s*([^\n]{2,110})/i
  );
  const location = locMatch?.[1] ? locMatch[1].trim() : subjParsed.location;

  return { title, company, location };
}

function looksLikeJobOrPlacementEmail({ sender = '', subject = '', bodyText = '', htmlBody = '', attachmentNames = [] }) {
  const cleanSubj = String(subject || '').trim();
  const combined = `${cleanSubj}\n${bodyText}`.trim();
  const senderLow = String(sender || '').toLowerCase();

  const hardNoiseSubjectOrTop = /\b(people viewed your profile|who'?s viewing your profile|appeared in .* searches|wants to connect|accepted your invitation|sent you a message|commented on|liked your post|endorsed you|work anniversary|congratulate .* on|trending in your network|read updated blog|updated blog|career advice|resume tips|webinar|masterclass|workshop|course recommendation|upgrade to premium|one-time password|otp\b|verification code|password reset|payment receipt|invoice #|order confirmed|delivered today)\b/i;
  if (hardNoiseSubjectOrTop.test(cleanSubj) || hardNoiseSubjectOrTop.test(String(bodyText || '').slice(0, 600))) {
    return { valid: false, reason: 'Skipped social notification, blog newsletter, or transactional alert.' };
  }

  if (/^this email was intended for\b/i.test(cleanSubj)) {
    return { valid: false, reason: 'Skipped LinkedIn social digest notification.' };
  }

  const isLinkedInSocialSender = /(invitations|messages-noreply|updates-noreply|notifications-noreply|newsletters-noreply)@linkedin\.com/i.test(senderLow);
  const hasDirectJobUrl = /(?:linkedin\.com\/(?:comm\/)?jobs\/view\/\d+|internshala\.com\/internship\/detail\/|unstop\.com\/(?:jobs|internships)\/|boards\.greenhouse\.io\/|jobs\.lever\.co\/|myworkdayjobs\.com\/|indeed\.com\/viewjob|naukri\.com\/job-listings)/i.test(`${htmlBody}\n${bodyText}`);

  if (isLinkedInSocialSender && !hasDirectJobUrl) {
    return { valid: false, reason: 'Skipped non-job LinkedIn social/network email.' };
  }

  if (attachmentNames.length > 0 && combined.length >= 10) {
    return { valid: true };
  }
  if (combined.length < 40 && !hasDirectJobUrl) {
    return { valid: false, reason: 'Email content is too short and contains no supported JD attachments or job links.' };
  }

  if (hasDirectJobUrl) {
    return { valid: true };
  }

  const strongPlacementOrJobSignals = /\b(campus\s+drive|placement\s+drive|recruitment\s+drive|tpo\b|training\s*(?:&|and)\s*placement|job\s+alert|jobs?\s+match|we\s+are\s+hiring|is\s+hiring|hiring\s+for|hiring\s+software|job\s+opening|job\s+description|job\s+profile|application\s+deadline|last\s+date\s+to\s+apply|shortlisted|interview\s+(?:invitation|scheduled|slot|round)|online\s+assessment|coding\s+assessment|offer\s+letter|summer\s+internship|ctc\b|stipend|eligibility\s+criteria|eligible\s+branches|apply\s+now|apply\s+by|jd\b)\b/i;
  const mediumHiringSignals = /\b(hiring|internship|intern\b|placement|recruit(?:ment|er)?|requirements?|responsibilit(?:y|ies)|qualifications?|salary|package|role\s*:|position\s*:|opening\s*:)\b/i;

  const isKnownJobAlertSender = /(jobalerts-noreply@linkedin\.com|jobs-noreply@linkedin\.com|careers@|talent@|recruiting@|hr@|tpo@|placement)/i.test(senderLow);

  if (strongPlacementOrJobSignals.test(combined)) {
    return { valid: true };
  }
  const medMatches = combined.match(new RegExp(mediumHiringSignals.source, 'gi')) || [];
  if (isKnownJobAlertSender && medMatches.length >= 1) {
    return { valid: true };
  }
  if (medMatches.length >= 2) {
    return { valid: true };
  }

  return { valid: false, reason: 'No placement, hiring, or job-posting signals detected in email.' };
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
  hintLocation = '',
  suppressSkipNotification = false
}) {
  const rawNormalizedBody = (bodyText && bodyText.trim())
    ? bodyText.trim()
    : (htmlBody ? stripHtmlToText(htmlBody) : '');
  const normalizedBody = rawNormalizedBody
    .replace(/This email was intended for[\s\S]*$/i, '')
    .trim() || rawNormalizedBody;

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
    sender,
    subject,
    bodyText: normalizedBody,
    htmlBody,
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

    if (!suppressSkipNotification) {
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
    }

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
  const externalJob = await fetchExternalJobPostingDetails({
    htmlBody,
    bodyText: normalizedBody,
    sourceUrl,
    subject
  });

  const resolvedUrl = externalJob.url || sourceUrl || '';
  const cleanedTitle = (hintTitle || '').trim() || externalJob.title || parsedEntities.title;
  const resolvedCompanyHint = (hintCompany || '').trim() || externalJob.company || parsedEntities.company;
  const resolvedLocationHint = (hintLocation || '').trim() || externalJob.location || parsedEntities.location || null;

  const effectiveBody = externalJob.fetched && externalJob.description
    ? `${cleanedTitle ? `Role: ${cleanedTitle}\n` : ''}${resolvedCompanyHint ? `Company: ${resolvedCompanyHint}\n` : ''}${resolvedLocationHint ? `Location: ${resolvedLocationHint}\n` : ''}\n${externalJob.description}`
    : `${cleanedTitle ? `${cleanedTitle}\n` : ''}${resolvedCompanyHint ? `Company: ${resolvedCompanyHint}\n` : ''}${resolvedLocationHint ? `Location: ${resolvedLocationHint}\n` : ''}\n${normalizedBody}`;

  const combinedText = effectiveBody.trim();

  const opportunity = await Opportunity.create({
    user: user._id,
    title: cleanedTitle || 'Analyzing Opportunity...',
    company: resolvedCompanyHint || 'Analyzing Company...',
    location: resolvedLocationHint,
    url: resolvedUrl,
    sourceUrl: resolvedUrl,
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
      note: externalJob.fetched
        ? `Ingested via ${channel} & extracted full job posting from ${resolvedUrl}`
        : `Ingested via ${channel === 'WEBMAIL_CAPTURE' ? 'Extension Webmail Capture' : channel} (${sender || 'unknown sender'})`,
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
    url: resolvedUrl,
    preserveMetadata: {
      title: Boolean(cleanedTitle),
      company: Boolean(resolvedCompanyHint),
      location: Boolean(resolvedLocationHint),
      url: Boolean(resolvedUrl)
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
  looksLikeJobOrPlacementEmail,
  extractEmailEntitiesFromText,
  extractJobUrlsFromEmail,
  ingestEmailPayload
};
