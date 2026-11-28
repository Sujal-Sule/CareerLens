import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Target,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ExternalLink,
  Sparkles
} from 'lucide-react';
import { formatShortDate } from '../utils/opportunityHelpers';

const CompatibilityPanel = ({
  matchDetail,
  matchLoading,
  fallbackScore = 0,
  evidenceLookup = {},
  opportunityId = '',
  onRecalculate,
  onMatchOverride,
  onSelectTab
}) => {
  const [filterMode, setFilterMode] = useState('ALL');
  const [expandedCards, setExpandedCards] = useState({});

  const toggleCard = (id) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const canScore = matchDetail ? matchDetail.canScore !== false : false;
  const rawScore = matchDetail?.overallScore ?? fallbackScore ?? 0;
  const displayedScore = matchLoading
    ? '...'
    : matchDetail
    ? (canScore ? `${rawScore}%` : 'N/A')
    : 'N/A';

  const strengths = matchDetail?.strengths || [];
  const weakAreas = matchDetail?.weakAreas || [];
  const semanticMatches = matchDetail?.semanticMatches || [];
  const gaps = matchDetail?.prioritizedGaps || matchDetail?.missingGaps || [];
  const requirementResults = matchDetail?.requirementResults || [];

  const items = [];
  strengths.forEach((st, idx) => {
    items.push({
      id: `str-${idx}-${st.requiredSkill || st.requirement}`,
      type: 'STRENGTH',
      skill: st.requiredSkill || st.requirement,
      importance: st.importance || 'REQUIRED',
      score: st.matchedConfidenceScore || 85,
      evidenceLevel: st.matchedEvidenceLevel || 'OBSERVED',
      explanation: st.explanation,
      matchedCanonical: st.matchedCanonical || st.matchedSkill,
      suggestedAction: null,
      rawItem: st
    });
  });

  weakAreas.forEach((wk, idx) => {
    const isSemantic = wk.gapType === 'SEMANTIC_TRANSFER' || (wk.explanation && wk.explanation.includes('transferable'));
    items.push({
      id: `wk-${idx}-${wk.requiredSkill}`,
      type: 'WEAK',
      skill: wk.requiredSkill,
      importance: wk.importance || 'REQUIRED',
      score: Math.round((wk.score || 0.5) * 100),
      evidenceLevel: isSemantic ? 'SEMANTIC_TRANSFER' : (wk.gapType || 'CLAIMED_ONLY'),
      explanation: wk.explanation,
      matchedCanonical: wk.matchedCanonical || null,
      suggestedAction: wk.suggestedAction || `Add project or assessment evidence for ${wk.requiredSkill}.`,
      rawItem: wk
    });
  });

  gaps.forEach((gp, idx) => {
    const alreadyInWeak = items.some((it) => it.skill.toLowerCase() === gp.requiredSkill.toLowerCase());
    if (!alreadyInWeak) {
      items.push({
        id: `gp-${idx}-${gp.requiredSkill}`,
        type: 'GAP',
        skill: gp.requiredSkill,
        importance: gp.importance || 'REQUIRED',
        score: 0,
        evidenceLevel: 'NO_EVIDENCE',
        explanation: gp.explanation,
        matchedCanonical: null,
        suggestedAction: gp.suggestedAction || `Demonstrate direct ${gp.requiredSkill} usage in a project.`,
        rawItem: gp
      });
    }
  });

  const filteredItems = items.filter((item) => {
    if (filterMode === 'STRENGTHS') return item.type === 'STRENGTH';
    if (filterMode === 'ATTENTION') return item.type === 'WEAK' || item.type === 'GAP';
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="cl-match-hero">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1, minWidth: '260px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '70px' }}>
              <span style={{
                fontSize: '2.4rem',
                fontWeight: 800,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
                color: !canScore
                  ? 'var(--text-muted)'
                  : rawScore >= 70
                  ? 'var(--accent-status)'
                  : rawScore >= 50
                  ? '#3b82f6'
                  : 'var(--status-warn-text)'
              }}>
                {displayedScore}
              </span>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginTop: '4px' }}>
                Match Fit
              </span>
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Evidence-Backed Compatibility Index
                </span>
                {matchDetail?.analysisState && (
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: '4px',
                    background: matchDetail.analysisState === 'READY' ? 'var(--status-success-bg)' : 'var(--status-warn-bg)',
                    color: matchDetail.analysisState === 'READY' ? 'var(--status-success-text)' : 'var(--status-warn-text)',
                    border: `1px solid ${matchDetail.analysisState === 'READY' ? 'var(--status-success-border)' : 'var(--status-warn-border)'}`
                  }}>
                    {matchDetail.analysisState.replace(/_/g, ' ')}
                  </span>
                )}
                {matchDetail?.isStale && (
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: '4px',
                    background: 'var(--status-warn-bg)',
                    color: 'var(--status-warn-text)',
                    border: '1px solid var(--status-warn-border)'
                  }}>
                    Stale • Profile Updated
                  </span>
                )}
              </div>

              <div style={{ height: '6px', width: '100%', background: 'var(--line-subtle)', borderRadius: '999px', overflow: 'hidden', margin: '8px 0 6px' }}>
                <div style={{
                  height: '100%',
                  width: `${Math.min(100, Math.max(0, rawScore))}%`,
                  background: rawScore >= 70
                    ? 'linear-gradient(90deg, #10b981, #059669)'
                    : rawScore >= 50
                    ? 'linear-gradient(90deg, #3b82f6, #2563eb)'
                    : 'linear-gradient(90deg, #f59e0b, #d97706)',
                  borderRadius: '999px',
                  transition: 'width 0.4s ease'
                }} />
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {matchDetail?.aiSummary || 'Evaluated against your verified skills, projects, and evidence graph.'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
            {onRecalculate && (
              <button
                type="button"
                onClick={onRecalculate}
                disabled={matchLoading}
                className="cl-btn cl-btn-sm cl-btn-secondary"
                style={{ padding: '6px 12px', fontSize: '0.76rem', fontWeight: 600 }}
              >
                <Target size={13} className={matchLoading ? 'animate-spin' : ''} />
                {matchLoading ? 'Scoring...' : 'Recalculate'}
              </button>
            )}
            {matchDetail?.profileVersion && (
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                Profile v:{matchDetail.profileVersion.slice(0, 6)} • Job v:{(matchDetail.jobVersion || '').slice(0, 6)}
              </span>
            )}
          </div>
        </div>

        <div className="cl-match-stat-strip">
          <div
            className="cl-match-stat-tile"
            onClick={() => setFilterMode('STRENGTHS')}
            title="Filter to verified strengths"
          >
            <span className="cl-match-stat-val" style={{ color: 'var(--accent-status)' }}>
              {strengths.length}
            </span>
            <span className="cl-match-stat-label">Verified Strengths</span>
          </div>

          <div
            className="cl-match-stat-tile"
            onClick={() => setFilterMode('ATTENTION')}
            title="Filter to weak areas & gaps"
          >
            <span className="cl-match-stat-val" style={{ color: weakAreas.length > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
              {weakAreas.length}
            </span>
            <span className="cl-match-stat-label">Needs Evidence</span>
          </div>

          <div
            className="cl-match-stat-tile"
            onClick={() => setFilterMode('ATTENTION')}
            title="Filter to unmet requirements"
          >
            <span className="cl-match-stat-val" style={{ color: gaps.length > 0 ? 'var(--status-error-text)' : 'var(--text-muted)' }}>
              {gaps.length}
            </span>
            <span className="cl-match-stat-label">Missing Gaps</span>
          </div>

          <div
            className="cl-match-stat-tile"
            onClick={() => onSelectTab && onSelectTab('semantic')}
            title="View transferable & semantic skill mappings"
          >
            <span className="cl-match-stat-val" style={{ color: '#06b6d4' }}>
              {semanticMatches.length}
            </span>
            <span className="cl-match-stat-label">Semantic Matches &rarr;</span>
          </div>
        </div>
      </div>

      {matchDetail && matchDetail.analysisState && matchDetail.analysisState !== 'READY' && (
        <div style={{
          padding: '10px 12px',
          borderRadius: '8px',
          background: matchDetail.analysisState === 'FAILED_JD' ? 'var(--status-error-bg)' : 'var(--status-warn-bg)',
          border: matchDetail.analysisState === 'FAILED_JD' ? '1px solid var(--status-error-border)' : '1px solid var(--status-warn-border)',
          color: matchDetail.analysisState === 'FAILED_JD' ? 'var(--status-error-text)' : 'var(--status-warn-text)',
          fontSize: '0.78rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap'
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={15} />
            {matchDetail.analysisState === 'EMPTY_PROFILE'
              ? 'Your skill graph has no active skills or project evidence yet. Upload a resume or add skills/projects to evaluate this role.'
              : matchDetail.analysisState === 'SPARSE_EVIDENCE'
              ? 'Sparse or claim-only evidence on profile: add project or assessment evidence so strengths can be verified.'
              : matchDetail.analysisState === 'INCOMPLETE_JD'
              ? 'No structured technical or capability requirements could be extracted from this job text.'
              : 'Job extraction failed — compatibility cannot be scored until the source text or file is fixed and reprocessed.'}
          </span>
          {(matchDetail.analysisState === 'EMPTY_PROFILE' || matchDetail.analysisState === 'SPARSE_EVIDENCE') && (
            <Link to="/profile" className="dash-text-link" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
              Build Profile Evidence &rarr;
            </Link>
          )}
        </div>
      )}

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
          <div className="cl-filter-chips" style={{ marginBottom: 0 }}>
            <button
              type="button"
              onClick={() => setFilterMode('ALL')}
              className={`cl-filter-chip ${filterMode === 'ALL' ? 'active' : ''}`}
            >
              All Skills ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('STRENGTHS')}
              className={`cl-filter-chip ${filterMode === 'STRENGTHS' ? 'active' : ''}`}
            >
              Verified Strengths ({strengths.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('ATTENTION')}
              className={`cl-filter-chip ${filterMode === 'ATTENTION' ? 'active' : ''}`}
            >
              Needs Evidence / Gaps ({weakAreas.length + gaps.length})
            </button>
          </div>

          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Showing {filteredItems.length} of {items.length} requirements
          </span>
        </div>

        <div className="cl-skill-grid">
          {filteredItems.map((item) => {
            const isExpanded = Boolean(expandedCards[item.id]);
            const key = item.matchedCanonical || item.skill;
            const evNode = evidenceLookup[key] || evidenceLookup[item.skill];
            const hasEvidence = evNode && evNode.evidence && evNode.evidence.length > 0;

            const isStrength = item.type === 'STRENGTH';
            const isWeak = item.type === 'WEAK';
            const isGap = item.type === 'GAP';

            return (
              <div key={item.id} className="cl-skill-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {isStrength ? (
                      <CheckCircle2 size={16} color="var(--accent-status)" />
                    ) : isWeak ? (
                      <AlertCircle size={16} color="#f59e0b" />
                    ) : (
                      <HelpCircle size={16} color="var(--status-error-text)" />
                    )}
                    <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {item.skill}
                    </span>
                    <span style={{
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: '4px',
                      background: isStrength
                        ? 'var(--status-success-bg)'
                        : isWeak
                        ? 'var(--status-warn-bg)'
                        : 'var(--status-error-bg)',
                      color: isStrength
                        ? 'var(--status-success-text)'
                        : isWeak
                        ? 'var(--status-warn-text)'
                        : 'var(--status-error-text)',
                      border: `1px solid ${isStrength ? 'var(--status-success-border)' : isWeak ? 'var(--status-warn-border)' : 'var(--status-error-border)'}`
                    }}>
                      {item.evidenceLevel.replace(/_/g, ' ')} {item.score > 0 ? `• ${item.score}%` : ''}
                    </span>
                    <span style={{
                      fontSize: '0.66rem',
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase'
                    }}>
                      {item.importance}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleCard(item.id)}
                    className="cl-btn cl-btn-xs cl-btn-secondary"
                    style={{ fontSize: '0.72rem', padding: '3px 8px', gap: '4px' }}
                  >
                    <span>{isExpanded ? 'Hide' : 'Details'}</span>
                    {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                </div>

                <div className="cl-skill-meter">
                  <div
                    className={`cl-skill-meter-fill ${isStrength ? 'strong' : isWeak ? 'weak' : 'gap'}`}
                    style={{ width: `${Math.max(6, item.score)}%` }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontSize: '0.76rem' }}>
                  <span style={{ color: isStrength ? 'var(--text-secondary)' : 'var(--text-primary)', fontWeight: isStrength ? 400 : 500 }}>
                    {isStrength
                      ? (hasEvidence ? `Verified across ${evNode.evidence.length} recorded portfolio & resume sources.` : 'Direct match verified with profile skills.')
                      : (item.suggestedAction || item.explanation)}
                  </span>
                  {!isStrength && (
                    <Link
                      to={`/assessments?${opportunityId ? `targetType=OPPORTUNITY&targetKey=${opportunityId}&` : ''}skill=${encodeURIComponent(item.skill)}`}
                      className="dash-text-link"
                      style={{ fontSize: '0.72rem', fontWeight: 700, whiteSpace: 'nowrap' }}
                    >
                      Verify via Assessment &rarr;
                    </Link>
                  )}
                </div>

                {hasEvidence && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                    {evNode.evidence.slice(0, 3).map((ev) => (
                      <span
                        key={ev._id}
                        style={{
                          fontSize: '0.68rem',
                          padding: '2px 7px',
                          borderRadius: '5px',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--line-subtle)',
                          color: 'var(--text-secondary)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        {ev.verified && <ShieldCheck size={10} color="var(--accent-status)" />}
                        <strong style={{ color: 'var(--text-primary)' }}>{ev.sourceType}</strong>: {ev.title || ev.verificationMethod}
                      </span>
                    ))}
                  </div>
                )}

                {isExpanded && (
                  <div style={{
                    marginTop: '6px',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--line-subtle)',
                    fontSize: '0.74rem',
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}>
                    {item.explanation && (
                      <div>
                        <strong style={{ color: 'var(--text-primary)' }}>Rationale: </strong>
                        {item.explanation}
                      </div>
                    )}
                    {item.matchedCanonical && item.matchedCanonical !== item.skill && (
                      <div>
                        <strong style={{ color: 'var(--text-primary)' }}>Mapped Skill: </strong>
                        {item.matchedCanonical}
                      </div>
                    )}
                    {hasEvidence && (
                      <div>
                        <strong style={{ color: 'var(--text-primary)' }}>All Evidence Records ({evNode.evidence.length}):</strong>
                        <ul style={{ margin: '4px 0 0', paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          {evNode.evidence.map((ev) => (
                            <li key={ev._id}>
                              <strong>{ev.sourceType}: </strong>
                              {ev.title || ev.verificationMethod}
                              {ev.activityDate ? ` (${formatShortDate(ev.activityDate)})` : ''}
                              {ev.verified ? ' [Verified]' : ' [Claimed]'}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {item.suggestedAction && (
                      <div style={{ color: 'var(--accent-status)', fontWeight: 600 }}>
                        Recommendation: {item.suggestedAction}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {requirementResults.length > 0 && (
        <details style={{ fontSize: '0.76rem', marginTop: '4px' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', fontSize: '0.7rem' }}>
            Full Requirement-by-Requirement Audit Trace ({requirementResults.length})
          </summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
            {requirementResults.map((rr, idx) => (
              <div key={idx} style={{
                padding: '6px 10px',
                borderRadius: '6px',
                background: 'var(--bg-surface-elevated)',
                border: '1px solid var(--line-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap'
              }}>
                <div>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{rr.requiredSkill}</span>
                  <span style={{ color: 'var(--text-muted)', marginLeft: '6px', fontSize: '0.72rem' }}>
                    ({rr.importance}) {rr.matchedCanonical ? `← ${rr.matchedCanonical} [${rr.matchedEvidenceLevel}]` : ''}
                  </span>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{rr.explanation}</div>
                </div>
                <span style={{
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: '4px',
                  background: rr.outcome === 'STRONG_MATCH'
                    ? 'var(--status-success-bg)'
                    : rr.outcome === 'WEAK_MATCH'
                    ? 'var(--status-warn-bg)'
                    : 'var(--status-error-bg)',
                  color: rr.outcome === 'STRONG_MATCH'
                    ? 'var(--status-success-text)'
                    : rr.outcome === 'WEAK_MATCH'
                    ? 'var(--status-warn-text)'
                    : 'var(--status-error-text)'
                }}>
                  {rr.outcome?.replace(/_/g, ' ')} • {Math.round((rr.effectiveScore || 0) * 100)}%
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};

export default CompatibilityPanel;
