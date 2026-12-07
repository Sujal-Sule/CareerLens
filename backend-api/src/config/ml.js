function getMlServiceUrl() {
  return (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
}

function mlUrl(path) {
  const normalizedPath = String(path || '').startsWith('/') ? path : `/${path}`;
  return `${getMlServiceUrl()}${normalizedPath}`;
}

module.exports = {
  getMlServiceUrl,
  mlUrl
};
