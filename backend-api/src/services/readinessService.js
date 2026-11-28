const crypto = require('crypto');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const Project = require('../models/Project');
const StudentProfile = require('../models/StudentProfile');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const SourceDocument = require('../models/SourceDocument');
const ReadinessResult = require('../models/ReadinessResult');
const ReadinessSnapshot = require('../models/ReadinessSnapshot');
const eventBus = require('./eventBus');

const IMPORTANCE_WEIGHT = {
  MUST_HAVE: 3.0,
  IMPORTANT: 2.0,
  NICE_TO_HAVE: 1.0
};

const LEVEL_STRENGTH_FACTOR = {
  DEMONSTRATED: 1.0,
  OBSERVED: 0.78,
  CLAIMED: 0.38,
  NONE: 0
};

const COVERAGE_FACTOR = {
  STRONG: 1.0,
  WEAK: 0.7,
  CONFLICTED: 0.4,
  MISSING: 0
};

const SKILL_ALIASES = {
  'express.js': 'Express',
  express: 'Express',
  'rest api': 'REST API Development',
  'rest apis': 'REST API Development',
  'restful apis': 'REST API Development',
  'node.js': 'Node.js',
  nodejs: 'Node.js',
  reactjs: 'React',
  'react.js': 'React',
  nextjs: 'Next.js',
  dsa: 'Data Structures & Algorithms',
  'data structures': 'Data Structures & Algorithms',
  'data structures and algorithms': 'Data Structures & Algorithms',
  'scikit learn': 'Scikit-Learn',
  postgres: 'PostgreSQL',
  tailwind: 'Tailwind CSS',
  'tailwind css': 'Tailwind CSS'
};

const SKILL_PREREQUISITES = {
  CSS: ['HTML'],
  JavaScript: [],
  TypeScript: ['JavaScript'],
  React: ['HTML', 'CSS', 'JavaScript'],
  'Next.js': ['JavaScript', 'React'],
  Redux: ['JavaScript', 'React'],
  'Tailwind CSS': ['CSS'],
  'Node.js': ['JavaScript'],
  Express: ['JavaScript', 'Node.js', 'REST API Development'],
  NestJS: ['TypeScript', 'Node.js', 'REST API Development'],
  FastAPI: ['Python', 'REST API Development'],
  Flask: ['Python'],
  Django: ['Python', 'SQL'],
  'Spring Boot': ['Java', 'REST API Development', 'SQL'],
  GraphQL: ['REST API Development'],
  Microservices: ['REST API Development', 'Docker'],
  'System Design': ['REST API Development', 'SQL'],
  MongoDB: [],
  PostgreSQL: ['SQL'],
  MySQL: ['SQL'],
  Redis: [],
  Docker: ['Linux', 'Git'],
  Kubernetes: ['Docker', 'Linux'],
  'CI/CD': ['Git'],
  'Scikit-Learn': ['Python', 'NumPy', 'Pandas'],
  PyTorch: ['Python', 'NumPy'],
  TensorFlow: ['Python', 'NumPy'],
  Jest: ['JavaScript']
};

const TARGET_ROLE_PROFILES = [
  {
    key: 'full-stack-developer',
    label: 'Full-Stack Developer',
    matchKeywords: ['full stack', 'full-stack', 'mern', 'web developer'],
    summary: 'End-to-end web engineering across frontend UI, backend APIs, data persistence, and deployment.',
    requirements: [
      { skillName: 'JavaScript', category: 'Programming Language', importance: 'MUST_HAVE' },
      { skillName: 'React', category: 'Frontend Framework', importance: 'MUST_HAVE' },
      { skillName: 'Node.js', category: 'Backend Runtime', importance: 'MUST_HAVE' },
      { skillName: 'Express', category: 'Backend Framework', importance: 'MUST_HAVE' },
      { skillName: 'REST API Development', category: 'API & Architecture', importance: 'MUST_HAVE' },
      { skillName: 'SQL', category: 'Database', importance: 'IMPORTANT' },
      { skillName: 'MongoDB', category: 'Database', importance: 'IMPORTANT' },
      { skillName: 'TypeScript', category: 'Programming Language', importance: 'IMPORTANT' },
      { skillName: 'Git', category: 'Tools & Workflow', importance: 'IMPORTANT' },
      { skillName: 'Docker', category: 'DevOps & Cloud', importance: 'NICE_TO_HAVE' },
      { skillName: 'Jest', category: 'Testing & Tools', importance: 'NICE_TO_HAVE' }
    ]
  },
  {
    key: 'software-engineer',
    label: 'Software Engineer / SDE',
    matchKeywords: ['software engineer', 'software developer', 'sde', 'swe'],
    summary: 'Core computer science foundations, production code quality, APIs, databases, and scalable architecture.',
    requirements: [
      { skillName: 'Data Structures & Algorithms', category: 'Core CS & Architecture', importance: 'MUST_HAVE' },
      { skillName: 'Git', category: 'Tools & Workflow', importance: 'MUST_HAVE' },
      { skillName: 'SQL', category: 'Database', importance: 'MUST_HAVE' },
      { skillName: 'REST API Development', category: 'API & Architecture', importance: 'MUST_HAVE' },
      { skillName: 'Python', category: 'Programming Language', importance: 'IMPORTANT' },
      { skillName: 'JavaScript', category: 'Programming Language', importance: 'IMPORTANT' },
      { skillName: 'System Design', category: 'Core CS & Architecture', importance: 'IMPORTANT' },
      { skillName: 'Docker', category: 'DevOps & Cloud', importance: 'NICE_TO_HAVE' },
      { skillName: 'CI/CD', category: 'DevOps & Cloud', importance: 'NICE_TO_HAVE' },
      { skillName: 'Communication', category: 'Soft Skills', importance: 'NICE_TO_HAVE' }
    ]
  },
  {
    key: 'backend-engineer',
    label: 'Backend Engineer',
    matchKeywords: ['backend', 'api engineer', 'server', 'distributed'],
    summary: 'Service design, relational and NoSQL data modeling, caching, authentication, and container operations.',
    requirements: [
      { skillName: 'REST API Development', category: 'API & Architecture', importance: 'MUST_HAVE' },
      { skillName: 'SQL', category: 'Database', importance: 'MUST_HAVE' },
      { skillName: 'PostgreSQL', category: 'Database', importance: 'MUST_HAVE' },
      { skillName: 'Node.js', category: 'Backend Runtime', importance: 'IMPORTANT' },
      { skillName: 'Python', category: 'Programming Language', importance: 'IMPORTANT' },
      { skillName: 'MongoDB', category: 'Database', importance: 'IMPORTANT' },
      { skillName: 'Redis', category: 'Database', importance: 'IMPORTANT' },
      { skillName: 'Docker', category: 'DevOps & Cloud', importance: 'IMPORTANT' },
      { skillName: 'System Design', category: 'Core CS & Architecture', importance: 'IMPORTANT' },
      { skillName: 'Linux', category: 'DevOps & Cloud', importance: 'NICE_TO_HAVE' },
      { skillName: 'Git', category: 'Tools & Workflow', importance: 'NICE_TO_HAVE' }
    ]
  },
  {
    key: 'frontend-engineer',
    label: 'Frontend Engineer',
    matchKeywords: ['frontend', 'front-end', 'ui engineer', 'react developer'],
    summary: 'Accessible semantic markup, responsive styling, stateful React/TypeScript UIs, and automated UI testing.',
    requirements: [
      { skillName: 'HTML', category: 'Frontend Core', importance: 'MUST_HAVE' },
      { skillName: 'CSS', category: 'Frontend Core', importance: 'MUST_HAVE' },
      { skillName: 'JavaScript', category: 'Programming Language', importance: 'MUST_HAVE' },
      { skillName: 'React', category: 'Frontend Framework', importance: 'MUST_HAVE' },
      { skillName: 'TypeScript', category: 'Programming Language', importance: 'IMPORTANT' },
      { skillName: 'Next.js', category: 'Frontend Framework', importance: 'IMPORTANT' },
      { skillName: 'Tailwind CSS', category: 'Frontend Framework', importance: 'NICE_TO_HAVE' },
      { skillName: 'Jest', category: 'Testing & Tools', importance: 'NICE_TO_HAVE' },
      { skillName: 'Git', category: 'Tools & Workflow', importance: 'NICE_TO_HAVE' }
    ]
  },
  {
    key: 'python-backend-developer',
    label: 'Python / FastAPI Developer',
    matchKeywords: ['python', 'fastapi', 'django', 'flask'],
    summary: 'Typed Python web services, REST endpoints, SQL/ORM modeling, async workers, and containerized delivery.',
    requirements: [
      { skillName: 'Python', category: 'Programming Language', importance: 'MUST_HAVE' },
      { skillName: 'FastAPI', category: 'Backend Framework', importance: 'MUST_HAVE' },
      { skillName: 'REST API Development', category: 'API & Architecture', importance: 'MUST_HAVE' },
      { skillName: 'SQL', category: 'Database', importance: 'MUST_HAVE' },
      { skillName: 'PostgreSQL', category: 'Database', importance: 'IMPORTANT' },
      { skillName: 'Docker', category: 'DevOps & Cloud', importance: 'IMPORTANT' },
      { skillName: 'Redis', category: 'Database', importance: 'NICE_TO_HAVE' },
      { skillName: 'Git', category: 'Tools & Workflow', importance: 'NICE_TO_HAVE' },
      { skillName: 'Linux', category: 'DevOps & Cloud', importance: 'NICE_TO_HAVE' }
    ]
  },
  {
    key: 'ml-ai-engineer',
    label: 'AI / ML Engineer',
    matchKeywords: ['machine learning', 'ml', 'ai', 'data scientist', 'deep learning'],
    summary: 'Data manipulation, model training/evaluation pipelines, Python services, and reproducible experimentation.',
    requirements: [
      { skillName: 'Python', category: 'Programming Language', importance: 'MUST_HAVE' },
      { skillName: 'NumPy', category: 'Data & AI', importance: 'MUST_HAVE' },
      { skillName: 'Pandas', category: 'Data & AI', importance: 'MUST_HAVE' },
      { skillName: 'Scikit-Learn', category: 'Data & AI', importance: 'MUST_HAVE' },
      { skillName: 'SQL', category: 'Database', importance: 'IMPORTANT' },
      { skillName: 'FastAPI', category: 'Backend Framework', importance: 'IMPORTANT' },
      { skillName: 'PyTorch', category: 'Data & AI', importance: 'NICE_TO_HAVE' },
      { skillName: 'Docker', category: 'DevOps & Cloud', importance: 'NICE_TO_HAVE' },
      { skillName: 'Git', category: 'Tools & Workflow', importance: 'NICE_TO_HAVE' }
    ]
  }
];

const SKILL_GUIDE = {
  JavaScript: {
    hours: 10,
    projectIdea: 'Build an interactive browser utility (async fetch, local persistence, debounced search) with modular ES modules.',
    resources: ['MDN JavaScript Guide', 'JavaScript.info Async & Closures']
  },
  TypeScript: {
    hours: 8,
    projectIdea: 'Migrate an existing React or Node module to strict TypeScript interfaces and discriminated unions.',
    resources: ['TypeScript Handbook', 'Total TypeScript Beginners']
  },
  React: {
    hours: 12,
    projectIdea: 'Create a data-driven dashboard view with custom hooks, accessible forms, and optimistic mutations.',
    resources: ['React Official Docs (react.dev)', 'State Management Patterns']
  },
  'Next.js': {
    hours: 10,
    projectIdea: 'Build a full-stack SSR/App Router app with server actions and metadata routes.',
    resources: ['Next.js App Router Docs', 'Next.js Learn Course']
  },
  'Node.js': {
    hours: 10,
    projectIdea: 'Implement a streaming file or webhook processing service with error handling and environment config.',
    resources: ['Node.js Official Guides', 'Async & Streams Deep Dive']
  },
  Express: {
    hours: 8,
    projectIdea: 'Build a layered Express REST API with JWT middleware, validation, and rate limiting.',
    resources: ['Express Routing & Middleware Docs', 'REST Error Handling Best Practices']
  },
  FastAPI: {
    hours: 8,
    projectIdea: 'Create a Pydantic-validated FastAPI microservice with OpenAPI docs and async endpoints.',
    resources: ['FastAPI Official Tutorial', 'Pydantic v2 Validation Guide']
  },
  'REST API Development': {
    hours: 8,
    projectIdea: 'Design versioned REST endpoints with pagination, filtering, status codes, and OpenAPI specs.',
    resources: ['HTTP Semantics & REST Design', 'Postman API Testing Collections']
  },
  SQL: {
    hours: 10,
    projectIdea: 'Design a normalized multi-table schema with joins, aggregations, indexes, and query explain plans.',
    resources: ['PostgreSQL Tutorial', 'SQLBolt Interactive Exercises']
  },
  PostgreSQL: {
    hours: 8,
    projectIdea: 'Model relational entities with foreign keys, composite indexes, and transactional migrations.',
    resources: ['PostgreSQL Indexing Guide', 'Use The Index, Luke']
  },
  MongoDB: {
    hours: 7,
    projectIdea: 'Build aggregation pipelines and indexed compound queries backed by Mongoose schemas.',
    resources: ['MongoDB University M001', 'Aggregation Pipeline Quick Reference']
  },
  Redis: {
    hours: 5,
    projectIdea: 'Implement response caching and a background job queue using Redis data structures.',
    resources: ['Redis University RU101', 'BullMQ Queue Patterns']
  },
  Docker: {
    hours: 7,
    projectIdea: 'Containerize frontend + API services with multi-stage Dockerfiles and Docker Compose.',
    resources: ['Docker Get Started Guide', 'Multi-stage Build Best Practices']
  },
  'Data Structures & Algorithms': {
    hours: 16,
    projectIdea: 'Solve 25 targeted tree, graph, sliding-window, and DP problems while documenting time/space tradeoffs.',
    resources: ['NeetCode 150 Roadmap', 'Big-O & Graph Traversal Drills']
  },
  'System Design': {
    hours: 12,
    projectIdea: 'Write architecture notes (caching, queues, sharding, SLAs) for one of your own deployed projects.',
    resources: ['System Design Primer', 'Scaling Web Services Case Studies']
  },
  Git: {
    hours: 4,
    projectIdea: 'Maintain clean feature branches, squash/rebase workflows, and pull-request changelogs on GitHub.',
    resources: ['Pro Git Book', 'Learn Git Branching']
  },
  Jest: {
    hours: 6,
    projectIdea: 'Add unit and integration test suites covering API handlers and edge cases with mocks.',
    resources: ['Jest Getting Started', 'Testing Library Patterns']
  },
  Python: {
    hours: 10,
    projectIdea: 'Build a CLI or typed service package using pytest, dataclasses, and structured logging.',
    resources: ['Real Python Tutorials', 'Official Python 3 Docs']
  }
};

function canonicalizeName(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const mapped = SKILL_ALIASES[clean.toLowerCase()];
  return mapped || clean;
}

function daysSince(dateVal, now = new Date()) {
  if (!dateVal) return null;
  const ms = now.getTime() - new Date(dateVal).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round(ms / (1000 * 60 * 60 * 24)));
}

function computeFreshnessFactor(recencyDays) {
  if (recencyDays === null || recencyDays === undefined) return 0.55;
  if (recencyDays <= 365) return 1.0;
  if (recencyDays <= 730) return 0.85;
  if (recencyDays <= 1095) return 0.65;
  return 0.45;
}

function getPrerequisiteDepth(skillName, visited = new Set()) {
  if (visited.has(skillName)) return 0;
  const nextVisited = new Set(visited);
  nextVisited.add(skillName);
  const prereqs = SKILL_PREREQUISITES[skillName] || [];
  if (prereqs.length === 0) return 0;
  return 1 + Math.max(...prereqs.map((p) => getPrerequisiteDepth(p, nextVisited)));
}

function getAllRoleProfiles(profile) {
  const userTargetRoles = (profile?.targetRoles || []).map((r) => String(r).toLowerCase());
  return TARGET_ROLE_PROFILES.map((role) => {
    const matchesUserTarget = userTargetRoles.some((tr) =>
      role.matchKeywords.some((kw) => tr.includes(kw)) || tr.includes(role.label.toLowerCase())
    );
    return {
      key: role.key,
      label: role.label,
      summary: role.summary,
      requirementCount: role.requirements.length,
      matchesUserTarget
    };
  });
}

function resolveDefaultTarget(profile, opportunities) {
  const roles = getAllRoleProfiles(profile);
  const preferredRole = roles.find((r) => r.matchesUserTarget);
  if (preferredRole) {
    return { targetType: 'ROLE_PROFILE', targetKey: preferredRole.key };
  }
  const completedOpp = (opportunities || []).find((o) => !o.archived && o.processingStatus === 'COMPLETED');
  if (completedOpp) {
    return { targetType: 'OPPORTUNITY', targetKey: String(completedOpp._id) };
  }
  return { targetType: 'ROLE_PROFILE', targetKey: TARGET_ROLE_PROFILES[0].key };
}

function normalizeImportance(raw) {
  const val = String(raw || '').toUpperCase();
  if (val === 'MUST_HAVE' || val === 'REQUIRED' || val === 'CORE') return 'MUST_HAVE';
  if (val === 'NICE_TO_HAVE' || val === 'PREFERRED' || val === 'BONUS') return 'NICE_TO_HAVE';
  return 'IMPORTANT';
}

function buildTargetSpecification({ targetType, targetKey, opportunity, matchResult }) {
  if (targetType === 'OPPORTUNITY' && opportunity) {
    const reqs = [];
    const seen = new Set();

    const pushReq = (skillName, category, importance) => {
      const canonical = canonicalizeName(skillName);
      if (!canonical) return;
      const lower = canonical.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      reqs.push({
        skillName: canonical,
        category: category || 'Technical',
        importance: normalizeImportance(importance)
      });
    };

    for (const r of opportunity.requirements || []) {
      pushReq(r.canonicalSkill || r.skill, r.category, r.importance);
    }
    if (reqs.length === 0) {
      for (const sk of opportunity.normalizedSkills || opportunity.skills || []) {
        pushReq(sk, 'Technical', 'MUST_HAVE');
      }
    }

    return {
      targetType: 'OPPORTUNITY',
      targetKey: String(opportunity._id),
      targetLabel: `${opportunity.title || 'Opportunity'}${opportunity.company ? ` @ ${opportunity.company}` : ''}`,
      requirements: reqs,
      jobMatchScoreComparison: matchResult && typeof matchResult.overallScore === 'number'
        ? matchResult.overallScore
        : null,
      semanticMatchMap: new Map(
        (matchResult?.semanticMatches || [])
          .filter((sm) => sm.userOverride !== 'REJECTED')
          .map((sm) => [canonicalizeName(sm.requiredSkill).toLowerCase(), sm])
      )
    };
  }

  const profileDef =
    TARGET_ROLE_PROFILES.find((r) => r.key === targetKey) || TARGET_ROLE_PROFILES[0];

  return {
    targetType: 'ROLE_PROFILE',
    targetKey: profileDef.key,
    targetLabel: profileDef.label,
    requirements: profileDef.requirements,
    jobMatchScoreComparison: null,
    semanticMatchMap: new Map()
  };
}

function buildSourceSignature({ skills, projects, opportunities, targetType, targetKey }) {
  const sigObj = {
    targetType,
    targetKey,
    skills: (skills || [])
      .map((s) => ({
        name: s.name,
        level: s.evidenceLevel,
        score: s.confidenceScore,
        conflicted: Boolean(s.hasContradiction),
        count: s.evidenceSummary?.totalCount || 0,
        latest: s.latestActivityAt ? new Date(s.latestActivityAt).toISOString().slice(0, 10) : ''
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    projectCount: (projects || []).length,
    oppSignatures: (opportunities || [])
      .filter((o) => !o.archived)
      .map((o) => `${o._id}:${o.processingStatus}:${(o.requirements || []).length}`)
      .sort()
  };
  return crypto.createHash('sha256').update(JSON.stringify(sigObj)).digest('hex').slice(0, 16);
}

function getSkillStatusForName(skillName, skillByLower, semanticMatchMap) {
  const canonical = canonicalizeName(skillName);
  const direct = skillByLower.get(canonical.toLowerCase());
  if (direct && (direct.evidenceLevel !== 'NONE' || (direct.evidenceSummary?.totalCount || 0) > 0)) {
    return { skill: direct, matchType: 'EXACT' };
  }
  const sem = semanticMatchMap?.get(canonical.toLowerCase());
  if (sem) {
    const matchedDoc = skillByLower.get(canonicalizeName(sem.matchedCanonical || sem.matchedSkill).toLowerCase());
    if (matchedDoc) {
      return { skill: matchedDoc, matchType: 'SEMANTIC', semanticScore: sem.score, isUncertain: sem.isUncertain };
    }
  }
  return { skill: null, matchType: 'NONE' };
}

function buildPrioritizedRoadmap({ requirementsBreakdown, skillByLower, existingSteps = [] }) {
  const existingByKey = new Map(existingSteps.map((st) => [st.stepKey, st]));
  const gapRequirements = requirementsBreakdown.filter((r) => r.status !== 'STRONG');
  const gapNameSet = new Set(gapRequirements.map((r) => r.skillName.toLowerCase()));

  const unlockCount = {};
  for (const r of gapRequirements) {
    for (const prereq of r.prerequisites || []) {
      const k = prereq.toLowerCase();
      unlockCount[k] = (unlockCount[k] || 0) + 1;
    }
  }

  const extraPrereqsToAdd = new Map();
  for (const r of gapRequirements) {
    if (r.status === 'MISSING') {
      for (const prereq of r.blockingPrerequisites || []) {
        if (!gapNameSet.has(prereq.toLowerCase()) && !extraPrereqsToAdd.has(prereq.toLowerCase())) {
          extraPrereqsToAdd.set(prereq.toLowerCase(), {
            skillName: prereq,
            category: 'Foundation',
            importance: 'IMPORTANT',
            weight: 2.0,
            prerequisites: SKILL_PREREQUISITES[prereq] || [],
            blockingPrerequisites: [],
            status: 'MISSING',
            evidenceLevel: 'NONE',
            confidenceScore: 0,
            isFoundationPrerequisite: true,
            unlockedFor: r.skillName
          });
        }
      }
    }
  }

  const candidateItems = [...gapRequirements, ...extraPrereqsToAdd.values()];

  candidateItems.sort((a, b) => {
    const depthA = getPrerequisiteDepth(a.skillName);
    const depthB = getPrerequisiteDepth(b.skillName);
    const aUnblocksB = (b.prerequisites || []).some((p) => p.toLowerCase() === a.skillName.toLowerCase());
    const bUnblocksA = (a.prerequisites || []).some((p) => p.toLowerCase() === b.skillName.toLowerCase());
    if (aUnblocksB && !bUnblocksA) return -1;
    if (bUnblocksA && !aUnblocksB) return 1;

    const scoreA =
      (a.isFoundationPrerequisite ? 22 : 0) +
      (IMPORTANCE_WEIGHT[a.importance] || 2) * 14 +
      (unlockCount[a.skillName.toLowerCase()] || 0) * 12 +
      (a.status === 'CONFLICTED' ? 14 : a.status === 'MISSING' ? 10 : 4) -
      depthA * 3;
    const scoreB =
      (b.isFoundationPrerequisite ? 22 : 0) +
      (IMPORTANCE_WEIGHT[b.importance] || 2) * 14 +
      (unlockCount[b.skillName.toLowerCase()] || 0) * 12 +
      (b.status === 'CONFLICTED' ? 14 : b.status === 'MISSING' ? 10 : 4) -
      depthB * 3;
    return scoreB - scoreA;
  });

  return candidateItems.map((item, idx) => {
    const skillName = item.skillName;
    const guide = SKILL_GUIDE[skillName] || {
      hours: item.status === 'MISSING' ? 8 : 5,
      projectIdea: `Build a small focused repository or feature demonstrating ${skillName} with clear README documentation.`,
      resources: [`Official ${skillName} documentation`, `Hands-on ${skillName} mini-project`]
    };

    let actionType = 'LEARN_FOUNDATION';
    let title = `Learn & Apply ${skillName}`;
    let description = `You currently lack indexed evidence for ${skillName}. Build foundational fluency and ship a small verifiable artifact.`;

    if (item.isFoundationPrerequisite) {
      actionType = 'LEARN_FOUNDATION';
      title = `Prerequisite Foundation: ${skillName}`;
      description = `Recommended foundation before ${item.unlockedFor}. Complete core concepts and a starter build first.`;
    } else if (item.status === 'CONFLICTED') {
      actionType = 'RESOLVE_CONFLICT';
      title = `Resolve Evidence Conflict for ${skillName}`;
      description = `Review flagged contradictions on ${skillName} and back it with clean project or GitHub evidence.`;
    } else if (item.isOutdated) {
      actionType = 'REFRESH_STALE';
      title = `Refresh Aged Evidence: ${skillName}`;
      description = `Latest activity for ${skillName} is over 2 years old. Ship or update a recent repository to refresh recency.`;
    } else if (item.status === 'WEAK') {
      actionType = 'VERIFY_EVIDENCE';
      title = `Verify ${skillName} with Project Proof`;
      description = `Currently ${item.evidenceLevel === 'CLAIMED' ? 'claimed only' : 'low-confidence'} (${item.confidenceScore}%). Apply ${skillName} in a tracked project or GitHub repo.`;
    } else if ((item.blockingPrerequisites || []).length === 0) {
      actionType = 'BUILD_PROJECT';
    }

    const prereqs = item.prerequisites || SKILL_PREREQUISITES[skillName] || [];
    const blockingPrereqs = prereqs.filter((p) => {
      const found = skillByLower.get(p.toLowerCase());
      return !found || found.evidenceLevel === 'NONE';
    });

    const stepKey = `${actionType.toLowerCase()}:${skillName.toLowerCase()}`;
    const prev = existingByKey.get(stepKey);

    const priority =
      item.status === 'CONFLICTED' || (item.importance === 'MUST_HAVE' && item.status === 'MISSING')
        ? 'CRITICAL'
        : item.importance === 'MUST_HAVE' || item.isFoundationPrerequisite
          ? 'HIGH'
          : item.importance === 'IMPORTANT'
            ? 'MEDIUM'
            : 'LOW';

    const reasonParts = [`Role importance: ${item.importance.replace(/_/g, ' ')}`];
    if (blockingPrereqs.length > 0) {
      reasonParts.push(`Requires foundation in ${blockingPrereqs.join(', ')}`);
    } else if ((unlockCount[skillName.toLowerCase()] || 0) > 0) {
      reasonParts.push(`Unlocks ${unlockCount[skillName.toLowerCase()]} downstream requirement(s)`);
    }
    if (item.status === 'MISSING') reasonParts.push('No profile/GitHub evidence yet');
    else if (item.status === 'WEAK') reasonParts.push(`Current confidence ${item.confidenceScore}% (${item.evidenceLevel})`);

    const status = prev?.status || (prev?.completed ? 'COMPLETED' : 'TODO');

    return {
      stepKey,
      stepOrder: idx + 1,
      title,
      description,
      skillName,
      priority,
      reason: reasonParts.join(' · '),
      actionType,
      prerequisites: prereqs,
      prerequisitesMet: blockingPrereqs.length === 0,
      projectIdea: guide.projectIdea,
      suggestedResources: guide.resources,
      estimatedHours: guide.hours,
      status,
      completed: status === 'COMPLETED',
      completedAt: prev?.completedAt || null,
      notes: prev?.notes || ''
    };
  });
}

async function createSnapshotIfMeaningful(userId, readinessDoc, triggerReason) {
  const lastSnap = await ReadinessSnapshot.findOne({ user: userId }).sort({ recordedAt: -1 });
  const now = new Date();
  const completedSteps = (readinessDoc.roadmap || []).filter((s) => s.completed).length;
  const totalSteps = (readinessDoc.roadmap || []).length;
  const metCount = (readinessDoc.requirementsBreakdown || []).filter((r) => r.status === 'STRONG').length;

  const sameTarget = lastSnap && lastSnap.targetKey === readinessDoc.activeTargetKey;
  const scoreChanged = !lastSnap || Math.abs(lastSnap.overallReadinessScore - readinessDoc.overallReadinessScore) >= 1;
  const completedChanged = !lastSnap || lastSnap.completedRoadmapSteps !== completedSteps;
  const metChanged = !lastSnap || lastSnap.metRequirementsCount !== metCount;
  const minsSinceLast = lastSnap ? (now.getTime() - new Date(lastSnap.recordedAt).getTime()) / 60000 : 999;

  const isMeaningfulProgress =
    triggerReason === 'ROADMAP_PROGRESS' ? (completedChanged || scoreChanged || metChanged) : false;

  if (!lastSnap || !sameTarget || scoreChanged || completedChanged || metChanged || isMeaningfulProgress || minsSinceLast >= 30) {
    await ReadinessSnapshot.create({
      user: userId,
      targetType: readinessDoc.activeTargetType,
      targetKey: readinessDoc.activeTargetKey,
      targetLabel: readinessDoc.activeTargetLabel,
      overallReadinessScore: readinessDoc.overallReadinessScore,
      coverageScore: readinessDoc.dimensions?.coverageScore || 0,
      evidenceStrengthScore: readinessDoc.dimensions?.evidenceStrengthScore || 0,
      freshnessScore: readinessDoc.dimensions?.freshnessScore || 0,
      uncertaintyScore: readinessDoc.dimensions?.uncertaintyScore || 0,
      metRequirementsCount: metCount,
      totalRequirementsCount: (readinessDoc.requirementsBreakdown || []).length,
      completedRoadmapSteps: completedSteps,
      totalRoadmapSteps: totalSteps,
      triggerReason,
      recordedAt: now
    });
  }
}

async function evaluateReadiness(userId, options = {}) {
  const prefetched = options.prefetched || null;
  const [profile, skills, projects, resumeDocs, opportunities, existingReadiness] = prefetched
    ? [
        prefetched.profile,
        prefetched.skills,
        prefetched.projects,
        prefetched.resumeDocs,
        prefetched.opportunities,
        prefetched.existingReadiness
      ]
    : await Promise.all([
        StudentProfile.findOne({ user: userId }),
        Skill.find({ user: userId }),
        Project.find({ user: userId }),
        SourceDocument.find({ user: userId, documentType: 'RESUME' }),
        Opportunity.find({ user: userId }).sort({ updatedAt: -1 }),
        ReadinessResult.findOne({ user: userId })
      ]);

  const evalResult = await _computeAndPersistReadiness({
    userId,
    profile,
    skills,
    projects,
    resumeDocs,
    opportunities,
    existingReadiness,
    options
  });
  return evalResult;
}

async function _computeAndPersistReadiness({
  userId,
  profile,
  skills,
  projects,
  resumeDocs,
  opportunities,
  existingReadiness,
  options = {}
}) {

  let targetType = options.targetType;
  let targetKey = options.targetKey;
  if (!targetType || !targetKey) {
    if (existingReadiness?.activeTargetType && existingReadiness?.activeTargetKey) {
      targetType = existingReadiness.activeTargetType;
      targetKey = existingReadiness.activeTargetKey;
    } else {
      const def = resolveDefaultTarget(profile, opportunities);
      targetType = def.targetType;
      targetKey = def.targetKey;
    }
  }

  let selectedOpportunity = null;
  let matchResult = null;
  if (targetType === 'OPPORTUNITY') {
    selectedOpportunity = opportunities.find((o) => String(o._id) === String(targetKey)) || null;
    if (!selectedOpportunity) {
      const def = resolveDefaultTarget(profile, opportunities);
      targetType = def.targetType;
      targetKey = def.targetKey;
      selectedOpportunity = targetType === 'OPPORTUNITY'
        ? opportunities.find((o) => String(o._id) === String(targetKey))
        : null;
    }
    if (selectedOpportunity) {
      matchResult = await MatchResult.findOne({ user: userId, opportunity: selectedOpportunity._id });
    }
  }

  const targetSpec = buildTargetSpecification({
    targetType,
    targetKey,
    opportunity: selectedOpportunity,
    matchResult
  });

  const skillByLower = new Map();
  for (const sk of skills) {
    skillByLower.set(canonicalizeName(sk.name).toLowerCase(), sk);
    skillByLower.set(sk.name.toLowerCase(), sk);
  }

  const now = new Date();
  let totalWeight = 0;
  let weightedCoverage = 0;
  let weightedStrength = 0;
  let weightedFreshness = 0;
  let coveredWeight = 0;
  let weightedUncertainty = 0;
  let techWeight = 0;
  let techScoreSum = 0;

  const requirementsBreakdown = [];

  for (const req of targetSpec.requirements) {
    const weight = IMPORTANCE_WEIGHT[req.importance] || 2.0;
    totalWeight += weight;

    const { skill, matchType, semanticScore, isUncertain } = getSkillStatusForName(
      req.skillName,
      skillByLower,
      targetSpec.semanticMatchMap
    );

    const prereqs = SKILL_PREREQUISITES[req.skillName] || [];
    const blockingPrereqs = prereqs.filter((p) => {
      const found = skillByLower.get(p.toLowerCase());
      return !found || found.evidenceLevel === 'NONE';
    });

    if (!skill) {
      weightedUncertainty += weight * 0.9;
      if (req.category !== 'Soft Skills') techWeight += weight;
      requirementsBreakdown.push({
        skillName: req.skillName,
        category: req.category,
        importance: req.importance,
        weight,
        prerequisites: prereqs,
        blockingPrerequisites: blockingPrereqs,
        studentHasSkill: false,
        matchedSkillName: '',
        matchType: 'NONE',
        status: 'MISSING',
        evidenceLevel: 'NONE',
        confidenceScore: 0,
        evidenceCount: 0,
        recencyDays: null,
        isOutdated: false,
        gapPriorityScore: Math.round(weight * 30),
        note: `Missing from your profile (${req.importance.replace(/_/g, ' ').toLowerCase()}).`
      });
      continue;
    }

    const level = skill.evidenceLevel || 'CLAIMED';
    const conf = Number(skill.confidenceScore || 0);
    const recencyDaysVal = daysSince(skill.latestActivityAt, now);
    const isOutdated = recencyDaysVal !== null && recencyDaysVal > 730;
    const isConflicted = Boolean(skill.hasContradiction);

    let status = 'WEAK';
    if (isConflicted) status = 'CONFLICTED';
    else if ((level === 'DEMONSTRATED' || level === 'OBSERVED') && conf >= 65 && !isOutdated && matchType === 'EXACT') {
      status = 'STRONG';
    }

    const covFactor = COVERAGE_FACTOR[status] ?? 0.5;
    const levelFactor = (LEVEL_STRENGTH_FACTOR[level] ?? 0.35) * (matchType === 'SEMANTIC' ? (semanticScore || 0.72) : 1);
    const skillStrength = Math.min(1, levelFactor * 0.65 + (conf / 100) * 0.35);
    const freshness = computeFreshnessFactor(recencyDaysVal);

    let reqUncertainty = 0.12;
    if (isConflicted) reqUncertainty = 0.85;
    else if (level === 'CLAIMED') reqUncertainty = 0.68;
    else if (matchType === 'SEMANTIC' || isUncertain) reqUncertainty = 0.52;
    else if (isOutdated) reqUncertainty = 0.45;
    else if (level === 'OBSERVED' && conf < 75) reqUncertainty = 0.28;
    else if (level === 'DEMONSTRATED') reqUncertainty = 0.06;

    weightedCoverage += weight * covFactor;
    weightedStrength += weight * skillStrength;
    weightedFreshness += weight * freshness;
    coveredWeight += weight;
    weightedUncertainty += weight * reqUncertainty;

    if (req.category !== 'Soft Skills') {
      techWeight += weight;
      techScoreSum += weight * (covFactor * 0.45 + skillStrength * 0.55);
    }

    let note = '';
    if (isConflicted) note = skill.contradictionNote || 'Conflicting evidence flagged.';
    else if (status === 'STRONG') note = `Backed by ${level.toLowerCase()} evidence (${conf}% confidence).`;
    else if (level === 'CLAIMED') note = 'Self-claimed only; add project, GitHub, or assessment evidence.';
    else if (isOutdated) note = `Evidence is aged (${Math.round(recencyDaysVal / 365)}+ years old).`;
    else if (matchType === 'SEMANTIC') note = `Matched via related skill "${skill.name}".`;
    else note = `Partially evidenced (${conf}% confidence).`;

    requirementsBreakdown.push({
      skillName: req.skillName,
      category: req.category,
      importance: req.importance,
      weight,
      prerequisites: prereqs,
      blockingPrerequisites: blockingPrereqs,
      studentHasSkill: true,
      matchedSkillName: skill.name,
      matchType,
      status,
      evidenceLevel: level,
      confidenceScore: conf,
      evidenceCount: skill.evidenceSummary?.totalCount || 0,
      recencyDays: recencyDaysVal,
      isOutdated,
      gapPriorityScore: status === 'STRONG' ? 0 : Math.round(weight * (status === 'CONFLICTED' ? 28 : 16)),
      note
    });
  }

  const coverageScore = totalWeight > 0 ? Math.round((weightedCoverage / totalWeight) * 100) : 0;
  const evidenceStrengthScore = totalWeight > 0 ? Math.round((weightedStrength / totalWeight) * 100) : 0;
  const freshnessScore = coveredWeight > 0 ? Math.round((weightedFreshness / coveredWeight) * 100) : 0;
  const uncertaintyScore = totalWeight > 0 ? Math.round((weightedUncertainty / totalWeight) * 100) : 100;
  const certaintyLabel = uncertaintyScore <= 30 ? 'HIGH' : uncertaintyScore <= 60 ? 'MODERATE' : 'LOW';

  const overallReadinessScore = totalWeight > 0
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(
            coverageScore * 0.35 +
            evidenceStrengthScore * 0.40 +
            freshnessScore * 0.15 +
            (100 - uncertaintyScore) * 0.10
          )
        )
      )
    : 0;

  const technicalScore = techWeight > 0 ? Math.round((techScoreSum / techWeight) * 100) : overallReadinessScore;
  const expCount = (profile?.experience || []).length;
  const eduCount = (profile?.education || []).length;
  const hasResume = (resumeDocs || []).some((d) => d.processingStatus === 'COMPLETED');
  const resumeStrength = Math.min(
    100,
    (profile?.headline ? 20 : 0) +
    (eduCount > 0 ? 20 : 0) +
    (projects.length > 0 ? 25 : 0) +
    (hasResume ? 20 : 0) +
    ((profile?.targetRoles || []).length > 0 ? 15 : 0)
  );
  const behavioralScore = Math.min(
    100,
    30 + (expCount > 0 ? 35 : 0) + (projects.length >= 2 ? 25 : projects.length * 12) + (skills.some((s) => s.category === 'Soft Skills') ? 10 : 0)
  );

  const roadmap = buildPrioritizedRoadmap({
    requirementsBreakdown,
    skillByLower,
    existingSteps: existingReadiness?.roadmap || []
  });

  const strongCount = requirementsBreakdown.filter((r) => r.status === 'STRONG').length;
  const weakCount = requirementsBreakdown.filter((r) => r.status === 'WEAK').length;
  const missingCount = requirementsBreakdown.filter((r) => r.status === 'MISSING').length;
  const conflictedCount = requirementsBreakdown.filter((r) => r.status === 'CONFLICTED').length;

  const explanationParts = [
    `${strongCount} of ${requirementsBreakdown.length} target requirements are backed by strong verified/observed evidence.`
  ];
  if (weakCount > 0) explanationParts.push(`${weakCount} covered skill(s) rely on weak or claimed-only evidence.`);
  if (missingCount > 0) explanationParts.push(`${missingCount} requirement(s) remain uncovered.`);
  if (conflictedCount > 0) explanationParts.push(`${conflictedCount} skill(s) carry flagged conflicts reducing certainty.`);
  if (targetSpec.jobMatchScoreComparison !== null) {
    explanationParts.push(
      `Readiness (${overallReadinessScore}%) measures verified evidence depth and freshness, separate from the job keyword/semantic match score (${targetSpec.jobMatchScoreComparison}%).`
    );
  }

  const sourceSignature = buildSourceSignature({
    skills,
    projects,
    opportunities,
    targetType: targetSpec.targetType,
    targetKey: targetSpec.targetKey
  });

  const readinessDoc = await ReadinessResult.findOneAndUpdate(
    { user: userId },
    {
      user: userId,
      activeTargetType: targetSpec.targetType,
      activeTargetKey: targetSpec.targetKey,
      activeTargetLabel: targetSpec.targetLabel,
      overallReadinessScore,
      dimensions: {
        coverageScore,
        evidenceStrengthScore,
        freshnessScore,
        uncertaintyScore,
        certaintyLabel
      },
      jobMatchScoreComparison: targetSpec.jobMatchScoreComparison,
      categoryScores: {
        technical: technicalScore,
        behavioral: behavioralScore,
        resumeStrength
      },
      explanation: explanationParts.join(' '),
      requirementsBreakdown,
      roadmap,
      sourceSignature,
      lastRecalculatedAt: new Date()
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  await createSnapshotIfMeaningful(userId, readinessDoc, options.triggerReason || 'MANUAL');

  eventBus.emitReadinessUpdated(userId, {
    overallScore: overallReadinessScore,
    activeTargetLabel: targetSpec.targetLabel,
    activeTargetKey: targetSpec.targetKey,
    activeTargetType: targetSpec.targetType
  });

  return readinessDoc;
}

function buildDiagnosisExtras(readiness) {
  const breakdown = readiness?.requirementsBreakdown || [];
  const claimedWeak = breakdown.filter((r) => r.status === 'WEAK');
  const missing = breakdown.filter((r) => r.status === 'MISSING');
  const conflicted = breakdown.filter((r) => r.status === 'CONFLICTED');
  const outdated = breakdown.filter((r) => r.isOutdated);

  const uncertaintyDrivers = [];
  if (claimedWeak.length > 0) {
    uncertaintyDrivers.push({
      key: 'CLAIMED',
      label: `${claimedWeak.length} unverified / weak skill claim(s): ${claimedWeak.slice(0, 4).map((r) => r.skillName).join(', ')}`,
      impact: 'HIGH'
    });
  }
  if (missing.length > 0) {
    uncertaintyDrivers.push({
      key: 'MISSING',
      label: `${missing.length} uncovered target requirement(s): ${missing.slice(0, 4).map((r) => r.skillName).join(', ')}`,
      impact: 'HIGH'
    });
  }
  if (conflicted.length > 0) {
    uncertaintyDrivers.push({
      key: 'CONFLICTED',
      label: `${conflicted.length} conflicted skill evidence flag(s): ${conflicted.map((r) => r.skillName).join(', ')}`,
      impact: 'CRITICAL'
    });
  }
  if (outdated.length > 0) {
    uncertaintyDrivers.push({
      key: 'OUTDATED',
      label: `${outdated.length} aged skill record(s) (>2 years): ${outdated.slice(0, 3).map((r) => r.skillName).join(', ')}`,
      impact: 'MODERATE'
    });
  }

  const assessmentCandidates = [...claimedWeak, ...conflicted].slice(0, 4).map((r) => r.skillName);
  const interviewTopics = breakdown
    .filter((r) => r.status !== 'STRONG' && r.importance === 'MUST_HAVE')
    .slice(0, 4)
    .map((r) => r.skillName);

  return {
    uncertaintyDrivers,
    practiceHooks: {
      assessmentRecommendedFor: assessmentCandidates,
      interviewFocusAreas: interviewTopics,
      partsStatus: 'PLANNED_PARTS_16_17'
    }
  };
}

async function refreshReadinessIfInitialized(userId, options = {}) {
  try {
    const existing = await ReadinessResult.findOne({ user: userId }).select('_id activeTargetType activeTargetKey').lean();
    if (!existing) return null;
    return await evaluateReadiness(userId, {
      targetType: existing.activeTargetType,
      targetKey: existing.activeTargetKey,
      triggerReason: options.triggerReason || 'DATA_CHANGE'
    });
  } catch (err) {
    console.error('Background readiness refresh failed:', err.message);
    return null;
  }
}

async function getReadinessOverview(userId, queryOptions = {}) {
  const [profile, skills, projects, opportunities, existingReadiness] = await Promise.all([
    StudentProfile.findOne({ user: userId }),
    Skill.find({ user: userId }),
    Project.find({ user: userId }),
    Opportunity.find({ user: userId, archived: { $ne: true } }).sort({ updatedAt: -1 }),
    ReadinessResult.findOne({ user: userId })
  ]);

  let readiness = existingReadiness;
  let autoRefreshed = false;

  const requestedNewTarget =
    queryOptions.targetType &&
    queryOptions.targetKey &&
    (!readiness ||
      readiness.activeTargetType !== queryOptions.targetType ||
      readiness.activeTargetKey !== queryOptions.targetKey);

  if (!readiness) {
    readiness = await evaluateReadiness(userId, {
      targetType: queryOptions.targetType,
      targetKey: queryOptions.targetKey,
      triggerReason: 'INITIAL'
    });
    autoRefreshed = true;
  } else if (requestedNewTarget) {
    readiness = await evaluateReadiness(userId, {
      targetType: queryOptions.targetType,
      targetKey: queryOptions.targetKey,
      triggerReason: 'ROLE_CHANGE'
    });
    autoRefreshed = true;
  } else {
    const currentSig = buildSourceSignature({
      skills,
      projects,
      opportunities,
      targetType: readiness.activeTargetType,
      targetKey: readiness.activeTargetKey
    });
    if (readiness.sourceSignature && readiness.sourceSignature !== currentSig) {
      readiness = await evaluateReadiness(userId, {
        targetType: readiness.activeTargetType,
        targetKey: readiness.activeTargetKey,
        triggerReason: 'DATA_CHANGE'
      });
      autoRefreshed = true;
    }
  }

  const snapshots = await ReadinessSnapshot.find({ user: userId })
    .sort({ recordedAt: -1 })
    .limit(12)
    .lean();

  const roleProfiles = getAllRoleProfiles(profile);
  const targetOpportunities = opportunities.map((o) => ({
    id: String(o._id),
    title: o.title || 'Untitled Opportunity',
    company: o.company || '',
    processingStatus: o.processingStatus,
    requirementCount: (o.requirements || []).length || (o.skills || []).length
  }));

  const extras = buildDiagnosisExtras(readiness);

  return {
    readiness,
    isStale: false,
    autoRefreshed,
    ...extras,
    roleProfiles,
    opportunities: targetOpportunities,
    snapshots
  };
}

async function updateRoadmapStep(userId, stepKey, updates = {}) {
  const readiness = await ReadinessResult.findOne({ user: userId });
  if (!readiness) {
    throw new Error('Readiness evaluation not initialized');
  }

  const idx = readiness.roadmap.findIndex((s) => s.stepKey === stepKey);
  if (idx === -1) {
    throw new Error('Roadmap step not found');
  }

  const step = readiness.roadmap[idx];
  const nextStatus = updates.status
    ? updates.status
    : updates.completed === true
      ? 'COMPLETED'
      : updates.completed === false
        ? 'TODO'
        : step.status;

  step.status = ['TODO', 'IN_PROGRESS', 'COMPLETED'].includes(nextStatus) ? nextStatus : step.status;
  step.completed = step.status === 'COMPLETED';
  step.completedAt = step.completed ? (step.completedAt || new Date()) : null;
  if (updates.notes !== undefined) {
    step.notes = String(updates.notes);
  }

  await readiness.save();
  await createSnapshotIfMeaningful(userId, readiness, 'ROADMAP_PROGRESS');

  eventBus.emitReadinessUpdated(userId, {
    roadmapUpdated: true,
    stepKey,
    status: step.status
  });

  const snapshots = await ReadinessSnapshot.find({ user: userId })
    .sort({ recordedAt: -1 })
    .limit(12)
    .lean();

  const extras = buildDiagnosisExtras(readiness);

  return { readiness, snapshots, ...extras };
}

async function evaluateAndGetOverview(userId, options = {}) {
  const [profile, skills, projects, resumeDocs, opportunities, existingReadiness] = await Promise.all([
    StudentProfile.findOne({ user: userId }),
    Skill.find({ user: userId }),
    Project.find({ user: userId }),
    SourceDocument.find({ user: userId, documentType: 'RESUME' }),
    Opportunity.find({ user: userId, archived: { $ne: true } }).sort({ updatedAt: -1 }),
    ReadinessResult.findOne({ user: userId })
  ]);

  const readiness = await evaluateReadiness(userId, {
    ...options,
    prefetched: {
      profile,
      skills,
      projects,
      resumeDocs,
      opportunities,
      existingReadiness
    }
  });

  const snapshots = await ReadinessSnapshot.find({ user: userId })
    .sort({ recordedAt: -1 })
    .limit(12)
    .lean();

  const roleProfiles = getAllRoleProfiles(profile);
  const targetOpportunities = opportunities.map((o) => ({
    id: String(o._id),
    title: o.title || 'Untitled Opportunity',
    company: o.company || '',
    processingStatus: o.processingStatus,
    requirementCount: (o.requirements || []).length || (o.skills || []).length
  }));

  const extras = buildDiagnosisExtras(readiness);

  return {
    readiness,
    isStale: false,
    autoRefreshed: false,
    ...extras,
    roleProfiles,
    opportunities: targetOpportunities,
    snapshots
  };
}

module.exports = {
  TARGET_ROLE_PROFILES,
  SKILL_PREREQUISITES,
  evaluateReadiness,
  evaluateAndGetOverview,
  refreshReadinessIfInitialized,
  getReadinessOverview,
  updateRoadmapStep
};

