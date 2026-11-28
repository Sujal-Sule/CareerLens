const store = new Map();
let activeToken = null;

const DEFAULT_STALE_MS = 45000;

export function syncWorkspaceToken(token) {
  const normalized = token || null;
  if (activeToken !== normalized) {
    store.clear();
    activeToken = normalized;
  }
}

export function getWorkspaceCache(key, token) {
  syncWorkspaceToken(token);
  return store.get(key) || null;
}

export function isWorkspaceCacheFresh(key, token, maxAgeMs = DEFAULT_STALE_MS) {
  const entry = getWorkspaceCache(key, token);
  if (!entry || entry.stale) return false;
  return Date.now() - entry.fetchedAt < maxAgeMs;
}

export function setWorkspaceCache(key, data, token) {
  syncWorkspaceToken(token);
  store.set(key, {
    data,
    fetchedAt: Date.now(),
    stale: false
  });
}

export function invalidateWorkspaceCache(prefixes = []) {
  if (!Array.isArray(prefixes) || prefixes.length === 0) {
    for (const [k, v] of store.entries()) {
      store.set(k, { ...v, stale: true });
    }
    return;
  }

  for (const [k, v] of store.entries()) {
    if (prefixes.some((p) => k.startsWith(p))) {
      store.set(k, { ...v, stale: true });
    }
  }
}

export function clearWorkspaceCache() {
  store.clear();
  activeToken = null;
}

