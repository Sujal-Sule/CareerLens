import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  Check,
  Clock,
  Code,
  ExternalLink,
  FileText,
  GitBranch,
  GraduationCap,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud
} from 'lucide-react';
import GitHubConnectorPanel from '../components/GitHubConnectorPanel';
import EmailConnectorPanel from '../components/EmailConnectorPanel';
import PaginationControls from '../components/PaginationControls';
import StudentSkillGraph from '../components/StudentSkillGraph';
import { ProfileSkeleton } from '../components/Skeletons';
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  isWorkspaceCacheFresh,
  setWorkspaceCache
} from '../utils/workspaceCache';

const PROJECTS_PER_PAGE = 5;

const PROFILE_TABS = [
  { id: 'All', label: 'Overview' },
  { id: 'Skills', label: 'Skills & Evidence' },
  { id: 'Projects', label: 'Projects' },
  { id: 'GitHub', label: 'GitHub' },
  { id: 'Email', label: 'Email Ingestion' },
  { id: 'Education', label: 'Education' },
  { id: 'Experience', label: 'Experience' }
];

const Profile = () => {
  const token = localStorage.getItem('token');
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCache = getWorkspaceCache('profile', token)?.data || null;

  const [profile, setProfile] = useState(
    () => initialCache?.profile || { headline: '', targetRoles: [], education: [], experience: [] }
  );
  const [projects, setProjects] = useState(() => initialCache?.projects || []);
  const [skills, setSkills] = useState(() => initialCache?.skills || []);
  const [sourceDocuments, setSourceDocuments] = useState(() => initialCache?.sourceDocuments || []);
  const [skillGraph, setSkillGraph] = useState(() => initialCache?.skillGraph || null);
  const [selectedSkillId, setSelectedSkillId] = useState(() => {
    const cachedSkills = initialCache?.skills || [];
    return cachedSkills.length > 0 ? cachedSkills[0]._id : null;
  });
  const [isSyncingGraph, setIsSyncingGraph] = useState(false);
  const [loading, setLoading] = useState(() => !initialCache);
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && tabParam.toLowerCase() === 'github') return 'GitHub';
    if (tabParam && tabParam.toLowerCase() === 'email') return 'Email';
    return 'All';
  });
  const [githubInitialBanner, setGithubInitialBanner] = useState(() => {
    const ghParam = searchParams.get('github');
    if (ghParam === 'connected') {
      return {
        type: 'success',
        text: 'GitHub authorized cleanly. Syncing repositories and technology evidence...'
      };
    }
    if (ghParam === 'error') {
      return {
        type: 'error',
        text: searchParams.get('message') || 'GitHub authorization failed.'
      };
    }
    return null;
  });
  const [emailInitialBanner, setEmailInitialBanner] = useState(() => {
    const conn = searchParams.get('emailConnector');
    const st = searchParams.get('status');
    if (!conn || !st) return null;
    const label = conn === 'outlook' ? 'Outlook' : 'Gmail';
    if (st === 'connected') {
      return {
        type: 'success',
        text: `${label} authorized cleanly. You can now browse or sync job & placement emails.`
      };
    }
    if (st === 'error') {
      return {
        type: 'error',
        text: searchParams.get('message') || `${label} authorization failed.`
      };
    }
    return null;
  });
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [newExp, setNewExp] = useState({ company: '', title: '', description: '' });
  const [newEdu, setNewEdu] = useState({ institution: '', degree: '', field: '', year: '', score: '' });
  const [newSkill, setNewSkill] = useState({ name: '', evidenceKind: 'CLAIMED', description: '', activityDate: '', verified: false });
  const [newProj, setNewProj] = useState({ title: '', technologies: '', description: '', repositoryUrl: '' });
  const [showAddSkill, setShowAddSkill] = useState(false);
  const [showAddProj, setShowAddProj] = useState(false);
  const [projectsPage, setProjectsPage] = useState(1);
  const [isUploading, setIsUploading] = useState(false);
  const leftPaneRef = useRef(null);
  const [leftPaneHeight, setLeftPaneHeight] = useState(0);
  const [isWideSplit, setIsWideSplit] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1081px)').matches
  );

  const orderedProjects = useMemo(() => {
    const manualFirst = [];
    const githubSynced = [];
    for (const proj of projects) {
      if (proj.source === 'GITHUB_SYNC') githubSynced.push(proj);
      else manualFirst.push(proj);
    }
    return [...manualFirst, ...githubSynced];
  }, [projects]);

  const totalProjectPages = Math.max(1, Math.ceil(orderedProjects.length / PROJECTS_PER_PAGE));
  const safeProjectsPage = Math.min(projectsPage, totalProjectPages);
  const pagedProjects = useMemo(() => {
    const start = (safeProjectsPage - 1) * PROJECTS_PER_PAGE;
    return orderedProjects.slice(start, start + PROJECTS_PER_PAGE);
  }, [orderedProjects, safeProjectsPage]);

  const fetchSkillGraph = useCallback(async (signal) => {
    try {
      const res = await fetch('http://localhost:3000/api/evidence/graph', {
        headers: { Authorization: `Bearer ${token}` },
        signal
      });
      const data = await res.json();
      if (data.success) {
        setSkillGraph(data);
        if (data.skills) {
          setSkills(data.skills);
          setSelectedSkillId((prev) => {
            if (prev && data.skills.some((s) => String(s._id) === String(prev))) return prev;
            return data.skills.length > 0 ? data.skills[0]._id : null;
          });
        }
        if (data.projects && data.projects.length > 0) {
          setProjects(data.projects);
        }
        const prev = getWorkspaceCache('profile', token)?.data || {};
        setWorkspaceCache('profile', {
          ...prev,
          skillGraph: data,
          skills: data.skills || prev.skills || [],
          projects: data.projects && data.projects.length > 0 ? data.projects : (prev.projects || [])
        }, token);
      }
    } catch (err) {
      if (err.name !== 'AbortError') console.error(err);
    }
  }, [token]);

  const fetchProfileAndGraph = useCallback(async (signal) => {
    try {
      const [profRes, graphRes] = await Promise.all([
        fetch('http://localhost:3000/api/profile', {
          headers: { Authorization: `Bearer ${token}` },
          signal
        }),
        fetch('http://localhost:3000/api/evidence/graph', {
          headers: { Authorization: `Bearer ${token}` },
          signal
        })
      ]);
      const [profData, graphData] = await Promise.all([profRes.json(), graphRes.json()]);

      const prev = getWorkspaceCache('profile', token)?.data || {};
      let nextProfile = prev.profile || { headline: '', targetRoles: [], education: [], experience: [] };
      let nextDocs = prev.sourceDocuments || [];
      let nextSkills = prev.skills || [];
      let nextProjects = prev.projects || [];
      let nextGraph = prev.skillGraph || null;

      if (profData.success && profData.profile) {
        nextProfile = {
          headline: profData.profile.headline || '',
          targetRoles: profData.profile.targetRoles || [],
          education: profData.profile.education || [],
          experience: profData.profile.experience || []
        };
        nextDocs = profData.sourceDocuments || [];
        setProfile(nextProfile);
        setSourceDocuments(nextDocs);
      }

      if (graphData.success) {
        nextGraph = graphData;
        nextSkills = graphData.skills || profData?.skills || [];
        nextProjects = (graphData.projects && graphData.projects.length > 0)
          ? graphData.projects
          : (profData?.projects && profData.projects.length > 0 ? profData.projects : profData?.profile?.projects || []);
        setSkillGraph(nextGraph);
        setSkills(nextSkills);
        setProjects(nextProjects);
        setSelectedSkillId((prevId) => {
          if (prevId && nextSkills.some((s) => String(s._id) === String(prevId))) return prevId;
          return nextSkills.length > 0 ? nextSkills[0]._id : null;
        });
      } else if (profData.success) {
        nextProjects = profData.projects && profData.projects.length > 0
          ? profData.projects
          : profData.profile?.projects || [];
        nextSkills = profData.skills || [];
        setProjects(nextProjects);
        setSkills(nextSkills);
      }

      if (profData.success || graphData.success) {
        setWorkspaceCache('profile', {
          profile: nextProfile,
          sourceDocuments: nextDocs,
          skills: nextSkills,
          projects: nextProjects,
          skillGraph: nextGraph
        }, token);
      }
    } catch (err) {
      if (err.name !== 'AbortError') console.error(err);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    if (isWorkspaceCacheFresh('profile', token)) {
      return undefined;
    }
    const controller = new AbortController();
    fetchProfileAndGraph(controller.signal);
    return () => controller.abort();
  }, [fetchProfileAndGraph, token]);

  useEffect(() => {
    const handleEvidenceUpdate = () => {
      fetchProfileAndGraph();
    };
    window.addEventListener('careerlens:evidence_updated', handleEvidenceUpdate);
    window.addEventListener('careerlens:processing_completed', handleEvidenceUpdate);
    return () => {
      window.removeEventListener('careerlens:evidence_updated', handleEvidenceUpdate);
      window.removeEventListener('careerlens:processing_completed', handleEvidenceUpdate);
    };
  }, [fetchProfileAndGraph]);

  useEffect(() => {
    if (searchParams.has('github') || searchParams.has('message')) {
      const next = new URLSearchParams(searchParams);
      next.delete('github');
      next.delete('message');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleGitHubSynced = useCallback(async () => {
    invalidateWorkspaceCache(['profile', 'dashboard', 'jobs:', 'jobDetail:']);
    await fetchProfileAndGraph();
  }, [fetchProfileAndGraph]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1081px)');
    const onChange = (e) => setIsWideSplit(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const el = leftPaneRef.current;
    if (!el || activeTab !== 'All' || !isWideSplit) {
      return undefined;
    }
    const updateHeight = () => {
      setLeftPaneHeight(Math.round(el.getBoundingClientRect().height));
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, isWideSplit, loading]);

  const handleSyncGraph = async () => {
    setIsSyncingGraph(true);
    try {
      const res = await fetch('http://localhost:3000/api/evidence/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setSkillGraph(data);
        setSkills(data.skills || []);
        if (data.projects) setProjects(data.projects);
        const prev = getWorkspaceCache('profile', token)?.data || {};
        setWorkspaceCache('profile', {
          ...prev,
          skillGraph: data,
          skills: data.skills || [],
          projects: data.projects || prev.projects || []
        }, token);
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSyncingGraph(false);
    }
  };

  const handleAddSkillEvidence = async (e) => {
    e.preventDefault();
    if (!newSkill.name.trim()) return;
    try {
      const res = await fetch('http://localhost:3000/api/evidence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          skillName: newSkill.name.trim(),
          evidenceKind: newSkill.evidenceKind,
          description: newSkill.description.trim() || undefined,
          activityDate: newSkill.activityDate || undefined,
          verified: newSkill.verified
        })
      });
      const data = await res.json();
      if (data.success) {
        setNewSkill({ name: '', evidenceKind: 'CLAIMED', description: '', activityDate: '', verified: false });
        setShowAddSkill(false);
        await fetchSkillGraph();
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
        if (data.skill?._id) setSelectedSkillId(data.skill._id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateEvidence = async (evidenceId, updates) => {
    try {
      const res = await fetch(`http://localhost:3000/api/evidence/${evidenceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(updates)
      });
      const data = await res.json();
      if (data.success) {
        await fetchSkillGraph();
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteEvidence = async (evidenceId) => {
    try {
      const res = await fetch(`http://localhost:3000/api/evidence/${evidenceId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        await fetchSkillGraph();
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddProject = async (e) => {
    e.preventDefault();
    if (!newProj.title.trim()) return;
    const techs = newProj.technologies.split(',').map((t) => t.trim()).filter(Boolean);
    try {
      const res = await fetch('http://localhost:3000/api/profile/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: newProj.title.trim(),
          description: newProj.description.trim(),
          repositoryUrl: newProj.repositoryUrl.trim(),
          technologies: techs
        })
      });
      const data = await res.json();
      if (data.success) {
        setNewProj({ title: '', technologies: '', description: '', repositoryUrl: '' });
        setShowAddProj(false);
        await fetchProfileAndGraph();
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteProject = async (projectId) => {
    if (!projectId) return;
    try {
      const res = await fetch(`http://localhost:3000/api/profile/projects/${projectId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        await fetchProfileAndGraph();
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveProfile = async (updatedProfileObj = profile) => {
    try {
      await fetch('http://localhost:3000/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify(updatedProfileObj)
      });
      const prev = getWorkspaceCache('profile', token)?.data || {};
      setWorkspaceCache('profile', { ...prev, profile: updatedProfileObj }, token);
      invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddExp = (e) => {
    e.preventDefault();
    const updated = { ...profile, experience: [...profile.experience, newExp] };
    setProfile(updated);
    setNewExp({ company: '', title: '', description: '' });
    handleSaveProfile(updated);
  };

  const handleAddEdu = (e) => {
    e.preventDefault();
    const updated = { ...profile, education: [...profile.education, newEdu] };
    setProfile(updated);
    setNewEdu({ institution: '', degree: '', field: '', year: '', score: '' });
    handleSaveProfile(updated);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append('resume', file);
    try {
      const uploadRes = await fetch('http://localhost:3000/api/profile/resume', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const uploadData = await uploadRes.json().catch(() => ({}));
      if (!uploadRes.ok || !uploadData?.success) {
        throw new Error(uploadData?.error || uploadData?.message || 'Resume upload failed');
      }
      const targetDocId = uploadData?.documentId ? String(uploadData.documentId) : null;

      let completed = false;
      for (let attempt = 0; attempt < 14; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const statusRes = await fetch('http://localhost:3000/api/profile', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const statusData = await statusRes.json();
        if (statusData.success && Array.isArray(statusData.sourceDocuments)) {
          setSourceDocuments(statusData.sourceDocuments);
          const matchedDoc = targetDocId
            ? statusData.sourceDocuments.find((doc) => String(doc._id) === targetDocId)
            : statusData.sourceDocuments[0];
          const docStatus = matchedDoc?.processingStatus || matchedDoc?.status;
          if (docStatus === 'COMPLETED' || docStatus === 'FAILED') {
            completed = true;
            break;
          }
        }
      }

      if (!completed) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      await fetchProfileAndGraph();
      invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
    } catch (err) {
      console.error(err);
    } finally {
      e.target.value = '';
      setIsUploading(false);
    }
  };

  const formatDate = (val) => (val ? new Date(val).toLocaleDateString() : 'N/A');

  const selectedSkillNode =
    (skillGraph?.skills || []).find((s) => String(s._id) === String(selectedSkillId)) ||
    skills.find((s) => String(s._id) === String(selectedSkillId)) ||
    null;

  const hasUploadedResume = sourceDocuments.length > 0;
  const latestResume = hasUploadedResume ? sourceDocuments[0] : null;
  const isOverview = activeTab === 'All';

  const getTabCount = (id) => {
    if (id === 'Skills') return skills.length;
    if (id === 'Projects') return projects.length;
    if (id === 'Education') return profile.education.length;
    if (id === 'Experience') return profile.experience.length;
    return null;
  };

  if (loading) return <ProfileSkeleton />;

  const renderBasicDetails = () => (
    <section className="ws-pane-block" aria-labelledby="heading-basic-info">
      <div className="cl-section-header" style={{ marginBottom: '2px' }}>
        <h2 id="heading-basic-info" className="cl-section-title">
          Headline &amp; Target Roles
        </h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div>
          <label htmlFor="profile-headline" className="cl-field-label">Professional Headline</label>
          <input
            id="profile-headline"
            type="text"
            className="cl-input"
            placeholder="e.g. Final Year CS Student • Full-Stack Developer"
            value={profile.headline}
            onChange={(e) => setProfile({ ...profile, headline: e.target.value })}
          />
        </div>

        <div>
          <label htmlFor="profile-roles" className="cl-field-label">Target Roles (comma separated)</label>
          <input
            id="profile-roles"
            type="text"
            className="cl-input"
            placeholder="e.g. Full-Stack Developer, Backend Engineer"
            value={profile.targetRoles.join(', ')}
            onChange={(e) =>
              setProfile({
                ...profile,
                targetRoles: e.target.value.split(',').map((r) => r.trim()).filter(Boolean)
              })
            }
          />
          {profile.targetRoles.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
              {profile.targetRoles.map((role, idx) => (
                <span key={idx} className="cl-tag">
                  {role}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );

  const renderEducation = () => (
    <section className="ws-pane-block" aria-labelledby="heading-education">
      <div className="cl-section-header" style={{ marginBottom: '2px' }}>
        <h2 id="heading-education" className="cl-section-title">
          <GraduationCap size={16} color="var(--accent-status)" aria-hidden="true" />
          Education
        </h2>
        <span className="cl-section-meta">{profile.education.length} entries</span>
      </div>

      {profile.education.length === 0 ? (
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
          No education parsed yet. Upload your resume or add entries below.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {profile.education.map((edu, i) => (
            <div key={i} className="ws-flat-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div style={{ minInlineSize: 0 }}>
                <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {edu.degree || 'Degree'}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {edu.institution}
                </div>
                {edu.field && (
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-status)', marginTop: '3px', fontWeight: 500 }}>
                    {edu.field}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {edu.score && (
                  <span className="cl-badge cl-badge-neutral">{edu.score}</span>
                )}
                {edu.year && (
                  <span className="cl-badge cl-badge-neutral">{edu.year}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleAddEdu} style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid var(--ws-border-soft)', paddingTop: '14px' }}>
        <span className="cl-field-label" style={{ marginBottom: 0 }}>Add Education</span>
        <input
          type="text"
          className="cl-input"
          placeholder="Degree or level (e.g. B.Tech, Class X)"
          required
          value={newEdu.degree}
          onChange={(e) => setNewEdu({ ...newEdu, degree: e.target.value })}
        />
        <input
          type="text"
          className="cl-input"
          placeholder="Institution"
          required
          value={newEdu.institution}
          onChange={(e) => setNewEdu({ ...newEdu, institution: e.target.value })}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
          <input
            type="text"
            className="cl-input"
            placeholder="Field of study"
            value={newEdu.field}
            onChange={(e) => setNewEdu({ ...newEdu, field: e.target.value })}
          />
          <input
            type="text"
            className="cl-input"
            placeholder="Years (e.g. 2023 - 2027)"
            value={newEdu.year}
            onChange={(e) => setNewEdu({ ...newEdu, year: e.target.value })}
          />
          <input
            type="text"
            className="cl-input"
            placeholder="CGPA / % (e.g. CGPA 7.87 or 85%)"
            value={newEdu.score}
            onChange={(e) => setNewEdu({ ...newEdu, score: e.target.value })}
          />
        </div>
        <button type="submit" className="cl-btn cl-btn-secondary" style={{ alignSelf: 'flex-start' }}>
          <Plus size={14} aria-hidden="true" /> Add Education
        </button>
      </form>
    </section>
  );

  const renderSkillsAndGraph = () => (
    <section className="ws-pane-block profile-skill-pane" aria-labelledby="heading-skill-graph" style={{ gap: '16px' }}>
      <div className="cl-section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 id="heading-skill-graph" className="cl-section-title">
            <Code size={16} color="var(--accent-status)" aria-hidden="true" />
            Skill &amp; Evidence Graph
          </h2>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Inspect evidence strength, recency, and project relationships across verified skills.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleSyncGraph}
            disabled={isSyncingGraph}
            className="cl-btn cl-btn-sm cl-btn-secondary"
          >
            <RefreshCw size={13} className={isSyncingGraph ? 'animate-spin' : ''} aria-hidden="true" />
            {isSyncingGraph ? 'Syncing...' : 'Sync Graph'}
          </button>
          <button
            type="button"
            onClick={() => setShowAddSkill((v) => !v)}
            className="cl-btn cl-btn-sm cl-btn-primary"
          >
            <Plus size={13} aria-hidden="true" /> Add Skill / Evidence
          </button>
        </div>
      </div>

      {showAddSkill && (
        <form onSubmit={handleAddSkillEvidence} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: '8px' }}>
            <input
              type="text"
              className="cl-input"
              placeholder="Skill name (e.g. React.js, Docker, Python)"
              required
              value={newSkill.name}
              onChange={(e) => setNewSkill({ ...newSkill, name: e.target.value })}
            />
            <select
              className="cl-select"
              value={newSkill.evidenceKind}
              onChange={(e) => setNewSkill({ ...newSkill, evidenceKind: e.target.value })}
            >
              <option value="CLAIMED">Self-Reported Claim</option>
              <option value="OBSERVED">Observed Practice</option>
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: '8px' }}>
            <input
              type="text"
              className="cl-input"
              placeholder="Supporting evidence description (optional)"
              value={newSkill.description}
              onChange={(e) => setNewSkill({ ...newSkill, description: e.target.value })}
            />
            <input
              type="date"
              className="cl-input"
              title="Activity date (optional)"
              value={newSkill.activityDate}
              onChange={(e) => setNewSkill({ ...newSkill, activityDate: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={newSkill.verified}
                onChange={(e) => setNewSkill({ ...newSkill, verified: e.target.checked })}
              />
              User confirmed
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" onClick={() => setShowAddSkill(false)} className="cl-btn cl-btn-sm cl-btn-ghost">
                Cancel
              </button>
              <button type="submit" className="cl-btn cl-btn-sm cl-btn-primary">
                Add to Graph
              </button>
            </div>
          </div>
        </form>
      )}

      {skills.length > 0 && (
        <StudentSkillGraph
          skills={skills}
          projects={projects}
          studentName="You"
          selectedSkillId={selectedSkillId}
          onSelectSkill={(skillId) => setSelectedSkillId(skillId)}
        />
      )}

      {skills.length === 0 ? (
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
          No skills recorded yet. Upload your resume or add a skill above to populate your evidence graph.
        </p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {skills.map((skill) => {
            const isSelected = String(skill._id) === String(selectedSkillId);
            const levelTag = skill.evidenceLevel === 'DEMONSTRATED'
              ? 'DEM'
              : skill.evidenceLevel === 'OBSERVED'
              ? 'OBS'
              : skill.evidenceLevel === 'NONE'
              ? 'NO EV'
              : 'CLM';
            return (
              <button
                key={skill._id}
                type="button"
                onClick={() => setSelectedSkillId(skill._id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  minBlockSize: '30px',
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: isSelected ? '1px solid var(--accent-primary)' : '1px solid var(--ws-chip-border)',
                  background: isSelected ? 'var(--accent-primary)' : 'var(--ws-chip-bg)',
                  color: isSelected ? 'var(--text-on-dark)' : 'var(--text-primary)',
                  fontSize: '0.78rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit'
                }}
              >
                <span>{skill.name}</span>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    padding: '1px 5px',
                    borderRadius: '3px',
                    background: isSelected ? 'rgba(255, 255, 255, 0.18)' : 'var(--ws-band-bg)',
                    color: isSelected ? 'var(--text-on-dark)' : 'var(--text-secondary)',
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {skill.confidenceScore ?? 50}%
                </span>
                <span
                  style={{
                    fontSize: '0.64rem',
                    fontWeight: 700,
                    letterSpacing: '0.02em',
                    color: isSelected
                      ? 'rgba(255, 255, 255, 0.85)'
                      : skill.evidenceLevel === 'OBSERVED'
                      ? 'var(--accent-status)'
                      : skill.evidenceLevel === 'DEMONSTRATED'
                      ? 'var(--status-success-text)'
                      : 'var(--text-muted)'
                  }}
                >
                  {levelTag}
                </span>
                {skill.hasContradiction && (
                  <AlertTriangle size={12} color={isSelected ? 'var(--text-on-dark)' : 'var(--status-warn-text)'} aria-label="Contradiction flagged" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {selectedSkillNode && (
        <div className="ws-subsurface profile-selected-skill" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {selectedSkillNode.name}
                </h3>
                {selectedSkillNode.category && (
                  <span className="cl-badge cl-badge-neutral">{selectedSkillNode.category}</span>
                )}
                <span className={`cl-badge ${selectedSkillNode.evidenceLevel === 'DEMONSTRATED' ? 'cl-badge-success' : selectedSkillNode.evidenceLevel === 'OBSERVED' ? 'cl-badge-accent' : 'cl-badge-neutral'}`}>
                  {selectedSkillNode.evidenceLevel || 'CLAIMED'}
                </span>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={12} aria-hidden="true" /> Latest Activity: {formatDate(selectedSkillNode.latestActivityAt)}
                </span>
                <span>Method: {selectedSkillNode.highestVerificationMethod || 'NONE'}</span>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>
                {selectedSkillNode.confidenceScore ?? 0}%
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Confidence
              </div>
            </div>
          </div>

          {selectedSkillNode.hasContradiction && (
            <div className="cl-banner warn" style={{ padding: '8px 12px', fontSize: '0.78rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <AlertTriangle size={14} color="var(--status-warn-text)" aria-hidden="true" />
                {selectedSkillNode.contradictionNote || 'Conflicting evidence flagged — confidence reduced until resolved.'}
              </span>
            </div>
          )}

          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', padding: '8px 10px', background: 'var(--bg-surface)', border: '1px solid var(--line-subtle)', borderRadius: '6px' }}>
            {selectedSkillNode.evidenceLevel === 'DEMONSTRATED'
              ? 'Supported by graded assessment or interview performance alongside profile records.'
              : selectedSkillNode.evidenceLevel === 'OBSERVED'
              ? 'Supported by project or repository activity. Indicates practical usage rather than formal assessment mastery.'
              : selectedSkillNode.evidenceLevel === 'NONE'
              ? 'No active supporting evidence remains for this skill.'
              : 'Based only on claimed resume or self-reported entries. Add project usage or complete an assessment to raise confidence.'}
          </div>

          <div className="profile-evidence-wrap">
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '6px' }}>
              Evidence Records ({(selectedSkillNode.evidence || []).length})
            </div>
            {(!selectedSkillNode.evidence || selectedSkillNode.evidence.length === 0) ? (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No linked evidence records.</div>
            ) : (
              <div className="ws-evidence-scroll">
                {selectedSkillNode.evidence.map((ev) => (
                  <div
                    key={ev._id}
                    style={{
                      padding: '10px 12px',
                      background: 'var(--bg-surface)',
                      border: ev.status === 'CONFLICTED' ? '1px solid var(--status-warn-border)' : '1px solid var(--line-subtle)',
                      borderRadius: '8px',
                      fontSize: '0.78rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '5px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ev.title || ev.sourceType}</span>
                        {ev.metadata?.repoUrl && (
                          <a
                            href={ev.metadata.repoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="dash-text-link"
                            style={{ fontSize: '0.72rem' }}
                          >
                            Source <ExternalLink size={10} aria-hidden="true" />
                          </a>
                        )}
                        <span className="cl-badge cl-badge-neutral">{ev.sourceType} &bull; {ev.evidenceKind}</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {formatDate(ev.activityDate)}
                        </span>
                        <span className="cl-badge cl-badge-neutral">
                          Str {Math.round((ev.strength || 0) * 100)}% &bull; Conf {Math.round((ev.confidence || 0) * 100)}%
                        </span>
                        {ev.isOutdatedByAge && ev.status === 'ACTIVE' && (
                          <span className="cl-badge cl-badge-warn">Aged (&gt;2y)</span>
                        )}
                        {ev.verified && (
                          <span className="cl-badge cl-badge-success">
                            <ShieldCheck size={11} aria-hidden="true" /> Verified
                          </span>
                        )}
                        {ev.status !== 'ACTIVE' && (
                          <span className="cl-badge cl-badge-warn">{ev.status}</span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => handleUpdateEvidence(ev._id, { verified: !ev.verified })}
                          className="cl-btn cl-btn-xs cl-btn-secondary"
                        >
                          {ev.verified ? 'Unverify' : 'Verify'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateEvidence(ev._id, {
                              status: ev.status === 'CONFLICTED' ? 'ACTIVE' : 'CONFLICTED',
                              contradictionNote: ev.status === 'CONFLICTED' ? '' : 'Flagged as conflicting or inaccurate by user.'
                            })
                          }
                          className="cl-btn cl-btn-xs cl-btn-secondary"
                          style={{ color: 'var(--status-warn-text)' }}
                        >
                          {ev.status === 'CONFLICTED' ? 'Clear Conflict' : 'Flag Conflict'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateEvidence(ev._id, {
                              status: ev.status === 'OUTDATED' ? 'ACTIVE' : 'OUTDATED'
                            })
                          }
                          className="cl-btn cl-btn-xs cl-btn-ghost"
                        >
                          {ev.status === 'OUTDATED' ? 'Mark Fresh' : 'Outdated'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEvidence(ev._id)}
                          aria-label="Remove evidence item"
                          title="Remove evidence item"
                          className="cl-icon-btn danger"
                          style={{ inlineSize: '26px', blockSize: '26px' }}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {ev.description && (
                      <p style={{ color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>{ev.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedSkillNode.relatedSkills && selectedSkillNode.relatedSkills.length > 0 && (
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <GitBranch size={12} aria-hidden="true" /> Related Skills in Graph
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {selectedSkillNode.relatedSkills.map((rel, idx) => (
                  <span key={idx} className="cl-tag" style={{ background: 'var(--bg-surface)', fontSize: '0.74rem' }}>
                    {rel.canonical} ({Math.round(rel.weight * 100)}%) &bull; {rel.studentHasSkill ? `${rel.studentConfidence}% yours` : 'Not tracked'}
                  </span>
                ))}
              </div>
            </div>
          )}

          {selectedSkillNode.requiredByJobs && selectedSkillNode.requiredByJobs.length > 0 && (
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '6px' }}>
                Required By Tracked Opportunities ({selectedSkillNode.requiredByJobs.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {selectedSkillNode.requiredByJobs.map((job, idx) => (
                  <span key={idx} className="cl-badge cl-badge-warn">
                    {job.title} ({job.company}) &bull; {job.importance}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );

  const renderProjects = () => (
    <section className="ws-pane-block" aria-labelledby="heading-projects">
      <div className="cl-section-header" style={{ marginBottom: '2px' }}>
        <h2 id="heading-projects" className="cl-section-title">
          <Briefcase size={16} color="var(--accent-status)" aria-hidden="true" />
          Projects
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="cl-section-meta">{projects.length} tracked</span>
          <button
            type="button"
            onClick={() => setActiveTab('GitHub')}
            className="cl-btn cl-btn-sm cl-btn-ghost"
          >
            <GitBranch size={13} aria-hidden="true" /> GitHub Sync
          </button>
          <button
            type="button"
            onClick={() => setShowAddProj((v) => !v)}
            className="cl-btn cl-btn-sm cl-btn-secondary"
          >
            <Plus size={13} aria-hidden="true" /> Add Project
          </button>
        </div>
      </div>

      {showAddProj && (
        <form onSubmit={handleAddProject} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <input
            type="text"
            className="cl-input"
            placeholder="Project title"
            required
            value={newProj.title}
            onChange={(e) => setNewProj({ ...newProj, title: e.target.value })}
          />
          <input
            type="text"
            className="cl-input"
            placeholder="Technologies (comma separated: React, Node.js, PostgreSQL)"
            required
            value={newProj.technologies}
            onChange={(e) => setNewProj({ ...newProj, technologies: e.target.value })}
          />
          <input
            type="text"
            className="cl-input"
            placeholder="Project description (what you built)"
            value={newProj.description}
            onChange={(e) => setNewProj({ ...newProj, description: e.target.value })}
          />
          <input
            type="text"
            className="cl-input"
            placeholder="Repository or Demo URL (optional)"
            value={newProj.repositoryUrl}
            onChange={(e) => setNewProj({ ...newProj, repositoryUrl: e.target.value })}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" onClick={() => setShowAddProj(false)} className="cl-btn cl-btn-sm cl-btn-ghost">
              Cancel
            </button>
            <button type="submit" className="cl-btn cl-btn-sm cl-btn-primary">
              Save Project &amp; Update Graph
            </button>
          </div>
        </form>
      )}

      {orderedProjects.length === 0 ? (
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
          No projects parsed yet. Upload your resume or add projects to build observed evidence.
        </p>
      ) : (
        <div
          style={{
            border: '1px solid var(--ws-border)',
            borderRadius: '10px',
            overflow: 'hidden',
            backgroundColor: 'var(--bg-surface)'
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', paddingInline: '14px' }}>
            {pagedProjects.map((proj, i) => (
              <div key={proj._id || i} className="ws-flat-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{proj.title}</span>
                    {proj.source === 'GITHUB_SYNC' && (
                      <span className="cl-badge cl-badge-accent" style={{ fontSize: '0.68rem' }}>
                        <GitBranch size={10} aria-hidden="true" /> GitHub
                      </span>
                    )}
                    {proj.repositoryUrl && (
                      <a
                        href={proj.repositoryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="dash-text-link"
                        style={{ fontSize: '0.75rem' }}
                      >
                        Repo <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  {proj._id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProject(proj._id)}
                      aria-label={`Delete project ${proj.title}`}
                      title="Delete project and associated evidence"
                      className="cl-icon-btn danger"
                      style={{ inlineSize: '28px', blockSize: '28px' }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
                {proj.description && (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45, marginBottom: '8px' }}>
                    {proj.description}
                  </p>
                )}
                {proj.technologies && proj.technologies.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {proj.technologies.map((t, idx) => (
                      <span key={idx} className="cl-tag" style={{ fontSize: '0.74rem' }}>
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <PaginationControls
            currentPage={safeProjectsPage}
            totalItems={orderedProjects.length}
            pageSize={PROJECTS_PER_PAGE}
            onPageChange={setProjectsPage}
            itemLabel="projects"
          />
        </div>
      )}
    </section>
  );

  const renderExperience = () => (
    <section className="ws-pane-block" aria-labelledby="heading-experience">
      <div className="cl-section-header" style={{ marginBottom: '2px' }}>
        <h2 id="heading-experience" className="cl-section-title">
          <Briefcase size={16} color="var(--accent-status)" aria-hidden="true" />
          Experience
        </h2>
        <span className="cl-section-meta">{profile.experience.length} entries</span>
      </div>

      {profile.experience.length === 0 ? (
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
          No formal work experience parsed. You can record internships or roles below.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {profile.experience.map((exp, i) => (
            <div key={i} className="ws-flat-item">
              <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{exp.title}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{exp.company}</div>
              {exp.description && (
                <p style={{ fontSize: '0.8rem', marginTop: '6px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {exp.description}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleAddExp} style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid var(--ws-border-soft)', paddingTop: '14px' }}>
        <span className="cl-field-label" style={{ marginBottom: 0 }}>Add Experience</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
          <input
            type="text"
            className="cl-input"
            placeholder="Company"
            required
            value={newExp.company}
            onChange={(e) => setNewExp({ ...newExp, company: e.target.value })}
          />
          <input
            type="text"
            className="cl-input"
            placeholder="Title / Role"
            required
            value={newExp.title}
            onChange={(e) => setNewExp({ ...newExp, title: e.target.value })}
          />
        </div>
        <input
          type="text"
          className="cl-input"
          placeholder="Description (optional)"
          value={newExp.description}
          onChange={(e) => setNewExp({ ...newExp, description: e.target.value })}
        />
        <button type="submit" className="cl-btn cl-btn-secondary" style={{ alignSelf: 'flex-start' }}>
          <Plus size={14} aria-hidden="true" /> Add Experience
        </button>
      </form>
    </section>
  );

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PROFILE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + PROFILE_TABS.length) % PROFILE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = PROFILE_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setActiveTab(PROFILE_TABS[nextIdx].id);
      const buttons = e.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
      buttons?.[nextIdx]?.focus();
    }
  };

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <span className="cl-kicker">Profile &amp; Skill Graph</span>
          <h1 className="cl-title">Professional Profile</h1>
          <p className="cl-subtitle">
            Manage resume credentials, projects, education, and skill evidence across CareerLens.
          </p>
        </div>

        <div className="cl-header-actions">
          <div className="ws-resume-pill">
            <span className="ws-resume-icon" aria-hidden="true">
              <FileText size={14} />
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', minInlineSize: 0 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                Resume Import
              </span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', maxInlineSize: '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {hasUploadedResume ? latestResume?.filename || 'Resume uploaded' : 'PDF, DOCX or TXT'}
              </span>
            </div>
            <label
              htmlFor="resume-upload"
              className="cl-btn cl-btn-sm cl-btn-secondary"
              style={{ margin: 0, pointerEvents: isUploading ? 'none' : 'auto' }}
            >
              <UploadCloud size={13} className={isUploading ? 'animate-spin' : ''} aria-hidden="true" />
              {isUploading ? 'Parsing...' : hasUploadedResume ? 'Update Resume' : 'Upload Resume'}
            </label>
            <input
              id="resume-upload"
              type="file"
              accept=".pdf,.docx,.txt"
              style={{ display: 'none' }}
              disabled={isUploading}
              onChange={handleFileUpload}
            />
          </div>

          <button
            type="button"
            onClick={() => handleSaveProfile()}
            className="cl-btn cl-btn-primary"
          >
            {saveSuccess ? <Check size={15} aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
            {saveSuccess ? 'Saved' : 'Save Changes'}
          </button>
        </div>
      </header>

      {skillGraph?.summary && (
        <section aria-label="Skill profile summary" className="ws-metrics-strip">
          <div className="ws-metric-cell">
            <span className="cl-metric-label">Total Skills</span>
            <span className="cl-metric-value">{skillGraph.summary.totalSkills}</span>
            <span className="cl-metric-sub">{projects.length} tracked projects</span>
          </div>
          <div className="ws-metric-cell">
            <span className="cl-metric-label">Claimed Only</span>
            <span className="cl-metric-value">{skillGraph.summary.claimedOnlyCount}</span>
            <span className="cl-metric-sub">Resume &amp; self-reported</span>
          </div>
          <div className="ws-metric-cell">
            <span className="cl-metric-label">Project Observed</span>
            <span className="cl-metric-value" style={{ color: 'var(--accent-status)' }}>
              {skillGraph.summary.observedCount}
            </span>
            <span className="cl-metric-sub">Backed by artifacts</span>
          </div>
          <div className="ws-metric-cell">
            <span className="cl-metric-label">Avg Confidence</span>
            <span className="cl-metric-value">{skillGraph.summary.averageConfidence}%</span>
            <span className="cl-metric-sub">Graph-weighted score</span>
          </div>
        </section>
      )}

      <div className="ws-tabs-band">
        <div className="ws-tabs-row" role="tablist" aria-label="Profile sections">
          {PROFILE_TABS.map((tab, idx) => {
            const count = getTabCount(tab.id);
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`ws-tab ${isSelected ? 'active' : ''}`}
              >
                <span>{tab.label}</span>
                {count !== null && <span className="ws-tab-count">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {isOverview ? (
        <div className="ws-split-shell profile-split">
          <div ref={leftPaneRef} className="ws-split-secondary" style={{ alignSelf: 'start' }}>
            {renderBasicDetails()}
            {renderEducation()}
            {renderProjects()}
            {renderExperience()}
          </div>
          <div
            className={`ws-split-primary ${isWideSplit && leftPaneHeight > 0 ? 'profile-primary-matched' : ''}`}
            style={isWideSplit && leftPaneHeight > 0 ? { height: `${leftPaneHeight}px`, maxHeight: `${leftPaneHeight}px` } : undefined}
          >
            {renderSkillsAndGraph()}
          </div>
        </div>
      ) : (
        <div className="ws-single-pane" style={{ padding: 0 }}>
          {activeTab === 'Skills' && renderSkillsAndGraph()}
          {activeTab === 'Projects' && renderProjects()}
          {activeTab === 'GitHub' && (
            <GitHubConnectorPanel
              token={token}
              onRepositoriesSynced={handleGitHubSynced}
              initialBanner={githubInitialBanner}
              onClearInitialBanner={() => setGithubInitialBanner(null)}
            />
          )}
          {activeTab === 'Email' && (
            <EmailConnectorPanel
              token={token}
              initialBanner={emailInitialBanner}
              onClearInitialBanner={() => setEmailInitialBanner(null)}
            />
          )}
          {activeTab === 'Education' && renderEducation()}
          {activeTab === 'Experience' && renderExperience()}
        </div>
      )}
    </div>
  );
};

export default Profile;
