(() => {
  const DEFAULT_API_BASE = 'https://careerlens-api.malaysiawest.cloudapp.azure.com';
  const DEFAULT_WEB_BASE = 'https://careerlens.teamcodezilla.in';

  const els = {
    connSubtitle: document.getElementById('connSubtitle'),
    openInboxBtn: document.getElementById('openInboxBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    alertBanner: document.getElementById('alertBanner'),
    authSection: document.getElementById('authSection'),
    syncWebTabBtn: document.getElementById('syncWebTabBtn'),
    loginForm: document.getElementById('loginForm'),
    loginEmail: document.getElementById('loginEmail'),
    loginPassword: document.getElementById('loginPassword'),
    apiBaseInput: document.getElementById('apiBaseInput'),
    webBaseInput: document.getElementById('webBaseInput'),
    resetEndpointsBtn: document.getElementById('resetEndpointsBtn'),
    loginSubmitBtn: document.getElementById('loginSubmitBtn'),
    captureSection: document.getElementById('captureSection'),
    adapterBadge: document.getElementById('adapterBadge'),
    captureSelectionBtn: document.getElementById('captureSelectionBtn'),
    extractPageBtn: document.getElementById('extractPageBtn'),
    rescanBtn: document.getElementById('rescanBtn'),
    unsupportedNotice: document.getElementById('unsupportedNotice'),
    unsupportedText: document.getElementById('unsupportedText'),
    ingestedCard: document.getElementById('ingestedCard'),
    ingestedStatusBadge: document.getElementById('ingestedStatusBadge'),
    ingestedTime: document.getElementById('ingestedTime'),
    ingestedTitle: document.getElementById('ingestedTitle'),
    ingestedSub: document.getElementById('ingestedSub'),
    progressStepper: document.getElementById('progressStepper'),
    stepQueued: document.getElementById('stepQueued'),
    stepExtracting: document.getElementById('stepExtracting'),
    stepMatching: document.getElementById('stepMatching'),
    failureBox: document.getElementById('failureBox'),
    failureReason: document.getElementById('failureReason'),
    retryAnalyzeBtn: document.getElementById('retryAnalyzeBtn'),
    matchResultBox: document.getElementById('matchResultBox'),
    matchScoreValue: document.getElementById('matchScoreValue'),
    gapTotalCount: document.getElementById('gapTotalCount'),
    strongCount: document.getElementById('strongCount'),
    weakCount: document.getElementById('weakCount'),
    missingCount: document.getElementById('missingCount'),
    matchDisclaimer: document.getElementById('matchDisclaimer'),
    tabMissingBtn: document.getElementById('tabMissingBtn'),
    tabWeakBtn: document.getElementById('tabWeakBtn'),
    tabStrongBtn: document.getElementById('tabStrongBtn'),
    tabMissingCount: document.getElementById('tabMissingCount'),
    tabWeakCount: document.getElementById('tabWeakCount'),
    tabStrongCount: document.getElementById('tabStrongCount'),
    evidenceList: document.getElementById('evidenceList'),
    openAnalysisBtn: document.getElementById('openAnalysisBtn'),
    reanalyzeBtn: document.getElementById('reanalyzeBtn'),
    emailContextBanner: document.getElementById('emailContextBanner'),
    emailProviderLabel: document.getElementById('emailProviderLabel'),
    emailSenderLine: document.getElementById('emailSenderLine'),
    emailSubjectLine: document.getElementById('emailSubjectLine'),
    jobTitleInput: document.getElementById('jobTitleInput'),
    jobCompanyInput: document.getElementById('jobCompanyInput'),
    jobLocationInput: document.getElementById('jobLocationInput'),
    jobTextInput: document.getElementById('jobTextInput'),
    textCharCount: document.getElementById('textCharCount'),
    jobUrlDisplay: document.getElementById('jobUrlDisplay'),
    analyzeBtn: document.getElementById('analyzeBtn'),
    applicationConfirmationCard: document.getElementById('applicationConfirmationCard'),
    dismissConfirmationBtn: document.getElementById('dismissConfirmationBtn'),
    confirmationTitle: document.getElementById('confirmationTitle'),
    confirmationSubtitle: document.getElementById('confirmationSubtitle'),
    confirmOpportunitySelect: document.getElementById('confirmOpportunitySelect'),
    confirmNoteInput: document.getElementById('confirmNoteInput'),
    markAppliedBtn: document.getElementById('markAppliedBtn'),
    markPreparingBtn: document.getElementById('markPreparingBtn')
  };

  let state = {
    webBase: DEFAULT_WEB_BASE,
    detectedUrl: '',
    isEmailCapture: false,
    emailMeta: null,
    lastOpportunityId: '',
    currentSnapshot: null,
    activeTab: 'missing',
    pollTimer: null
  };

  const stopPolling = () => {
    if (state.pollTimer) {
      clearTimeout(state.pollTimer);
      state.pollTimer = null;
    }
  };

  const showError = (msg) => {
    if (!msg) {
      els.alertBanner.classList.add('hidden');
      els.alertBanner.textContent = '';
      return;
    }
    els.alertBanner.textContent = msg;
    els.alertBanner.classList.remove('hidden');
  };

  const updateCharCount = () => {
    const len = els.jobTextInput.value.trim().length;
    els.textCharCount.textContent = `${len} chars`;
  };

  const persistCurrentDraft = async () => {
    if (!state.detectedUrl) return;
    await chrome.runtime.sendMessage({
      type: 'SAVE_DRAFT',
      url: state.detectedUrl,
      draft: {
        title: els.jobTitleInput.value.trim(),
        company: els.jobCompanyInput.value.trim(),
        location: els.jobLocationInput.value.trim(),
        text: els.jobTextInput.value.trim()
      }
    });
  };

  const setStepperState = (stage) => {
    const reset = (el, cls) => {
      el.classList.remove('active', 'done');
      if (cls) el.classList.add(cls);
    };

    if (stage === 'QUEUED') {
      reset(els.stepQueued, 'active');
      reset(els.stepExtracting, '');
      reset(els.stepMatching, '');
    } else if (stage === 'EXTRACTING') {
      reset(els.stepQueued, 'done');
      reset(els.stepExtracting, 'active');
      reset(els.stepMatching, '');
    } else if (stage === 'MATCHING') {
      reset(els.stepQueued, 'done');
      reset(els.stepExtracting, 'done');
      reset(els.stepMatching, 'active');
    } else if (stage === 'COMPLETED') {
      reset(els.stepQueued, 'done');
      reset(els.stepExtracting, 'done');
      reset(els.stepMatching, 'done');
    } else {
      reset(els.stepQueued, '');
      reset(els.stepExtracting, '');
      reset(els.stepMatching, '');
    }
  };

  const renderEvidenceItems = (snapshot) => {
    els.evidenceList.textContent = '';
    if (!snapshot) return;

    const bucketMap = {
      missing: { items: snapshot.missingEvidence || [], tone: 'missing', empty: 'No missing skill gaps detected.' },
      weak: { items: snapshot.weakEvidence || [], tone: 'weak', empty: 'No weak or unverified skill matches.' },
      strong: { items: snapshot.strongEvidence || [], tone: 'strong', empty: 'No verified or observed strong evidence matched yet.' }
    };

    const chosen = bucketMap[state.activeTab] || bucketMap.missing;

    [els.tabMissingBtn, els.tabWeakBtn, els.tabStrongBtn].forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });

    if (!chosen.items.length) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'cl-ev-empty';
      emptyLi.textContent = chosen.empty;
      els.evidenceList.appendChild(emptyLi);
      return;
    }

    chosen.items.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'cl-ev-item';

      const head = document.createElement('div');
      head.className = 'cl-ev-item-head';

      const skillSpan = document.createElement('span');
      skillSpan.className = 'cl-ev-skill';
      skillSpan.textContent = item.skill || item.matchedSkill || 'Skill Requirement';

      const tagSpan = document.createElement('span');
      tagSpan.className = `cl-ev-tag cl-ev-tag-${chosen.tone}`;
      if (chosen.tone === 'missing') {
        tagSpan.textContent = item.importance || 'MISSING';
      } else {
        const confSuffix = typeof item.confidence === 'number' ? ` · ${item.confidence}%` : '';
        tagSpan.textContent = `${item.level || chosen.tone.toUpperCase()}${confSuffix}`;
      }

      head.appendChild(skillSpan);
      head.appendChild(tagSpan);
      li.appendChild(head);

      if (item.detail || (item.matchedSkill && item.matchedSkill !== item.skill)) {
        const detail = document.createElement('div');
        detail.className = 'cl-ev-detail';
        const matchPrefix =
          item.matchedSkill && item.matchedSkill !== item.skill ? `Matched: ${item.matchedSkill}. ` : '';
        detail.textContent = `${matchPrefix}${item.detail || ''}`.trim();
        li.appendChild(detail);
      }

      els.evidenceList.appendChild(li);
    });
  };

  const renderSnapshot = (snapshot) => {
    if (!snapshot?.opportunityId) {
      els.ingestedCard.classList.add('hidden');
      state.currentSnapshot = null;
      return;
    }

    state.currentSnapshot = snapshot;
    state.lastOpportunityId = snapshot.opportunityId;
    els.ingestedCard.classList.remove('hidden');

    const status = snapshot.processingStatus || 'PENDING';
    const stage = snapshot.stage || 'QUEUED';
    const ms = snapshot.matchSummary;

    els.ingestedTitle.textContent = `${snapshot.title}${snapshot.company ? ` @ ${snapshot.company}` : ''}`;
    els.ingestedTime.textContent = snapshot.updatedAt
      ? new Date(snapshot.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Just now';

    if (status === 'FAILED') {
      els.ingestedStatusBadge.textContent = 'Failed';
      els.ingestedStatusBadge.className = 'cl-badge cl-badge-danger';
      els.ingestedSub.textContent = 'Job extraction failed. Review details below and retry.';
      els.progressStepper.classList.add('hidden');
      els.matchResultBox.classList.add('hidden');
      els.failureBox.classList.remove('hidden');
      els.failureReason.textContent = snapshot.processingError || 'Unparseable job description.';
      return;
    }

    if (status === 'PENDING' || status === 'PROCESSING') {
      els.ingestedStatusBadge.textContent = stage === 'MATCHING' ? 'Matching' : stage === 'EXTRACTING' ? 'Extracting' : 'Queued';
      els.ingestedStatusBadge.className = 'cl-badge cl-badge-warn';
      els.ingestedSub.textContent = snapshot.isDuplicate
        ? 'Already in your Job Inbox — finishing background analysis...'
        : 'Saved to CareerLens Job Inbox. Live analysis in progress...';
      els.failureBox.classList.add('hidden');
      els.matchResultBox.classList.add('hidden');
      els.progressStepper.classList.remove('hidden');
      setStepperState(stage);
      return;
    }

    els.progressStepper.classList.add('hidden');
    els.failureBox.classList.add('hidden');

    if (status === 'COMPLETED' && ms) {
      els.ingestedStatusBadge.textContent = snapshot.isDuplicate ? 'Saved · Matched' : 'Analyzed';
      els.ingestedStatusBadge.className = 'cl-badge cl-badge-ok';
      els.ingestedSub.textContent = ms.aiSummary || `${ms.requirementsCount || 0} requirements analyzed against your evidence graph.`;

      els.matchResultBox.classList.remove('hidden');
      els.matchScoreValue.textContent = ms.canScore ? `${ms.overallScore}%` : 'N/A';
      els.gapTotalCount.textContent = String(ms.gapCount ?? 0);
      els.strongCount.textContent = String(ms.strongCount ?? 0);
      els.weakCount.textContent = String(ms.weakCount ?? 0);
      els.missingCount.textContent = String(ms.missingCount ?? 0);

      els.tabMissingCount.textContent = String(ms.missingCount ?? 0);
      els.tabWeakCount.textContent = String(ms.weakCount ?? 0);
      els.tabStrongCount.textContent = String(ms.strongCount ?? 0);

      if (!ms.canScore || ms.sparseEvidenceWarning || snapshot.attention?.isIncomplete) {
        els.matchDisclaimer.textContent =
          snapshot.attention?.reason ||
          ms.scoreDisclaimer ||
          'Sparse or incomplete profile/JD evidence — inspect Full Analysis for details.';
        els.matchDisclaimer.classList.remove('hidden');
      } else {
        els.matchDisclaimer.classList.add('hidden');
      }

      if (ms.missingCount === 0 && ms.weakCount > 0 && state.activeTab === 'missing') {
        state.activeTab = 'weak';
      } else if (ms.missingCount === 0 && ms.weakCount === 0 && ms.strongCount > 0 && state.activeTab === 'missing') {
        state.activeTab = 'strong';
      }

      renderEvidenceItems(snapshot);
    } else {
      els.ingestedStatusBadge.textContent = snapshot.isDuplicate ? 'Already Saved' : 'Saved';
      els.ingestedStatusBadge.className = 'cl-badge cl-badge-ok';
      els.ingestedSub.textContent = 'Saved in CareerLens Job Inbox.';
      els.matchResultBox.classList.add('hidden');
    }
  };

  const pollAnalysisLoop = async (opportunityId, { isDuplicate = false, attempt = 0 } = {}) => {
    stopPolling();
    if (!opportunityId) return;

    const res = await chrome.runtime.sendMessage({
      type: 'GET_JOB_ANALYSIS',
      opportunityId,
      isDuplicate
    });

    if (!res?.ok) {
      if (res?.staleSession) {
        await persistCurrentDraft();
        const authRes = await chrome.runtime.sendMessage({ type: 'AUTH_STATUS' });
        await renderAuthState(authRes);
      }
      if (res?.error) showError(res.error);
      return;
    }

    const snap = res.snapshot;
    renderSnapshot(snap);

    const status = snap?.processingStatus;
    if ((status === 'PENDING' || status === 'PROCESSING') && attempt < 35) {
      state.pollTimer = setTimeout(() => {
        pollAnalysisLoop(opportunityId, { isDuplicate, attempt: attempt + 1 });
      }, 1800);
    }
  };

  const applyDetection = (res) => {
    const payload = res?.payload || {};
    state.detectedUrl = payload.url || res?.tab?.url || '';
    state.isEmailCapture = Boolean(payload.isEmailPage && payload.supported);
    state.emailMeta = state.isEmailCapture
      ? {
          emailProvider: payload.emailProvider || 'WEBMAIL',
          sender: payload.sender || '',
          subject: payload.subject || '',
          messageId: payload.messageId || '',
          attachmentNames: payload.attachmentNames || []
        }
      : null;

    els.jobTitleInput.value = payload.title || '';
    els.jobCompanyInput.value = payload.company || '';
    els.jobLocationInput.value = payload.location || '';
    els.jobTextInput.value = payload.text || '';
    els.jobUrlDisplay.textContent = state.detectedUrl || 'No page URL';
    updateCharCount();

    els.adapterBadge.textContent = payload.adapterLabel || 'Unknown Page';
    els.adapterBadge.className = `cl-badge ${payload.supported ? 'cl-badge-ok' : 'cl-badge-warn'}`;

    if (state.isEmailCapture && els.emailContextBanner) {
      els.emailProviderLabel.textContent = payload.emailProvider === 'OUTLOOK_WEB' ? 'OUTLOOK' : 'GMAIL';
      els.emailSenderLine.textContent = payload.sender ? `From: ${payload.sender}` : 'From: Unknown Sender';
      els.emailSubjectLine.textContent = payload.subject ? `Subject: ${payload.subject}` : 'Subject: (No subject)';
      els.emailContextBanner.classList.remove('hidden');
      els.analyzeBtn.textContent = 'Capture Email & Analyze Match';
    } else {
      els.emailContextBanner?.classList.add('hidden');
      els.analyzeBtn.textContent = 'Analyze & Save to CareerLens';
    }

    if (!payload.supported) {
      els.unsupportedText.textContent =
        payload.message || 'Unsupported layout. Highlight job text and click Use Selection, or click Extract Page.';
      els.unsupportedNotice.classList.remove('hidden');
    } else {
      els.unsupportedNotice.classList.add('hidden');
    }
  };

  const restoreDraftIfBetter = async () => {
    if (!state.detectedUrl) return;
    const draftRes = await chrome.runtime.sendMessage({
      type: 'GET_DRAFT',
      url: state.detectedUrl
    });
    const draft = draftRes?.draft;
    if (!draft) return;
    if (!els.jobTextInput.value.trim() && draft.text) {
      els.jobTextInput.value = draft.text;
      if (draft.title) els.jobTitleInput.value = draft.title;
      if (draft.company) els.jobCompanyInput.value = draft.company;
      if (draft.location) els.jobLocationInput.value = draft.location;
      updateCharCount();
    }
  };

  const refreshDetection = async (options = {}) => {
    els.rescanBtn.disabled = true;
    els.captureSelectionBtn.disabled = true;
    els.extractPageBtn.disabled = true;
    els.adapterBadge.textContent = 'Scanning page...';
    const res = await chrome.runtime.sendMessage({ type: 'DETECT_ACTIVE_TAB', options });
    els.rescanBtn.disabled = false;
    els.captureSelectionBtn.disabled = false;
    els.extractPageBtn.disabled = false;
    if (res?.ok) {
      applyDetection(res);
      await restoreDraftIfBetter();
    } else if (res?.error) {
      showError(res.error);
    }
  };

  const loadExistingCaptureForUrl = async () => {
    if (!state.detectedUrl) return;
    const res = await chrome.runtime.sendMessage({
      type: 'GET_CAPTURE_FOR_URL',
      url: state.detectedUrl
    });
    const capture = res?.capture;
    if (!capture?.opportunityId) {
      els.ingestedCard.classList.add('hidden');
      return;
    }
    renderSnapshot(capture);
    if (capture.processingStatus === 'PENDING' || capture.processingStatus === 'PROCESSING' || !capture.matchSummary) {
      pollAnalysisLoop(capture.opportunityId, { isDuplicate: Boolean(capture.isDuplicate) });
    }
  };

  const checkApplicationConfirmation = async () => {
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'GET_APPLICATION_CONFIRMATION' });
      const conf = resp?.confirmation;
      if (!conf || !conf.isConfirmation) {
        els.applicationConfirmationCard?.classList.add('hidden');
        return;
      }

      els.confirmationTitle.textContent = `Applied to ${conf.company || 'Company'}?`;
      els.confirmationSubtitle.textContent = `Detected application confirmation for "${conf.title || 'Role'}". Confirm below to update your CareerLens tracker.`;
      els.confirmNoteInput.value = `Applied online via ${conf.company || 'career site'}`;

      const candRes = await chrome.runtime.sendMessage({
        type: 'SEARCH_CANDIDATE_OPPORTUNITIES',
        payload: { company: conf.company, url: conf.url, title: conf.title }
      });
      const candidates = candRes?.candidates || [];

      els.confirmOpportunitySelect.innerHTML = '';
      if (candidates.length > 0) {
        for (const c of candidates) {
          const opt = document.createElement('option');
          opt.value = c._id;
          opt.textContent = `${c.title} at ${c.company} (${c.status})`;
          els.confirmOpportunitySelect.appendChild(opt);
        }
      }
      const newOpt = document.createElement('option');
      newOpt.value = 'create_new';
      newOpt.textContent = `+ Create as New Applied Job ("${conf.title || 'Role'}")`;
      els.confirmOpportunitySelect.appendChild(newOpt);

      els.applicationConfirmationCard.classList.remove('hidden');
    } catch (err) {
      console.error(err);
    }
  };

  const renderAuthState = async (authRes) => {
    const resolvedWebBase = String(authRes?.webBase || DEFAULT_WEB_BASE).replace(/\/+$/, '');
    const resolvedApiBase = String(authRes?.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '');
    state.webBase = resolvedWebBase;
    if (els.apiBaseInput) {
      els.apiBaseInput.value = resolvedApiBase;
    }
    if (els.webBaseInput) {
      els.webBaseInput.value = resolvedWebBase;
    }

    if (authRes?.connected && authRes.user) {
      const label = authRes.user.name || authRes.user.email;
      els.connSubtitle.textContent = `Connected: ${label}`;
      els.logoutBtn.classList.remove('hidden');
      els.authSection.classList.add('hidden');
      els.captureSection.classList.remove('hidden');
      if (authRes.error) showError(authRes.error);
      await refreshDetection();
      await loadExistingCaptureForUrl();
      await checkApplicationConfirmation();
      return;
    }

    stopPolling();
    els.connSubtitle.textContent = authRes?.staleSession ? 'Session expired' : 'Not connected';
    els.logoutBtn.classList.add('hidden');
    els.captureSection.classList.add('hidden');
    els.authSection.classList.remove('hidden');
    if (authRes?.error) showError(authRes.error);
  };

  const init = async () => {
    const authRes = await chrome.runtime.sendMessage({ type: 'AUTH_STATUS' });
    await renderAuthState(authRes);
  };

  let draftTimer = null;
  const scheduleDraftSave = () => {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(persistCurrentDraft, 400);
  };

  [els.jobTitleInput, els.jobCompanyInput, els.jobLocationInput, els.jobTextInput].forEach((input) => {
    input.addEventListener('input', () => {
      updateCharCount();
      scheduleDraftSave();
    });
  });

  [els.tabMissingBtn, els.tabWeakBtn, els.tabStrongBtn].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab || 'missing';
      renderEvidenceItems(state.currentSnapshot);
    });
  });

  els.openInboxBtn.addEventListener('click', async () => {
    await chrome.tabs.create({ url: `${state.webBase}/jobs` });
  });

  els.openAnalysisBtn.addEventListener('click', async () => {
    const path = state.lastOpportunityId ? `/jobs/${state.lastOpportunityId}` : '/jobs';
    await chrome.tabs.create({ url: `${state.webBase}${path}` });
  });

  els.logoutBtn.addEventListener('click', async () => {
    showError('');
    stopPolling();
    await chrome.runtime.sendMessage({ type: 'AUTH_LOGOUT' });
    const authRes = await chrome.runtime.sendMessage({ type: 'AUTH_STATUS' });
    await renderAuthState(authRes);
  });

  els.resetEndpointsBtn?.addEventListener('click', async () => {
    showError('');
    const authRes = await chrome.runtime.sendMessage({ type: 'AUTH_RESET_ENDPOINTS' });
    await renderAuthState(authRes);
  });

  els.syncWebTabBtn.addEventListener('click', async () => {
    showError('');
    els.syncWebTabBtn.disabled = true;
    els.syncWebTabBtn.textContent = 'Checking open CareerLens tab...';
    const configuredApiBase = els.apiBaseInput?.value.trim().replace(/\/+$/, '');
    const configuredWebBase = els.webBaseInput?.value.trim().replace(/\/+$/, '');
    if (configuredApiBase || configuredWebBase) {
      await chrome.runtime.sendMessage({
        type: 'AUTH_UPDATE_CONFIG',
        payload: {
          ...(configuredApiBase ? { apiBase: configuredApiBase } : {}),
          ...(configuredWebBase ? { webBase: configuredWebBase } : {})
        }
      });
    }
    const res = await chrome.runtime.sendMessage({ type: 'AUTH_SYNC_WEB_TAB' });
    els.syncWebTabBtn.disabled = false;
    els.syncWebTabBtn.textContent = 'Connect from Open CareerLens Tab';
    if (!res?.ok) {
      showError(res?.error || `Could not sync session from CareerLens tab at ${configuredWebBase || state.webBase}.`);
      return;
    }
    await renderAuthState({ connected: true, ...res });
  });

  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    els.loginSubmitBtn.disabled = true;
    els.loginSubmitBtn.textContent = 'Signing in...';

    const res = await chrome.runtime.sendMessage({
      type: 'AUTH_LOGIN',
      payload: {
        email: els.loginEmail.value.trim(),
        password: els.loginPassword.value,
        apiBase: els.apiBaseInput.value.trim().replace(/\/+$/, ''),
        webBase: els.webBaseInput?.value.trim().replace(/\/+$/, '') || undefined
      }
    });

    els.loginSubmitBtn.disabled = false;
    els.loginSubmitBtn.textContent = 'Sign In & Connect';

    if (!res?.ok) {
      showError(res?.error || 'Login failed.');
      return;
    }
    els.loginPassword.value = '';
    await renderAuthState({ connected: true, ...res });
  });

  els.captureSelectionBtn.addEventListener('click', async () => {
    showError('');
    await refreshDetection({ forceSelection: true });
  });

  els.extractPageBtn.addEventListener('click', async () => {
    showError('');
    await refreshDetection({ forcePageFallback: true });
  });

  els.rescanBtn.addEventListener('click', async () => {
    showError('');
    await refreshDetection();
  });

  const triggerReprocess = async (buttonEl, idleText) => {
    if (!state.lastOpportunityId) return;
    showError('');
    buttonEl.disabled = true;
    buttonEl.textContent = 'Re-analyzing...';

    const res = await chrome.runtime.sendMessage({
      type: 'REPROCESS_JOB',
      opportunityId: state.lastOpportunityId,
      corrections: {
        title: els.jobTitleInput.value.trim(),
        company: els.jobCompanyInput.value.trim(),
        location: els.jobLocationInput.value.trim(),
        url: state.detectedUrl,
        text: els.jobTextInput.value.trim()
      }
    });

    buttonEl.disabled = false;
    buttonEl.textContent = idleText;

    if (!res?.ok) {
      if (res?.staleSession) {
        await persistCurrentDraft();
        const authRes = await chrome.runtime.sendMessage({ type: 'AUTH_STATUS' });
        await renderAuthState(authRes);
      }
      showError(res?.error || 'Failed to retry analysis.');
      return;
    }

    renderSnapshot(res.snapshot);
    await pollAnalysisLoop(state.lastOpportunityId, { isDuplicate: false });
  };

  els.retryAnalyzeBtn.addEventListener('click', () => triggerReprocess(els.retryAnalyzeBtn, 'Retry Analysis'));
  els.reanalyzeBtn.addEventListener('click', () => triggerReprocess(els.reanalyzeBtn, 'Re-analyze'));

  els.analyzeBtn.addEventListener('click', async () => {
    showError('');
    await persistCurrentDraft();
    els.analyzeBtn.disabled = true;
    const isEmailMode = state.isEmailCapture;
    els.analyzeBtn.textContent = isEmailMode ? 'Capturing Email...' : 'Submitting to CareerLens...';

    const res = await chrome.runtime.sendMessage(
      isEmailMode
        ? {
            type: 'INGEST_EMAIL_CAPTURE',
            payload: {
              title: els.jobTitleInput.value.trim(),
              company: els.jobCompanyInput.value.trim(),
              location: els.jobLocationInput.value.trim(),
              url: state.detectedUrl,
              text: els.jobTextInput.value.trim(),
              sender: state.emailMeta?.sender || '',
              subject: state.emailMeta?.subject || '',
              messageId: state.emailMeta?.messageId || '',
              attachmentNames: state.emailMeta?.attachmentNames || []
            }
          }
        : {
            type: 'INGEST_JOB',
            payload: {
              title: els.jobTitleInput.value.trim(),
              company: els.jobCompanyInput.value.trim(),
              location: els.jobLocationInput.value.trim(),
              url: state.detectedUrl,
              text: els.jobTextInput.value.trim()
            }
          }
    );

    els.analyzeBtn.disabled = false;
    els.analyzeBtn.textContent = isEmailMode ? 'Capture Email & Analyze Match' : 'Analyze & Save to CareerLens';

    if (!res?.ok) {
      if (res?.staleSession) {
        const authRes = await chrome.runtime.sendMessage({ type: 'AUTH_STATUS' });
        await renderAuthState(authRes);
      }
      showError(res?.error || 'Failed to save job.');
      return;
    }

    const snap = res.snapshot;
    renderSnapshot(snap);

    if (snap?.opportunityId && snap.processingStatus !== 'FAILED') {
      if (snap.processingStatus !== 'COMPLETED' || !snap.matchSummary) {
        await pollAnalysisLoop(snap.opportunityId, { isDuplicate: Boolean(res.isDuplicate) });
      }
    }
  });

  els.dismissConfirmationBtn?.addEventListener('click', async () => {
    els.applicationConfirmationCard?.classList.add('hidden');
    await chrome.runtime.sendMessage({ type: 'CLEAR_APPLICATION_CONFIRMATION' });
  });

  els.markAppliedBtn?.addEventListener('click', async () => {
    els.markAppliedBtn.disabled = true;
    els.markAppliedBtn.textContent = 'Updating status...';
    showError('');

    const opportunityId = els.confirmOpportunitySelect?.value;
    const note = els.confirmNoteInput?.value.trim() || '';

    const res = await chrome.runtime.sendMessage({
      type: 'CONFIRM_APPLICATION_STATUS',
      payload: {
        opportunityId,
        company: els.jobCompanyInput.value.trim() || undefined,
        title: els.jobTitleInput.value.trim() || undefined,
        url: state.detectedUrl,
        note
      }
    });

    els.markAppliedBtn.disabled = false;
    if (!res?.ok) {
      els.markAppliedBtn.textContent = '✓ Mark as Applied in CareerLens';
      showError(res?.error || 'Failed to update application status.');
      return;
    }

    els.markAppliedBtn.textContent = '✓ Marked as Applied!';
    if (els.applicationConfirmationCard) {
      els.applicationConfirmationCard.style.borderColor = '#10B981';
      els.confirmationSubtitle.textContent = 'Application status updated. Recorded in status history and timeline.';
      setTimeout(() => {
        els.applicationConfirmationCard.classList.add('hidden');
      }, 3000);
    }
  });

  els.markPreparingBtn?.addEventListener('click', async () => {
    els.markPreparingBtn.disabled = true;
    els.markPreparingBtn.textContent = 'Updating...';
    showError('');

    const opportunityId = els.confirmOpportunitySelect?.value;
    const note = els.confirmNoteInput?.value.trim() || '';

    const res = await chrome.runtime.sendMessage({
      type: 'CONFIRM_APPLICATION_STATUS',
      payload: {
        opportunityId,
        company: els.jobCompanyInput.value.trim() || undefined,
        title: els.jobTitleInput.value.trim() || undefined,
        url: state.detectedUrl,
        status: 'PREPARING',
        note: note || `Tracking in Preparing stage via CareerLens on ${new Date().toLocaleDateString()}`
      }
    });

    els.markPreparingBtn.disabled = false;
    if (!res?.ok) {
      els.markPreparingBtn.textContent = 'Track Preparing';
      showError(res?.error || 'Failed to update application status.');
      return;
    }

    els.markPreparingBtn.textContent = '✓ Tracked!';
    if (els.applicationConfirmationCard) {
      els.applicationConfirmationCard.style.borderColor = '#38bdf8';
      els.confirmationSubtitle.textContent = 'Application tracked in Preparing stage.';
      setTimeout(() => {
        els.applicationConfirmationCard.classList.add('hidden');
      }, 3000);
    }
  });

  window.addEventListener('unload', stopPolling);
  init();
})();
