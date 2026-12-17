const { connection } = require('../config/redis');

const ENV_LIMIT_KEYS = {
  JD_ANALYSIS: 'AI_LIMIT_JD_ANALYSIS',
  RESUME_PARSE: 'AI_LIMIT_RESUME_PARSE',
  ASSESSMENT: 'AI_LIMIT_ASSESSMENT',
  INTERVIEW: 'AI_LIMIT_INTERVIEW'
};

const FEATURE_LABELS = {
  JD_ANALYSIS: 'job description analysis',
  RESUME_PARSE: 'resume parsing',
  ASSESSMENT: 'skill assessments',
  INTERVIEW: 'mock interviews'
};

const REDIS_OP_TIMEOUT_MS = 800;

function resolveDailyLimit(featureKey, defaultDailyLimit) {
  const envKey = ENV_LIMIT_KEYS[featureKey] || `AI_LIMIT_${featureKey}`;
  const raw = process.env[envKey];
  if (raw !== undefined && String(raw).trim() !== '') {
    const parsed = Number(String(raw).trim());
    if (Number.isInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return defaultDailyLimit;
}

function getBypassEmailSet() {
  const raw = process.env.AI_QUOTA_BYPASS_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

function secondsUntilUtcMidnight(now = new Date()) {
  const nextMidnightMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  );
  return Math.max(1, Math.ceil((nextMidnightMs - now.getTime()) / 1000));
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error('Redis quota check timed out')), ms);
      if (typeof timer.unref === 'function') timer.unref();
    })
  ]);
}

function aiQuotaLimiter(featureName, defaultDailyLimit) {
  const featureKey = String(featureName || '').trim().toUpperCase();
  const featureLabel = FEATURE_LABELS[featureKey] || featureName;

  return async (req, res, next) => {
    const userId = req.user?._id ? String(req.user._id) : req.user?.id ? String(req.user.id) : '';
    if (!userId) {
      return next();
    }

    const limit = resolveDailyLimit(featureKey, defaultDailyLimit);
    const userEmail = String(req.user?.email || '').trim().toLowerCase();
    if (userEmail && getBypassEmailSet().has(userEmail)) {
      res.set('X-AI-Quota-Limit', String(limit));
      res.set('X-AI-Quota-Remaining', String(limit));
      return next();
    }

    if (!connection || connection.status !== 'ready') {
      console.warn(`[aiQuotaLimiter] Redis unavailable (status=${connection?.status || 'none'}); failing open for ${featureKey}`);
      return next();
    }

    const now = new Date();
    const utcDay = now.toISOString().slice(0, 10);
    const key = `ai:quota:${userId}:${featureName}:${utcDay}`;

    try {
      const count = await withTimeout(connection.incr(key), REDIS_OP_TIMEOUT_MS);
      if (count === 1) {
        withTimeout(connection.expire(key, 86400), REDIS_OP_TIMEOUT_MS).catch(() => {});
      }

      if (count > limit) {
        const retryAfter = secondsUntilUtcMidnight(now);
        res.set('Retry-After', String(retryAfter));
        res.set('X-AI-Quota-Limit', String(limit));
        res.set('X-AI-Quota-Remaining', '0');
        return res.status(429).json({
          success: false,
          error: `Daily AI quota exceeded for ${featureLabel} (${limit}/day). Resets at midnight UTC.`,
          limit,
          remaining: 0
        });
      }

      const remaining = Math.max(0, limit - count);
      res.set('X-AI-Quota-Limit', String(limit));
      res.set('X-AI-Quota-Remaining', String(remaining));
      return next();
    } catch (err) {
      console.warn(`[aiQuotaLimiter] Redis check failed (${err.message}); failing open for ${featureKey}`);
      return next();
    }
  };
}

module.exports = aiQuotaLimiter;
