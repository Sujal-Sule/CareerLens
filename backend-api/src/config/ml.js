function getMlServiceUrl() {
  return (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
}

function mlUrl(path) {
  const normalizedPath = String(path || '').startsWith('/') ? path : `/${path}`;
  return `${getMlServiceUrl()}${normalizedPath}`;
}

function mlHeaders(userId, sessionId, extra = {}) {
  const headers = { ...extra };
  if (userId) headers['X-User-Id'] = String(userId);
  if (sessionId) headers['X-Session-Id'] = String(sessionId);
  return headers;
}

module.exports = {
  getMlServiceUrl,
  mlUrl,
  mlHeaders
};
