const axios = require('axios');
const jwt = require('jsonwebtoken');
const ConnectorAccount = require('../models/ConnectorAccount');
const User = require('../models/User');
const { ingestEmailPayload, stripHtmlToText } = require('./emailIngestionService');
const eventBus = require('./eventBus');

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GRAPH_API = 'https://graph.microsoft.com/v1.0/me';
const DEFAULT_JOB_QUERY =
  '("campus drive" OR "placement drive" OR "recruitment drive" OR "job alert" OR "jobs match" OR "hiring" OR "internship" OR "interview" OR "online assessment" OR "shortlisted" OR "job opening" OR "job description" OR "apply now" OR "CTC" OR "stipend" OR from:jobalerts-noreply@linkedin.com OR from:jobs-noreply@linkedin.com OR from:tpo OR from:placement) -("viewed your profile" OR "appeared in" OR "Read Updated Blog" OR "wants to connect" OR "accepted your invitation" OR "endorsed you" OR "work anniversary" OR "one-time password" OR "verification code")';

function getOAuthUrls() {
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const backendUrl = (process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
  return { frontendUrl, backendUrl };
}

function getGmailConfig() {
  const { backendUrl } = getOAuthUrls();
  return {
    clientId: (process.env.GOOGLE_EMAIL_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: (process.env.GOOGLE_EMAIL_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    callbackUrl: (process.env.GOOGLE_EMAIL_CALLBACK_URL || `${backendUrl}/api/email/gmail/callback`).trim()
  };
}

function getOutlookConfig() {
  const { backendUrl } = getOAuthUrls();
  return {
    clientId: process.env.OUTLOOK_CLIENT_ID || process.env.MICROSOFT_CLIENT_ID || '',
    clientSecret: process.env.OUTLOOK_CLIENT_SECRET || process.env.MICROSOFT_CLIENT_SECRET || '',
    tenant: process.env.OUTLOOK_TENANT_ID || 'common',
    callbackUrl: process.env.OUTLOOK_CALLBACK_URL || `${backendUrl}/api/email/outlook/callback`
  };
}

function isGmailOAuthConfigured() {
  const cfg = getGmailConfig();
  return Boolean(cfg.clientId && cfg.clientSecret);
}

function isOutlookOAuthConfigured() {
  const cfg = getOutlookConfig();
  return Boolean(cfg.clientId && cfg.clientSecret);
}

function signConnectorState(userId, provider) {
  return jwt.sign(
    { userId: String(userId), provider, purpose: 'email_oauth' },
    process.env.JWT_SECRET || 'fallback_secret',
    { expiresIn: '15m' }
  );
}

function verifyConnectorState(token, expectedProvider) {
  const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback_secret');
  if (decoded.purpose !== 'email_oauth' || decoded.provider !== expectedProvider || !decoded.userId) {
    throw new Error('Invalid OAuth state parameter.');
  }
  return decoded.userId;
}

function buildGmailAuthUrl(userId) {
  const cfg = getGmailConfig();
  const state = signConnectorState(userId, 'GOOGLE');
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.callbackUrl,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email',
    state
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function buildOutlookAuthUrl(userId) {
  const cfg = getOutlookConfig();
  const state = signConnectorState(userId, 'OUTLOOK');
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.callbackUrl,
    response_type: 'code',
    response_mode: 'query',
    scope: 'offline_access User.Read Mail.Read',
    state
  });
  return `https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2/authorize?${params.toString()}`;
}

async function exchangeGmailCode(code) {
  const cfg = getGmailConfig();
  const res = await axios.post(
    'https://oauth2.googleapis.com/token',
    new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.callbackUrl,
      grant_type: 'authorization_code'
    }).toString(),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
  return {
    accessToken: res.data.access_token,
    refreshToken: res.data.refresh_token || '',
    expiresIn: res.data.expires_in || 3600,
    scopes: String(res.data.scope || '').split(/\s+/).filter(Boolean)
  };
}

async function exchangeOutlookCode(code) {
  const cfg = getOutlookConfig();
  const res = await axios.post(
    `https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/token`,
    new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.callbackUrl,
      grant_type: 'authorization_code'
    }).toString(),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
  return {
    accessToken: res.data.access_token,
    refreshToken: res.data.refresh_token || '',
    expiresIn: res.data.expires_in || 3600,
    scopes: String(res.data.scope || '').split(/\s+/).filter(Boolean)
  };
}

async function fetchGmailProfile(accessToken) {
  const res = await axios.get(`${GMAIL_API}/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  return {
    emailAddress: res.data.emailAddress || '',
    providerAccountId: res.data.emailAddress || 'gmail_user'
  };
}

async function fetchOutlookProfile(accessToken) {
  const res = await axios.get(GRAPH_API, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const email = res.data.mail || res.data.userPrincipalName || '';
  return {
    emailAddress: email,
    displayName: res.data.displayName || email,
    providerAccountId: res.data.id || email || 'outlook_user'
  };
}

async function saveEmailConnection(userId, provider, { accessToken, refreshToken, expiresIn, scopes, profile }) {
  const tokenExpiry = expiresIn ? new Date(Date.now() + Number(expiresIn) * 1000) : null;
  const updateFields = {
    providerAccountId: profile.providerAccountId,
    emailAddress: profile.emailAddress || '',
    username: profile.emailAddress || '',
    displayName: profile.displayName || profile.emailAddress || provider,
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    ...(tokenExpiry ? { tokenExpiry } : {}),
    ...(Array.isArray(scopes) && scopes.length > 0 ? { scopes } : {}),
    status: 'ACTIVE',
    syncStatus: 'IDLE',
    lastSyncError: ''
  };

  return ConnectorAccount.findOneAndUpdate(
    { user: userId, provider },
    { $set: updateFields },
    { upsert: true, returnDocument: 'after' }
  );
}

async function markConnectorRevoked(account, reason) {
  if (!account) return;
  account.status = 'EXPIRED';
  account.syncStatus = 'FAILED';
  account.lastSyncError = reason || 'Authorization expired or revoked. Please reconnect.';
  await account.save();

  await eventBus.notifyUser(account.user, {
    type: 'PROCESSING_FAILED',
    category: 'EVIDENCE',
    title: `${account.provider === 'GOOGLE' ? 'Gmail' : 'Outlook'} Connection Needs Re-authorization`,
    message: account.lastSyncError,
    actionUrl: '/profile?tab=Email',
    dedupKey: `email_conn_revoked_${account.provider}_${account.user}`
  });
}

async function refreshGmailTokenIfNeeded(account) {
  if (!account.refreshToken || !isGmailOAuthConfigured()) return null;
  const cfg = getGmailConfig();
  try {
    const res = await axios.post(
      'https://oauth2.googleapis.com/token',
      new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: account.refreshToken,
        grant_type: 'refresh_token'
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    account.accessToken = res.data.access_token;
    account.tokenExpiry = new Date(Date.now() + Number(res.data.expires_in || 3600) * 1000);
    account.status = 'ACTIVE';
    account.lastSyncError = '';
    await account.save();
    return account.accessToken;
  } catch (err) {
    await markConnectorRevoked(account, 'Gmail access was revoked or expired. Please reconnect.');
    return null;
  }
}

async function refreshOutlookTokenIfNeeded(account) {
  if (!account.refreshToken || !isOutlookOAuthConfigured()) return null;
  const cfg = getOutlookConfig();
  try {
    const res = await axios.post(
      `https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/token`,
      new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: account.refreshToken,
        grant_type: 'refresh_token',
        scope: 'offline_access User.Read Mail.Read'
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    account.accessToken = res.data.access_token;
    if (res.data.refresh_token) account.refreshToken = res.data.refresh_token;
    account.tokenExpiry = new Date(Date.now() + Number(res.data.expires_in || 3600) * 1000);
    account.status = 'ACTIVE';
    account.lastSyncError = '';
    await account.save();
    return account.accessToken;
  } catch {
    await markConnectorRevoked(account, 'Outlook access was revoked or expired. Please reconnect.');
    return null;
  }
}

async function getValidAccessToken(userId, provider) {
  const account = await ConnectorAccount.findOne({ user: userId, provider });
  if (!account || account.status === 'DISCONNECTED' || !account.accessToken) {
    throw new Error(`${provider === 'GOOGLE' ? 'Gmail' : 'Outlook'} account is not connected.`);
  }

  const isExpired = account.tokenExpiry && account.tokenExpiry.getTime() < Date.now() + 60000;
  if (isExpired && account.refreshToken) {
    const refreshed = provider === 'GOOGLE'
      ? await refreshGmailTokenIfNeeded(account)
      : await refreshOutlookTokenIfNeeded(account);
    if (!refreshed) {
      throw new Error('Access token expired or revoked. Please reconnect.');
    }
  }

  return account;
}

async function runProviderRequest(account, requestFn) {
  try {
    return await requestFn(account.accessToken);
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401 || status === 403) {
      const refreshed = account.provider === 'GOOGLE'
        ? await refreshGmailTokenIfNeeded(account)
        : await refreshOutlookTokenIfNeeded(account);
      if (refreshed) {
        return await requestFn(refreshed);
      }
      await markConnectorRevoked(account, `${account.provider === 'GOOGLE' ? 'Gmail' : 'Outlook'} authorization was revoked or insufficient (${status}).`);
      throw new Error('Authorization revoked or expired. Please reconnect your account.');
    }
    throw err;
  }
}

function decodeBase64Url(str = '') {
  const normalized = String(str).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64');
}

function collectGmailParts(part, collector) {
  if (!part) return;
  const mime = (part.mimeType || '').toLowerCase();
  const filename = part.filename || '';

  if (filename && part.body && (part.body.attachmentId || part.body.data)) {
    collector.attachmentParts.push({
      fileName: filename,
      mimeType: mime || 'application/octet-stream',
      size: part.body.size || 0,
      attachmentId: part.body.attachmentId || null,
      inlineData: part.body.data || null
    });
  } else if (mime === 'text/plain' && part.body?.data && !collector.text) {
    collector.text = decodeBase64Url(part.body.data).toString('utf8');
  } else if (mime === 'text/html' && part.body?.data && !collector.html) {
    collector.html = decodeBase64Url(part.body.data).toString('utf8');
  }

  if (Array.isArray(part.parts)) {
    for (const sub of part.parts) {
      collectGmailParts(sub, collector);
    }
  }
}

async function listGmailMessages(userId, { query = DEFAULT_JOB_QUERY, maxResults = 12 } = {}) {
  const account = await getValidAccessToken(userId, 'GOOGLE');
  return runProviderRequest(account, async (token) => {
    const listRes = await axios.get(`${GMAIL_API}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
      params: { q: query || DEFAULT_JOB_QUERY, maxResults: Math.min(25, Number(maxResults) || 12) }
    });

    const refs = listRes.data.messages || [];
    const items = [];
    for (const ref of refs) {
      const msgRes = await axios.get(`${GMAIL_API}/messages/${ref.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        params: { format: 'metadata', metadataHeaders: ['From', 'Subject', 'Date', 'Message-ID'] }
      });
      const hdrs = {};
      for (const h of msgRes.data.payload?.headers || []) {
        hdrs[h.name.toLowerCase()] = h.value;
      }
      items.push({
        id: ref.id,
        threadId: msgRes.data.threadId || '',
        sender: hdrs['from'] || '',
        subject: hdrs['subject'] || '(No Subject)',
        receivedAt: hdrs['date'] || '',
        messageId: hdrs['message-id'] || ref.id,
        snippet: msgRes.data.snippet || ''
      });
    }
    return items;
  });
}

async function fetchGmailMessageFull(token, messageId) {
  const msgRes = await axios.get(`${GMAIL_API}/messages/${messageId}`, {
    headers: { Authorization: `Bearer ${token}` },
    params: { format: 'full' }
  });
  const data = msgRes.data;
  const hdrs = {};
  for (const h of data.payload?.headers || []) {
    hdrs[h.name.toLowerCase()] = h.value;
  }

  const collector = { text: '', html: '', attachmentParts: [] };
  collectGmailParts(data.payload, collector);

  const attachments = [];
  for (const part of collector.attachmentParts) {
    try {
      let buf = null;
      if (part.inlineData) {
        buf = decodeBase64Url(part.inlineData);
      } else if (part.attachmentId) {
        const attRes = await axios.get(`${GMAIL_API}/messages/${messageId}/attachments/${part.attachmentId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (attRes.data?.data) {
          buf = decodeBase64Url(attRes.data.data);
        }
      }
      if (buf) {
        attachments.push({
          originalname: part.fileName,
          mimetype: part.mimeType,
          size: buf.length,
          buffer: buf
        });
      }
    } catch {
      attachments.push({
        originalname: part.fileName,
        mimetype: part.mimeType,
        size: part.size || 0,
        buffer: Buffer.alloc(0)
      });
    }
  }

  return {
    sender: hdrs['from'] || '',
    subject: hdrs['subject'] || '',
    messageId: (hdrs['message-id'] || messageId).replace(/[<>]/g, '').trim(),
    threadId: data.threadId || '',
    receivedAt: hdrs['date'] || null,
    bodyText: collector.text || (collector.html ? stripHtmlToText(collector.html) : data.snippet || ''),
    htmlBody: collector.html || '',
    attachments
  };
}

async function listOutlookMessages(userId, { query = '', maxResults = 12 } = {}) {
  const account = await getValidAccessToken(userId, 'OUTLOOK');
  return runProviderRequest(account, async (token) => {
    const params = {
      $top: Math.min(25, Number(maxResults) || 12),
      $select: 'id,subject,from,receivedDateTime,hasAttachments,bodyPreview,internetMessageId,conversationId'
    };
    if (query && query.trim()) {
      params.$search = `"${query.trim().replace(/"/g, '')}"`;
    } else {
      params.$orderby = 'receivedDateTime DESC';
    }

    const res = await axios.get(`${GRAPH_API}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
      params
    });

    return (res.data.value || []).map((m) => {
      const fromAddr = m.from?.emailAddress;
      const sender = fromAddr
        ? (fromAddr.name && fromAddr.name !== fromAddr.address ? `${fromAddr.name} <${fromAddr.address}>` : fromAddr.address)
        : '';
      return {
        id: m.id,
        threadId: m.conversationId || '',
        sender,
        subject: m.subject || '(No Subject)',
        receivedAt: m.receivedDateTime || '',
        messageId: (m.internetMessageId || m.id).replace(/[<>]/g, '').trim(),
        snippet: m.bodyPreview || '',
        hasAttachments: Boolean(m.hasAttachments)
      };
    });
  });
}

async function fetchOutlookMessageFull(token, messageId) {
  const msgRes = await axios.get(`${GRAPH_API}/messages/${messageId}`, {
    headers: { Authorization: `Bearer ${token}` },
    params: { $select: 'id,subject,from,receivedDateTime,hasAttachments,body,internetMessageId,conversationId' }
  });
  const m = msgRes.data;
  const fromAddr = m.from?.emailAddress;
  const sender = fromAddr
    ? (fromAddr.name && fromAddr.name !== fromAddr.address ? `${fromAddr.name} <${fromAddr.address}>` : fromAddr.address)
    : '';

  const contentType = (m.body?.contentType || '').toLowerCase();
  const rawContent = m.body?.content || '';
  const bodyText = contentType === 'html' ? stripHtmlToText(rawContent) : rawContent;

  const attachments = [];
  if (m.hasAttachments) {
    try {
      const attRes = await axios.get(`${GRAPH_API}/messages/${messageId}/attachments`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      for (const att of attRes.data.value || []) {
        if (att.contentBytes) {
          const buf = Buffer.from(att.contentBytes, 'base64');
          attachments.push({
            originalname: att.name || 'attachment',
            mimetype: att.contentType || 'application/octet-stream',
            size: buf.length,
            buffer: buf
          });
        }
      }
    } catch {}
  }

  return {
    sender,
    subject: m.subject || '',
    messageId: (m.internetMessageId || m.id).replace(/[<>]/g, '').trim(),
    threadId: m.conversationId || '',
    receivedAt: m.receivedDateTime || null,
    bodyText,
    htmlBody: contentType === 'html' ? rawContent : '',
    attachments
  };
}

async function syncProviderMessages(userId, provider, { messageIds = [], query = '', maxResults = 10 } = {}) {
  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');

  const account = await getValidAccessToken(userId, provider);
  account.syncStatus = 'SYNCING';
  account.lastSyncError = '';
  await account.save();

  const channel = provider === 'GOOGLE' ? 'GMAIL_SYNC' : 'OUTLOOK_SYNC';
  const summary = {
    scanned: 0,
    ingested: 0,
    duplicates: 0,
    skipped: 0,
    failed: 0,
    results: []
  };

  try {
    let targetIds = Array.isArray(messageIds) ? messageIds.filter(Boolean) : [];
    if (targetIds.length === 0) {
      const listed = provider === 'GOOGLE'
        ? await listGmailMessages(userId, { query: query || DEFAULT_JOB_QUERY, maxResults })
        : await listOutlookMessages(userId, { query, maxResults });
      targetIds = listed.map((item) => item.id);
    }

    for (const msgId of targetIds) {
      summary.scanned += 1;
      try {
        const fullMsg = await runProviderRequest(account, (token) =>
          provider === 'GOOGLE'
            ? fetchGmailMessageFull(token, msgId)
            : fetchOutlookMessageFull(token, msgId)
        );
        const res = await ingestEmailPayload({
          user,
          channel,
          suppressSkipNotification: true,
          ...fullMsg
        });
        if (res.isDuplicate) summary.duplicates += 1;
        else if (res.skipped) summary.skipped += 1;
        else if (res.success) summary.ingested += 1;
        else summary.failed += 1;
        summary.results.push({
          id: msgId,
          subject: fullMsg.subject,
          status: res.status,
          opportunityId: res.opportunity?._id || null
        });
      } catch (err) {
        summary.failed += 1;
        summary.results.push({ id: msgId, status: 'FAILED', error: err.message });
      }
    }

    account.lastSyncedAt = new Date();
    account.syncStatus = summary.failed > 0 && summary.ingested === 0 ? 'PARTIAL' : 'COMPLETED';
    account.syncStats = {
      ...(account.syncStats || {}),
      emailMessagesScanned: (account.syncStats?.emailMessagesScanned || 0) + summary.scanned,
      emailOpportunitiesCreated: (account.syncStats?.emailOpportunitiesCreated || 0) + summary.ingested,
      emailDuplicatesSkipped: (account.syncStats?.emailDuplicatesSkipped || 0) + summary.duplicates,
      emailUnrelatedSkipped: (account.syncStats?.emailUnrelatedSkipped || 0) + summary.skipped
    };
    await account.save();

    if (summary.ingested > 0 || summary.skipped > 0) {
      await eventBus.notifyUser(userId, {
        type: 'PROCESSING_COMPLETE',
        category: 'PROCESSING',
        title: `${provider === 'GOOGLE' ? 'Gmail' : 'Outlook'} Sync Complete`,
        message: `Scanned ${summary.scanned} messages: ${summary.ingested} new opportunity(s) queued, ${summary.duplicates} duplicates skipped, ${summary.skipped} non-placement emails filtered out.`,
        actionUrl: '/jobs',
        metadata: { provider, summary }
      });
    }

    return summary;
  } catch (err) {
    account.syncStatus = 'FAILED';
    account.lastSyncError = err.message;
    await account.save();
    throw err;
  }
}

async function connectEmailWithToken(userId, provider, accessToken) {
  const cleanToken = String(accessToken || '').trim();
  if (!cleanToken) throw new Error('Access token is required.');

  const profile = provider === 'GOOGLE'
    ? await fetchGmailProfile(cleanToken)
    : await fetchOutlookProfile(cleanToken);

  return saveEmailConnection(userId, provider, {
    accessToken: cleanToken,
    refreshToken: '',
    scopes: [provider === 'GOOGLE' ? 'gmail.readonly' : 'Mail.Read'],
    profile
  });
}

async function disconnectEmailConnector(userId, provider) {
  const account = await ConnectorAccount.findOne({ user: userId, provider });
  if (!account) return { disconnected: true };

  if (provider === 'GOOGLE' && account.accessToken) {
    try {
      await axios.post(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(account.accessToken)}`);
    } catch {}
  }

  account.status = 'DISCONNECTED';
  account.syncStatus = 'IDLE';
  account.accessToken = '';
  account.refreshToken = '';
  account.lastSyncError = '';
  await account.save();
  return { disconnected: true };
}

function serializeConnector(account, oauthConfigured) {
  if (!account) {
    return {
      connected: false,
      status: 'DISCONNECTED',
      oauthConfigured,
      emailAddress: '',
      syncStatus: 'IDLE',
      lastSyncedAt: null,
      lastSyncError: '',
      stats: {
        scanned: 0,
        created: 0,
        duplicates: 0,
        skipped: 0
      }
    };
  }
  return {
    connected: account.status === 'ACTIVE',
    status: account.status,
    oauthConfigured,
    emailAddress: account.emailAddress || account.username || '',
    displayName: account.displayName || '',
    syncStatus: account.syncStatus || 'IDLE',
    lastSyncedAt: account.lastSyncedAt || null,
    lastSyncError: account.lastSyncError || '',
    stats: {
      scanned: account.syncStats?.emailMessagesScanned || 0,
      created: account.syncStats?.emailOpportunitiesCreated || 0,
      duplicates: account.syncStats?.emailDuplicatesSkipped || 0,
      skipped: account.syncStats?.emailUnrelatedSkipped || 0
    }
  };
}

async function getEmailConnectorsStatus(userId) {
  const [gmail, outlook] = await Promise.all([
    ConnectorAccount.findOne({ user: userId, provider: 'GOOGLE' }).lean(),
    ConnectorAccount.findOne({ user: userId, provider: 'OUTLOOK' }).lean()
  ]);

  return {
    gmail: serializeConnector(gmail, isGmailOAuthConfigured()),
    outlook: serializeConnector(outlook, isOutlookOAuthConfigured())
  };
}

module.exports = {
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
};
