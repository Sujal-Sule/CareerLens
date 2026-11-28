import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY
} from 'd3-force';
import { RotateCcw } from 'lucide-react';

const getLevelStyles = (isDark) => ({
  DEMONSTRATED: {
    label: 'Demonstrated',
    fill: '#10B981',
    aura: isDark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.22)',
    stroke: '#059669',
    text: '#FFFFFF'
  },
  VERIFIED: {
    label: 'Demonstrated',
    fill: '#10B981',
    aura: isDark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.22)',
    stroke: '#059669',
    text: '#FFFFFF'
  },
  OBSERVED: {
    label: 'Project Observed',
    fill: isDark ? '#D4D4D8' : '#2563EB',
    aura: isDark ? 'rgba(212, 212, 216, 0.18)' : 'rgba(37, 99, 235, 0.22)',
    stroke: isDark ? '#A1A1AA' : '#1D4ED8',
    text: isDark ? '#09090B' : '#FFFFFF'
  },
  CLAIMED: {
    label: 'Claimed',
    fill: isDark ? '#241E11' : '#FEF3C7',
    aura: isDark ? 'rgba(245, 158, 11, 0.18)' : 'rgba(245, 158, 11, 0.16)',
    stroke: '#F59E0B',
    text: isDark ? '#FCD34D' : '#92400E'
  }
});

const resolveIsDarkScheme = () => {
  if (typeof document === 'undefined') return false;
  const content = document.querySelector('meta[name="color-scheme"]')?.getAttribute('content');
  if (content === 'dark') return true;
  if (content === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export default function StudentSkillGraph({
  skills = [],
  projects = [],
  studentName = 'You',
  selectedSkillId = null,
  onSelectSkill
}) {
  const [isDarkTheme, setIsDarkTheme] = useState(resolveIsDarkScheme);

  useEffect(() => {
    const sync = () => setIsDarkTheme(resolveIsDarkScheme());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', sync);
    const meta = document.querySelector('meta[name="color-scheme"]');
    const observer = meta ? new MutationObserver(sync) : null;
    if (meta && observer) {
      observer.observe(meta, { attributes: true, attributeFilter: ['content'] });
    }
    return () => {
      media.removeEventListener('change', sync);
      observer?.disconnect();
    };
  }, []);

  const levelStyles = useMemo(() => getLevelStyles(isDarkTheme), [isDarkTheme]);
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const simulationRef = useRef(null);
  const nodesRef = useRef([]);
  const linksRef = useRef([]);
  const hoveredNodeRef = useRef(null);
  const clickedNodeIdRef = useRef(null);
  const dragStateRef = useRef({ node: null, moved: false });
  const selectedIdRef = useRef(selectedSkillId);
  const onSelectRef = useRef(onSelectSkill);
  const sizeRef = useRef({ width: 720, height: 420 });

  const [graphFilter, setGraphFilter] = useState('all');
  const [hoveredInfo, setHoveredInfo] = useState(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [renderTick, setRenderTick] = useState(0);
  const [size, setSize] = useState({ width: 720, height: 420 });

  useEffect(() => {
    selectedIdRef.current = selectedSkillId;
    setRenderTick((t) => (t + 1) % 1000000);
  }, [selectedSkillId]);

  useEffect(() => {
    onSelectRef.current = onSelectSkill;
  }, [onSelectSkill]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 120) return;
      const nextWidth = Math.round(rect.width);
      const nextHeight = nextWidth < 560 ? 350 : 420;
      if (Math.abs(nextWidth - sizeRef.current.width) >= 12 || Math.abs(nextHeight - sizeRef.current.height) >= 12) {
        const next = { width: nextWidth, height: nextHeight };
        sizeRef.current = next;
        setSize(next);
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const filteredData = useMemo(() => {
    const visibleSkills = skills.filter((s) => {
      if (graphFilter === 'evidenced') return s.evidenceLevel !== 'CLAIMED';
      if (graphFilter === 'claimed') return s.evidenceLevel === 'CLAIMED';
      return true;
    });

    const usedProjectKeys = new Set();
    visibleSkills.forEach((skill) => {
      (skill.evidence || []).forEach((ev) => {
        if (ev.sourceType === 'PROJECT' && ev.title) {
          usedProjectKeys.add(ev.title);
        }
      });
    });

    const projectNodes = projects
      .filter((p) => {
        if (graphFilter === 'claimed') return false;
        const expectedTitle = `Project Evidence: ${p.title}`;
        return usedProjectKeys.has(expectedTitle) || usedProjectKeys.has(p.title) || graphFilter === 'all';
      })
      .slice(0, 8);

    return { visibleSkills, projectNodes };
  }, [skills, projects, graphFilter]);

  const dataSignature = useMemo(() => {
    const sKey = filteredData.visibleSkills
      .map((s) => `${s._id}:${s.evidenceLevel}:${s.confidenceScore}:${s.hasContradiction ? 1 : 0}:${(s.evidence || []).length}`)
      .sort()
      .join('|');
    const pKey = filteredData.projectNodes
      .map((p) => `${p._id || p.title}`)
      .sort()
      .join('|');
    return `${graphFilter}::${sKey}::${pKey}`;
  }, [filteredData, graphFilter]);

  const latestDataRef = useRef({ filteredData, studentName, totalSkillCount: skills.length });
  latestDataRef.current = { filteredData, studentName, totalSkillCount: skills.length };

  useEffect(() => {
    const { width, height } = sizeRef.current;
    const { filteredData: currentFiltered, studentName: currentName, totalSkillCount } = latestDataRef.current;
    const { visibleSkills, projectNodes } = currentFiltered;

    const nodes = [];
    const links = [];
    const centerX = width / 2;
    const centerY = height / 2;

    const studentNode = {
      id: 'student-hub',
      kind: 'student',
      label: currentName ? currentName.split(' ')[0] : 'You',
      sublabel: 'IDENTITY',
      skillTotal: totalSkillCount,
      radius: 28,
      x: centerX,
      y: centerY,
      fx: centerX,
      fy: centerY
    };
    nodes.push(studentNode);

    const skillByCanonical = new Map();
    const skillCount = Math.max(visibleSkills.length, 1);

    visibleSkills.forEach((skill, idx) => {
      const angle = (idx / skillCount) * Math.PI * 2 - Math.PI / 2;
      const ringRadius = skill.evidenceLevel === 'CLAIMED'
        ? Math.min(width, height) * 0.36
        : Math.min(width, height) * 0.22;
      const conf = Number(skill.confidenceScore || 50);
      const node = {
        id: `skill-${skill._id}`,
        skillId: skill._id,
        kind: 'skill',
        label: skill.name,
        level: skill.evidenceLevel || 'CLAIMED',
        confidence: conf,
        hasContradiction: Boolean(skill.hasContradiction),
        evidenceCount: (skill.evidence || []).length,
        rawSkill: skill,
        radius: 14 + Math.round((conf / 100) * 6),
        x: centerX + Math.cos(angle) * ringRadius,
        y: centerY + Math.sin(angle) * ringRadius
      };
      nodes.push(node);
      if (skill.canonical) {
        skillByCanonical.set(skill.canonical, node);
      }

      links.push({
        source: studentNode.id,
        target: node.id,
        kind: 'student-skill',
        strength: skill.evidenceLevel === 'CLAIMED' ? 0.32 : 0.85
      });
    });

    const projectNodeByTitle = new Map();
    projectNodes.forEach((proj, idx) => {
      const angle = (idx / Math.max(projectNodes.length, 1)) * Math.PI * 2 + 0.45;
      const orbit = Math.min(width, height) * 0.31;
      const pNode = {
        id: `project-${proj._id || idx}`,
        kind: 'project',
        label: proj.title || 'Project',
        technologies: proj.technologies || [],
        radius: 17,
        x: centerX + Math.cos(angle) * orbit,
        y: centerY + Math.sin(angle) * orbit
      };
      nodes.push(pNode);
      projectNodeByTitle.set((proj.title || '').toLowerCase(), pNode);
    });

    visibleSkills.forEach((skill) => {
      const sNodeId = `skill-${skill._id}`;
      (skill.evidence || []).forEach((ev) => {
        if (ev.sourceType === 'PROJECT') {
          const rawTitle = (ev.title || '').replace(/^Project Evidence:\s*/i, '').trim().toLowerCase();
          const matchProj = projectNodeByTitle.get(rawTitle);
          if (matchProj) {
            links.push({
              source: sNodeId,
              target: matchProj.id,
              kind: 'skill-project',
              strength: 1
            });
          }
        }
      });

      (skill.relatedSkills || []).forEach((rel) => {
        if (rel.studentHasSkill && skillByCanonical.has(rel.canonical)) {
          const targetNode = skillByCanonical.get(rel.canonical);
          if (targetNode && skill._id < targetNode.skillId) {
            links.push({
              source: sNodeId,
              target: targetNode.id,
              kind: 'skill-skill',
              strength: 0.4
            });
          }
        }
      });
    });

    nodesRef.current = nodes;
    linksRef.current = links;

    const simulation = forceSimulation(nodes)
      .force(
        'link',
        forceLink(links)
          .id((d) => d.id)
          .distance((l) => {
            if (l.kind === 'skill-project') return 78;
            if (l.kind === 'skill-skill') return 94;
            return l.strength > 0.6 ? 98 : 138;
          })
          .strength((l) => (l.kind === 'skill-skill' ? 0.16 : 0.48))
      )
      .force('charge', forceManyBody().strength((d) => (d.kind === 'student' ? -380 : -230)))
      .force('center', forceCenter(centerX, centerY))
      .force('collide', forceCollide().radius((d) => d.radius + 20).iterations(2))
      .force('x', forceX(centerX).strength(0.06))
      .force('y', forceY(centerY).strength(0.06))
      .alphaDecay(0.035)
      .velocityDecay(0.35);

    simulation.on('tick', () => {
      const w = sizeRef.current.width;
      const h = sizeRef.current.height;
      nodesRef.current.forEach((n) => {
        if (n.kind === 'student') return;
        const padX = n.radius + 36;
        const padY = n.radius + 24;
        n.x = Math.max(padX, Math.min(w - padX, n.x));
        n.y = Math.max(padY, Math.min(h - padY - 12, n.y));
      });
      setRenderTick((t) => (t + 1) % 1000000);
    });

    simulationRef.current = simulation;
    return () => {
      simulation.stop();
    };
  }, [dataSignature, resetNonce]);

  useEffect(() => {
    const sim = simulationRef.current;
    if (!sim) return;
    const centerX = size.width / 2;
    const centerY = size.height / 2;
    const hub = nodesRef.current.find((n) => n.kind === 'student');
    if (hub) {
      hub.fx = centerX;
      hub.fy = centerY;
    }
    sim.force('center', forceCenter(centerX, centerY));
    sim.force('x', forceX(centerX).strength(0.06));
    sim.force('y', forceY(centerY).strength(0.06));
    sim.alpha(0.18).restart();
  }, [size.width, size.height]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = size;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const bgGrad = ctx.createRadialGradient(width / 2, height / 2, 24, width / 2, height / 2, Math.max(width, height) * 0.65);
    bgGrad.addColorStop(0, isDarkTheme ? '#18181D' : '#F6F9FE');
    bgGrad.addColorStop(1, isDarkTheme ? '#0B0B0E' : '#DCE7FA');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.beginPath();
    ctx.arc(width / 2, height / 2, Math.min(width, height) * 0.32, 0, Math.PI * 2);
    ctx.strokeStyle = isDarkTheme ? 'rgba(255, 255, 255, 0.08)' : 'rgba(37, 99, 235, 0.08)';
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    const hoveredNode = hoveredNodeRef.current;
    const selectedId = selectedIdRef.current;
    const visibleNodeIds = new Set(nodesRef.current.map((n) => n.id));
    const hoveredValid = hoveredNode && visibleNodeIds.has(hoveredNode.id) ? hoveredNode.id : null;
    const clickedValid =
      clickedNodeIdRef.current && visibleNodeIds.has(clickedNodeIdRef.current)
        ? clickedNodeIdRef.current
        : null;
    const activeNodeId = hoveredValid || clickedValid || null;

    const neighborIds = new Set();
    if (activeNodeId) {
      neighborIds.add(activeNodeId);
      linksRef.current.forEach((link) => {
        const sId = typeof link.source === 'object' ? link.source.id : link.source;
        const tId = typeof link.target === 'object' ? link.target.id : link.target;
        if (sId === activeNodeId) neighborIds.add(tId);
        if (tId === activeNodeId) neighborIds.add(sId);
      });
    }

    linksRef.current.forEach((link) => {
      const s = typeof link.source === 'object' ? link.source : null;
      const t = typeof link.target === 'object' ? link.target : null;
      if (!s || !t) return;

      const touchesFocus = activeNodeId && (s.id === activeNodeId || t.id === activeNodeId);

      ctx.save();
      if (activeNodeId && !touchesFocus) {
        ctx.globalAlpha = 0.25;
      }

      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);

      if (touchesFocus) {
        ctx.strokeStyle = link.kind === 'skill-project'
          ? (isDarkTheme ? '#34D399' : '#0891B2')
          : (isDarkTheme ? '#F4F4F5' : '#2563EB');
        ctx.lineWidth = 2;
      } else if (link.kind === 'skill-project') {
        ctx.strokeStyle = isDarkTheme ? 'rgba(161, 161, 170, 0.45)' : 'rgba(6, 182, 212, 0.55)';
        ctx.lineWidth = 1.6;
      } else if (link.kind === 'skill-skill') {
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = isDarkTheme ? 'rgba(255, 255, 255, 0.16)' : 'rgba(100, 116, 139, 0.32)';
        ctx.lineWidth = 1.1;
      } else {
        ctx.strokeStyle = link.strength > 0.6
          ? (isDarkTheme ? 'rgba(244, 244, 245, 0.28)' : 'rgba(37, 99, 235, 0.28)')
          : (isDarkTheme ? 'rgba(161, 161, 170, 0.18)' : 'rgba(148, 163, 184, 0.34)');
        ctx.lineWidth = 1.25;
      }
      ctx.stroke();
      ctx.restore();
    });

    nodesRef.current.forEach((node) => {
      const isSelected = node.kind === 'skill' && node.skillId === selectedId;
      const isHovered = hoveredNode && hoveredNode.id === node.id;
      const isDimmed = Boolean(activeNodeId) && !neighborIds.has(node.id);

      ctx.save();
      if (isDimmed) {
        ctx.globalAlpha = 0.36;
      }

      if (node.kind === 'student') {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 7, 0, Math.PI * 2);
        ctx.fillStyle = isDarkTheme ? 'rgba(255, 255, 255, 0.10)' : 'rgba(37, 99, 235, 0.14)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = isDarkTheme ? '#27272E' : '#0A1128';
        ctx.fill();
        ctx.strokeStyle = isDarkTheme ? '#E4E4E7' : '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.label.slice(0, 9), node.x, node.y - 5);

        ctx.fillStyle = isDarkTheme ? '#A1A1AA' : '#93C5FD';
        ctx.font = '600 8px Inter, sans-serif';
        ctx.fillText(node.sublabel, node.x, node.y + 7);
      } else if (node.kind === 'project') {
        ctx.save();
        ctx.translate(node.x, node.y);
        ctx.rotate(Math.PI / 4);
        const s = 18;
        ctx.beginPath();
        ctx.roundRect(-s / 2, -s / 2, s, s, 4);
        ctx.fillStyle = isDarkTheme ? (isHovered ? '#2E2E37' : '#222229') : (isHovered ? '#A5F3FC' : '#CFFAFE');
        ctx.fill();
        ctx.strokeStyle = isDarkTheme ? '#D4D4D8' : '#0891B2';
        ctx.lineWidth = isHovered ? 2.2 : 1.6;
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = isDarkTheme ? '#F4F4F5' : '#0E7490';
        ctx.font = '700 8px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PROJ', node.x, node.y);

        const pText = node.label.length > 18 ? `${node.label.slice(0, 16)}…` : node.label;
        ctx.fillStyle = isDarkTheme ? '#E4E4E7' : '#0F172A';
        ctx.font = '600 10px Inter, sans-serif';
        ctx.textBaseline = 'top';
        ctx.fillText(pText, node.x, node.y + 15);
      } else {
        const style = levelStyles[node.level] || levelStyles.CLAIMED;

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + (isSelected ? 6 : 4), 0, Math.PI * 2);
        ctx.fillStyle = isSelected
          ? (isDarkTheme ? 'rgba(255, 255, 255, 0.22)' : 'rgba(10, 17, 40, 0.16)')
          : style.aura;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = isSelected
          ? (isDarkTheme ? '#FFFFFF' : '#0A1128')
          : isHovered
          ? (isDarkTheme ? '#E4E4E7' : '#1D4ED8')
          : style.stroke;
        ctx.lineWidth = isSelected ? 2.6 : 1.7;
        ctx.stroke();

        ctx.fillStyle = style.text;
        ctx.font = '700 9.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${node.confidence}%`, node.x, node.y);

        if (node.hasContradiction) {
          ctx.beginPath();
          ctx.arc(node.x + node.radius * 0.72, node.y - node.radius * 0.72, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#EF4444';
          ctx.fill();
          ctx.strokeStyle = isDarkTheme ? '#0B0B0E' : '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        const labelText = node.label.length > 18 ? `${node.label.slice(0, 16)}…` : node.label;
        ctx.fillStyle = isDarkTheme ? (isSelected ? '#FFFFFF' : '#D4D4D8') : (isSelected ? '#0A1128' : '#0F172A');
        ctx.font = isSelected || isHovered ? '700 10.5px Inter, sans-serif' : '600 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(labelText, node.x, node.y + node.radius + 4);
      }

      ctx.restore();
    });

    ctx.restore();
  }, [isDarkTheme, levelStyles, size]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas, renderTick, graphFilter]);

  const getPointerPos = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  const findNodeAt = (x, y) => {
    for (let i = nodesRef.current.length - 1; i >= 0; i -= 1) {
      const node = nodesRef.current[i];
      const dx = x - node.x;
      const dy = y - node.y;
      if (dx * dx + dy * dy <= (node.radius + 8) * (node.radius + 8)) {
        return node;
      }
    }
    return null;
  };

  const handlePointerDown = (e) => {
    const pt = getPointerPos(e.clientX, e.clientY);
    const hit = findNodeAt(pt.x, pt.y);
    if (hit) {
      dragStateRef.current = { node: hit, moved: false };
      hit.fx = hit.x;
      hit.fy = hit.y;
      if (simulationRef.current && hit.kind !== 'student') {
        simulationRef.current.alphaTarget(0.28).restart();
      }
    } else if (clickedNodeIdRef.current) {
      clickedNodeIdRef.current = null;
      setRenderTick((t) => (t + 1) % 1000000);
    }
  };

  const handlePointerMove = (e) => {
    const pt = getPointerPos(e.clientX, e.clientY);
    if (dragStateRef.current.node) {
      const node = dragStateRef.current.node;
      dragStateRef.current.moved = true;
      node.fx = pt.x;
      node.fy = pt.y;
      node.x = pt.x;
      node.y = pt.y;
      setHoveredInfo(null);
      setRenderTick((t) => (t + 1) % 1000000);
      return;
    }

    const hit = findNodeAt(pt.x, pt.y);
    if (hoveredNodeRef.current?.id !== hit?.id) {
      hoveredNodeRef.current = hit;
      setRenderTick((t) => (t + 1) % 1000000);
    }

    if (hit) {
      setHoveredInfo({
        node: hit,
        x: Math.min(size.width - 210, Math.max(12, pt.x + 14)),
        y: Math.min(size.height - 92, Math.max(12, pt.y - 14))
      });
    } else if (hoveredInfo) {
      setHoveredInfo(null);
    }
  };

  const handlePointerUp = () => {
    const drag = dragStateRef.current;
    if (drag.node) {
      if (!drag.moved) {
        clickedNodeIdRef.current =
          clickedNodeIdRef.current === drag.node.id ? null : drag.node.id;
        if (drag.node.kind === 'skill' && onSelectRef.current) {
          onSelectRef.current(drag.node.skillId);
        }
        setRenderTick((t) => (t + 1) % 1000000);
      }
      if (drag.node.kind !== 'student') {
        drag.node.fx = null;
        drag.node.fy = null;
      }
      if (simulationRef.current) {
        simulationRef.current.alphaTarget(0);
      }
      dragStateRef.current = { node: null, moved: false };
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {[
            { id: 'all', label: `Full Graph (${skills.length})` },
            { id: 'evidenced', label: `Evidence-Backed (${skills.filter((s) => s.evidenceLevel !== 'CLAIMED').length})` },
            { id: 'claimed', label: `Claimed Only (${skills.filter((s) => s.evidenceLevel === 'CLAIMED').length})` }
          ].map((btn) => {
            const active = graphFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  clickedNodeIdRef.current = null;
                  hoveredNodeRef.current = null;
                  setGraphFilter(btn.id);
                }}
                className={`pill ${active ? 'active' : ''}`}
                style={{ fontSize: '0.76rem', minBlockSize: '30px', padding: '4px 11px' }}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 8, height: 8, borderRadius: '999px', background: '#10B981' }} />
            Demonstrated
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 8, height: 8, borderRadius: '999px', background: levelStyles.OBSERVED.fill }} />
            Project Observed
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 8, height: 8, borderRadius: '999px', background: '#F59E0B' }} />
            Claimed
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 8, height: 8, transform: 'rotate(45deg)', border: `1.5px solid ${isDarkTheme ? '#D4D4D8' : '#0891B2'}`, background: isDarkTheme ? '#222229' : '#CFFAFE' }} />
            Project
          </span>
          <button
            type="button"
            onClick={() => setResetNonce((n) => n + 1)}
            className="cl-btn cl-btn-xs cl-btn-secondary"
          >
            <RotateCcw size={12} aria-hidden="true" /> Reset Layout
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        style={{
          position: 'relative',
          width: '100%',
          height: `${size.height}px`,
          borderRadius: '6px',
          border: '1px solid var(--ws-border-soft)',
          overflow: 'hidden',
          touchAction: 'none'
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            handlePointerUp();
            hoveredNodeRef.current = null;
            setHoveredInfo(null);
            setRenderTick((t) => (t + 1) % 1000000);
          }}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            cursor: hoveredInfo ? 'pointer' : 'default'
          }}
          aria-label="Interactive student skill and evidence graph"
        />

        {hoveredInfo && (
          <div
            style={{
              position: 'absolute',
              left: `${hoveredInfo.x}px`,
              top: `${hoveredInfo.y}px`,
              pointerEvents: 'none',
              zIndex: 10,
              background: 'var(--bg-surface-elevated)',
              border: '1px solid var(--line-strong)',
              borderRadius: '6px',
              padding: '8px 11px',
              boxShadow: 'var(--shadow-sm)',
              minInlineSize: '150px',
              maxInlineSize: '220px'
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {hoveredInfo.node.label}
            </div>
            {hoveredInfo.node.kind === 'skill' && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {(levelStyles[hoveredInfo.node.level] || levelStyles.CLAIMED).label} &bull; {hoveredInfo.node.confidence}% confidence
              </div>
            )}
            {hoveredInfo.node.kind === 'project' && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {hoveredInfo.node.technologies.slice(0, 3).join(', ') || 'Project evidence'}
              </div>
            )}
            {hoveredInfo.node.kind === 'student' && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {hoveredInfo.node.skillTotal} indexed skills
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
