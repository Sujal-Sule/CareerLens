(() => {
  if (globalThis.__careerLensDetectorLoaded) return;
  globalThis.__careerLensDetectorLoaded = true;

  const cleanText = (value) =>
    String(value || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

  const pickText = (selectors, root = document) => {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) {
        if (el.tagName === 'IMG' && el.alt) {
          const alt = cleanText(el.alt);
          if (alt) return alt;
        }
        const txt = cleanText(el.innerText || el.textContent);
        if (txt) return txt;
      }
    }
    return '';
  };

  const stripHtml = (html) => {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = String(html).replace(/<(br|\/p|\/div|\/li|\/h[1-6])[^>]*>/gi, '\n');
    return cleanText(tmp.innerText || tmp.textContent);
  };

  const inferTitleFromDocument = () => {
    const h1 = pickText(['h1']);
    if (h1 && h1.length >= 3 && h1.length <= 140) return h1;
    const raw = cleanText(document.title || '');
    return cleanText(raw.split('|')[0].split('—')[0].split(' - ')[0]);
  };

  const inferCompanyFromHost = () => {
    const ogSite = document.querySelector('meta[property="og:site_name"]')?.content;
    if (ogSite && ogSite.trim().length > 1) return cleanText(ogSite);
    return cleanText(window.location.hostname.replace(/^www\./, '').split('.')[0]);
  };

  const pickLabeledValue = (labels = []) => {
    const normalizedLabels = labels.map((l) => l.toLowerCase());
    const candidates = document.querySelectorAll('dt, th, h2, h3, h4, h5, label, span, div, p, strong');
    for (const el of candidates) {
      if (el.children.length > 2) continue;
      const ownText = cleanText(el.innerText || el.textContent).replace(/:$/, '').toLowerCase();
      if (!normalizedLabels.includes(ownText)) continue;

      const sibling = el.nextElementSibling;
      if (sibling) {
        const val = cleanText(sibling.innerText || sibling.textContent);
        if (val && val.length <= 90 && !normalizedLabels.includes(val.toLowerCase())) {
          return val;
        }
      }

      const parent = el.parentElement;
      if (parent) {
        const parentText = cleanText(parent.innerText || parent.textContent);
        if (parentText && parentText.length > ownText.length + 1 && parentText.length <= 120) {
          const remainder = cleanText(parentText.slice(ownText.length).replace(/^[:\s-]+/, ''));
          if (remainder && remainder.length <= 90 && !normalizedLabels.includes(remainder.toLowerCase())) {
            return remainder;
          }
        }
        const parentNext = parent.nextElementSibling;
        if (parentNext) {
          const val = cleanText(parentNext.innerText || parentNext.textContent);
          if (val && val.length <= 90 && !normalizedLabels.includes(val.toLowerCase())) {
            return val;
          }
        }
      }
    }
    return '';
  };

  const extractLocationFromText = (rawText = '') => {
    const text = String(rawText || '');
    const explicitMatch = text.match(
      /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022]|\p{Emoji_Presentation})*\s*(?:Job\s+Location|Work\s+Location|Office\s+Location|Location|Locations|Venue)\s*[:\-–]\s*([^\n]{2,110})/iu
    );
    if (explicitMatch?.[1]) return cleanText(explicitMatch[1]);

    const workModeMatch = text.match(
      /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022]|\p{Emoji_Presentation})*\s*(?:Work\s*Mode|Mode\s+of\s+Work|Work\s+Type)\s*[:\-–]\s*([^\n]{2,110})/iu
    );
    if (workModeMatch?.[1]) return cleanText(workModeMatch[1]);

    return '';
  };

  const extractEmailRoleAndCompany = (bodyText = '', subject = '', sender = '') => {
    const body = String(bodyText || '');
    const roleMatch = body.match(
      /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Job\s+Profile|Profile|Job\s+Role|Role|Position|Job\s+Title|Designation|Opening)\s*[:\-–]\s*([^\n]{2,120})/i
    );
    const extractedTitle = roleMatch?.[1]
      ? cleanText(roleMatch[1])
      : cleanEmailSubjectToTitle(subject);

    let extractedCompany = '';
    const companyLabelMatch = body.match(
      /(?:^|\n)\s*(?:[•▪▸◦*\-–—\u2022])*\s*(?:Company\s+Name|Company|Employer|Organi[sz]ation)\s*[:\-–]\s*([^\n]{2,80})/i
    );
    if (companyLabelMatch?.[1]) {
      extractedCompany = cleanText(companyLabelMatch[1]);
    }

    if (!extractedCompany) {
      const aboutMatch = body.match(/(?:^|\n)\s*About\s+([A-Z][A-Za-z0-9&.,' \-]{1,50}?)\s*:/);
      if (aboutMatch?.[1]) {
        const candidate = cleanText(aboutMatch[1]);
        if (!/^(?:the\s+role|the\s+job|us|this|opportunity|internship|company)$/i.test(candidate)) {
          extractedCompany = candidate;
        }
      }
    }

    if (!extractedCompany) {
      const driveByMatch = body.match(
        /(?:recruitment\s+drive|campus\s+drive|hiring\s+drive|drive|opening|opportunity)\s+by\s+([A-Z][A-Za-z0-9&.,' \-]{1,50}?)(?=\s+(?:for|on|at|to|with|in)\b|[.,;\n]|$)/i
      );
      if (driveByMatch?.[1]) {
        extractedCompany = cleanText(driveByMatch[1]);
      }
    }

    if (!extractedCompany && subject.includes('|')) {
      const segments = subject
        .split('|')
        .map((s) => cleanText(s))
        .filter((s) =>
          s.length >= 2 &&
          s.length <= 50 &&
          !/registration|recruitment|drive|batch|branch|b\.tech|bba|mba|eligible|placement/i.test(s)
        );
      if (segments.length > 0) {
        extractedCompany = segments[0];
      }
    }

    if (!extractedCompany) {
      extractedCompany = inferCompanyFromSender(sender);
    }

    return {
      title: extractedTitle,
      company: extractedCompany,
      location: extractLocationFromText(body)
    };
  };

  const extractJsonLdJob = () => {
    const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    const queue = [];

    for (const sc of scripts) {
      try {
        const parsed = JSON.parse(sc.textContent || 'null');
        if (Array.isArray(parsed)) queue.push(...parsed);
        else if (parsed && typeof parsed === 'object') queue.push(parsed);
      } catch {}
    }

    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node['@graph'])) {
        queue.push(...node['@graph']);
      }
      const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
      if (types.some((t) => String(t).toLowerCase() === 'jobposting')) {
        const org = node.hiringOrganization;
        const company = typeof org === 'string' ? org : org?.name || '';
        const jobLoc = Array.isArray(node.jobLocation) ? node.jobLocation[0] : node.jobLocation;
        let location = '';
        if (typeof jobLoc === 'string') location = jobLoc;
        else if (jobLoc?.address) {
          const a = jobLoc.address;
          location = typeof a === 'string'
            ? a
            : [a.addressLocality, a.addressRegion, a.addressCountry].filter(Boolean).join(', ');
        }
        if (!location && String(node.jobLocationType || '').toUpperCase() === 'TELECOMMUTE') {
          location = 'Remote';
        }
        const description = stripHtml(node.description || '');
        if (description.length >= 60 || node.title) {
          return {
            adapterId: 'SCHEMA_ORG',
            adapterLabel: 'Structured Job Schema',
            supported: true,
            title: cleanText(node.title),
            company: cleanText(company),
            location: cleanText(location),
            url: window.location.href,
            text: description
          };
        }
      }
    }
    return null;
  };

  const extractReadablePageText = () => {
    const prioritySelectors = [
      'main',
      'article',
      '[role="main"]',
      '#job-description',
      '#jobDescription',
      '[class*="job-description"]',
      '[class*="jobDescription"]',
      '[data-testid*="description"]'
    ];

    let bestText = '';
    for (const sel of prioritySelectors) {
      const el = document.querySelector(sel);
      if (el) {
        const txt = cleanText(el.innerText || el.textContent);
        if (txt.length > bestText.length && txt.length >= 120) {
          bestText = txt;
          if (bestText.length >= 400) break;
        }
      }
    }

    if (bestText.length < 180 && document.body) {
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll('nav, header, footer, aside, script, style, noscript, svg').forEach((n) => n.remove());
      bestText = cleanText(clone.innerText || clone.textContent);
    }

    if (bestText.length > 16000) {
      bestText = bestText.slice(0, 16000);
    }
    return bestText;
  };

  const ADAPTERS = [
    {
      id: 'LINKEDIN',
      label: 'LinkedIn Jobs',
      matches: (u) => u.hostname.includes('linkedin.com') && (u.pathname.includes('/jobs') || u.search.includes('currentJobId=')),
      extract: (u) => {
        const title = pickText([
          '.job-details-jobs-unified-top-card__job-title h1',
          '.job-details-jobs-unified-top-card__job-title',
          '.jobs-unified-top-card__job-title',
          '.t-24.t-bold.inline',
          'h1.topcard__title',
          'h1'
        ]);
        const company = pickText([
          '.job-details-jobs-unified-top-card__company-name a',
          '.job-details-jobs-unified-top-card__company-name',
          '.jobs-unified-top-card__company-name a',
          '.topcard__org-name-link'
        ]);
        const location = pickText([
          '.job-details-jobs-unified-top-card__primary-description-container .tvm__text',
          '.job-details-jobs-unified-top-card__bullet',
          '.jobs-unified-top-card__bullet',
          '.topcard__flavor--bullet'
        ]);
        const text = pickText([
          '#job-details',
          '.jobs-description-content__text',
          '.jobs-description__content',
          '.show-more-less-html__markup'
        ]);
        const currentJobId = u.searchParams.get('currentJobId');
        const canonicalUrl = currentJobId && !u.pathname.includes(`/jobs/view/${currentJobId}`)
          ? `https://www.linkedin.com/jobs/view/${currentJobId}/`
          : `${u.origin}${u.pathname}`;
        return { title, company, location, url: canonicalUrl, text };
      }
    },
    {
      id: 'INDEED',
      label: 'Indeed Jobs',
      matches: (u) => u.hostname.includes('indeed.com') && (u.pathname.includes('viewjob') || u.search.includes('vjk=') || Boolean(document.querySelector('#jobDescriptionText'))),
      extract: (u) => {
        const title = pickText([
          '[data-testid="jobsearch-JobInfoHeader-title"]',
          'h2[data-testid="jobsearch-JobInfoHeader-title"] span',
          'h1.jobsearch-JobInfoHeader-title',
          '.jobsearch-ViewJobLayout-jobDisplay h1'
        ]).replace(/\s*-\s*job post$/i, '');
        const company = pickText([
          '[data-testid="inlineHeader-companyName"] a',
          '[data-testid="inlineHeader-companyName"]',
          '[data-company-name="true"]'
        ]);
        const location = pickText([
          '[data-testid="inlineHeader-companyLocation"]',
          '[data-testid="job-location"]'
        ]);
        const text = pickText([
          '#jobDescriptionText',
          '.jobsearch-jobDescriptionText'
        ]);
        const vjk = u.searchParams.get('vjk') || u.searchParams.get('jk');
        const canonicalUrl = vjk ? `${u.origin}/viewjob?jk=${vjk}` : u.href;
        return { title, company, location, url: canonicalUrl, text };
      }
    },
    {
      id: 'GREENHOUSE',
      label: 'Greenhouse ATS',
      matches: (u) => u.hostname.includes('greenhouse.io'),
      extract: () => ({
        title: pickText(['.app-title', 'h1.heading', '.job__title h1', 'h1']),
        company: pickText(['.company-name', '.job__header-company']) || document.title.split(' at ').slice(1).join(' at ').trim(),
        location: pickText(['.location', '.job__location']),
        url: window.location.href,
        text: pickText(['#content', '.job__description', '.body'])
      })
    },
    {
      id: 'LEVER',
      label: 'Lever ATS',
      matches: (u) => u.hostname.includes('lever.co'),
      extract: () => {
        const sectionTexts = Array.from(document.querySelectorAll('.section-wrapper .section'))
          .map((el) => cleanText(el.innerText))
          .filter(Boolean);
        const pathParts = window.location.pathname.split('/').filter(Boolean);
        return {
          title: pickText(['.posting-headline h2', 'h1']),
          company: pickText(['.main-header-logo img[alt]']) || pathParts[0] || '',
          location: pickText(['.posting-categories .location', '.sort-by-time']),
          url: window.location.href,
          text: cleanText(sectionTexts.join('\n\n')) || pickText(['.content'])
        };
      }
    },
    {
      id: 'WORKDAY',
      label: 'Workday Careers',
      matches: (u) => u.hostname.includes('myworkdayjobs.com') || u.hostname.includes('workday.com'),
      extract: () => ({
        title: pickText(['[data-automation-id="jobPostingHeader"]', 'h2[data-automation-id="jobPostingHeader"]', 'h1']),
        company: window.location.hostname.split('.')[0].replace(/-/g, ' '),
        location: pickText(['[data-automation-id="locations"] dd', '[data-automation-id="locations"]']),
        url: window.location.href,
        text: pickText(['[data-automation-id="jobPostingDescription"]'])
      })
    },
    {
      id: 'SMARTRECRUITERS',
      label: 'SmartRecruiters',
      matches: (u) => u.hostname.includes('smartrecruiters.com'),
      extract: () => ({
        title: pickText(['h1.job-title', 'h1[itemprop="title"]', 'h1']),
        company: pickText(['.header-logo img[alt]', '.brand-title']) || window.location.pathname.split('/').filter(Boolean)[0] || '',
        location: pickText(['[itemprop="jobLocation"]', '.job-detail .location', 'spl-job-location']),
        url: window.location.href,
        text: pickText(['.job-sections', '[itemprop="description"]', 'main'])
      })
    },
    {
      id: 'ASHBY',
      label: 'Ashby Jobs',
      matches: (u) => u.hostname.includes('ashbyhq.com'),
      extract: () => ({
        title: pickText(['h1.ashby-job-posting-heading', 'h1']),
        company: cleanText(document.title.split('@').slice(1).join('@')) || window.location.pathname.split('/').filter(Boolean)[0] || '',
        location: pickText(['.ashby-job-posting-brief-list', '[class*="location"]']),
        url: window.location.href,
        text: pickText(['[class*="ashby-job-posting-description"]', 'main'])
      })
    },
    {
      id: 'GLASSDOOR',
      label: 'Glassdoor',
      matches: (u) => u.hostname.includes('glassdoor.') && (u.pathname.includes('/job-listing') || u.pathname.includes('/Job/') || Boolean(document.querySelector('[data-test="jobDescription"]'))),
      extract: () => ({
        title: pickText(['[data-test="job-title"]', 'h1[id*="jd-job-title"]', 'h1']),
        company: pickText(['[data-test="employer-name"]', '[class*="EmployerProfile_employerName"]']),
        location: pickText(['[data-test="location"]', '[data-test="emp-location"]']),
        url: window.location.href,
        text: pickText(['[data-test="jobDescription"]', '[class*="JobDetails_jobDescription"]'])
      })
    },
    {
      id: 'ZIPRECRUITER',
      label: 'ZipRecruiter',
      matches: (u) => u.hostname.includes('ziprecruiter.com') && (u.pathname.includes('/jobs/') || u.pathname.includes('/c/') || u.search.includes('jid=')),
      extract: () => ({
        title: pickText(['h1.job_title', 'h1[data-testid="job-title"]', 'h1']),
        company: pickText(['a.hiring_company_text', '[data-testid="company-name"]']),
        location: pickText(['.hiring_location', '[data-testid="job-location"]']),
        url: window.location.href,
        text: pickText(['.job_description', '[data-testid="job-description"]'])
      })
    },
    {
      id: 'YCOMBINATOR',
      label: 'YC Work at a Startup',
      matches: (u) => u.hostname.includes('workatastartup.com') && u.pathname.includes('/jobs/'),
      extract: () => ({
        title: pickText(['.company-title', 'h1']),
        company: pickText(['.company-details a', '.company-name']),
        location: pickText(['.job-details .location']),
        url: window.location.href,
        text: pickText(['.job-description', '.description', 'main'])
      })
    },
    {
      id: 'WELLFOUND',
      label: 'Wellfound',
      matches: (u) => u.hostname.includes('wellfound.com') && u.pathname.includes('/jobs'),
      extract: () => ({
        title: pickText(['h1', 'h2[class*="title"]']),
        company: pickText(['[class*="companyName"]', 'a[href*="/company/"] span', 'a[href*="/company/"]']),
        location:
          pickLabeledValue(['Job Location', 'Work Location', 'Location', 'Locations']) ||
          pickText(['a[href*="/location"]', 'a[href*="/jobs/l/"]', '[data-test*="location"]', '[class*="location"]']),
        url: window.location.href,
        text: pickText(['[class*="description"]', 'main'])
      })
    },
    {
      id: 'INTERNSHALA',
      label: 'Internshala',
      matches: (u) => u.hostname.includes('internshala.com') && (u.pathname.includes('/job/') || u.pathname.includes('/internship/')),
      extract: () => ({
        title: pickText(['.heading_4_5.profile', '.profile_on_detail_page', 'h1']),
        company: pickText(['.company_name a', '.company_name']),
        location: pickText(['#location_names a', '#location_names']),
        url: window.location.href,
        text: pickText(['.internship_details', '.detail_view'])
      })
    },
    {
      id: 'UNSTOP',
      label: 'Unstop',
      matches: (u) => u.hostname.includes('unstop.com') && (u.pathname.includes('/jobs/') || u.pathname.includes('/internships/')),
      extract: () => ({
        title: pickText(['h1']),
        company: pickText(['.organisation_name', '[class*="company"]', 'h1 + div']),
        location: pickText(['[class*="location"]']),
        url: window.location.href,
        text: pickText(['#job-description', '.about_opportunity', 'main'])
      })
    },
    {
      id: 'NAUKRI',
      label: 'Naukri',
      matches: (u) => u.hostname.includes('naukri.com') && u.pathname.includes('job-listings'),
      extract: () => ({
        title: pickText(['h1[class*="jd-header-title"]', 'h1']),
        company: pickText(['a[class*="jd-header-comp-name"]', 'div[class*="jd-header-comp-name"] a']),
        location: pickText(['span[class*="location"] a', 'span[class*="location"]']),
        url: window.location.href,
        text: pickText(['section[class*="job-desc"]', '.job-desc'])
      })
    }
  ];

  const resolveLocationFallback = (explicitLocation, jsonLd, text) =>
    cleanText(explicitLocation) ||
    cleanText(jsonLd?.location) ||
    pickLabeledValue(['Job Location', 'Work Location', 'Office Location', 'Location', 'Locations']) ||
    extractLocationFromText(text);

  const cleanEmailSubjectToTitle = (subject = '') =>
    cleanText(subject)
      .replace(/^(?:\s*(?:fwd?|re|fw)\s*:\s*)+/gi, '')
      .replace(/\[(?:placement|careers?|jobs?|hiring|urgent|campus)[^\]]*\]/gi, '')
      .trim();

  const inferCompanyFromSender = (senderText = '') => {
    const emailMatch = String(senderText).match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
    if (!emailMatch) return '';
    const domain = emailMatch[1].toLowerCase();
    const free = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'live.com'];
    if (free.includes(domain) || /\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/i.test(domain) || /tpo|placement/i.test(senderText)) {
      return '';
    }
    const root = domain.split('.')[0];
    return root ? root.charAt(0).toUpperCase() + root.slice(1) : '';
  };

  const detectWebmailEmail = (urlObj, selectionText = '') => {
    const host = urlObj.hostname.toLowerCase();

    if (host === 'mail.google.com') {
      const subject = pickText(['h2.hP', 'div.ha h2', '[data-legacy-thread-id] h2']);
      const senderEl = document.querySelector('span.gD[email], span.gD, [email].gD');
      const senderEmail = senderEl?.getAttribute('email') || '';
      const senderName = cleanText(senderEl?.getAttribute('name') || senderEl?.textContent || '');
      const sender = senderEmail
        ? (senderName && senderName !== senderEmail ? `${senderName} <${senderEmail}>` : senderEmail)
        : senderName;
      const bodies = Array.from(document.querySelectorAll('div.a3s.aiL, div.a3s'))
        .map((el) => cleanText(el.innerText || el.textContent))
        .filter(Boolean);
      const bodyText = selectionText.length >= 40 ? selectionText : bodies.join('\n\n');
      const attachmentNames = Array.from(document.querySelectorAll('span.aV3, div.aZo span.aV3'))
        .map((el) => cleanText(el.textContent))
        .filter(Boolean);
      const msgEl = document.querySelector('[data-message-id], [data-legacy-message-id]');
      const messageId = msgEl?.getAttribute('data-legacy-message-id') || msgEl?.getAttribute('data-message-id') || urlObj.hash.replace(/^#/, '');

      if (subject || bodyText.length >= 40) {
        const parsedMeta = extractEmailRoleAndCompany(bodyText, subject, sender);
        return {
          status: 'EMAIL_DETECTED',
          supported: true,
          isEmailPage: true,
          emailProvider: 'GMAIL_WEB',
          adapterId: 'GMAIL_WEB',
          adapterLabel: selectionText.length >= 40 ? 'Gmail (Selection)' : 'Gmail Message',
          sender,
          subject,
          messageId,
          attachmentNames,
          title: parsedMeta.title,
          company: parsedMeta.company,
          location: parsedMeta.location,
          url: window.location.href,
          text: bodyText,
          hasSelectionOverride: selectionText.length >= 40
        };
      }

      return {
        status: 'UNSUPPORTED',
        supported: false,
        isEmailPage: true,
        emailProvider: 'GMAIL_WEB',
        adapterId: 'GMAIL_WEB',
        adapterLabel: 'Gmail Inbox',
        title: '',
        company: '',
        location: '',
        url: window.location.href,
        text: '',
        message: 'Open a specific placement or recruitment email in Gmail to capture it into CareerLens.'
      };
    }

    if (host.includes('outlook.live.com') || host.includes('outlook.office.com') || host.includes('outlook.office365.com')) {
      const subject = pickText([
        '[role="main"] [role="heading"]',
        'span[id*="subject"]',
        'div[aria-label*="Subject"]'
      ]);
      const sender = pickText([
        '[data-testid="SenderPersona"] span',
        'span.OZZZK',
        'button[aria-label*="From"]'
      ]);
      const bodyNode = document.querySelector('[aria-label="Message body"], div.allowTextSelection, div[role="document"]');
      const bodyText = selectionText.length >= 40
        ? selectionText
        : cleanText(bodyNode?.innerText || bodyNode?.textContent || '');
      const attachmentNames = Array.from(document.querySelectorAll('[aria-label*="Attachment"] span, [data-testid="AttachmentName"]'))
        .map((el) => cleanText(el.textContent))
        .filter(Boolean);

      if (subject || bodyText.length >= 40) {
        const parsedMeta = extractEmailRoleAndCompany(bodyText, subject, sender);
        return {
          status: 'EMAIL_DETECTED',
          supported: true,
          isEmailPage: true,
          emailProvider: 'OUTLOOK_WEB',
          adapterId: 'OUTLOOK_WEB',
          adapterLabel: selectionText.length >= 40 ? 'Outlook Web (Selection)' : 'Outlook Web Message',
          sender,
          subject,
          messageId: urlObj.pathname + urlObj.search,
          attachmentNames,
          title: parsedMeta.title,
          company: parsedMeta.company,
          location: parsedMeta.location,
          url: window.location.href,
          text: bodyText,
          hasSelectionOverride: selectionText.length >= 40
        };
      }

      return {
        status: 'UNSUPPORTED',
        supported: false,
        isEmailPage: true,
        emailProvider: 'OUTLOOK_WEB',
        adapterId: 'OUTLOOK_WEB',
        adapterLabel: 'Outlook Web',
        title: '',
        company: '',
        location: '',
        url: window.location.href,
        text: '',
        message: 'Open a placement or job email in Outlook Web to capture it into CareerLens.'
      };
    }

    return null;
  };

  const detectJobOnPage = (options = {}) => {
    const urlObj = new URL(window.location.href);
    const selectionText = cleanText(window.getSelection()?.toString() || '');
    const forceSelection = Boolean(options.forceSelection);
    const forcePageFallback = Boolean(options.forcePageFallback);
    const jsonLd = extractJsonLdJob();

    const webmailResult = detectWebmailEmail(urlObj, selectionText);
    if (webmailResult) {
      return webmailResult;
    }

    if (forceSelection && selectionText.length >= 20) {
      return {
        status: 'SELECTION_FALLBACK',
        supported: true,
        adapterId: 'USER_SELECTION',
        adapterLabel: 'Highlighted Selection',
        title: inferTitleFromDocument() || cleanText(jsonLd?.title),
        company: cleanText(jsonLd?.company) || inferCompanyFromHost(),
        location: resolveLocationFallback('', jsonLd, selectionText),
        url: window.location.href,
        text: selectionText,
        hasSelectionOverride: true
      };
    }

    for (const adapter of ADAPTERS) {
      if (adapter.matches(urlObj)) {
        const res = adapter.extract(urlObj);
        const text = selectionText.length >= 60 ? selectionText : cleanText(res.text);
        const hasEnoughContent = Boolean(res.title && text.length >= 60);
        if (hasEnoughContent || text.length >= 120) {
          return {
            status: 'DETECTED',
            supported: true,
            adapterId: selectionText.length >= 60 ? 'USER_SELECTION' : adapter.id,
            adapterLabel: selectionText.length >= 60 ? `${adapter.label} (Selection)` : adapter.label,
            title: cleanText(res.title) || cleanText(jsonLd?.title) || inferTitleFromDocument(),
            company: cleanText(res.company) || cleanText(jsonLd?.company) || inferCompanyFromHost(),
            location: resolveLocationFallback(res.location, jsonLd, text),
            url: res.url || window.location.href,
            text,
            hasSelectionOverride: selectionText.length >= 60
          };
        }
      }
    }

    if (jsonLd && (jsonLd.text.length >= 60 || selectionText.length >= 60)) {
      const resolvedText = selectionText.length >= 60 ? selectionText : jsonLd.text;
      return {
        status: 'DETECTED',
        ...jsonLd,
        location: resolveLocationFallback(jsonLd.location, jsonLd, resolvedText),
        text: resolvedText,
        hasSelectionOverride: selectionText.length >= 60
      };
    }

    if (selectionText.length >= 40) {
      return {
        status: 'SELECTION_FALLBACK',
        supported: true,
        adapterId: 'USER_SELECTION',
        adapterLabel: 'Highlighted Selection',
        title: inferTitleFromDocument() || cleanText(jsonLd?.title),
        company: cleanText(jsonLd?.company) || inferCompanyFromHost(),
        location: resolveLocationFallback('', jsonLd, selectionText),
        url: window.location.href,
        text: selectionText,
        hasSelectionOverride: true
      };
    }

    if (forcePageFallback) {
      const pageText = extractReadablePageText();
      if (pageText.length >= 40) {
        return {
          status: 'PAGE_FALLBACK',
          supported: true,
          adapterId: 'READABLE_PAGE_FALLBACK',
          adapterLabel: 'Page Text Fallback',
          title: inferTitleFromDocument() || cleanText(jsonLd?.title),
          company: cleanText(jsonLd?.company) || inferCompanyFromHost(),
          location: resolveLocationFallback('', jsonLd, pageText),
          url: window.location.href,
          text: pageText,
          hasSelectionOverride: false
        };
      }
    }

    return {
      status: 'UNSUPPORTED',
      supported: false,
      adapterId: 'UNSUPPORTED',
      adapterLabel: 'Unsupported Layout',
      title: inferTitleFromDocument(),
      company: '',
      location: '',
      url: window.location.href,
      text: '',
      message: 'No job adapter matched automatically. Highlight the JD text or click Extract Page Text below.'
    };
  };

  let toastTimer = null;
  const showFloatingToast = ({ tone = 'info', title = 'CareerLens', detail = '', actionUrl = '' }) => {
    const existing = document.getElementById('careerlens-ext-toast-host');
    if (existing) existing.remove();
    clearTimeout(toastTimer);

    const host = document.createElement('div');
    host.id = 'careerlens-ext-toast-host';
    host.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;';
    const shadow = host.attachShadow({ mode: 'open' });

    const borderColor = tone === 'error' ? '#ef4444' : tone === 'success' ? '#10b981' : '#3b82f6';
    const card = document.createElement('div');
    card.style.cssText = `width:310px;background:#0f172a;color:#f8fafc;border:1px solid ${borderColor};border-radius:10px;padding:12px 14px;box-shadow:0 12px 28px rgba(0,0,0,0.35);display:flex;flex-direction:column;gap:6px;`;

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;';

    const titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-size:13px;font-weight:700;color:#ffffff;';
    titleEl.textContent = title;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.style.cssText = 'background:none;border:none;color:#94a3b8;font-size:16px;line-height:1;cursor:pointer;padding:0 2px;';
    closeBtn.addEventListener('click', () => host.remove());

    head.appendChild(titleEl);
    head.appendChild(closeBtn);
    card.appendChild(head);

    if (detail) {
      const detailEl = document.createElement('div');
      detailEl.style.cssText = 'font-size:12px;color:#cbd5e1;line-height:1.4;';
      detailEl.textContent = detail;
      card.appendChild(detailEl);
    }

    if (actionUrl) {
      const linkEl = document.createElement('a');
      linkEl.href = actionUrl;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      linkEl.textContent = 'Open Full Analysis ↗';
      linkEl.style.cssText = 'font-size:12px;font-weight:600;color:#34d399;text-decoration:none;margin-top:2px;align-self:flex-start;';
      card.appendChild(linkEl);
    }

    shadow.appendChild(card);
    (document.body || document.documentElement).appendChild(host);
    toastTimer = setTimeout(() => {
      host.remove();
    }, 8000);
  };

  const CONFIRMATION_PHRASES = [
    'thank you for applying',
    'thanks for applying',
    'application submitted',
    'application was submitted',
    'application has been submitted',
    'your application has been received',
    'application received',
    'application sent',
    'we have received your application',
    'we\'ve received your application',
    'successfully applied',
    'you applied to',
    'you have applied',
    'application complete'
  ];

  const detectApplicationConfirmation = () => {
    const url = window.location.href;
    const urlMatch = /(?:application|apply)[-_]?(?:submitted|success|confirmation|thank[-_]?you|received|done)/i.test(url) ||
      /(?:thank[-_]?you|confirmation|submitted)(?:\.html|\/|$)/i.test(window.location.pathname) ||
      /[?&](?:applied|submitted|application=submitted|status=applied)/i.test(window.location.search);

    const headings = Array.from(document.querySelectorAll('h1, h2, h3, [role="heading"], strong, b'));
    let matchedHeading = '';
    for (const h of headings) {
      const text = cleanText(h.innerText || h.textContent).toLowerCase();
      if (text.length >= 8 && text.length <= 120) {
        if (CONFIRMATION_PHRASES.some(phrase => text.includes(phrase))) {
          matchedHeading = cleanText(h.innerText || h.textContent);
          break;
        }
      }
    }

    if (!urlMatch && !matchedHeading) {
      return null;
    }

    const company = inferCompanyFromHost();
    const title = inferTitleFromDocument();

    return {
      isConfirmation: true,
      url,
      company,
      title,
      matchedHeading: matchedHeading || 'Application Submitted'
    };
  };

  const showApplicationPromptBanner = (conf) => {
    if (!conf || !conf.isConfirmation) return;
    const existing = document.getElementById('careerlens-app-prompt-host');
    if (existing) return;

    const host = document.createElement('div');
    host.id = 'careerlens-app-prompt-host';
    host.style.cssText = 'position:fixed;top:20px;right:20px;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;';
    const shadow = host.attachShadow({ mode: 'open' });

    const card = document.createElement('div');
    card.style.cssText = 'width:340px;background:#0b1329;color:#f8fafc;border:1px solid #3b82f6;border-radius:12px;padding:14px 16px;box-shadow:0 14px 32px rgba(0,0,0,0.45);display:flex;flex-direction:column;gap:8px;';

    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';

    const brand = document.createElement('div');
    brand.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#60a5fa;text-transform:uppercase;letter-spacing:0.04em;';
    brand.textContent = 'CareerLens • Application Detected';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '×';
    closeBtn.style.cssText = 'background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;line-height:1;padding:0 2px;';
    closeBtn.addEventListener('click', () => host.remove());

    header.appendChild(brand);
    header.appendChild(closeBtn);
    card.appendChild(header);

    const question = document.createElement('div');
    question.style.cssText = 'font-size:13px;font-weight:600;color:#ffffff;line-height:1.4;';
    question.textContent = `Did you just apply to ${conf.company || 'this role'}?`;
    card.appendChild(question);

    const subtitle = document.createElement('div');
    subtitle.style.cssText = 'font-size:11px;color:#94a3b8;line-height:1.4;';
    subtitle.textContent = 'CareerLens preserves your application context, status timeline, and follow-up alerts.';
    card.appendChild(subtitle);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;margin-top:4px;';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = '✓ Mark as Applied';
    confirmBtn.style.cssText = 'flex:1;background:#2563eb;color:#ffffff;border:none;border-radius:6px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer;';

    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Updating...';
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'CONFIRM_APPLICATION_STATUS',
          payload: {
            company: conf.company,
            title: conf.title,
            url: conf.url,
            status: 'APPLIED',
            note: `Applied via ${conf.company || 'career site'} on ${new Date().toLocaleDateString()}`
          }
        });
        if (response?.ok) {
          card.style.borderColor = '#10b981';
          question.textContent = 'Application status updated to Applied!';
          subtitle.textContent = 'View your application pipeline in CareerLens.';
          confirmBtn.style.display = 'none';
          setTimeout(() => host.remove(), 4000);
        } else {
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Try Again';
          subtitle.textContent = response?.error || 'Could not update status.';
        }
      } catch (err) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Try Again';
      }
    });

    const prepBtn = document.createElement('button');
    prepBtn.type = 'button';
    prepBtn.textContent = 'Track Preparing';
    prepBtn.style.cssText = 'background:#1e293b;color:#38bdf8;border:1px solid #0284c7;border-radius:6px;padding:7px 10px;font-size:12px;font-weight:600;cursor:pointer;';

    prepBtn.addEventListener('click', async () => {
      prepBtn.disabled = true;
      prepBtn.textContent = 'Saving...';
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'CONFIRM_APPLICATION_STATUS',
          payload: {
            company: conf.company,
            title: conf.title,
            url: conf.url,
            status: 'PREPARING',
            note: `Preparing application via ${conf.company || 'career site'} on ${new Date().toLocaleDateString()}`
          }
        });
        if (response?.ok) {
          card.style.borderColor = '#38bdf8';
          question.textContent = 'Application tracked in Preparing stage!';
          subtitle.textContent = 'View your preparation roadmap in CareerLens.';
          confirmBtn.style.display = 'none';
          prepBtn.style.display = 'none';
          setTimeout(() => host.remove(), 4000);
        } else {
          prepBtn.disabled = false;
          prepBtn.textContent = 'Try Again';
        }
      } catch {
        prepBtn.disabled = false;
        prepBtn.textContent = 'Try Again';
      }
    });

    const notNowBtn = document.createElement('button');
    notNowBtn.type = 'button';
    notNowBtn.textContent = 'Dismiss';
    notNowBtn.style.cssText = 'background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:7px 12px;font-size:12px;cursor:pointer;';
    notNowBtn.addEventListener('click', () => host.remove());

    actions.appendChild(confirmBtn);
    actions.appendChild(prepBtn);
    actions.appendChild(notNowBtn);
    card.appendChild(actions);

    shadow.appendChild(card);
    (document.body || document.documentElement).appendChild(host);
  };

  globalThis.__careerLensExtractJob = detectJobOnPage;
  globalThis.__careerLensDetectConfirmation = detectApplicationConfirmation;
  globalThis.__careerLensShowToast = showFloatingToast;

  let lastUrl = window.location.href;
  let lastSignature = '';
  let notifyTimer = null;

  const publishStatus = () => {
    try {
      const confirmation = detectApplicationConfirmation();
      if (confirmation) {
        chrome.runtime.sendMessage({
          type: 'APPLICATION_CONFIRMATION_DETECTED',
          payload: confirmation
        }).catch(() => {});
        showApplicationPromptBanner(confirmation);
      }

      const payload = detectJobOnPage();
      const sig = `${payload.status}|${payload.adapterId}|${payload.url}|${payload.title}|${payload.text.length}`;
      if (sig === lastSignature) return;
      lastSignature = sig;
      chrome.runtime.sendMessage({
        type: 'PAGE_DETECTION_UPDATE',
        payload
      }).catch(() => {});
    } catch {}
  };

  const schedulePublish = (delay = 650) => {
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(publishStatus, delay);
  };

  const observer = new MutationObserver(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      schedulePublish(400);
    } else if (ADAPTERS.some((a) => a.matches(new URL(window.location.href)))) {
      schedulePublish(800);
    }
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    schedulePublish(350);
  }

  window.addEventListener('popstate', () => schedulePublish(350));
  window.addEventListener('hashchange', () => schedulePublish(350));
  document.addEventListener('selectionchange', () => {
    const sel = String(window.getSelection()?.toString() || '').trim();
    if (sel.length >= 40) schedulePublish(450);
  });

  document.addEventListener('click', (e) => {
    const target = e.target?.closest?.('button, a, input[type="submit"]');
    if (!target) return;
    const txt = cleanText(target.innerText || target.value || target.textContent).toLowerCase();
    const isApplyAction = /^(submit application|apply now|easy apply|submit resume|send application)$/i.test(txt) ||
      /\b(submit application|easy apply)\b/i.test(txt);

    if (isApplyAction) {
      setTimeout(() => {
        const conf = detectApplicationConfirmation();
        if (conf) {
          showApplicationPromptBanner(conf);
        } else {
          const job = detectJobOnPage();
          if (job.title || job.company) {
            showApplicationPromptBanner({
              isConfirmation: true,
              company: job.company || inferCompanyFromHost(),
              title: job.title || inferTitleFromDocument(),
              url: window.location.href,
              matchedHeading: 'Application Submission'
            });
          }
        }
      }, 1500);
    }
  }, true);

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'DETECT_JOB') {
      sendResponse({ ok: true, payload: detectJobOnPage(message.options || {}) });
      return false;
    }
    if (message?.type === 'DETECT_APPLICATION_CONFIRMATION') {
      sendResponse({ ok: true, payload: detectApplicationConfirmation() });
      return false;
    }
    if (message?.type === 'SHOW_TOAST') {
      showFloatingToast(message.payload || {});
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})();
