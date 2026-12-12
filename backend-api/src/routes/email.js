const express = require('express');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const router = express.Router();
const auth = require('../middleware/auth');
const upload = require('../config/upload');
const EmailIngestionRecord = require('../models/EmailIngestionRecord');
const {
  ensureUserIngestionAddress,
  resolveUserByIngestionAddress,
  parseEmlBuffer,
  ingestEmailPayload
} = require('../services/emailIngestionService');
const {
  getOAuthUrls,
  isGmailOAuthConfigured,
  isOutlookOAuthConfigured,
  verifyConnectorState,
  buildGmailAuthUrl,
  buildOutlookAuthUrl,
  exchangeGmailCode,
  exchangeOutlookCode,
  fetchGmailProfile,
  fetchOutlookProfile,
  saveEmailConnection,
  listGmailMessages,
  listOutlookMessages,
  syncProviderMessages,
  connectEmailWithToken,
  disconnectEmailConnector,
  getEmailConnectorsStatus
} = require('../services/emailConnectorService');

router.get('/forwarding', auth, async (req, res, next) => {
  try {
    const forwarding = await ensureUserIngestionAddress(req.user._id, false);
    const records = await EmailIngestionRecord.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(25)
      .populate('opportunity', 'title company location matchScore processingStatus status')
      .lean();

    const stats = {
      total: records.length,
      ingested: records.filter((r) => r.status === 'INGESTED').length,
      duplicates: records.filter((r) => r.status === 'DUPLICATE_SKIPPED').length,
      skipped: records.filter((r) => r.status === 'UNRELATED_SKIPPED' || r.status === 'FAILED_ATTACHMENT').length
    };

    res.json({
      success: true,
      forwarding,
      records,
      stats
    });
  } catch (err) {
    next(err);
  }
});

router.post('/forwarding/regenerate', auth, async (req, res, next) => {
  try {
    const forwarding = await ensureUserIngestionAddress(req.user._id, true);
    res.json({
      success: true,
      message: 'Forward-to-CareerLens ingestion address rotated.',
      forwarding
    });
  } catch (err) {
    next(err);
  }
});

router.post('/inbound', upload.any(), async (req, res, next) => {
  try {
    const expectedSecret = process.env.EMAIL_INBOUND_SECRET;
    if (expectedSecret) {
      const providedSecret = req.headers['x-careerlens-inbound-secret'] || req.body?.secret;
      if (providedSecret !== expectedSecret) {
        return res.status(401).json({ success: false, error: 'Invalid inbound webhook secret.' });
      }
    }

    let sender = req.body.from || req.body.sender || '';
    let to = req.body.to || req.body.recipient || req.body['delivered-to'] || '';
    let subject = req.body.subject || '';
    let bodyText = req.body.text || req.body['body-plain'] || req.body.bodyText || '';
    let htmlBody = req.body.html || req.body['body-html'] || '';
    let messageId = req.body.messageId || req.body['Message-Id'] || '';
    let receivedAt = req.body.date || req.body.receivedAt || null;
    let attachments = Array.isArray(req.files) ? [...req.files] : [];

    const emlFile = attachments.find(
      (f) => path.extname(f.originalname || '').toLowerCase() === '.eml' || f.mimetype === 'message/rfc822'
    );
    if (emlFile && emlFile.path) {
      const parsed = parseEmlBuffer(fs.readFileSync(emlFile.path));
      sender = sender || parsed.from;
      to = to || parsed.to;
      subject = subject || parsed.subject;
      bodyText = bodyText || parsed.text;
      htmlBody = htmlBody || parsed.html;
      messageId = messageId || parsed.messageId;
      receivedAt = receivedAt || parsed.date;
      attachments = attachments.concat(parsed.attachments || []);
    } else if (req.body.rawEml) {
      const parsed = parseEmlBuffer(req.body.rawEml);
      sender = sender || parsed.from;
      to = to || parsed.to;
      subject = subject || parsed.subject;
      bodyText = bodyText || parsed.text;
      htmlBody = htmlBody || parsed.html;
      messageId = messageId || parsed.messageId;
      receivedAt = receivedAt || parsed.date;
      attachments = attachments.concat(parsed.attachments || []);
    }

    if (Array.isArray(req.body.attachments)) {
      attachments = attachments.concat(req.body.attachments);
    }

    const user = await resolveUserByIngestionAddress(to);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'No CareerLens account matches the recipient forwarding address.'
      });
    }

    const result = await ingestEmailPayload({
      user,
      channel: 'FORWARDED',
      sender,
      subject,
      bodyText,
      htmlBody,
      messageId,
      receivedAt,
      attachments
    });

    const statusCode = result.isDuplicate ? 200 : result.skipped ? 200 : 202;
    res.status(statusCode).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/ingest-forwarded', auth, upload.array('attachments', 5), async (req, res, next) => {
  try {
    let sender = req.body.sender || req.body.from || '';
    let subject = req.body.subject || '';
    let bodyText = req.body.bodyText || req.body.text || '';
    let htmlBody = req.body.html || '';
    let messageId = req.body.messageId || '';
    let attachments = Array.isArray(req.files) ? [...req.files] : [];

    const emlFile = attachments.find(
      (f) => path.extname(f.originalname || '').toLowerCase() === '.eml' || f.mimetype === 'message/rfc822'
    );
    if (emlFile && emlFile.path) {
      const parsed = parseEmlBuffer(fs.readFileSync(emlFile.path));
      sender = sender || parsed.from;
      subject = subject || parsed.subject;
      bodyText = bodyText || parsed.text;
      htmlBody = htmlBody || parsed.html;
      messageId = messageId || parsed.messageId;
      attachments = attachments.concat(parsed.attachments || []);
    } else if (req.body.rawEml) {
      const parsed = parseEmlBuffer(req.body.rawEml);
      sender = sender || parsed.from;
      subject = subject || parsed.subject;
      bodyText = bodyText || parsed.text;
      htmlBody = htmlBody || parsed.html;
      messageId = messageId || parsed.messageId;
      attachments = attachments.concat(parsed.attachments || []);
    }

    if (!bodyText && !htmlBody && attachments.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Please provide forwarded email text, an .eml file, or a JD attachment.'
      });
    }

    const result = await ingestEmailPayload({
      user: req.user,
      channel: 'FORWARDED',
      sender,
      subject,
      bodyText,
      htmlBody,
      messageId,
      attachments,
      sourceUrl: req.body.sourceUrl || '',
      hintTitle: req.body.title || '',
      hintCompany: req.body.company || '',
      hintLocation: req.body.location || ''
    });

    const statusCode = result.isDuplicate ? 200 : result.skipped ? 422 : 202;
    res.status(statusCode).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/capture', auth, async (req, res, next) => {
  try {
    const {
      sender = '',
      subject = '',
      bodyText = '',
      htmlBody = '',
      messageId = '',
      threadId = '',
      url = '',
      title = '',
      company = '',
      location = '',
      attachmentNames = []
    } = req.body;

    if (!bodyText && !htmlBody) {
      return res.status(400).json({
        success: false,
        error: 'No readable email body text was captured from the page.'
      });
    }

    const syntheticAttachments = Array.isArray(attachmentNames)
      ? attachmentNames.filter(Boolean).map((name) => ({ originalname: String(name), size: 0, buffer: Buffer.alloc(0) }))
      : [];

    const result = await ingestEmailPayload({
      user: req.user,
      channel: 'WEBMAIL_CAPTURE',
      sender,
      subject,
      bodyText,
      htmlBody,
      messageId,
      threadId,
      attachments: [],
      sourceUrl: url,
      hintTitle: title,
      hintCompany: company,
      hintLocation: location
    });

    if (result.opportunity && syntheticAttachments.length > 0 && (!result.opportunity.emailMetadata?.attachmentNames || result.opportunity.emailMetadata.attachmentNames.length === 0)) {
      result.opportunity.emailMetadata.attachmentNames = syntheticAttachments.map((a) => a.originalname);
      await result.opportunity.save();
    }

    const statusCode = result.isDuplicate ? 200 : result.skipped ? 422 : 202;
    res.status(statusCode).json(result);
  } catch (err) {
    next(err);
  }
});

function extractUserIdFromReqAuth(req) {
  const headerToken = req.header('Authorization')?.replace('Bearer ', '');
  const queryToken = req.query.token;
  const rawJwt = headerToken || queryToken;
  if (!rawJwt) return null;
  const decoded = jwt.verify(rawJwt, process.env.JWT_SECRET || 'fallback_secret');
  return decoded.id || decoded._id || decoded.userId || null;
}

router.get('/connectors/status', auth, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const connectors = await getEmailConnectorsStatus(req.user._id);
    res.json({ success: true, connectors });
  } catch (err) {
    next(err);
  }
});

const PROVIDER_HANDLERS = {
  gmail: {
    providerKey: 'GOOGLE',
    label: 'Gmail',
    isConfigured: isGmailOAuthConfigured,
    buildUrl: buildGmailAuthUrl,
    exchangeCode: exchangeGmailCode,
    fetchProfile: fetchGmailProfile,
    listMessages: listGmailMessages
  },
  outlook: {
    providerKey: 'OUTLOOK',
    label: 'Outlook',
    isConfigured: isOutlookOAuthConfigured,
    buildUrl: buildOutlookAuthUrl,
    exchangeCode: exchangeOutlookCode,
    fetchProfile: fetchOutlookProfile,
    listMessages: listOutlookMessages
  }
};

for (const [slug, cfg] of Object.entries(PROVIDER_HANDLERS)) {
  router.get(`/${slug}/connect`, async (req, res) => {
    try {
      const userId = extractUserIdFromReqAuth(req);
      if (!userId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      const { frontendUrl } = getOAuthUrls();
      if (!cfg.isConfigured()) {
        if (req.query.mode === 'redirect') {
          const msg = encodeURIComponent(`${cfg.label} OAuth client credentials are not configured on the server.`);
          return res.redirect(`${frontendUrl}/profile?tab=Email&emailConnector=${slug}&status=error&message=${msg}`);
        }
        return res.status(400).json({
          success: false,
          code: 'OAUTH_NOT_CONFIGURED',
          error: `${cfg.label} OAuth is not configured on this server. Set ${cfg.providerKey === 'GOOGLE' ? 'GOOGLE_EMAIL_CLIENT_ID / GOOGLE_EMAIL_CLIENT_SECRET (or GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)' : 'OUTLOOK_CLIENT_ID / OUTLOOK_CLIENT_SECRET'} or connect using an Access Token.`
        });
      }

      const authUrl = cfg.buildUrl(userId);
      if (req.query.mode === 'redirect') {
        return res.redirect(authUrl);
      }
      return res.json({ success: true, url: authUrl });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  });

  router.get(`/${slug}/callback`, async (req, res) => {
    const { frontendUrl } = getOAuthUrls();
    const redirectBase = `${frontendUrl}/profile?tab=Email&emailConnector=${slug}`;
    try {
      const { code, state, error, error_description: errorDescription } = req.query;
      if (error) {
        const msg = encodeURIComponent(errorDescription || error);
        return res.redirect(`${redirectBase}&status=error&message=${msg}`);
      }
      if (!code || !state) {
        const msg = encodeURIComponent(`Missing authorization code or state from ${cfg.label}.`);
        return res.redirect(`${redirectBase}&status=error&message=${msg}`);
      }

      const userId = verifyConnectorState(String(state), cfg.providerKey);
      const tokenBundle = await cfg.exchangeCode(String(code));
      const profile = await cfg.fetchProfile(tokenBundle.accessToken);
      await saveEmailConnection(userId, cfg.providerKey, { ...tokenBundle, profile });

      return res.redirect(`${redirectBase}&status=connected`);
    } catch (err) {
      const msg = encodeURIComponent(err.message || `${cfg.label} OAuth callback failed.`);
      return res.redirect(`${redirectBase}&status=error&message=${msg}`);
    }
  });

  router.post(`/${slug}/connect-token`, auth, async (req, res) => {
    try {
      const { accessToken } = req.body || {};
      await connectEmailWithToken(req.user._id, cfg.providerKey, accessToken);
      const connectors = await getEmailConnectorsStatus(req.user._id);
      res.json({
        success: true,
        message: `${cfg.label} account connected.`,
        connectors
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message || `Failed to connect ${cfg.label} token.` });
    }
  });

  router.get(`/${slug}/messages`, auth, async (req, res) => {
    try {
      const messages = await cfg.listMessages(req.user._id, {
        query: req.query.q || '',
        maxResults: req.query.limit || 12
      });
      res.json({ success: true, messages });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post(`/${slug}/sync`, auth, async (req, res) => {
    try {
      const { messageIds = [], query = '', maxResults = 10 } = req.body || {};
      const summary = await syncProviderMessages(req.user._id, cfg.providerKey, {
        messageIds,
        query,
        maxResults
      });
      const connectors = await getEmailConnectorsStatus(req.user._id);
      res.json({
        success: true,
        summary,
        connectors
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post(`/${slug}/disconnect`, auth, async (req, res, next) => {
    try {
      await disconnectEmailConnector(req.user._id, cfg.providerKey);
      const connectors = await getEmailConnectorsStatus(req.user._id);
      res.json({
        success: true,
        message: `${cfg.label} connector disconnected.`,
        connectors
      });
    } catch (err) {
      next(err);
    }
  });
}

module.exports = router;
