const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const router = express.Router();
const auth = require('../middleware/auth');
const upload = require('../config/upload');
const EmailIngestionRecord = require('../models/EmailIngestionRecord');
const GmailBetaRequest = require('../models/GmailBetaRequest');
const { sendNotificationEmail } = require('../services/emailOtpService');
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

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderApprovalPage({ title, heading, bodyHtml, tone = 'neutral' }) {
  const accent = tone === 'success' ? '#10b981' : tone === 'error' ? '#ef4444' : '#38bdf8';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — CareerLens</title>
</head>
<body style="margin:0;min-height:100vh;background:#09090b;color:#f4f4f5;font-family:Inter,system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;">
  <main style="width:100%;max-width:480px;background:#18181b;border:1px solid #27272a;border-radius:12px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
    <div style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${accent};margin-bottom:8px;">CareerLens Gmail Beta</div>
    <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#fafafa;">${escapeHtml(heading)}</h1>
    <div style="font-size:14px;line-height:1.6;color:#d4d4d8;">${bodyHtml}</div>
  </main>
</body>
</html>`;
}

router.get('/gmail/beta-request/status', auth, async (req, res, next) => {
  try {
    const request = await GmailBetaRequest.findOne({ userId: req.user._id })
      .select('-approvalToken')
      .sort({ updatedAt: -1 })
      .lean();
    res.json({ success: true, request: request || null });
  } catch (err) {
    next(err);
  }
});

router.post('/gmail/beta-request', auth, async (req, res, next) => {
  try {
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid Gmail address.' });
    }

    const note = String(req.body?.note || '').trim().slice(0, 300);
    const name = String(req.user?.name || req.body?.name || '').trim();
    const approvalToken = crypto.randomBytes(32).toString('hex');

    const updated = await GmailBetaRequest.findOneAndUpdate(
      { userId: req.user._id, email: rawEmail },
      { $set: { name, note, status: 'PENDING', approvalToken, approvedAt: null } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    ).lean();

    const { approvalToken: _omit, ...request } = updated;

    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const approvalUrl = `${proto}://${host}/api/email/gmail/beta-request/approve/${approvalToken}`;

    const notifyTarget = (process.env.ADMIN_NOTIFY_EMAIL || process.env.SMTP_USER || '').trim();
    if (notifyTarget) {
      try {
        await sendNotificationEmail({
          to: notifyTarget,
          subject: `CareerLens Gmail Beta Request: ${rawEmail}`,
          text: [
            `A user requested closed-beta Gmail OAuth access on CareerLens.`,
            `Name: ${name || 'Not specified'}`,
            `Account Email: ${req.user?.email || 'Unknown'}`,
            `Requested Gmail: ${rawEmail}`,
            note ? `Note: ${note}` : null,
            ``,
            `1. First add ${rawEmail} under Google Cloud Auth Platform -> Audience -> Test users.`,
            `2. Then approve and notify the user here:`,
            approvalUrl
          ].filter((line) => line !== null).join('\n'),
          html: `
            <div style="font-family:Inter,Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#09090b;color:#f4f4f5;border-radius:12px;">
              <h2 style="margin:0 0 12px;font-size:18px;color:#fafafa;">Gmail Connector Beta Request</h2>
              <p style="margin:0 0 14px;font-size:14px;color:#d4d4d8;">A user requested closed-beta Gmail access on CareerLens:</p>
              <div style="padding:12px 14px;border-radius:8px;background:#18181b;border:1px solid #27272a;font-size:13px;line-height:1.6;margin-bottom:16px;">
                <div><strong>Name:</strong> ${escapeHtml(name || 'Not specified')}</div>
                <div><strong>Account Email:</strong> ${escapeHtml(req.user?.email || 'Unknown')}</div>
                <div><strong>Requested Gmail:</strong> ${escapeHtml(rawEmail)}</div>
                ${note ? `<div><strong>Note:</strong> ${escapeHtml(note)}</div>` : ''}
              </div>
              <p style="margin:0 0 16px;font-size:13px;color:#a1a1aa;line-height:1.5;">
                First add <strong>${escapeHtml(rawEmail)}</strong> under Google Cloud OAuth Test Users, then click the button below to mark them approved and notify them by email.
              </p>
              <a href="${escapeHtml(approvalUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#10b981;color:#052e16;font-weight:700;font-size:14px;text-decoration:none;">
                Review &amp; Approve Beta Access
              </a>
              <p style="margin:16px 0 0;font-size:12px;color:#71717a;word-break:break-all;">
                Direct link: ${escapeHtml(approvalUrl)}
              </p>
            </div>
          `
        });
      } catch {}
    }

    res.json({ success: true, request });
  } catch (err) {
    next(err);
  }
});

router.get('/gmail/beta-request/approve/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token) {
      return res.status(404).send(renderApprovalPage({
        title: 'Invalid Approval Link',
        heading: 'Invalid or expired approval link',
        bodyHtml: '<p style="margin:0;">This Gmail Beta approval link is invalid or has already been used.</p>',
        tone: 'error'
      }));
    }

    const request = await GmailBetaRequest.findOne({ approvalToken: token }).lean();
    if (!request) {
      return res.status(404).send(renderApprovalPage({
        title: 'Invalid Approval Link',
        heading: 'Invalid or expired approval link',
        bodyHtml: '<p style="margin:0;">This Gmail Beta approval link is invalid or has already been used.</p>',
        tone: 'error'
      }));
    }

    if (request.status === 'APPROVED') {
      return res.status(200).send(renderApprovalPage({
        title: 'Already Approved',
        heading: 'Already approved',
        bodyHtml: `<p style="margin:0;">Gmail Beta access for <strong>${escapeHtml(request.email)}</strong> was already approved.</p>`,
        tone: 'success'
      }));
    }

    const safeAction = `/api/email/gmail/beta-request/approve/${encodeURIComponent(token)}`;
    return res.status(200).send(renderApprovalPage({
      title: 'Approve Gmail Beta Access',
      heading: 'Approve Gmail Beta Access',
      bodyHtml: `
        <div style="padding:12px 14px;border-radius:8px;background:#09090b;border:1px solid #27272a;margin-bottom:16px;">
          <div><strong>Name:</strong> ${escapeHtml(request.name || 'Not specified')}</div>
          <div><strong>Gmail Address:</strong> ${escapeHtml(request.email)}</div>
          ${request.note ? `<div><strong>Note:</strong> ${escapeHtml(request.note)}</div>` : ''}
        </div>
        <p style="margin:0 0 16px;font-size:13px;color:#a1a1aa;">
          Make sure <strong>${escapeHtml(request.email)}</strong> has been added to Google Cloud OAuth Test Users before confirming below.
        </p>
        <form method="POST" action="${escapeHtml(safeAction)}" style="margin:0;">
          <button type="submit" style="width:100%;padding:12px 16px;border:0;border-radius:8px;background:#10b981;color:#052e16;font-size:14px;font-weight:700;cursor:pointer;">
            I&apos;ve Added Them in Google Cloud — Approve &amp; Notify User
          </button>
        </form>
      `
    }));
  } catch (err) {
    return res.status(500).send(renderApprovalPage({
      title: 'Approval Error',
      heading: 'Could not load request',
      bodyHtml: `<p style="margin:0;">${escapeHtml(err.message || 'Unexpected error.')}</p>`,
      tone: 'error'
    }));
  }
});

router.post('/gmail/beta-request/approve/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token) {
      return res.status(404).send(renderApprovalPage({
        title: 'Invalid Approval Link',
        heading: 'Invalid or expired approval link',
        bodyHtml: '<p style="margin:0;">This Gmail Beta approval link is invalid or has already been used.</p>',
        tone: 'error'
      }));
    }

    const request = await GmailBetaRequest.findOne({ approvalToken: token });
    if (!request) {
      return res.status(404).send(renderApprovalPage({
        title: 'Invalid Approval Link',
        heading: 'Invalid or expired approval link',
        bodyHtml: '<p style="margin:0;">This Gmail Beta approval link is invalid or has already been used.</p>',
        tone: 'error'
      }));
    }

    const frontendProfileUrl = `${(process.env.FRONTEND_URL || 'https://careerlens.teamcodezilla.in').replace(/\/+$/, '')}/profile`;
    let emailNotice = 'Notification email skipped or failed (SMTP unavailable).';

    if (request.status !== 'APPROVED') {
      request.status = 'APPROVED';
      request.approvedAt = new Date();
      request.approvalToken = null;
      await request.save();

      try {
        const sendResult = await sendNotificationEmail({
          to: request.email,
          subject: 'Your CareerLens Gmail Connector Beta Access Is Approved',
          text: [
            `Hi ${request.name || 'there'},`,
            ``,
            `Your Gmail Connector Beta access for ${request.email} has been approved on CareerLens.`,
            `Visit your Profile settings to click Connect Gmail and link your inbox:`,
            frontendProfileUrl
          ].join('\n'),
          html: `
            <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#09090b;color:#f4f4f5;border-radius:12px;">
              <h2 style="margin:0 0 12px;font-size:18px;color:#fafafa;">Gmail Connector Beta Approved</h2>
              <p style="margin:0 0 14px;font-size:14px;color:#d4d4d8;line-height:1.5;">
                Hi ${escapeHtml(request.name || 'there')}, your Gmail address <strong>${escapeHtml(request.email)}</strong> is now enabled for CareerLens Gmail Connector Beta.
              </p>
              <a href="${escapeHtml(frontendProfileUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#38bdf8;color:#082f49;font-weight:700;font-size:14px;text-decoration:none;">
                Open Profile &amp; Connect Gmail
              </a>
            </div>
          `
        });
        if (sendResult?.delivery === 'smtp') {
          emailNotice = `Email notification sent to ${escapeHtml(request.email)}.`;
        } else if (sendResult?.delivery === 'dev_console') {
          emailNotice = `SMTP not configured — notification logged to server console for ${escapeHtml(request.email)}.`;
        }
      } catch (mailErr) {
        emailNotice = `Approved in database, but sending email failed: ${escapeHtml(mailErr.message || 'SMTP error')}.`;
      }
    } else {
      emailNotice = 'Request was already approved previously.';
    }

    return res.status(200).send(renderApprovalPage({
      title: 'Beta Access Approved',
      heading: `Approved & notification sent to ${request.email}`,
      bodyHtml: `
        <p style="margin:0 0 10px;">Gmail Connector Beta access has been marked as <strong>APPROVED</strong> for <strong>${escapeHtml(request.email)}</strong>.</p>
        <p style="margin:0;font-size:13px;color:#a1a1aa;">${emailNotice}</p>
      `,
      tone: 'success'
    }));
  } catch (err) {
    return res.status(500).send(renderApprovalPage({
      title: 'Approval Error',
      heading: 'Could not approve request',
      bodyHtml: `<p style="margin:0;">${escapeHtml(err.message || 'Unexpected error.')}</p>`,
      tone: 'error'
    }));
  }
});

module.exports = router;
