const axios = require('axios');
const DiscoveredJob = require('../models/DiscoveredJob');
const Opportunity = require('../models/Opportunity');
const StudentProfile = require('../models/StudentProfile');
const Skill = require('../models/Skill');
const ReadinessResult = require('../models/ReadinessResult');
const User = require('../models/User');
const { enqueueOpportunityProcessing } = require('./ingestionQueueService');

const SKILL_KEYWORDS = [
  'React', 'Next.js', 'TypeScript', 'JavaScript', 'Node.js', 'Express',
  'Python', 'FastAPI', 'Django', 'Flask', 'Java', 'Spring Boot',
  'MongoDB', 'PostgreSQL', 'MySQL', 'SQL', 'Redis', 'GraphQL',
  'Docker', 'Kubernetes', 'AWS', 'Git', 'REST API Development',
  'Tailwind CSS', 'HTML', 'CSS', 'CI/CD', 'Machine Learning', 'Data Structures'
];

const CURATED_FEED_JOBS = [
  {
    provider: 'CAREERLENS_CURATED',
    externalId: 'curated-fullstack-1',
    title: 'Junior Full-Stack Software Engineer',
    company: 'Vercel Labs Partner Cohort',
    location: 'Remote / Hybrid',
    remote: true,
    jobType: 'Full-Time',
    url: 'https://careerlens.example/jobs/curated-fullstack-1',
    description: 'Build full-stack web interfaces using React, TypeScript, Node.js, Express, MongoDB, PostgreSQL, and Docker with REST APIs and automated tests.',
    skills: ['React', 'TypeScript', 'Node.js', 'Express', 'MongoDB', 'PostgreSQL', 'Docker', 'REST API Development'],
    publishedAt: new Date()
  },
  {
    provider: 'CAREERLENS_CURATED',
    externalId: 'curated-backend-py-1',
    title: 'Backend Engineer (Python & FastAPI)',
    company: 'FinStack Systems',
    location: 'Bengaluru / Remote',
    remote: true,
    jobType: 'Full-Time',
    url: 'https://careerlens.example/jobs/curated-backend-py-1',
    description: 'Design asynchronous document and API pipelines using Python, FastAPI, PostgreSQL, Redis, Docker, and Git CI/CD workflows.',
    skills: ['Python', 'FastAPI', 'PostgreSQL', 'Redis', 'Docker', 'Git', 'CI/CD', 'REST API Development'],
    publishedAt: new Date()
  },
  {
    provider: 'CAREERLENS_CURATED',
    externalId: 'curated-frontend-1',
    title: 'Frontend Engineering Intern',
    company: 'Linearity Studio',
    location: 'Remote',
    remote: true,
    jobType: 'Internship',
    url: 'https://careerlens.example/jobs/curated-frontend-1',
    description: 'Craft responsive user interfaces in React, JavaScript, TypeScript, HTML, CSS, and Tailwind CSS backed by Git version control.',
    skills: ['React', 'JavaScript', 'TypeScript', 'HTML', 'CSS', 'Tailwind CSS', 'Git'],
    publishedAt: new Date()
  },
  {
    provider: 'CAREERLENS_CURATED',
    externalId: 'curated-sde-intern-1',
    title: 'Software Development Engineer Intern',
    company: 'CloudScale Technologies',
    location: 'Hyderabad / Pune',
    remote: false,
    jobType: 'Internship',
    url: 'https://careerlens.example/jobs/curated-sde-intern-1',
    description: 'Collaborate on scalable microservices in Node.js, Python, MongoDB, SQL, Docker, and Data Structures with unit testing.',
    skills: ['Node.js', 'Python', 'MongoDB', 'SQL', 'Docker', 'Data Structures', 'Git'],
    publishedAt: new Date()
  }
];

function stripHtml(html = '') {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSkillsFromDescription(text = '', extraTags = []) {
  const combined = `${text}\n${(extraTags || []).join(' ')}`.toLowerCase();
  const found = new Set();
  for (const sk of SKILL_KEYWORDS) {
    const escaped = sk.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(combined)) {
      found.add(sk);
    }
  }
  return Array.from(found);
}

async function fetchExternalPublicFeeds() {
  const normalized = [];

  try {
    const res = await axios.get('https://remotive.com/api/remote-jobs?limit=20', { timeout: 6000 });
    const jobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
    for (const j of jobs) {
      const desc = stripHtml(j.description || '');
      const skills = extractSkillsFromDescription(desc, j.tags || []);
      normalized.push({
        provider: 'REMOTIVE',
        externalId: String(j.id),
        title: j.title || 'Remote Tech Role',
        company: j.company_name || 'Employer',
        location: j.candidate_required_location || 'Remote',
        remote: true,
        jobType: j.job_type || 'Full-Time',
        url: j.url,
        description: desc.slice(0, 3500),
        skills,
        publishedAt: j.publication_date ? new Date(j.publication_date) : new Date(),
        fetchedAt: new Date()
      });
    }
  } catch {}

  try {
    const res = await axios.get('https://www.arbeitnow.com/api/job-board-api', { timeout: 6000 });
    const jobs = Array.isArray(res.data?.data) ? res.data.data.slice(0, 20) : [];
    for (const j of jobs) {
      const desc = stripHtml(j.description || '');
      const skills = extractSkillsFromDescription(desc, j.tags || []);
      normalized.push({
        provider: 'ARBEITNOW',
        externalId: String(j.slug || j.url),
        title: j.title || 'Software Role',
        company: j.company_name || 'Employer',
        location: j.location || (j.remote ? 'Remote' : 'Unspecified'),
        remote: Boolean(j.remote),
        jobType: (Array.isArray(j.job_types) && j.job_types[0]) || 'Full-Time',
        url: j.url,
        description: desc.slice(0, 3500),
        skills,
        publishedAt: j.created_at ? new Date(j.created_at * 1000) : new Date(),
        fetchedAt: new Date()
      });
    }
  } catch {}

  for (const c of CURATED_FEED_JOBS) {
    normalized.push({ ...c, fetchedAt: new Date() });
  }

  return normalized;
}

async function refreshDiscoveredJobsFeed() {
  const incoming = await fetchExternalPublicFeeds();
  let upserted = 0;

  for (const job of incoming) {
    if (!job.url || !job.title) continue;
    await DiscoveredJob.findOneAndUpdate(
      { provider: job.provider, externalId: job.externalId },
      { $set: job },
      { upsert: true }
    );
    upserted += 1;
  }

  return { upserted, providersChecked: ['REMOTIVE', 'ARBEITNOW', 'CAREERLENS_CURATED'] };
}

async function getDiscoveredRecommendations(userId, { search = '', remoteOnly = false } = {}) {
  const count = await DiscoveredJob.countDocuments();
  if (count === 0) {
    await refreshDiscoveredJobsFeed();
  }

  const [user, profile, skills, userOpps, discovered] = await Promise.all([
    User.findById(userId).select('location').lean(),
    StudentProfile.findOne({ user: userId }).lean(),
    Skill.find({ user: userId }).lean(),
    Opportunity.find({ user: userId }).select('url title company').lean(),
    DiscoveredJob.find().sort({ publishedAt: -1 }).limit(60).lean()
  ]);

  const studentSkillMap = new Map();
  for (const sk of skills) {
    const label = (sk.canonicalName || sk.name || '').toLowerCase();
    if (label) studentSkillMap.set(label, sk);
  }

  const targetRoles = (profile?.targetRoles || []).map((r) => r.toLowerCase());
  const userLocation = String(user?.location || '').trim().toLowerCase();
  const userLocationTokens = userLocation
    .split(/[\s,/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  const existingUrls = new Set(userOpps.map((o) => String(o.url || '').toLowerCase()).filter(Boolean));
  const existingTitleCompany = new Set(
    userOpps.map((o) => `${String(o.title || '').toLowerCase()}|${String(o.company || '').toLowerCase()}`)
  );

  // Deduplicate discovered jobs across providers by normalized title+company
  const seenKeys = new Set();
  const deduped = [];
  for (const dj of discovered) {
    const k = `${String(dj.title).toLowerCase()}|${String(dj.company).toLowerCase()}`;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    deduped.push(dj);
  }

  const scored = deduped
    .filter((dj) => {
      if (remoteOnly && !dj.remote) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${dj.title} ${dj.company} ${dj.location} ${(dj.skills || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((dj) => {
      const reqSkills = dj.skills || [];
      const matchedSkills = [];
      const gapSkills = [];

      for (const rs of reqSkills) {
        if (studentSkillMap.has(rs.toLowerCase())) {
          matchedSkills.push(rs);
        } else {
          gapSkills.push(rs);
        }
      }

      const skillRatio = reqSkills.length > 0 ? matchedSkills.length / reqSkills.length : 0.35;
      const roleBoost = targetRoles.some((tr) => dj.title.toLowerCase().includes(tr.split(' ')[0])) ? 0.15 : 0;
      const djLoc = String(dj.location || '').toLowerCase();
      const matchesLocationPref = Boolean(
        userLocation &&
        ((userLocation.includes('remote') && dj.remote) ||
          userLocationTokens.some((tok) => djLoc.includes(tok)))
      );
      const locationBoost = matchesLocationPref ? 0.05 : 0;
      const fitScore = Math.min(98, Math.round((skillRatio * 80) + (roleBoost * 100) + (locationBoost * 100)));

      const basisParts = [];
      if (matchedSkills.length > 0) {
        basisParts.push(`Matches ${matchedSkills.length}/${reqSkills.length} profile skills (${matchedSkills.slice(0, 4).join(', ')})`);
      } else {
        basisParts.push('Stretch role relative to current skill graph');
      }
      if (roleBoost > 0) basisParts.push('aligns with target role');
      if (matchesLocationPref) basisParts.push('matches location preference');

      const alreadyInInbox =
        existingUrls.has(String(dj.url || '').toLowerCase()) ||
        existingTitleCompany.has(`${String(dj.title).toLowerCase()}|${String(dj.company).toLowerCase()}`);

      return {
        ...dj,
        fitScore,
        matchedSkills,
        gapSkills,
        recommendationBasis: basisParts.join('; '),
        alreadyInInbox
      };
    })
    .sort((a, b) => b.fitScore - a.fitScore);

  const providerCounts = {};
  let latestFetch = null;
  for (const dj of discovered) {
    providerCounts[dj.provider] = (providerCounts[dj.provider] || 0) + 1;
    if (!latestFetch || new Date(dj.fetchedAt) > new Date(latestFetch)) {
      latestFetch = dj.fetchedAt;
    }
  }

  return {
    jobs: scored,
    dataBasis: {
      sampleSize: scored.length,
      totalRawRecords: discovered.length,
      providers: Object.entries(providerCounts).map(([name, countVal]) => ({ name, count: countVal })),
      lastUpdatedAt: latestFetch,
      refreshFrequency: 'On-demand & 6h refresh cycle',
      scopeDisclaimer: 'Sampled from permitted public APIs (Remotive, Arbeitnow) and CareerLens curated roles; not the entire external job market.'
    }
  };
}

async function importDiscoveredJobToInbox(userId, discoveredJobId) {
  const dj = await DiscoveredJob.findById(discoveredJobId).lean();
  if (!dj) throw new Error('Discovered job record not found.');

  const existing = await Opportunity.findOne({
    user: userId,
    $or: [
      { url: dj.url },
      { 'discoveryMeta.provider': dj.provider, 'discoveryMeta.externalId': dj.externalId }
    ]
  });

  if (existing) {
    return { success: true, isDuplicate: true, opportunity: existing };
  }

  const opportunity = await Opportunity.create({
    user: userId,
    title: dj.title,
    company: dj.company,
    location: dj.location,
    url: dj.url,
    sourceUrl: dj.url,
    rawText: dj.description,
    skills: dj.skills || [],
    source: 'JOB_DISCOVERY',
    discoveryMeta: {
      provider: dj.provider,
      externalId: dj.externalId,
      discoveredAt: dj.publishedAt || dj.fetchedAt
    },
    status: 'SAVED',
    statusHistory: [{
      fromStatus: null,
      toStatus: 'SAVED',
      changedAt: new Date(),
      note: `Imported from Job Discovery (${dj.provider})`,
      source: 'SYSTEM'
    }],
    processingStatus: 'PENDING'
  });

  await enqueueOpportunityProcessing({
    userId,
    opportunityId: opportunity._id,
    text: dj.description,
    url: dj.url,
    preserveMetadata: { title: true, company: true, location: true, url: true }
  });

  return { success: true, isDuplicate: false, opportunity };
}

async function getMarketIntelligence(userId) {
  const count = await DiscoveredJob.countDocuments();
  if (count === 0) {
    await refreshDiscoveredJobsFeed();
  }

  const [discovered, userOpps, skills, latestReadiness] = await Promise.all([
    DiscoveredJob.find().lean(),
    Opportunity.find({ user: userId }).select('skills title updatedAt').lean(),
    Skill.find({ user: userId }).lean(),
    ReadinessResult.findOne({ user: userId }).sort({ updatedAt: -1 }).lean()
  ]);

  const totalDataset = discovered.length + userOpps.length;
  const demandCounts = new Map();

  for (const job of discovered) {
    for (const sk of new Set(job.skills || [])) {
      demandCounts.set(sk, (demandCounts.get(sk) || 0) + 1);
    }
  }
  for (const opp of userOpps) {
    for (const sk of new Set(opp.skills || [])) {
      demandCounts.set(sk, (demandCounts.get(sk) || 0) + 1);
    }
  }

  const studentSkillMap = new Map();
  for (const sk of skills) {
    const key = (sk.canonicalName || sk.name || '').toLowerCase();
    if (key) studentSkillMap.set(key, sk);
  }

  const roadmapSkillSet = new Set(
    (latestReadiness?.roadmap || [])
      .filter((step) => step.status !== 'COMPLETED' && step.skillName)
      .map((step) => step.skillName.toLowerCase())
  );

  const aggregatedDemand = Array.from(demandCounts.entries())
    .map(([skillName, demandCount]) => {
      const stSkill = studentSkillMap.get(skillName.toLowerCase());
      return {
        skillName,
        demandCount,
        demandPercent: totalDataset > 0 ? Math.round((demandCount / totalDataset) * 100) : 0,
        studentHasEvidence: Boolean(stSkill),
        studentConfidence: stSkill ? Math.round((stSkill.confidence || 0.5) * 100) : 0,
        inRoadmap: roadmapSkillSet.has(skillName.toLowerCase())
      };
    })
    .sort((a, b) => b.demandCount - a.demandCount)
    .slice(0, 18);

  const providerCounts = {};
  let latestUpdate = null;
  for (const d of discovered) {
    providerCounts[d.provider] = (providerCounts[d.provider] || 0) + 1;
    if (!latestUpdate || new Date(d.fetchedAt) > new Date(latestUpdate)) latestUpdate = d.fetchedAt;
  }

  return {
    skillsDemand: aggregatedDemand,
    targetRoleContext: latestReadiness?.targetLabel || null,
    dataBasis: {
      totalJobsAnalyzed: totalDataset,
      discoveredFeedJobs: discovered.length,
      savedInboxJobs: userOpps.length,
      providers: Object.entries(providerCounts).map(([name, cnt]) => ({ name, count: cnt })),
      lastUpdatedAt: latestUpdate || new Date(),
      scopeDisclaimer: 'Skill demand aggregates your saved Job Inbox + sampled public discovery feeds. It reflects available postings rather than global hiring volume.'
    }
  };
}

module.exports = {
  refreshDiscoveredJobsFeed,
  getDiscoveredRecommendations,
  importDiscoveredJobToInbox,
  getMarketIntelligence
};
