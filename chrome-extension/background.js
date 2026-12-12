const DEFAULT_API_BASE = 'https://api.careerlens.teamcodezilla.in';
const DEFAULT_WEB_BASE = 'https://careerlens.teamcodezilla.in';
const STALE_API_BASES = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://careerlens-api.malaysiawest.cloudapp.azure.com'
]);
const STALE_WEB_BASES = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);
const CONTEXT_MENU_ID = 'careerlens-analyze-job';
const MAX_STORED_CAPTURES = 30;
const MAX_STORED_DRAFTS = 15;

const normalizeBaseUrl = (raw = '', fallback = '') => {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  return cleaned || fallback;
};

const normalizeCaptureUrl = (rawUrl = '') => {
  try {
    const u = new URL(String(rawUrl));
    if (u.hostname.includes('linkedin.com')) {
      const currentJobId = u.searchParams.get('currentJobId');
      if (currentJobId) return `https://www.linkedin.com/jobs/view/${currentJobId}/`;
    }
    if (u.hostname.includes('indeed.com')) {
      const vjk = u.searchParams.get('vjk') || u.searchParams.get('jk');
      if (vjk) return `${u.origin}/viewjob?jk=${vjk}`;
    }
    u.hash = '';
    return u.toString();
  } catch {
    return String(rawUrl || '').trim();
  }
};

const migrateStoredAuth = async () => {
  const { cl_auth: stored = {} } = await chrome.storage.local.get('cl_auth');
  if (stored.migratedProdEndpointsV2) {
    return stored;
  }

  const next = { ...stored, migratedProdEndpointsV2: true };
  const rawApi = normalizeBaseUrl(stored.apiBase, '');
  const rawWeb = normalizeBaseUrl(stored.webBase, '');

  if (STALE_API_BASES.has(rawApi)) {
    next.apiBase = DEFAULT_API_BASE;
  }
  if (STALE_WEB_BASES.has(rawWeb)) {
    next.webBase = DEFAULT_WEB_BASE;
  }

  await chrome.storage.local.set({ cl_auth: next });
  return next;
};

const getStoredAuth = async () => {
  const stored = await migrateStoredAuth();
  return {
    token: stored.token || '',
    user: stored.user || null,
    apiBase: normalizeBaseUrl(stored.apiBase, DEFAULT_API_BASE),
    webBase: normalizeBaseUrl(stored.webBase, DEFAULT_WEB_BASE),
    verifiedAt: stored.verifiedAt || null
  };
};

const saveStoredAuth = async (nextAuth) => {
  const current = await getStoredAuth();
  const merged = {
    ...current,
    ...nextAuth,
    migratedProdEndpointsV2: true
  };
  merged.apiBase = normalizeBaseUrl(merged.apiBase, DEFAULT_API_BASE);
  merged.webBase = normalizeBaseUrl(merged.webBase, DEFAULT_WEB_BASE);
  await chrome.storage.local.set({ cl_auth: merged });
  return merged;
};

const resetEndpointsToDefault = async () => {
  return saveStoredAuth({
    apiBase: DEFAULT_API_BASE,
    webBase: DEFAULT_WEB_BASE
  });
};

const clearStoredSession = async () => {
  const current = await getStoredAuth();
  await chrome.storage.local.set({
    cl_auth: {
      token: '',
      user: null,
      apiBase: current.apiBase,
      webBase: current.webBase,
      verifiedAt: null
    }
  });
};

const saveCaptureRecord = async (record) => {
  if (!record?.opportunityId) return record;
  const key = normalizeCaptureUrl(record.url || '');
  const { cl_captures_by_url: map = {} } = await chrome.storage.local.get('cl_captures_by_url');
  const nextMap = { ...map };
  if (key) {
    nextMap[key] = { ...record, urlKey: key, updatedAt: Date.now() };
  }

  const entries = Object.entries(nextMap);
  if (entries.length > MAX_STORED_CAPTURES) {
    entries
      .sort((a, b) => (a[1]?.updatedAt || 0) - (b[1]?.updatedAt || 0))
      .slice(0, entries.length - MAX_STORED_CAPTURES)
      .forEach(([oldKey]) => {
        delete nextMap[oldKey];
      });
  }

  await chrome.storage.local.set({
    cl_captures_by_url: nextMap,
    cl_recent_capture: { ...record, urlKey: key, updatedAt: Date.now() }
  });
  return record;
};

const getCaptureForUrl = async (rawUrl) => {
  const key = normalizeCaptureUrl(rawUrl);
  if (!key) return null;
  const { cl_captures_by_url: map = {} } = await chrome.storage.local.get('cl_captures_by_url');
  return map[key] || null;
};

const saveDraftForUrl = async (rawUrl, draft) => {
  const key = normalizeCaptureUrl(rawUrl);
  if (!key) return;
  const { cl_draft_by_url: map = {} } = await chrome.storage.local.get('cl_draft_by_url');
  const nextMap = {
    ...map,
    [key]: { ...draft, savedAt: Date.now() }
  };
  const entries = Object.entries(nextMap);
  if (entries.length > MAX_STORED_DRAFTS) {
    entries
      .sort((a, b) => (a[1]?.savedAt || 0) - (b[1]?.savedAt || 0))
      .slice(0, entries.length - MAX_STORED_DRAFTS)
      .forEach(([oldKey]) => delete nextMap[oldKey]);
  }
  await chrome.storage.local.set({ cl_draft_by_url: nextMap });
};

const getDraftForUrl = async (rawUrl) => {
  const key = normalizeCaptureUrl(rawUrl);
  if (!key) return null;
  const { cl_draft_by_url: map = {} } = await chrome.storage.local.get('cl_draft_by_url');
  return map[key] || null;
};

const updateTabBadge = async (tabId, { text = '', color = '#10B981' } = {}) => {
  if (!tabId) return;
  try {
    await chrome.action.setBadgeText({ tabId, text: String(text) });
    if (text) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color });
    }
  } catch {}
};

const applyDetectionBadge = async (tabId, payload) => {
  if (!tabId) return;
  if (payload?.isEmailPage && payload?.supported) {
    await updateTabBadge(tabId, { text: 'MAIL', color: '#6366F1' });
  } else if (payload?.supported) {
    await updateTabBadge(tabId, { text: 'JOB', color: '#10B981' });
  } else {
    await updateTabBadge(tabId, { text: '' });
  }
};

const applyAnalysisBadge = async (tabId, snapshot) => {
  if (!tabId || !snapshot) return;
  if (snapshot.processingStatus === 'FAILED') {
    await updateTabBadge(tabId, { text: 'ERR', color: '#DC2626' });
  } else if (snapshot.processingStatus === 'PENDING' || snapshot.processingStatus === 'PROCESSING') {
    await updateTabBadge(tabId, { text: '...', color: '#D97706' });
  } else if (snapshot.processingStatus === 'COMPLETED') {
    if (snapshot.matchSummary?.canScore && typeof snapshot.matchSummary.overallScore === 'number') {
      await updateTabBadge(tabId, { text: `${snapshot.matchSummary.overallScore}%`, color: '#10B981' });
    } else {
      await updateTabBadge(tabId, { text: 'OK', color: '#3B82F6' });
    }
  }
};

const isRestrictedUrl = (url = '') => {
  if (!url) return true;
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://') ||
    url.startsWith('view-source:') ||
    url.includes('chromewebstore.google.com') ||
    url.includes('chrome.google.com/webstore')
  );
};

const sendToastToTab = async (tabId, payload) => {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'SHOW_TOAST', payload });
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/jobDetector.js']
      });
      await chrome.tabs.sendMessage(tabId, { type: 'SHOW_TOAST', payload });
    } catch {}
  }
};

const computeStageFromOpportunity = (opp) => {
  const status = opp?.processingStatus || 'PENDING';
  if (status === 'FAILED') return 'FAILED';
  if (status === 'COMPLETED') return 'COMPLETED';
  if (status === 'PROCESSING') {
    const hasRequirements = (opp?.requirements?.length || 0) > 0 || (opp?.skills?.length || 0) > 0;
    return hasRequirements ? 'MATCHING' : 'EXTRACTING';
  }
  return 'QUEUED';
};

const buildAnalysisSnapshot = ({ opportunity, match = null, runs = [], attention = null, isDuplicate = false, webBase = DEFAULT_WEB_BASE }) => {
  const opp = opportunity || {};
  const strongSource = Array.isArray(match?.strengths) && match.strengths.length > 0
    ? match.strengths
    : [
        ...(match?.exactMatches || []),
        ...(match?.semanticMatches || [])
      ].filter((item) => ['VERIFIED', 'OBSERVED'].includes(item.matchedEvidenceLevel));

  const strongEvidence = strongSource.map((st) => ({
    skill: st.requiredSkill || st.requirement || st.matchedSkill || '',
    matchedSkill: st.matchedCanonical || st.matchedSkill || st.requiredSkill || '',
    level: st.matchedEvidenceLevel || 'OBSERVED',
    confidence: typeof st.matchedConfidenceScore === 'number' ? st.matchedConfidenceScore : null,
    importance: st.importance || 'REQUIRED',
    detail: st.evidenceReference || st.explanation || ''
  }));

  const weakEvidence = (match?.weakAreas || []).map((w) => ({
    skill: w.requiredSkill || '',
    matchedSkill: w.matchedCanonical || w.requiredSkill || '',
    level: w.matchedEvidenceLevel || 'CLAIMED',
    confidence: typeof w.matchedConfidenceScore === 'number' ? w.matchedConfidenceScore : null,
    importance: w.importance || 'REQUIRED',
    detail: w.explanation || w.suggestedAction || ''
  }));

  const importanceRank = { MUST_HAVE: 0, REQUIRED: 1, IMPORTANT: 2, PREFERRED: 3, NICE_TO_HAVE: 4 };
  const missingEvidence = [...(match?.missingGaps || [])]
    .sort((a, b) => (importanceRank[a.importance] ?? 9) - (importanceRank[b.importance] ?? 9))
    .map((g) => ({
      skill: g.requiredSkill || '',
      importance: g.importance || 'REQUIRED',
      category: g.category || '',
      gapType: g.gapType || 'MISSING_SKILL',
      detail: g.explanation || ''
    }));

  const strongCount = strongEvidence.length;
  const weakCount = weakEvidence.length;
  const missingCount = missingEvidence.length;
  const gapCount = missingCount + weakCount;

  const matchSummary = match
    ? {
        overallScore: typeof match.overallScore === 'number' ? match.overallScore : 0,
        canScore: match.canScore !== false,
        analysisState: match.analysisState || 'READY',
        sparseEvidenceWarning: Boolean(match.sparseEvidenceWarning),
        scoreDisclaimer: match.scoreDisclaimer || '',
        aiSummary: match.aiSummary || '',
        strongCount,
        weakCount,
        missingCount,
        gapCount,
        requirementsCount: Array.isArray(opp.requirements) ? opp.requirements.length : 0
      }
    : null;

  const latestRun = Array.isArray(runs) ? runs[0] || null : null;

  return {
    opportunityId: opp._id || '',
    title: opp.title || 'Captured Opportunity',
    company: opp.company || '',
    location: opp.location || '',
    url: opp.url || opp.sourceUrl || '',
    processingStatus: opp.processingStatus || 'PENDING',
    processingError: opp.processingError || latestRun?.errorDetail || '',
    stage: computeStageFromOpportunity(opp),
    isDuplicate: Boolean(isDuplicate),
    requirementsCount: Array.isArray(opp.requirements) ? opp.requirements.length : 0,
    matchSummary,
    strongEvidence,
    weakEvidence,
    missingEvidence,
    attention: attention || null,
    webBase
  };
};

const fetchOpportunityAnalysis = async (opportunityId, { isDuplicate = false, refreshMatch = false, tabId = null } = {}) => {
  const auth = await getStoredAuth();
  if (!auth.token) {
    return {
      ok: false,
      staleSession: true,
      error: 'Session missing or expired. Reconnect your CareerLens account.'
    };
  }

  try {
    const oppRes = await fetch(`${auth.apiBase}/api/opportunities/${encodeURIComponent(opportunityId)}`, {
      headers: { Authorization: `Bearer ${auth.token}` }
    });

    if (oppRes.status === 401) {
      await clearStoredSession();
      return {
        ok: false,
        staleSession: true,
        error: 'Session expired. Reconnect your CareerLens account to view analysis.'
      };
    }

    const oppData = await oppRes.json();
    if (!oppRes.ok || !oppData.success || !oppData.opportunity) {
      return {
        ok: false,
        error: oppData.error || 'Could not load opportunity status.'
      };
    }

    const opp = oppData.opportunity;
    if (opp.processingStatus === 'COMPLETED') {
      const detailRes = await fetch(
        `${auth.apiBase}/api/opportunities/${encodeURIComponent(opportunityId)}/detail${refreshMatch ? '?refresh=true' : ''}`,
        { headers: { Authorization: `Bearer ${auth.token}` } }
      );
      if (detailRes.status === 401) {
        await clearStoredSession();
        return {
          ok: false,
          staleSession: true,
          error: 'Session expired. Reconnect your CareerLens account to view match details.'
        };
      }
      const detailData = await detailRes.json();
      if (detailRes.ok && detailData.success) {
        const snapshot = buildAnalysisSnapshot({
          opportunity: detailData.opportunity,
          match: detailData.match,
          runs: detailData.runs,
          attention: detailData.attention,
          isDuplicate,
          webBase: auth.webBase
        });
        await saveCaptureRecord(snapshot);
        if (tabId) await applyAnalysisBadge(tabId, snapshot);
        try {
          await chrome.alarms.clear(`poll:${opportunityId}:${tabId || 0}`);
        } catch {}
        return { ok: true, snapshot };
      }
    }

    const snapshot = buildAnalysisSnapshot({
      opportunity: opp,
      isDuplicate,
      webBase: auth.webBase
    });
    await saveCaptureRecord(snapshot);
    if (tabId) await applyAnalysisBadge(tabId, snapshot);
    if (snapshot.processingStatus === 'COMPLETED' || snapshot.processingStatus === 'FAILED') {
      try {
        await chrome.alarms.clear(`poll:${opportunityId}:${tabId || 0}`);
      } catch {}
    }
    return { ok: true, snapshot };
  } catch {
    return {
      ok: false,
      error: `Network error checking analysis status at ${auth.apiBase}.`
    };
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const pollOpportunityInBackground = async (opportunityId, tabId, { showCompletionToast = false, webBase = DEFAULT_WEB_BASE } = {}) => {
  const maxAttempts = 20;
  for (let i = 0; i < maxAttempts; i += 1) {
    await sleep(2500);
    const res = await fetchOpportunityAnalysis(opportunityId, { tabId });
    if (!res.ok) {
      if (res.staleSession && showCompletionToast && tabId) {
        await sendToastToTab(tabId, {
          tone: 'error',
          title: 'CareerLens Session Expired',
          detail: 'Reconnect in the CareerLens extension toolbar to view match results.'
        });
      }
      return res;
    }

    const snap = res.snapshot;
    if (snap.processingStatus === 'COMPLETED' || snap.processingStatus === 'FAILED') {
      if (showCompletionToast && tabId) {
        if (snap.processingStatus === 'COMPLETED') {
          const ms = snap.matchSummary;
          const scoreLabel = ms?.canScore ? `${ms.overallScore}% Match` : 'Analysis Ready';
          const gapLabel = ms
            ? `${ms.strongCount} strong · ${ms.weakCount} weak · ${ms.missingCount} missing`
            : `${snap.requirementsCount} requirements extracted`;
          await sendToastToTab(tabId, {
            tone: 'success',
            title: `${snap.title} (${scoreLabel})`,
            detail: gapLabel,
            actionUrl: `${snap.webBase || webBase}/jobs/${snap.opportunityId}`
          });
        } else {
          await sendToastToTab(tabId, {
            tone: 'error',
            title: 'CareerLens Analysis Failed',
            detail: snap.processingError || 'Open the extension or Job Inbox to retry.',
            actionUrl: `${snap.webBase || webBase}/jobs/${snap.opportunityId}`
          });
        }
      }
      return res;
    }
  }
  return { ok: true, timedOut: true };
};

const handleAuthStatus = async () => {
  const auth = await getStoredAuth();
  if (!auth.token) {
    return {
      ok: true,
      connected: false,
      user: null,
      apiBase: auth.apiBase,
      webBase: auth.webBase
    };
  }

  try {
    const res = await fetch(`${auth.apiBase}/api/auth/me`, {
      headers: { Authorization: `Bearer ${auth.token}` }
    });
    if (res.status === 401) {
      await clearStoredSession();
      return {
        ok: true,
        connected: false,
        staleSession: true,
        error: 'Saved session expired. Sign in again or sync from your open CareerLens tab.',
        apiBase: auth.apiBase,
        webBase: auth.webBase
      };
    }
    const data = await res.json();
    if (!res.ok || !data.user) {
      return {
        ok: false,
        connected: false,
        error: data.error || 'Could not verify CareerLens connection.',
        apiBase: auth.apiBase,
        webBase: auth.webBase
      };
    }
    await saveStoredAuth({ user: data.user, verifiedAt: Date.now() });
    return {
      ok: true,
      connected: true,
      user: data.user,
      apiBase: auth.apiBase,
      webBase: auth.webBase
    };
  } catch {
    return {
      ok: false,
      connected: Boolean(auth.token && auth.user),
      offline: true,
      user: auth.user,
      error: `Cannot reach CareerLens API at ${auth.apiBase}.`,
      apiBase: auth.apiBase,
      webBase: auth.webBase
    };
  }
};

const handleAuthLogin = async ({ email, password, apiBase, webBase }) => {
  const auth = await saveStoredAuth({
    ...(apiBase ? { apiBase: normalizeBaseUrl(apiBase, DEFAULT_API_BASE) } : {}),
    ...(webBase ? { webBase: normalizeBaseUrl(webBase, DEFAULT_WEB_BASE) } : {})
  });
  try {
    const res = await fetch(`${auth.apiBase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok || !data.token) {
      return { ok: false, error: data.error || 'Invalid credentials.' };
    }
    await saveStoredAuth({
      token: data.token,
      user: data.user || null,
      verifiedAt: Date.now()
    });
    return { ok: true, user: data.user || null, apiBase: auth.apiBase, webBase: auth.webBase };
  } catch {
    return { ok: false, error: `Unable to reach CareerLens backend at ${auth.apiBase}.` };
  }
};

const handleSyncFromWebTab = async () => {
  const auth = await getStoredAuth();
  const webBase = normalizeBaseUrl(auth.webBase, DEFAULT_WEB_BASE);
  const apiBase = normalizeBaseUrl(auth.apiBase, DEFAULT_API_BASE);

  let targetOrigin = '';
  try {
    targetOrigin = new URL(webBase).origin;
  } catch {
    return {
      ok: false,
      error: `Invalid Web App URL configured (${webBase}). Reset endpoints to ${DEFAULT_WEB_BASE} and try again.`
    };
  }

  const candidateTabs = [];
  const seenTabIds = new Set();
  const pushUniqueTab = (tab) => {
    if (!tab?.id || seenTabIds.has(tab.id) || !tab.url) return;
    try {
      const tabOrigin = new URL(tab.url).origin;
      if (tabOrigin === targetOrigin || tab.url.replace(/\/+$/, '').startsWith(webBase)) {
        seenTabIds.add(tab.id);
        candidateTabs.push(tab);
      }
    } catch {}
  };

  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    pushUniqueTab(activeTab);
  } catch {}

  try {
    const queriedTabs = await chrome.tabs.query({ url: `${webBase}/*` });
    for (const tab of queriedTabs || []) {
      pushUniqueTab(tab);
    }
  } catch {}

  if (candidateTabs.length === 0) {
    try {
      const originTabs = await chrome.tabs.query({ url: `${targetOrigin}/*` });
      for (const tab of originTabs || []) {
        pushUniqueTab(tab);
      }
    } catch {}
  }

  if (candidateTabs.length === 0) {
    return {
      ok: false,
      error: `Open ${webBase} and sign in first, or use email login below.`
    };
  }

  let foundToken = false;
  let apiNetworkError = false;

  for (const tab of candidateTabs) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => localStorage.getItem('token') || ''
      });
      const token = String(results?.[0]?.result || '').trim();
      if (!token || token === 'undefined' || token === 'null') continue;

      foundToken = true;
      const res = await fetch(`${apiBase}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.user) {
        await saveStoredAuth({ token, user: data.user, verifiedAt: Date.now() });
        return { ok: true, user: data.user, apiBase, webBase };
      }
    } catch {
      if (foundToken) apiNetworkError = true;
    }
  }

  if (apiNetworkError) {
    return {
      ok: false,
      error: `Found CareerLens session on ${webBase}, but could not verify it against ${apiBase}.`
    };
  }

  return {
    ok: false,
    error: `Found CareerLens tab at ${webBase}, but no active login session was found. Please sign in at ${webBase} first.`
  };
};

const detectJobInTab = async (tab, options = {}) => {
  if (!tab || !tab.id) {
    return { ok: false, error: 'No active browser tab found.' };
  }

  if (isRestrictedUrl(tab.url)) {
    await updateTabBadge(tab.id, { text: '' });
    return {
      ok: true,
      tab: { id: tab.id, url: tab.url || '', title: tab.title || '' },
      payload: {
        status: 'RESTRICTED',
        supported: false,
        adapterId: 'RESTRICTED',
        adapterLabel: 'Browser Page',
        title: '',
        company: '',
        location: '',
        url: tab.url || '',
        text: '',
        message: 'CareerLens cannot inspect internal browser or store pages. Switch to a job posting tab.'
      }
    };
  }

  let payload = null;
  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'DETECT_JOB', options });
    if (response?.ok && response.payload) {
      payload = response.payload;
    }
  } catch {}

  if (!payload) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/jobDetector.js']
      });
      const extracted = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [options],
        func: (opts) => (typeof globalThis.__careerLensExtractJob === 'function' ? globalThis.__careerLensExtractJob(opts || {}) : null)
      });
      payload = extracted?.[0]?.result || null;
    } catch (err) {
      return {
        ok: true,
        tab: { id: tab.id, url: tab.url || '', title: tab.title || '' },
        payload: {
          status: 'UNSUPPORTED',
          supported: false,
          adapterId: 'UNSUPPORTED',
          adapterLabel: 'Manual Capture',
          title: (tab.title || '').split('|')[0].split('-')[0].trim(),
          company: '',
          location: '',
          url: tab.url || '',
          text: '',
          message: err?.message || 'Could not inspect this page automatically. Highlight or paste job details manually.'
        }
      };
    }
  }

  if (payload) {
    const existingCapture = await getCaptureForUrl(payload.url || tab.url);
    if (existingCapture?.processingStatus === 'COMPLETED' && existingCapture.matchSummary) {
      await applyAnalysisBadge(tab.id, existingCapture);
    } else {
      await applyDetectionBadge(tab.id, payload);
    }
    await chrome.storage.local.set({ [`cl_tab_${tab.id}`]: payload });
  }

  return {
    ok: true,
    tab: { id: tab.id, url: tab.url || '', title: tab.title || '' },
    payload
  };
};

const handleDetectActiveTab = async (options = {}) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return detectJobInTab(tab, options);
};

const handleIngestJob = async (jobPayload, { tabId = null, startBackgroundPoll = false, showCompletionToast = false } = {}) => {
  const auth = await getStoredAuth();
  if (!auth.token) {
    return {
      ok: false,
      staleSession: true,
      error: 'Please connect your CareerLens account before saving jobs.'
    };
  }

  const text = String(jobPayload?.text || '').trim();
  if (text.length < 15) {
    return {
      ok: false,
      error: 'Captured job description is too short (minimum 15 characters). Highlight or paste the full description.'
    };
  }

  try {
    const res = await fetch(`${auth.apiBase}/api/opportunities/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`
      },
      body: JSON.stringify({
        title: String(jobPayload.title || '').trim(),
        company: String(jobPayload.company || '').trim(),
        location: String(jobPayload.location || '').trim(),
        url: String(jobPayload.url || '').trim(),
        text,
        source: 'CHROME_EXTENSION'
      })
    });

    if (res.status === 401) {
      await clearStoredSession();
      return {
        ok: false,
        staleSession: true,
        error: 'Session expired. Reconnect your CareerLens account and retry — your draft is preserved.'
      };
    }

    const data = await res.json();
    if (!res.ok || !data.success) {
      return {
        ok: false,
        error: data.error || 'CareerLens failed to ingest this job posting.'
      };
    }

    const opp = data.opportunity;
    let snapshot = buildAnalysisSnapshot({
      opportunity: opp,
      isDuplicate: Boolean(data.isDuplicate),
      webBase: auth.webBase
    });
    await saveCaptureRecord(snapshot);

    if (opp?._id && opp.processingStatus === 'COMPLETED') {
      const detailRes = await fetchOpportunityAnalysis(opp._id, {
        isDuplicate: Boolean(data.isDuplicate),
        tabId
      });
      if (detailRes?.ok && detailRes.snapshot) {
        snapshot = detailRes.snapshot;
      }
    } else if (opp?._id) {
      await chrome.alarms.create(`poll:${opp._id}:${tabId || 0}`, { delayInMinutes: 0.1 });
      if (tabId) await applyAnalysisBadge(tabId, snapshot);
      if (startBackgroundPoll) {
        pollOpportunityInBackground(opp._id, tabId, { showCompletionToast, webBase: auth.webBase });
      }
    }

    return {
      ok: true,
      isDuplicate: Boolean(data.isDuplicate),
      message: data.message,
      opportunity: opp,
      snapshot,
      runId: data.runId || null,
      webBase: auth.webBase
    };
  } catch {
    return {
      ok: false,
      error: `Network error submitting job to ${auth.apiBase}. Check that backend-api is running.`
    };
  }
};

const handleIngestEmailCapture = async (emailPayload, { tabId = null, startBackgroundPoll = false, showCompletionToast = false } = {}) => {
  const auth = await getStoredAuth();
  if (!auth.token) {
    return {
      ok: false,
      staleSession: true,
      error: 'Please connect your CareerLens account before capturing emails.'
    };
  }

  const bodyText = String(emailPayload?.text || emailPayload?.bodyText || '').trim();
  if (bodyText.length < 15) {
    return {
      ok: false,
      error: 'Captured email text is too short (minimum 15 characters). Open an email message or highlight the JD text.'
    };
  }

  try {
    const res = await fetch(`${auth.apiBase}/api/email/capture`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`
      },
      body: JSON.stringify({
        sender: String(emailPayload.sender || '').trim(),
        subject: String(emailPayload.subject || '').trim(),
        bodyText,
        messageId: String(emailPayload.messageId || '').trim(),
        url: String(emailPayload.url || '').trim(),
        title: String(emailPayload.title || '').trim(),
        company: String(emailPayload.company || '').trim(),
        location: String(emailPayload.location || '').trim(),
        attachmentNames: Array.isArray(emailPayload.attachmentNames) ? emailPayload.attachmentNames : []
      })
    });

    if (res.status === 401) {
      await clearStoredSession();
      return {
        ok: false,
        staleSession: true,
        error: 'Session expired. Reconnect your CareerLens account and retry.'
      };
    }

    const data = await res.json();
    if (!res.ok || !data.success) {
      return {
        ok: false,
        skipped: Boolean(data.skipped),
        error: data.error || 'CareerLens skipped or could not ingest this email.'
      };
    }

    const opp = data.opportunity;
    let snapshot = buildAnalysisSnapshot({
      opportunity: opp,
      isDuplicate: Boolean(data.isDuplicate),
      webBase: auth.webBase
    });
    await saveCaptureRecord(snapshot);

    if (opp?._id && opp.processingStatus === 'COMPLETED') {
      const detailRes = await fetchOpportunityAnalysis(opp._id, {
        isDuplicate: Boolean(data.isDuplicate),
        tabId
      });
      if (detailRes?.ok && detailRes.snapshot) {
        snapshot = detailRes.snapshot;
      }
    } else if (opp?._id) {
      await chrome.alarms.create(`poll:${opp._id}:${tabId || 0}`, { delayInMinutes: 0.1 });
      if (tabId) await applyAnalysisBadge(tabId, snapshot);
      if (startBackgroundPoll) {
        pollOpportunityInBackground(opp._id, tabId, { showCompletionToast, webBase: auth.webBase });
      }
    }

    return {
      ok: true,
      isDuplicate: Boolean(data.isDuplicate),
      message: data.message,
      opportunity: opp,
      snapshot,
      runId: data.runId || null,
      webBase: auth.webBase
    };
  } catch {
    return {
      ok: false,
      error: `Network error submitting captured email to ${auth.apiBase}.`
    };
  }
};

const handleReprocessJob = async ({ opportunityId, corrections = {}, tabId = null }) => {
  const auth = await getStoredAuth();
  if (!auth.token) {
    return {
      ok: false,
      staleSession: true,
      error: 'Please connect your CareerLens account before retrying analysis.'
    };
  }

  try {
    const res = await fetch(`${auth.apiBase}/api/opportunities/${encodeURIComponent(opportunityId)}/reprocess`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`
      },
      body: JSON.stringify(corrections)
    });

    if (res.status === 401) {
      await clearStoredSession();
      return {
        ok: false,
        staleSession: true,
        error: 'Session expired. Reconnect your CareerLens account and retry.'
      };
    }

    const data = await res.json();
    if (!res.ok || !data.success) {
      return { ok: false, error: data.error || 'Could not queue job reprocessing.' };
    }

    const snapshot = buildAnalysisSnapshot({
      opportunity: data.opportunity,
      isDuplicate: false,
      webBase: auth.webBase
    });
    await saveCaptureRecord(snapshot);
    await chrome.alarms.create(`poll:${opportunityId}:${tabId || 0}`, { delayInMinutes: 0.1 });
    if (tabId) await applyAnalysisBadge(tabId, snapshot);
    return { ok: true, snapshot, runId: data.runId || null };
  } catch {
    return {
      ok: false,
      error: `Network error retrying analysis at ${auth.apiBase}.`
    };
  }
};

const ensureContextMenus = () => {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: CONTEXT_MENU_ID,
        title: 'Analyze Job with CareerLens',
        contexts: ['page', 'selection']
      });
    });
  } catch {}
};

chrome.runtime.onInstalled.addListener(async () => {
  ensureContextMenus();
  await migrateStoredAuth();
});

chrome.runtime.onStartup.addListener(async () => {
  ensureContextMenus();
  await migrateStoredAuth();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !tab?.id) return;

  if (isRestrictedUrl(tab.url)) return;

  const auth = await getStoredAuth();
  if (!auth.token) {
    await sendToastToTab(tab.id, {
      tone: 'error',
      title: 'CareerLens Not Connected',
      detail: 'Click the CareerLens extension icon in your toolbar to sign in or sync your tab.'
    });
    return;
  }

  const detectRes = await detectJobInTab(tab, {
    forceSelection: Boolean(info.selectionText && info.selectionText.trim().length >= 20),
    forcePageFallback: true
  });

  const payload = detectRes?.payload || {};
  const capturedText = info.selectionText && info.selectionText.trim().length >= 20
    ? info.selectionText.trim()
    : payload.text;

  if (!capturedText || capturedText.trim().length < 15) {
    await sendToastToTab(tab.id, {
      tone: 'error',
      title: 'Could Not Capture Job Text',
      detail: 'Highlight the job description text on the page and try again, or open the CareerLens popup.'
    });
    return;
  }

  await updateTabBadge(tab.id, { text: '...', color: '#D97706' });
  await sendToastToTab(tab.id, {
    tone: 'info',
    title: 'Analyzing in CareerLens...',
    detail: payload.title || tab.title || 'Submitting job description'
  });

  const ingestRes = payload.isEmailPage
    ? await handleIngestEmailCapture(
        {
          title: payload.title || tab.title || '',
          company: payload.company || '',
          location: payload.location || '',
          url: payload.url || tab.url || '',
          text: capturedText,
          sender: payload.sender || '',
          subject: payload.subject || '',
          messageId: payload.messageId || '',
          attachmentNames: payload.attachmentNames || []
        },
        { tabId: tab.id, startBackgroundPoll: true, showCompletionToast: true }
      )
    : await handleIngestJob(
        {
          title: payload.title || tab.title || '',
          company: payload.company || '',
          location: payload.location || '',
          url: payload.url || tab.url || '',
          text: capturedText
        },
        { tabId: tab.id, startBackgroundPoll: true, showCompletionToast: true }
      );

  if (!ingestRes.ok) {
    await updateTabBadge(tab.id, { text: 'ERR', color: '#DC2626' });
    await sendToastToTab(tab.id, {
      tone: 'error',
      title: 'CareerLens Capture Failed',
      detail: ingestRes.error || 'Could not save this job.'
    });
    return;
  }

  const snap = ingestRes.snapshot;
  if (snap?.processingStatus === 'COMPLETED') {
    const ms = snap.matchSummary;
    const scoreLabel = ms?.canScore ? `${ms.overallScore}% Match` : 'Saved';
    const gapLabel = ms
      ? `${ms.strongCount} strong · ${ms.weakCount} weak · ${ms.missingCount} missing`
      : 'Ready in CareerLens';
    await sendToastToTab(tab.id, {
      tone: 'success',
      title: `${snap.title} (${scoreLabel})`,
      detail: gapLabel,
      actionUrl: `${snap.webBase}/jobs/${snap.opportunityId}`
    });
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm?.name?.startsWith('poll:')) return;
  const [, opportunityId, tabIdStr] = alarm.name.split(':');
  const tabId = Number(tabIdStr) || null;
  if (!opportunityId) return;

  const res = await fetchOpportunityAnalysis(opportunityId, { tabId });
  if (res?.ok && (res.snapshot?.processingStatus === 'PENDING' || res.snapshot?.processingStatus === 'PROCESSING')) {
    await chrome.alarms.create(alarm.name, { delayInMinutes: 0.1 });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'AUTH_STATUS':
        sendResponse(await handleAuthStatus());
        break;
      case 'AUTH_LOGIN':
        sendResponse(await handleAuthLogin(message.payload || {}));
        break;
      case 'AUTH_SYNC_WEB_TAB':
        sendResponse(await handleSyncFromWebTab());
        break;
      case 'AUTH_UPDATE_CONFIG':
        sendResponse({ ok: true, auth: await saveStoredAuth(message.payload || {}) });
        break;
      case 'AUTH_RESET_ENDPOINTS': {
        await resetEndpointsToDefault();
        sendResponse(await handleAuthStatus());
        break;
      }
      case 'AUTH_LOGOUT':
        await clearStoredSession();
        sendResponse({ ok: true });
        break;
      case 'PAGE_DETECTION_UPDATE':
        if (sender?.tab?.id) {
          await applyDetectionBadge(sender.tab.id, message.payload);
          await chrome.storage.local.set({ [`cl_tab_${sender.tab.id}`]: message.payload });
        }
        sendResponse({ ok: true });
        break;
      case 'APPLICATION_CONFIRMATION_DETECTED': {
        if (sender?.tab?.id) {
          await chrome.storage.local.set({ [`cl_confirmation_${sender.tab.id}`]: message.payload });
          await chrome.action.setBadgeText({ tabId: sender.tab.id, text: 'APPL' });
          await chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: '#10B981' });
        }
        sendResponse({ ok: true });
        break;
      }
      case 'GET_APPLICATION_CONFIRMATION': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) {
          sendResponse({ ok: false, confirmation: null });
          break;
        }
        const key = `cl_confirmation_${activeTab.id}`;
        const stored = await chrome.storage.local.get(key);
        let conf = stored[key] || null;
        if (!conf) {
          try {
            const resp = await chrome.tabs.sendMessage(activeTab.id, { type: 'DETECT_APPLICATION_CONFIRMATION' });
            if (resp?.ok && resp.payload) {
              conf = resp.payload;
              await chrome.storage.local.set({ [key]: conf });
            }
          } catch {}
        }
        sendResponse({ ok: true, confirmation: conf });
        break;
      }
      case 'CLEAR_APPLICATION_CONFIRMATION': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (activeTab?.id) {
          await chrome.storage.local.remove(`cl_confirmation_${activeTab.id}`);
          await chrome.action.setBadgeText({ tabId: activeTab.id, text: '' });
        }
        sendResponse({ ok: true });
        break;
      }
      case 'SEARCH_CANDIDATE_OPPORTUNITIES': {
        const auth = await getStoredAuth();
        if (!auth.token) {
          sendResponse({ ok: false, error: 'Not authenticated with CareerLens' });
          break;
        }
        const { company = '', url = '', title = '' } = message.payload || {};
        const qs = new URLSearchParams();
        if (company) qs.set('company', company);
        if (url) qs.set('url', url);
        if (title) qs.set('title', title);
        try {
          const res = await fetch(`${auth.apiBase}/api/opportunities/candidate-matches?${qs.toString()}`, {
            headers: { Authorization: `Bearer ${auth.token}` }
          });
          const json = await res.json();
          sendResponse({ ok: res.ok, candidates: json.candidates || [] });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
        break;
      }
      case 'CONFIRM_APPLICATION_STATUS': {
        const auth = await getStoredAuth();
        if (!auth.token) {
          sendResponse({ ok: false, error: 'Not authenticated with CareerLens' });
          break;
        }
        const { opportunityId, company, title, url, note, status = 'APPLIED' } = message.payload || {};
        try {
          let opp = null;
          if (opportunityId && opportunityId !== 'create_new') {
            const res = await fetch(`${auth.apiBase}/api/opportunities/${opportunityId}/status`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${auth.token}`
              },
              body: JSON.stringify({
                status,
                source: 'CHROME_EXTENSION',
                note: note || `Applied via Chrome Extension on ${new Date().toLocaleDateString()}`
              })
            });
            const json = await res.json();
            if (!res.ok) {
              sendResponse({ ok: false, error: json.error || 'Failed to update status' });
              break;
            }
            opp = json.opportunity;
          } else {
            const res = await fetch(`${auth.apiBase}/api/opportunities`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${auth.token}`
              },
              body: JSON.stringify({
                title: title || `${status === 'PREPARING' ? 'Preparing' : 'Applied'} Opportunity`,
                company: company || 'Employer',
                url: url || '',
                sourceUrl: url || '',
                status,
                source: 'CHROME_EXTENSION',
                text: `Application tracked via Chrome Extension on ${new Date().toLocaleDateString()} from ${url}`
              })
            });
            const json = await res.json();
            if (!res.ok) {
              sendResponse({ ok: false, error: json.error || 'Failed to create opportunity' });
              break;
            }
            opp = json.opportunity;
          }

          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (activeTab?.id) {
            await chrome.storage.local.remove(`cl_confirmation_${activeTab.id}`);
            await chrome.action.setBadgeText({ tabId: activeTab.id, text: status === 'PREPARING' ? 'PREP' : '✓' });
            await chrome.action.setBadgeBackgroundColor({ tabId: activeTab.id, color: status === 'PREPARING' ? '#0284C7' : '#10B981' });
            await sendToastToTab(activeTab.id, {
              tone: 'success',
              title: `Tracked as ${status === 'PREPARING' ? 'Preparing' : 'Applied'}!`,
              detail: `${opp.title} at ${opp.company}`,
              actionUrl: `${auth.webBase}/jobs/${opp._id}`
            });
          }
          sendResponse({ ok: true, opportunity: opp, webBase: auth.webBase });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
        break;
      }
      case 'DETECT_ACTIVE_TAB':
        sendResponse(await handleDetectActiveTab(message.options || {}));
        break;
      case 'INGEST_JOB': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        sendResponse(
          await handleIngestJob(message.payload || {}, {
            tabId: activeTab?.id || null,
            startBackgroundPoll: false,
            showCompletionToast: false
          })
        );
        break;
      }
      case 'INGEST_EMAIL_CAPTURE': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        sendResponse(
          await handleIngestEmailCapture(message.payload || {}, {
            tabId: activeTab?.id || null,
            startBackgroundPoll: false,
            showCompletionToast: false
          })
        );
        break;
      }
      case 'GET_JOB_ANALYSIS': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        sendResponse(
          await fetchOpportunityAnalysis(message.opportunityId, {
            isDuplicate: Boolean(message.isDuplicate),
            refreshMatch: Boolean(message.refreshMatch),
            tabId: activeTab?.id || null
          })
        );
        break;
      }
      case 'REPROCESS_JOB': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        sendResponse(
          await handleReprocessJob({
            opportunityId: message.opportunityId,
            corrections: message.corrections || {},
            tabId: activeTab?.id || null
          })
        );
        break;
      }
      case 'GET_CAPTURE_FOR_URL':
        sendResponse({ ok: true, capture: await getCaptureForUrl(message.url) });
        break;
      case 'SAVE_DRAFT':
        await saveDraftForUrl(message.url, message.draft || {});
        sendResponse({ ok: true });
        break;
      case 'GET_DRAFT':
        sendResponse({ ok: true, draft: await getDraftForUrl(message.url) });
        break;
      default:
        sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })();
  return true;
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  try {
    await chrome.storage.local.remove(`cl_tab_${tabId}`);
  } catch {}
});
