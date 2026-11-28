const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');

const ConnectorAccount = require('../models/ConnectorAccount');
const GitHubRepository = require('../models/GitHubRepository');
const Project = require('../models/Project');
const Evidence = require('../models/Evidence');
const { adaptProject, adaptGitHubObservation } = require('./evidenceAdapters');
const {
  reconcileSourceEvidence,
  replaceSourceTypeEvidence,
  removeSourceEvidence
} = require('./evidenceGraphService');

const GITHUB_API_BASE = 'https://api.github.com';
const MAX_REPO_PAGES = 5;
const MAX_ENRICHED_REPOS = 30;
const MAX_TECH_PER_REPO = 14;
const CONCURRENCY_LIMIT = 5;

const PACKAGE_TECH_MAP = {
  react: 'React',
  'react-dom': 'React',
  next: 'Next.js',
  vue: 'Vue.js',
  nuxt: 'Nuxt.js',
  svelte: 'Svelte',
  '@angular/core': 'Angular',
  express: 'Express.js',
  fastify: 'Fastify',
  nestjs: 'NestJS',
  '@nestjs/core': 'NestJS',
  mongoose: 'MongoDB',
  mongodb: 'MongoDB',
  prisma: 'Prisma',
  '@prisma/client': 'Prisma',
  pg: 'PostgreSQL',
  mysql2: 'MySQL',
  redis: 'Redis',
  ioredis: 'Redis',
  bullmq: 'BullMQ',
  tailwindcss: 'Tailwind CSS',
  typescript: 'TypeScript',
  vite: 'Vite',
  webpack: 'Webpack',
  graphql: 'GraphQL',
  apollo: 'GraphQL',
  '@apollo/client': 'GraphQL',
  axios: 'REST APIs',
  'socket.io': 'WebSockets',
  jest: 'Jest',
  vitest: 'Vitest',
  playwright: 'Playwright',
  cypress: 'Cypress',
  fastapi: 'FastAPI',
  django: 'Django',
  flask: 'Flask',
  sqlalchemy: 'SQLAlchemy',
  pydantic: 'Pydantic',
  pandas: 'Pandas',
  numpy: 'NumPy',
  'scikit-learn': 'Scikit-Learn',
  torch: 'PyTorch',
  pytorch: 'PyTorch',
  tensorflow: 'TensorFlow',
  transformers: 'HuggingFace Transformers',
  langchain: 'LangChain',
  uvicorn: 'FastAPI',
  pytest: 'Pytest',
  'github.com/gin-gonic/gin': 'Gin',
  'github.com/gofiber/fiber': 'Fiber',
  'gorm.io/gorm': 'GORM',
  tokio: 'Tokio',
  actix: 'Actix Web',
  'actix-web': 'Actix Web',
  axum: 'Axum',
  serde: 'Rust',
  'spring-boot': 'Spring Boot'
};

const IGNORED_DEP_PREFIXES = ['@types/', 'eslint', 'prettier', 'nodemon', 'ts-node'];
const SUPPORTED_MANIFESTS = [
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'go.mod',
  'Cargo.toml',
  'pom.xml',
  'build.gradle'
];

function getEncryptionKey() {
  const secret = process.env.GITHUB_TOKEN_ENCRYPTION_KEY || process.env.JWT_SECRET || 'fallback_secret';
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function getJwtSecret() {
  return process.env.JWT_SECRET || 'fallback_secret';
}

function getOAuthConfig() {
  return {
    clientId: (process.env.GITHUB_CLIENT_ID || '').trim(),
    clientSecret: (process.env.GITHUB_CLIENT_SECRET || '').trim(),
    callbackUrl: (process.env.GITHUB_CALLBACK_URL || 'http://localhost:3000/api/github/callback').trim(),
    frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').trim(),
    scopes: (process.env.GITHUB_OAUTH_SCOPE || 'read:user public_repo').trim(),
    webhookPublicUrl: (process.env.GITHUB_WEBHOOK_PUBLIC_URL || '').trim(),
    webhookSecret: (process.env.GITHUB_WEBHOOK_SECRET || '').trim()
  };
}

function isOAuthConfigured() {
  const cfg = getOAuthConfig();
  return Boolean(cfg.clientId && cfg.clientSecret);
}

function encryptToken(plainToken) {
  if (!plainToken) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plainToken), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptToken(storedToken) {
  if (!storedToken) return '';
  if (!storedToken.startsWith('enc:')) return storedToken;
  const parts = storedToken.split(':');
  if (parts.length !== 4) return '';
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const encrypted = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

function createOAuthState(userId) {
  return jwt.sign(
    { userId: String(userId), provider: 'GITHUB', nonce: crypto.randomBytes(8).toString('hex') },
    getJwtSecret(),
    { expiresIn: '10m' }
  );
}

function verifyOAuthState(stateToken) {
  const decoded = jwt.verify(stateToken, getJwtSecret());
  if (!decoded || decoded.provider !== 'GITHUB' || !decoded.userId) {
    throw new Error('Invalid OAuth state parameter');
  }
  return decoded;
}

function buildAuthorizationUrl(userId) {
  const cfg = getOAuthConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('GitHub OAuth is not configured on the server');
  }
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.callbackUrl,
    scope: cfg.scopes,
    state: createOAuthState(userId)
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

async function exchangeCodeForToken(code) {
  const cfg = getOAuthConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('GitHub OAuth is not configured on the server');
  }
  const response = await axios.post(
    'https://github.com/login/oauth/access_token',
    {
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      redirect_uri: cfg.callbackUrl
    },
    {
      headers: { Accept: 'application/json' },
      timeout: 15000
    }
  );
  if (response.data?.error || !response.data?.access_token) {
    throw new Error(response.data?.error_description || response.data?.error || 'Failed to exchange OAuth code');
  }
  return {
    accessToken: response.data.access_token,
    scope: response.data.scope ? response.data.scope.split(/[,\s]+/).filter(Boolean) : []
  };
}

function extractRateLimit(headers = {}) {
  const rawRemaining = headers['x-ratelimit-remaining'];
  const rawReset = headers['x-ratelimit-reset'];
  const remaining = rawRemaining !== undefined ? Number(rawRemaining) : null;
  const resetAt = rawReset ? new Date(Number(rawReset) * 1000) : null;
  return {
    remaining: Number.isFinite(remaining) ? remaining : null,
    resetAt: resetAt && !Number.isNaN(resetAt.getTime()) ? resetAt : null
  };
}

async function githubRequest(urlOrPath, token, extraHeaders = {}, method = 'get', body = null) {
  const url = urlOrPath.startsWith('http') ? urlOrPath : `${GITHUB_API_BASE}${urlOrPath}`;
  try {
    const response = await axios({
      method,
      url,
      ...(body ? { data: body } : {}),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'CareerLens-App',
        ...extraHeaders
      },
      timeout: 15000
    });
    return {
      data: response.data,
      headers: response.headers,
      rateLimit: extractRateLimit(response.headers)
    };
  } catch (err) {
    const status = err.response?.status;
    const rateLimit = extractRateLimit(err.response?.headers || {});
    const message = err.response?.data?.message || err.message || 'GitHub API request failed';
    const isRateLimit = status === 429 || (status === 403 && rateLimit.remaining === 0);
    const wrapped = new Error(message);
    wrapped.status = status;
    wrapped.isRateLimit = isRateLimit;
    wrapped.isUnauthorized = status === 401;
    wrapped.rateLimit = rateLimit;
    throw wrapped;
  }
}

function parseNextLink(linkHeader) {
  if (!linkHeader) return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>;\s*rel="([^"]+)"/);
    if (match && match[2] === 'next') return match[1];
  }
  return null;
}

async function fetchGitHubUser(token) {
  const res = await githubRequest('/user', token);
  const scopesHeader = res.headers?.['x-oauth-scopes'] || '';
  const scopes = scopesHeader
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    profile: res.data,
    scopes,
    rateLimit: res.rateLimit
  };
}

async function fetchAllUserRepositories(token) {
  const repos = [];
  let nextUrl = '/user/repos?affiliation=owner,collaborator&sort=pushed&direction=desc&per_page=100';
  let pages = 0;
  let rateLimited = false;
  let latestRateLimit = { remaining: null, resetAt: null };

  while (nextUrl && pages < MAX_REPO_PAGES) {
    try {
      const res = await githubRequest(nextUrl, token);
      latestRateLimit = res.rateLimit;
      if (Array.isArray(res.data)) {
        repos.push(...res.data);
      }
      pages += 1;
      nextUrl = parseNextLink(res.headers?.link);
      if (res.rateLimit.remaining !== null && res.rateLimit.remaining <= 4) {
        if (nextUrl) rateLimited = true;
        break;
      }
    } catch (err) {
      if (err.isRateLimit && repos.length > 0) {
        rateLimited = true;
        latestRateLimit = err.rateLimit;
        break;
      }
      throw err;
    }
  }

  return { repos, rateLimited, rateLimit: latestRateLimit };
}

async function fetchUserPullRequestsAndIssues(username, token) {
  const byRepo = {};
  let latestRateLimit = { remaining: null, resetAt: null };
  let rateLimited = false;

  const ensureEntry = (fullName) => {
    const key = fullName.toLowerCase();
    if (!byRepo[key]) {
      byRepo[key] = {
        fullName,
        pullRequestsCount: 0,
        mergedPullRequestsCount: 0,
        issuesCount: 0,
        latestActivityAt: null
      };
    }
    return byRepo[key];
  };

  const runSearch = async (query, kind) => {
    try {
      const res = await githubRequest(
        `/search/issues?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=100`,
        token
      );
      latestRateLimit = res.rateLimit;
      const items = res.data?.items || [];
      for (const item of items) {
        const repoUrl = item.repository_url || '';
        const fullName = repoUrl.replace(`${GITHUB_API_BASE}/repos/`, '');
        if (!fullName) continue;
        const entry = ensureEntry(fullName);
        if (kind === 'pr') {
          entry.pullRequestsCount += 1;
          if (item.pull_request?.merged_at) {
            entry.mergedPullRequestsCount += 1;
          }
        } else {
          entry.issuesCount += 1;
        }
        const updatedAt = item.updated_at ? new Date(item.updated_at) : null;
        if (updatedAt && (!entry.latestActivityAt || updatedAt > entry.latestActivityAt)) {
          entry.latestActivityAt = updatedAt;
        }
      }
    } catch (err) {
      if (err.isRateLimit) {
        rateLimited = true;
        latestRateLimit = err.rateLimit;
      }
    }
  };

  await Promise.all([
    runSearch(`type:pr author:${username}`, 'pr'),
    runSearch(`type:issue author:${username}`, 'issue')
  ]);

  return { byRepo, rateLimited, rateLimit: latestRateLimit };
}

async function fetchRepoAuthoredCommits(repo, ghUser, token) {
  const fullName = repo.full_name;
  const username = ghUser.login || '';
  const displayName = (ghUser.name || '').toLowerCase();
  const userEmail = (ghUser.email || '').toLowerCase();
  let authoredCommitCount = 0;
  let lastAuthoredCommitAt = null;
  let rateLimited = false;
  let latestRateLimit = { remaining: null, resetAt: null };

  try {
    const res = await githubRequest(
      `/repos/${fullName}/commits?author=${encodeURIComponent(username)}&per_page=100`,
      token
    );
    latestRateLimit = res.rateLimit;
    if (Array.isArray(res.data)) {
      authoredCommitCount = res.data.length;
      const firstDate = res.data[0]?.commit?.author?.date || res.data[0]?.commit?.committer?.date;
      if (firstDate) lastAuthoredCommitAt = new Date(firstDate);
    }

    const nextUrl = parseNextLink(res.headers?.link);
    if (nextUrl && (res.rateLimit.remaining === null || res.rateLimit.remaining > 10)) {
      try {
        const page2 = await githubRequest(nextUrl, token);
        latestRateLimit = page2.rateLimit;
        if (Array.isArray(page2.data)) {
          authoredCommitCount += page2.data.length;
        }
      } catch (err) {
        if (err.isRateLimit) {
          rateLimited = true;
          latestRateLimit = err.rateLimit;
        }
      }
    }
  } catch (err) {
    if (err.isRateLimit) {
      return {
        authoredCommitCount: 0,
        lastAuthoredCommitAt: null,
        rateLimited: true,
        rateLimit: err.rateLimit
      };
    }
    if (err.status === 409) {
      return {
        authoredCommitCount: 0,
        lastAuthoredCommitAt: null,
        rateLimited: false,
        rateLimit: err.rateLimit
      };
    }
  }

  if (authoredCommitCount === 0 && !repo.fork && (repo.owner?.login || '').toLowerCase() === username.toLowerCase()) {
    try {
      const fallbackRes = await githubRequest(`/repos/${fullName}/commits?per_page=30`, token);
      latestRateLimit = fallbackRes.rateLimit;
      if (Array.isArray(fallbackRes.data)) {
        const matched = fallbackRes.data.filter((c) => {
          const authorLogin = (c.author?.login || '').toLowerCase();
          const cName = (c.commit?.author?.name || '').toLowerCase();
          const cEmail = (c.commit?.author?.email || '').toLowerCase();
          return (
            authorLogin === username.toLowerCase() ||
            (userEmail && cEmail === userEmail) ||
            (displayName && cName === displayName) ||
            cName === username.toLowerCase()
          );
        });
        authoredCommitCount = matched.length;
        const firstDate = matched[0]?.commit?.author?.date || matched[0]?.commit?.committer?.date;
        if (firstDate) lastAuthoredCommitAt = new Date(firstDate);
      }
    } catch (err) {
      if (err.isRateLimit) {
        rateLimited = true;
        latestRateLimit = err.rateLimit;
      }
    }
  }

  return {
    authoredCommitCount,
    lastAuthoredCommitAt,
    rateLimited,
    rateLimit: latestRateLimit
  };
}

function mapDependencyToTech(rawName) {
  const cleaned = String(rawName || '').trim().toLowerCase();
  if (!cleaned || IGNORED_DEP_PREFIXES.some((prefix) => cleaned.startsWith(prefix))) {
    return null;
  }
  if (PACKAGE_TECH_MAP[cleaned]) return PACKAGE_TECH_MAP[cleaned];
  for (const [key, label] of Object.entries(PACKAGE_TECH_MAP)) {
    if (cleaned === key || cleaned.startsWith(`${key}-`) || cleaned.endsWith(`/${key}`)) {
      return label;
    }
  }
  return null;
}

function parseManifestDependencies(filename, rawText) {
  const found = [];
  if (!rawText) return found;

  if (filename === 'package.json') {
    try {
      const pkg = JSON.parse(rawText);
      const depKeys = [
        ...Object.keys(pkg.dependencies || {}),
        ...Object.keys(pkg.devDependencies || {})
      ];
      for (const dep of depKeys) {
        const mapped = mapDependencyToTech(dep);
        if (mapped) found.push(mapped);
      }
    } catch {
      return [];
    }
  } else if (filename === 'requirements.txt') {
    const lines = rawText.split(/\r?\n/);
    for (const line of lines) {
      const clean = line.split('#')[0].trim();
      if (!clean || clean.startsWith('-')) continue;
      const pkg = clean.split(/[<>=!~;\[\s]/)[0].trim();
      const mapped = mapDependencyToTech(pkg);
      if (mapped) found.push(mapped);
    }
  } else if (filename === 'pyproject.toml' || filename === 'Cargo.toml' || filename === 'go.mod') {
    const lower = rawText.toLowerCase();
    for (const [key, label] of Object.entries(PACKAGE_TECH_MAP)) {
      if (lower.includes(key)) found.push(label);
    }
  } else if (filename === 'pom.xml' || filename === 'build.gradle') {
    const lower = rawText.toLowerCase();
    if (lower.includes('spring-boot')) found.push('Spring Boot');
    if (lower.includes('postgresql')) found.push('PostgreSQL');
    if (lower.includes('mongodb')) found.push('MongoDB');
    if (lower.includes('redis')) found.push('Redis');
  }

  return [...new Set(found)];
}

function cleanReadmeExcerpt(rawMarkdown) {
  if (!rawMarkdown || typeof rawMarkdown !== 'string') return '';
  const stripped = rawMarkdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, 500);
}

async function fetchRepoMetadataDetails(repo, ghUser, token) {
  const fullName = repo.full_name;
  let languages = {};
  let readmeExcerpt = '';
  const manifestFiles = [];
  const dependencies = new Set();
  let latestRateLimit = { remaining: null, resetAt: null };
  let rateLimited = false;

  const [langOutcome, readmeOutcome, contentsOutcome, commitOutcome] = await Promise.all([
    githubRequest(`/repos/${fullName}/languages`, token).catch((err) => ({ error: err })),
    githubRequest(`/repos/${fullName}/readme`, token, {
      Accept: 'application/vnd.github.raw+json'
    }).catch((err) => ({ error: err })),
    githubRequest(`/repos/${fullName}/contents`, token).catch((err) => ({ error: err })),
    fetchRepoAuthoredCommits(repo, ghUser, token)
  ]);

  if (!langOutcome.error && langOutcome.data && typeof langOutcome.data === 'object') {
    languages = langOutcome.data;
    latestRateLimit = langOutcome.rateLimit;
  } else if (langOutcome.error?.isRateLimit) {
    rateLimited = true;
    latestRateLimit = langOutcome.error.rateLimit;
  }

  if (!readmeOutcome.error && readmeOutcome.data) {
    readmeExcerpt = cleanReadmeExcerpt(readmeOutcome.data);
    latestRateLimit = readmeOutcome.rateLimit;
  } else if (readmeOutcome.error?.isRateLimit) {
    rateLimited = true;
    latestRateLimit = readmeOutcome.error.rateLimit;
  }

  if (!contentsOutcome.error && Array.isArray(contentsOutcome.data)) {
    latestRateLimit = contentsOutcome.rateLimit;
    const present = contentsOutcome.data
      .filter((item) => item.type === 'file' && SUPPORTED_MANIFESTS.includes(item.name))
      .map((item) => item.name);
    manifestFiles.push(...present);

    for (const fileName of present.slice(0, 2)) {
      if (latestRateLimit.remaining !== null && latestRateLimit.remaining <= 4) {
        rateLimited = true;
        break;
      }
      try {
        const fileRes = await githubRequest(`/repos/${fullName}/contents/${fileName}`, token);
        latestRateLimit = fileRes.rateLimit;
        let decoded = '';
        if (fileRes.data?.content) {
          decoded = Buffer.from(fileRes.data.content, fileRes.data.encoding || 'base64').toString('utf8');
        }
        for (const tech of parseManifestDependencies(fileName, decoded)) {
          dependencies.add(tech);
        }
      } catch (err) {
        if (err.isRateLimit) {
          rateLimited = true;
          latestRateLimit = err.rateLimit;
          break;
        }
      }
    }
  } else if (contentsOutcome.error?.isRateLimit) {
    rateLimited = true;
    latestRateLimit = contentsOutcome.error.rateLimit;
  }

  if (commitOutcome.rateLimited) {
    rateLimited = true;
    latestRateLimit = commitOutcome.rateLimit;
  }

  let deepAnalysis = {
    treeEntriesCount: 0,
    hasTests: false,
    testFilesCount: 0,
    hasCiCd: false,
    ciFiles: [],
    hasContainerization: false,
    architecturalPatterns: [],
    recentCommits30d: 0,
    activeWeeks: 0,
    commitConsistency: 'LOW',
    analyzedAt: new Date()
  };

  if (!rawRepo.fork && (!latestRateLimit.remaining || latestRateLimit.remaining > 8)) {
    try {
      const branch = encodeURIComponent(rawRepo.default_branch || 'main');
      const treeRes = await githubRequest(`/repos/${fullName}/git/trees/${branch}?recursive=1`, token);
      latestRateLimit = treeRes.rateLimit;
      const entries = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
      const paths = entries.map((e) => String(e.path || ''));

      const testFiles = paths.filter((p) =>
        /(^|\/)(__tests__|tests?|spec)\//i.test(p) ||
        /\.(test|spec)\.(js|jsx|ts|tsx|py|java|go)$/i.test(p) ||
        /pytest\.ini|jest\.config|vitest\.config/i.test(p)
      );
      const ciFiles = paths.filter((p) => /^\.github\/workflows\/.+\.ya?ml$/i.test(p));
      const hasDocker = paths.some((p) => /(^|\/)(Dockerfile|docker-compose\.ya?ml)$/i.test(p));
      const hasBackendPattern = paths.some((p) => /(^|\/)(routes|controllers|services|models|api)\//i.test(p));
      const hasFrontendPattern = paths.some((p) => /(^|\/)(components|pages|hooks|src\/app)\//i.test(p));

      const patterns = [];
      if (hasFrontendPattern && hasBackendPattern) patterns.push('Full-Stack Separation');
      else if (hasBackendPattern) patterns.push('Service / Route Architecture');
      else if (hasFrontendPattern) patterns.push('Component UI Architecture');
      if (testFiles.length > 0) patterns.push('Automated Test Suite');
      if (ciFiles.length > 0) patterns.push('CI/CD Pipeline');
      if (hasDocker) patterns.push('Containerized Setup');

      const recent30d = commitOutcome.lastAuthoredCommitAt &&
        (Date.now() - new Date(commitOutcome.lastAuthoredCommitAt).getTime() <= 30 * 86400000)
        ? Math.min(commitOutcome.authoredCommitCount || 0, 12)
        : 0;
      const commitsTotal = commitOutcome.authoredCommitCount || 0;
      const consistency = commitsTotal >= 12 ? 'HIGH' : commitsTotal >= 4 ? 'MODERATE' : 'LOW';

      deepAnalysis = {
        treeEntriesCount: entries.length,
        hasTests: testFiles.length > 0,
        testFilesCount: testFiles.length,
        hasCiCd: ciFiles.length > 0,
        ciFiles: ciFiles.slice(0, 5),
        hasContainerization: hasDocker,
        architecturalPatterns: patterns,
        recentCommits30d: recent30d,
        activeWeeks: Math.max(1, Math.min(24, Math.ceil(commitsTotal / 3))),
        commitConsistency: consistency,
        analyzedAt: new Date()
      };
    } catch {}
  }

  return {
    languages,
    readmeExcerpt,
    manifestFiles,
    dependencies: [...dependencies],
    authoredCommitCount: commitOutcome.authoredCommitCount || 0,
    lastAuthoredCommitAt: commitOutcome.lastAuthoredCommitAt || null,
    deepAnalysis,
    rateLimited,
    rateLimit: latestRateLimit
  };
}

function classifyRepoContribution({ rawRepo, ownerUsername, authoredCommitCount, prStats }) {
  const isFork = Boolean(rawRepo.fork);
  const isTemplate = Boolean(rawRepo.is_template);
  const isOwner = (rawRepo.owner?.login || '').toLowerCase() === ownerUsername;
  const prCount = prStats?.pullRequestsCount || 0;
  const mergedCount = prStats?.mergedPullRequestsCount || 0;
  const issueCount = prStats?.issuesCount || 0;

  let role = 'TEMPLATE_OR_DEPENDENCY_ONLY';
  if (isFork) {
    role = authoredCommitCount > 0 || prCount > 0 ? 'FORK_CONTRIBUTED' : 'FORK_NO_CONTRIBUTION';
  } else if (!isOwner) {
    role = authoredCommitCount > 0 || prCount > 0 ? 'COLLABORATOR' : 'TEMPLATE_OR_DEPENDENCY_ONLY';
  } else if (!isTemplate && (authoredCommitCount > 0 || prCount > 0)) {
    role = 'AUTHORED_OWNER';
  }

  const parts = [];
  if (authoredCommitCount > 0) parts.push(`${authoredCommitCount} authored commit${authoredCommitCount === 1 ? '' : 's'}`);
  if (prCount > 0) {
    parts.push(`${prCount} PR${prCount === 1 ? '' : 's'}${mergedCount > 0 ? ` (${mergedCount} merged)` : ''}`);
  }
  if (issueCount > 0) parts.push(`${issueCount} issue${issueCount === 1 ? '' : 's'}`);

  let summary = parts.join(' · ');
  if (!summary) {
    if (isFork) summary = 'Forked repository with 0 verified authored commits';
    else if (isTemplate) summary = 'Template repository listing only';
    else summary = 'Repository metadata only (no verified authored commits)';
  }

  return { role, summary };
}

function buildRepoTechnologies(repoDoc) {
  const ordered = [];
  const seen = new Set();

  const pushUnique = (val) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };

  pushUnique(repoDoc.primaryLanguage);

  if (repoDoc.languages && typeof repoDoc.languages === 'object') {
    const entries = repoDoc.languages instanceof Map
      ? [...repoDoc.languages.entries()]
      : Object.entries(repoDoc.languages);
    entries
      .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
      .slice(0, 4)
      .forEach(([lang]) => pushUnique(lang));
  }

  for (const dep of repoDoc.dependencies || []) {
    pushUnique(dep);
  }

  return ordered.slice(0, MAX_TECH_PER_REPO);
}

function buildGitHubEvidenceItemsForRepo(repoDoc) {
  const items = [];
  const isFork = Boolean(repoDoc.isFork);
  const authoredCount = Number(repoDoc.authoredCommitCount || 0) + Number(repoDoc.mergedPullRequestsCount || 0);
  const effectiveActivityDate =
    repoDoc.lastAuthoredCommitAt || repoDoc.pushedAt || repoDoc.repoUpdatedAt || new Date();

  if (isFork && authoredCount === 0 && (repoDoc.pullRequestsCount || 0) === 0) {
    return items;
  }

  const skillsForRepo = [];
  const seen = new Set();
  const pushSkill = (name) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    skillsForRepo.push(clean);
  };

  if (authoredCount > 0 || (repoDoc.pullRequestsCount || 0) > 0) {
    pushSkill(repoDoc.primaryLanguage);
    const langEntries = repoDoc.languages instanceof Map
      ? [...repoDoc.languages.entries()]
      : Object.entries(repoDoc.languages || {});
    const totalBytes = langEntries.reduce((sum, [, b]) => sum + Number(b || 0), 0);
    langEntries
      .filter(([, bytes]) => totalBytes === 0 || Number(bytes || 0) / totalBytes >= 0.08)
      .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
      .slice(0, 3)
      .forEach(([lang]) => pushSkill(lang));

    (repoDoc.dependencies || []).slice(0, 5).forEach((dep) => pushSkill(dep));
    if (repoDoc.deepAnalysis?.hasContainerization) pushSkill('Docker');
    if (repoDoc.deepAnalysis?.hasCiCd) pushSkill('CI/CD');
    if (repoDoc.deepAnalysis?.hasTests) pushSkill('Software Testing');
  } else if (!isFork && !repoDoc.isTemplate && repoDoc.primaryLanguage) {
    pushSkill(repoDoc.primaryLanguage);
  }

  const effectiveCommitScore = authoredCount > 0 ? authoredCount : (repoDoc.pullRequestsCount > 0 ? 1 : 0);
  const treatAsForkUnverified = isFork && authoredCount === 0 && (repoDoc.pullRequestsCount || 0) === 0;

  for (const skillName of skillsForRepo) {
    items.push(
      adaptGitHubObservation({
        repoName: repoDoc.fullName || repoDoc.name,
        repoUrl: repoDoc.htmlUrl,
        skillName,
        commitCount: effectiveCommitScore,
        isFork: treatAsForkUnverified,
        activityDate: effectiveActivityDate
      })
    );
  }

  return items;
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  const runner = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  };

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runner());
  await Promise.all(workers);
  return results;
}

async function saveGitHubConnection(userId, { accessToken, scopes = [], profile }) {
  const encrypted = encryptToken(accessToken);
  const existing = await ConnectorAccount.findOne({ user: userId, provider: 'GITHUB' });
  const effectiveScopes = scopes.length > 0 ? scopes : existing?.scopes || [];
  const webhookSecret = existing?.webhookSecret || encryptToken(crypto.randomBytes(24).toString('hex'));

  const account = await ConnectorAccount.findOneAndUpdate(
    { user: userId, provider: 'GITHUB' },
    {
      user: userId,
      provider: 'GITHUB',
      providerAccountId: String(profile.id),
      username: profile.login,
      displayName: profile.name || profile.login,
      profileUrl: profile.html_url || `https://github.com/${profile.login}`,
      avatarUrl: profile.avatar_url || '',
      scopes: effectiveScopes,
      accessToken: encrypted,
      webhookSecret,
      status: 'ACTIVE',
      lastSyncError: ''
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  return account;
}

async function connectWithPersonalToken(userId, personalToken) {
  const trimmed = String(personalToken || '').trim();
  if (!trimmed) {
    throw new Error('GitHub access token is required');
  }
  const { profile, scopes } = await fetchGitHubUser(trimmed);
  return saveGitHubConnection(userId, {
    accessToken: trimmed,
    scopes,
    profile
  });
}

async function syncUserGitHubRepositories(userId, options = {}) {
  const mode = options.mode === 'incremental' ? 'incremental' : 'full';
  const account = await ConnectorAccount.findOne({ user: userId, provider: 'GITHUB' });
  if (!account || account.status === 'DISCONNECTED' || !account.accessToken) {
    throw new Error('GitHub account is not connected');
  }

  const token = decryptToken(account.accessToken);
  if (!token) {
    await ConnectorAccount.findByIdAndUpdate(account._id, {
      status: 'EXPIRED',
      syncStatus: 'FAILED',
      lastSyncError: 'Stored GitHub token could not be read. Please reconnect.'
    });
    throw new Error('Stored GitHub token could not be decrypted. Please reconnect.');
  }

  await ConnectorAccount.findByIdAndUpdate(account._id, {
    syncStatus: 'SYNCING',
    lastSyncError: ''
  });

  let rateLimitState = { remaining: null, resetAt: null };
  let isPartial = false;
  let partialReason = '';

  try {
    const userRes = await fetchGitHubUser(token);
    rateLimitState = userRes.rateLimit;
    const ghUser = userRes.profile;
    const ownerUsername = (ghUser.login || '').toLowerCase();

    await ConnectorAccount.findByIdAndUpdate(account._id, {
      providerAccountId: String(ghUser.id),
      username: ghUser.login,
      displayName: ghUser.name || ghUser.login,
      profileUrl: ghUser.html_url || `https://github.com/${ghUser.login}`,
      avatarUrl: ghUser.avatar_url || '',
      ...(userRes.scopes.length > 0 ? { scopes: userRes.scopes } : {})
    });

    const [repoListRes, searchRes, existingDocs] = await Promise.all([
      fetchAllUserRepositories(token),
      fetchUserPullRequestsAndIssues(ghUser.login, token),
      GitHubRepository.find({ user: userId }).lean()
    ]);

    const repos = repoListRes.repos || [];
    const prIssuesByRepo = searchRes.byRepo || {};
    const existingByRepoId = new Map(existingDocs.map((doc) => [String(doc.repoId), doc]));

    if (repoListRes.rateLimit?.remaining !== null) rateLimitState = repoListRes.rateLimit;
    if (repoListRes.rateLimited || searchRes.rateLimited) {
      isPartial = true;
      partialReason = 'GitHub API rate limit approached during sync; partial activity data captured.';
    }

    const syncedRepoIds = repos.map((r) => String(r.id));
    let enrichedBudget = MAX_ENRICHED_REPOS;
    const githubEvidenceItems = [];
    const syncedProjectsToReconcile = [];
    const distinctLanguages = new Set();

    let authoredCommitsTotal = 0;
    let pullRequestsTotal = 0;
    let issuesTotal = 0;

    await runWithConcurrency(repos, CONCURRENCY_LIMIT, async (rawRepo) => {
      const repoIdStr = String(rawRepo.id);
      const existing = existingByRepoId.get(repoIdStr);
      const repoOwner = rawRepo.owner?.login || '';
      const isFork = Boolean(rawRepo.fork);
      const isTemplate = Boolean(rawRepo.is_template);
      const isOwnedOriginal = !isFork && !isTemplate && repoOwner.toLowerCase() === ownerUsername;
      const prStats = prIssuesByRepo[(rawRepo.full_name || '').toLowerCase()] || {
        pullRequestsCount: 0,
        mergedPullRequestsCount: 0,
        issuesCount: 0,
        latestActivityAt: null
      };

      const incomingPushed = rawRepo.pushed_at ? new Date(rawRepo.pushed_at).getTime() : 0;
      const storedPushed = existing?.pushedAt ? new Date(existing.pushedAt).getTime() : 0;
      const isUnchanged =
        mode === 'incremental' &&
        existing &&
        incomingPushed > 0 &&
        Math.abs(incomingPushed - storedPushed) < 1500 &&
        (existing.authoredCommitCount !== undefined);

      let details;
      if (isUnchanged) {
        details = {
          languages: existing.languages || (rawRepo.language ? { [rawRepo.language]: 1 } : {}),
          readmeExcerpt: existing.readmeExcerpt || '',
          manifestFiles: existing.manifestFiles || [],
          dependencies: existing.dependencies || [],
          authoredCommitCount: existing.authoredCommitCount || 0,
          lastAuthoredCommitAt: existing.lastAuthoredCommitAt || null
        };
      } else if (
        !isPartial &&
        enrichedBudget > 0 &&
        (!isFork || prStats.pullRequestsCount > 0 || isOwnedOriginal) &&
        (rateLimitState.remaining === null || rateLimitState.remaining > 6)
      ) {
        enrichedBudget -= 1;
        details = await fetchRepoMetadataDetails(rawRepo, ghUser, token);
        if (details.rateLimit?.remaining !== null) {
          rateLimitState = details.rateLimit;
        }
        if (details.rateLimited) {
          isPartial = true;
          partialReason = 'GitHub API rate limit reached mid-sync; remaining repositories saved with core metadata.';
        }
      } else {
        details = {
          languages: existing?.languages || (rawRepo.language ? { [rawRepo.language]: 1 } : {}),
          readmeExcerpt: existing?.readmeExcerpt || '',
          manifestFiles: existing?.manifestFiles || [],
          dependencies: existing?.dependencies || [],
          authoredCommitCount: existing?.authoredCommitCount || 0,
          lastAuthoredCommitAt: existing?.lastAuthoredCommitAt || null
        };
      }

      if (rawRepo.language) distinctLanguages.add(rawRepo.language);
      const langKeys = details.languages instanceof Map
        ? [...details.languages.keys()]
        : Object.keys(details.languages || {});
      for (const lang of langKeys) distinctLanguages.add(lang);

      const { role, summary } = classifyRepoContribution({
        rawRepo,
        ownerUsername,
        authoredCommitCount: details.authoredCommitCount || 0,
        prStats
      });

      authoredCommitsTotal += details.authoredCommitCount || 0;
      pullRequestsTotal += prStats.pullRequestsCount || 0;
      issuesTotal += prStats.issuesCount || 0;

      const repoDoc = await GitHubRepository.findOneAndUpdate(
        { user: userId, repoId: repoIdStr },
        {
          user: userId,
          connectorAccount: account._id,
          repoId: repoIdStr,
          fullName: rawRepo.full_name,
          name: rawRepo.name,
          owner: repoOwner,
          htmlUrl: rawRepo.html_url,
          description: rawRepo.description || '',
          homepage: rawRepo.homepage || '',
          isPrivate: Boolean(rawRepo.private),
          isFork,
          isTemplate,
          defaultBranch: rawRepo.default_branch || 'main',
          stargazersCount: rawRepo.stargazers_count || 0,
          forksCount: rawRepo.forks_count || 0,
          openIssuesCount: rawRepo.open_issues_count || 0,
          sizeKb: rawRepo.size || 0,
          primaryLanguage: rawRepo.language || '',
          languages: details.languages || {},
          topics: Array.isArray(rawRepo.topics) ? rawRepo.topics : [],
          dependencies: details.dependencies || [],
          manifestFiles: details.manifestFiles || [],
          readmeExcerpt: details.readmeExcerpt || '',
          authoredCommitCount: details.authoredCommitCount || 0,
          lastAuthoredCommitAt: details.lastAuthoredCommitAt || null,
          pullRequestsCount: prStats.pullRequestsCount || 0,
          mergedPullRequestsCount: prStats.mergedPullRequestsCount || 0,
          issuesCount: prStats.issuesCount || 0,
          contributionRole: role,
          contributionSummary: summary,
          pushedAt: rawRepo.pushed_at ? new Date(rawRepo.pushed_at) : null,
          repoCreatedAt: rawRepo.created_at ? new Date(rawRepo.created_at) : null,
          repoUpdatedAt: rawRepo.updated_at ? new Date(rawRepo.updated_at) : null,
          deepAnalysis: details.deepAnalysis || undefined,
          lastSyncedAt: new Date()
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );

      githubEvidenceItems.push(...buildGitHubEvidenceItemsForRepo(repoDoc));

      if (isOwnedOriginal && !rawRepo.archived) {
        const technologies = buildRepoTechnologies(repoDoc);
        const descriptionText = rawRepo.description || details.readmeExcerpt || `GitHub repository ${rawRepo.full_name}`;
        const project = await Project.findOneAndUpdate(
          { user: userId, source: 'GITHUB_SYNC', sourceReference: repoIdStr },
          {
            user: userId,
            title: rawRepo.name,
            description: descriptionText,
            repositoryUrl: rawRepo.html_url,
            url: rawRepo.homepage || rawRepo.html_url,
            technologies,
            source: 'GITHUB_SYNC',
            sourceReference: repoIdStr
          },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        );
        if (technologies.length > 0) {
          syncedProjectsToReconcile.push({
            project,
            activityDate: details.lastAuthoredCommitAt || repoDoc.pushedAt || repoDoc.repoUpdatedAt || new Date()
          });
        }
      }
    });

    const dedupedEvidence = [];
    const seenFingerprints = new Set();
    for (const item of githubEvidenceItems) {
      if (!seenFingerprints.has(item.fingerprint)) {
        seenFingerprints.add(item.fingerprint);
        dedupedEvidence.push(item);
      }
    }

    if (dedupedEvidence.length > 0) {
      await replaceSourceTypeEvidence(userId, 'GITHUB', dedupedEvidence);
    } else if (!isPartial) {
      await replaceSourceTypeEvidence(userId, 'GITHUB', []);
    }

    await runWithConcurrency(syncedProjectsToReconcile, CONCURRENCY_LIMIT, async ({ project, activityDate }) => {
      await reconcileSourceEvidence(
        userId,
        'PROJECT',
        project._id.toString(),
        adaptProject({ project, activityDate })
      );
    });

    if (!isPartial && syncedRepoIds.length > 0) {
      await GitHubRepository.deleteMany({
        user: userId,
        repoId: { $nin: syncedRepoIds }
      });

      const staleProjects = await Project.find({
        user: userId,
        source: 'GITHUB_SYNC',
        sourceReference: { $nin: syncedRepoIds }
      });
      for (const stale of staleProjects) {
        await removeSourceEvidence(userId, 'PROJECT', stale._id.toString());
        await Project.findByIdAndDelete(stale._id);
      }
    }

    const originalReposCount = repos.filter(
      (r) => !r.fork && !r.is_template && (r.owner?.login || '').toLowerCase() === ownerUsername
    ).length;
    const forkedReposCount = repos.filter((r) => r.fork).length;
    const webhookReposCount = await GitHubRepository.countDocuments({ user: userId, webhookRegistered: true });
    const githubEvidenceCount = await Evidence.countDocuments({
      user: userId,
      sourceType: 'GITHUB',
      status: { $ne: 'ARCHIVED' }
    });

    const syncStats = {
      totalRepos: repos.length,
      originalRepos: originalReposCount,
      forkedRepos: forkedReposCount,
      syncedProjects: syncedProjectsToReconcile.length,
      languagesCount: distinctLanguages.size,
      authoredCommitsTotal,
      pullRequestsTotal,
      issuesTotal,
      githubEvidenceCount,
      webhookReposCount
    };

    const now = new Date();
    const updatedAccount = await ConnectorAccount.findByIdAndUpdate(
      account._id,
      {
        status: 'ACTIVE',
        syncStatus: isPartial ? 'PARTIAL' : 'COMPLETED',
        lastSyncedAt: now,
        ...(mode === 'incremental' ? { lastIncrementalSyncAt: now } : {}),
        lastSyncError: partialReason,
        rateLimitRemaining: rateLimitState.remaining,
        rateLimitResetAt: rateLimitState.resetAt,
        syncStats
      },
      { returnDocument: 'after' }
    );

    return {
      account: formatStatusPayload(updatedAccount),
      syncStats,
      isPartial,
      partialReason
    };
  } catch (err) {
    const nextStatus = err.isUnauthorized ? 'EXPIRED' : account.status;
    await ConnectorAccount.findByIdAndUpdate(account._id, {
      status: nextStatus,
      syncStatus: 'FAILED',
      lastSyncError: err.isUnauthorized
        ? 'GitHub authorization expired or revoked. Please reconnect your account.'
        : err.message,
      rateLimitRemaining: err.rateLimit?.remaining ?? rateLimitState.remaining,
      rateLimitResetAt: err.rateLimit?.resetAt ?? rateLimitState.resetAt
    });
    throw err;
  }
}

async function registerWebhooksForUser(userId) {
  const cfg = getOAuthConfig();
  const account = await ConnectorAccount.findOne({ user: userId, provider: 'GITHUB' });
  if (!account || account.status !== 'ACTIVE' || !account.accessToken) {
    throw new Error('GitHub account is not connected');
  }

  if (!cfg.webhookPublicUrl) {
    await ConnectorAccount.findByIdAndUpdate(account._id, { webhookStatus: 'MANUAL_ONLY' });
    return {
      webhookStatus: 'MANUAL_ONLY',
      registeredCount: 0,
      skippedCount: 0,
      note: 'Public webhook URL (GITHUB_WEBHOOK_PUBLIC_URL) is not configured; using manual/incremental refresh.'
    };
  }

  const token = decryptToken(account.accessToken);
  const webhookUrl = `${cfg.webhookPublicUrl.replace(/\/$/, '')}/api/github/webhook`;
  const secret = cfg.webhookSecret || decryptToken(account.webhookSecret) || getJwtSecret();

  const candidateRepos = await GitHubRepository.find({
    user: userId,
    isFork: false,
    isTemplate: false
  })
    .sort({ pushedAt: -1 })
    .limit(10);

  let registeredCount = 0;
  let skippedCount = 0;

  for (const repo of candidateRepos) {
    try {
      const existingHooks = await githubRequest(`/repos/${repo.fullName}/hooks`, token);
      const matched = (existingHooks.data || []).find(
        (h) => h.config?.url === webhookUrl && h.active
      );
      if (matched) {
        await GitHubRepository.findByIdAndUpdate(repo._id, {
          webhookRegistered: true,
          webhookId: matched.id
        });
        registeredCount += 1;
        continue;
      }

      const created = await githubRequest(
        `/repos/${repo.fullName}/hooks`,
        token,
        {},
        'post',
        {
          name: 'web',
          active: true,
          events: ['push', 'pull_request', 'issues'],
          config: {
            url: webhookUrl,
            content_type: 'json',
            secret,
            insecure_ssl: '0'
          }
        }
      );

      await GitHubRepository.findByIdAndUpdate(repo._id, {
        webhookRegistered: true,
        webhookId: created.data?.id
      });
      registeredCount += 1;
    } catch {
      skippedCount += 1;
    }
  }

  const webhookStatus =
    registeredCount === 0 ? 'MANUAL_ONLY' : skippedCount > 0 ? 'PARTIAL' : 'ACTIVE';

  await ConnectorAccount.findByIdAndUpdate(account._id, {
    webhookStatus,
    'syncStats.webhookReposCount': registeredCount
  });

  return {
    webhookStatus,
    registeredCount,
    skippedCount,
    note:
      registeredCount > 0
        ? `Webhook active on ${registeredCount} repo(s).`
        : 'Granted OAuth permissions do not allow webhook registration; using manual/incremental refresh.'
  };
}

function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !secret) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const sigBuf = Buffer.from(String(signatureHeader));
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

async function processWebhookEvent({ eventName, payload, signatureHeader, rawBody }) {
  const repoFullName = payload?.repository?.full_name;
  const senderLogin = payload?.sender?.login;

  let repoRecord = null;
  if (repoFullName) {
    repoRecord = await GitHubRepository.findOne({ fullName: repoFullName });
  }

  let account = null;
  if (repoRecord) {
    account = await ConnectorAccount.findOne({ user: repoRecord.user, provider: 'GITHUB', status: 'ACTIVE' });
  } else if (senderLogin) {
    account = await ConnectorAccount.findOne({ provider: 'GITHUB', status: 'ACTIVE', username: senderLogin });
  }

  if (!account) {
    return { handled: false, reason: 'No matching active GitHub connector account' };
  }

  const cfg = getOAuthConfig();
  const secret = cfg.webhookSecret || decryptToken(account.webhookSecret) || getJwtSecret();
  if (signatureHeader && rawBody && !verifyWebhookSignature(rawBody, signatureHeader, secret)) {
    const err = new Error('Invalid GitHub webhook signature');
    err.status = 401;
    throw err;
  }

  if (eventName === 'ping') {
    return { handled: true, event: 'ping', userId: String(account.user) };
  }

  if (['push', 'pull_request', 'issues', 'repository'].includes(eventName)) {
    const result = await syncUserGitHubRepositories(account.user, { mode: 'incremental' });
    return {
      handled: true,
      event: eventName,
      userId: String(account.user),
      syncStats: result.syncStats
    };
  }

  return { handled: false, reason: `Ignored event ${eventName}` };
}

async function disconnectUserGitHub(userId) {
  const syncedProjects = await Project.find({ user: userId, source: 'GITHUB_SYNC' });
  for (const proj of syncedProjects) {
    await removeSourceEvidence(userId, 'PROJECT', proj._id.toString());
    await Project.findByIdAndDelete(proj._id);
  }

  await replaceSourceTypeEvidence(userId, 'GITHUB', []);
  await GitHubRepository.deleteMany({ user: userId });

  await ConnectorAccount.findOneAndUpdate(
    { user: userId, provider: 'GITHUB' },
    {
      status: 'DISCONNECTED',
      accessToken: '',
      refreshToken: '',
      scopes: [],
      syncStatus: 'IDLE',
      lastSyncError: '',
      webhookStatus: 'MANUAL_ONLY',
      syncStats: {
        totalRepos: 0,
        originalRepos: 0,
        forkedRepos: 0,
        syncedProjects: 0,
        languagesCount: 0,
        authoredCommitsTotal: 0,
        pullRequestsTotal: 0,
        issuesTotal: 0,
        githubEvidenceCount: 0,
        webhookReposCount: 0
      }
    }
  );
}

function formatStatusPayload(account) {
  const cfg = getOAuthConfig();
  const oauthConfigured = Boolean(cfg.clientId && cfg.clientSecret);
  if (!account || account.status === 'DISCONNECTED') {
    return {
      connected: false,
      status: account?.status || 'DISCONNECTED',
      oauthConfigured,
      webhookConfigured: Boolean(cfg.webhookPublicUrl),
      webhookStatus: 'MANUAL_ONLY',
      syncStatus: 'IDLE',
      username: null,
      displayName: null,
      avatarUrl: null,
      profileUrl: null,
      scopes: [],
      lastSyncedAt: null,
      lastIncrementalSyncAt: null,
      lastSyncError: '',
      rateLimitRemaining: null,
      rateLimitResetAt: null,
      syncStats: {
        totalRepos: 0,
        originalRepos: 0,
        forkedRepos: 0,
        syncedProjects: 0,
        languagesCount: 0,
        authoredCommitsTotal: 0,
        pullRequestsTotal: 0,
        issuesTotal: 0,
        githubEvidenceCount: 0,
        webhookReposCount: 0
      }
    };
  }

  return {
    connected: account.status === 'ACTIVE',
    status: account.status,
    oauthConfigured,
    webhookConfigured: Boolean(cfg.webhookPublicUrl),
    webhookStatus: account.webhookStatus || 'MANUAL_ONLY',
    syncStatus: account.syncStatus || 'IDLE',
    username: account.username || null,
    displayName: account.displayName || account.username || null,
    avatarUrl: account.avatarUrl || null,
    profileUrl: account.profileUrl || null,
    scopes: account.scopes || [],
    lastSyncedAt: account.lastSyncedAt || null,
    lastIncrementalSyncAt: account.lastIncrementalSyncAt || null,
    lastSyncError: account.lastSyncError || '',
    rateLimitRemaining: account.rateLimitRemaining ?? null,
    rateLimitResetAt: account.rateLimitResetAt || null,
    syncStats: account.syncStats || {
      totalRepos: 0,
      originalRepos: 0,
      forkedRepos: 0,
      syncedProjects: 0,
      languagesCount: 0,
      authoredCommitsTotal: 0,
      pullRequestsTotal: 0,
      issuesTotal: 0,
      githubEvidenceCount: 0,
      webhookReposCount: 0
    }
  };
}

async function getGitHubStatus(userId) {
  const account = await ConnectorAccount.findOne({ user: userId, provider: 'GITHUB' });
  return formatStatusPayload(account);
}

async function getGitHubRepositories(userId) {
  const repos = await GitHubRepository.find({ user: userId })
    .sort({ authoredCommitCount: -1, pushedAt: -1, stargazersCount: -1 })
    .lean();

  const languageRepoCounts = {};
  const technologyRepoCounts = {};

  const formatted = repos.map((repo) => {
    const langEntries = repo.languages && typeof repo.languages === 'object'
      ? Object.entries(repo.languages)
      : [];
    const totalBytes = langEntries.reduce((sum, [, bytes]) => sum + Number(bytes || 0), 0);
    const languageBreakdown = langEntries
      .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
      .slice(0, 6)
      .map(([name, bytes]) => ({
        name,
        bytes: Number(bytes || 0),
        percentage: totalBytes > 0 ? Math.round((Number(bytes || 0) / totalBytes) * 100) : 100
      }));

    const isAuthored = Number(repo.authoredCommitCount || 0) > 0 || Number(repo.pullRequestsCount || 0) > 0;

    if (repo.primaryLanguage) {
      const langEntry = languageRepoCounts[repo.primaryLanguage] || { repoCount: 0, authoredRepoCount: 0, commitCount: 0 };
      langEntry.repoCount += 1;
      if (isAuthored) langEntry.authoredRepoCount += 1;
      langEntry.commitCount += Number(repo.authoredCommitCount || 0);
      languageRepoCounts[repo.primaryLanguage] = langEntry;
    }

    const techList = buildRepoTechnologies(repo);
    for (const tech of techList) {
      const techEntry = technologyRepoCounts[tech] || { repoCount: 0, authoredRepoCount: 0 };
      techEntry.repoCount += 1;
      if (isAuthored) techEntry.authoredRepoCount += 1;
      technologyRepoCounts[tech] = techEntry;
    }

    return {
      ...repo,
      languageBreakdown,
      technologies: techList
    };
  });

  const sortedLanguages = Object.entries(languageRepoCounts)
    .sort((a, b) => b[1].authoredRepoCount - a[1].authoredRepoCount || b[1].repoCount - a[1].repoCount)
    .map(([name, counts]) => ({ name, ...counts }));

  const sortedTechnologies = Object.entries(technologyRepoCounts)
    .sort((a, b) => b[1].authoredRepoCount - a[1].authoredRepoCount || b[1].repoCount - a[1].repoCount)
    .slice(0, 18)
    .map(([name, counts]) => ({ name, ...counts }));

  return {
    repositories: formatted,
    languageSummary: sortedLanguages,
    technologySummary: sortedTechnologies
  };
}

module.exports = {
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
};
