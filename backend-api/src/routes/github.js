const express = require('express');
const jwt = require('jsonwebtoken');
const auth = require('../middleware/auth');
const ConnectorAccount = require('../models/ConnectorAccount');
const Notification = require('../models/Notification');
const ProcessingRun = require('../models/ProcessingRun');
const { connection, processingQueue } = require('../config/redis');
const {
  getOAuthConfig,
  isOAuthConfigured,
  buildAuthorizationUrl,
  verifyOAuthState,
  exchangeCodeForToken,
  fetchGitHubUser,
  saveGitHubConnection,
  connectWithPersonalToken,
  syncUserGitHubRepositories,
  registerWebhooksForUser,
  processWebhookEvent,
  disconnectUserGitHub,
  getGitHubStatus,
  getGitHubRepositories
} = require('../services/githubService');

const router = express.Router();

async function enqueueGitHubSync(userId, mode = 'full') {
  if (connection.status === 'ready') {
    const job = await processingQueue.add('GITHUB_SYNC', { userId: String(userId), mode });
    await ProcessingRun.create({
      user: userId,
      taskType: 'GITHUB_SYNC',
      status: 'QUEUED',
      jobId: String(job.id),
      progress: 0
    });
    return job;
  }

  const fallbackJobId = `direct-github-${userId}-${Date.now()}`;
  await ConnectorAccount.findOneAndUpdate(
    { user: userId, provider: 'GITHUB' },
    { syncStatus: 'SYNCING', lastSyncError: '' }
  );
  const run = await ProcessingRun.create({
    user: userId,
    taskType: 'GITHUB_SYNC',
    status: 'PROCESSING',
    jobId: fallbackJobId,
    progress: 10
  });

  setImmediate(async () => {
    try {
      const result = await syncUserGitHubRepositories(userId, { mode });
      const { syncStats, isPartial, partialReason } = result;
      await ProcessingRun.findByIdAndUpdate(run._id, {
        status: 'COMPLETED',
        progress: 100,
        completedAt: new Date(),
        resultPayload: syncStats,
        ...(isPartial ? { errorDetail: partialReason } : {})
      });
      await Notification.create({
        user: userId,
        type: 'PROCESSING_COMPLETE',
        title: isPartial ? 'GitHub Sync Partial' : 'GitHub Repositories Synced',
        message: isPartial
          ? partialReason
          : `Synced ${syncStats.totalRepos} repos, ${syncStats.authoredCommitsTotal} commits, and ${syncStats.githubEvidenceCount} skill evidence records.`,
        actionUrl: '/profile?tab=github'
      });
    } catch (err) {
      await ProcessingRun.findByIdAndUpdate(run._id, {
        status: 'FAILED',
        errorDetail: err.message
      });
      await Notification.create({
        user: userId,
        type: 'PROCESSING_FAILED',
        title: 'GitHub Sync Failed',
        message: err.message,
        actionUrl: '/profile?tab=github'
      });
    }
  });

  return { id: fallbackJobId };
}

router.get('/status', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const status = await getGitHubStatus(req.user.id);
    res.json({ success: true, ...status });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/connect', async (req, res) => {
  try {
    const headerToken = req.header('Authorization')?.replace('Bearer ', '');
    const queryToken = req.query.token;
    const rawJwt = headerToken || queryToken;

    if (!rawJwt) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const decoded = jwt.verify(rawJwt, process.env.JWT_SECRET || 'fallback_secret');
    const userId = decoded.id || decoded._id || decoded.userId;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Invalid authentication token' });
    }

    if (!isOAuthConfigured()) {
      const { frontendUrl } = getOAuthConfig();
      if (req.query.mode === 'redirect') {
        const msg = encodeURIComponent('GitHub OAuth client credentials are not configured on the server.');
        return res.redirect(`${frontendUrl}/profile?tab=github&github=error&message=${msg}`);
      }
      return res.status(400).json({
        success: false,
        code: 'OAUTH_NOT_CONFIGURED',
        error: 'GitHub OAuth is not configured on this server. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET or connect using a Personal Access Token.'
      });
    }

    const authUrl = buildAuthorizationUrl(userId);
    if (req.query.mode === 'redirect') {
      return res.redirect(authUrl);
    }
    return res.json({ success: true, url: authUrl });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/callback', async (req, res) => {
  const { frontendUrl } = getOAuthConfig();
  const redirectBase = `${frontendUrl}/profile?tab=github`;

  try {
    const { code, state, error, error_description: errorDescription } = req.query;
    if (error) {
      const msg = encodeURIComponent(errorDescription || error);
      return res.redirect(`${redirectBase}&github=error&message=${msg}`);
    }

    if (!code || !state) {
      const msg = encodeURIComponent('Missing authorization code or state from GitHub.');
      return res.redirect(`${redirectBase}&github=error&message=${msg}`);
    }

    const decodedState = verifyOAuthState(String(state));
    const userId = decodedState.userId;

    const { accessToken, scope } = await exchangeCodeForToken(String(code));
    const { profile, scopes: headerScopes } = await fetchGitHubUser(accessToken);
    await saveGitHubConnection(userId, {
      accessToken,
      scopes: headerScopes.length > 0 ? headerScopes : scope,
      profile
    });

    await enqueueGitHubSync(userId, 'full');
    return res.redirect(`${redirectBase}&github=connected`);
  } catch (err) {
    const msg = encodeURIComponent(err.message || 'GitHub OAuth callback failed');
    return res.redirect(`${redirectBase}&github=error&message=${msg}`);
  }
});

router.post('/connect-token', auth, async (req, res) => {
  try {
    const { token } = req.body || {};
    await connectWithPersonalToken(req.user.id, token);
    const job = await enqueueGitHubSync(req.user.id, 'full');
    const status = await getGitHubStatus(req.user.id);
    res.json({
      success: true,
      jobId: job.id,
      message: 'GitHub account connected. Repository sync queued.',
      ...status
    });
  } catch (err) {
    const statusCode = err.isUnauthorized ? 401 : 400;
    res.status(statusCode).json({ success: false, error: err.message });
  }
});

router.get('/repositories', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const data = await getGitHubRepositories(req.user.id);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/sync', auth, async (req, res) => {
  try {
    const current = await getGitHubStatus(req.user.id);
    if (!current.connected) {
      return res.status(400).json({
        success: false,
        error: 'GitHub account is not connected'
      });
    }

    const mode = req.query.mode === 'incremental' ? 'incremental' : 'full';
    if (req.query.execute === 'immediate') {
      const result = await syncUserGitHubRepositories(req.user.id, { mode });
      return res.json({ success: true, ...result });
    }

    const job = await enqueueGitHubSync(req.user.id, mode);
    return res.json({
      success: true,
      queued: true,
      mode,
      jobId: job.id,
      message: `GitHub ${mode} sync started`
    });
  } catch (err) {
    res.status(err.isUnauthorized ? 401 : 500).json({
      success: false,
      error: err.message
    });
  }
});

router.post('/webhooks/register', auth, async (req, res) => {
  try {
    const result = await registerWebhooksForUser(req.user.id);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/webhook', async (req, res) => {
  try {
    const eventName = req.header('X-GitHub-Event') || '';
    const signatureHeader = req.header('X-Hub-Signature-256') || '';
    const result = await processWebhookEvent({
      eventName,
      payload: req.body || {},
      signatureHeader,
      rawBody: req.rawBody || JSON.stringify(req.body || {})
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.status || 400).json({ success: false, error: err.message });
  }
});

router.post('/disconnect', auth, async (req, res) => {
  try {
    await disconnectUserGitHub(req.user.id);
    const status = await getGitHubStatus(req.user.id);
    res.json({ success: true, ...status });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
