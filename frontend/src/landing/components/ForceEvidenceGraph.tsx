import { useEffect, useRef, useState, useCallback } from "react";
import * as d3 from "d3-force";

export interface GraphNode extends d3.SimulationNodeDatum {
  id: string;
  label: string;
  type: "student" | "skill" | "evidence";
  skillGroup?: string;
  radius: number;
  color?: string;
}

export interface GraphLink extends d3.SimulationLinkDatum<GraphNode> {
  source: string | GraphNode;
  target: string | GraphNode;
}

export interface ProvenanceItem {
  id: string;
  skill: string;
  evidence: string;
  date: string;
  source: string;
}

const initialNodes: GraphNode[] = [
  { id: "student", label: "Student", type: "student", radius: 30 },

  {
    id: "skill-ts",
    label: "TypeScript",
    type: "skill",
    skillGroup: "TypeScript",
    radius: 24,
  },
  {
    id: "skill-react",
    label: "React",
    type: "skill",
    skillGroup: "React",
    radius: 22,
  },
  {
    id: "skill-sql",
    label: "SQL",
    type: "skill",
    skillGroup: "SQL",
    radius: 20,
  },
  {
    id: "skill-node",
    label: "Node.js",
    type: "skill",
    skillGroup: "Node.js",
    radius: 19,
  },
  {
    id: "skill-git",
    label: "Git",
    type: "skill",
    skillGroup: "Git",
    radius: 17,
  },

  {
    id: "ev-ts-1",
    label: "Commit e9f4a12",
    type: "evidence",
    skillGroup: "TypeScript",
    radius: 12,
  },
  {
    id: "ev-ts-2",
    label: "Resume project: RPC API",
    type: "evidence",
    skillGroup: "TypeScript",
    radius: 12,
  },
  {
    id: "ev-react-1",
    label: "Repo react-design-system",
    type: "evidence",
    skillGroup: "React",
    radius: 12,
  },
  {
    id: "ev-react-2",
    label: "Commit 43b190f",
    type: "evidence",
    skillGroup: "React",
    radius: 12,
  },
  {
    id: "ev-sql-1",
    label: "Commit 12a0d9e (Partition schemas)",
    type: "evidence",
    skillGroup: "SQL",
    radius: 12,
  },
  {
    id: "ev-node-1",
    label: "Commit 88c1b94 (Event loop cluster)",
    type: "evidence",
    skillGroup: "Node.js",
    radius: 12,
  },
  {
    id: "ev-git-1",
    label: "142 repository commits",
    type: "evidence",
    skillGroup: "Git",
    radius: 12,
  },
];

const initialLinks: GraphLink[] = [
  { source: "student", target: "skill-ts" },
  { source: "student", target: "skill-react" },
  { source: "student", target: "skill-sql" },
  { source: "student", target: "skill-node" },
  { source: "student", target: "skill-git" },

  { source: "skill-ts", target: "ev-ts-1" },
  { source: "skill-ts", target: "ev-ts-2" },
  { source: "skill-react", target: "ev-react-1" },
  { source: "skill-react", target: "ev-react-2" },
  { source: "skill-sql", target: "ev-sql-1" },
  { source: "skill-node", target: "ev-node-1" },
  { source: "skill-git", target: "ev-git-1" },
];

const allProvenance: ProvenanceItem[] = [
  {
    id: "ev-ts-1",
    skill: "TypeScript",
    evidence:
      "Strict mode RPC API interfaces (Commit e9f4a12 in distributed-engine)",
    date: "October 2026",
    source: "GitHub commit",
  },
  {
    id: "ev-ts-2",
    skill: "TypeScript",
    evidence: "Typed contracts & interfaces in fintech project resume entry",
    date: "September 2026",
    source: "Resume entry",
  },
  {
    id: "ev-react-1",
    skill: "React",
    evidence:
      "Custom hooks & design tokens in react-design-system (18,450 LOC)",
    date: "September 2026",
    source: "GitHub repo",
  },
  {
    id: "ev-react-2",
    skill: "React",
    evidence: "State management & micro-interactions (Commit 43b190f)",
    date: "September 2026",
    source: "GitHub commit",
  },
  {
    id: "ev-sql-1",
    skill: "SQL",
    evidence:
      "Partitioned database schemas & automated indexing (Commit 12a0d9e)",
    date: "October 2026",
    source: "GitHub commit",
  },
  {
    id: "ev-node-1",
    skill: "Node.js",
    evidence: "Async cluster event loop implementation (Commit 88c1b94)",
    date: "October 2026",
    source: "GitHub commit",
  },
  {
    id: "ev-git-1",
    skill: "Git",
    evidence: "142 commits with branch merge history in distributed-engine",
    date: "October 2026",
    source: "GitHub activity",
  },
];

/** The graph is the chapter's centrepiece, so it scales with the column. */
const graphHeight = (width: number) =>
  width < 600 ? 330 : width < 1100 ? 380 : 440;

export default function ForceEvidenceGraph({
  motionEnabled = true,
}: {
  motionEnabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const nodesRef = useRef<GraphNode[]>(
    JSON.parse(JSON.stringify(initialNodes)),
  );
  const linksRef = useRef<GraphLink[]>(
    JSON.parse(JSON.stringify(initialLinks)),
  );
  const draggedNodeRef = useRef<GraphNode | null>(null);
  const simulationRef = useRef<d3.Simulation<GraphNode, GraphLink> | null>(
    null,
  );
  const paintRef = useRef<(() => void) | null>(null);
  const enabledRef = useRef(motionEnabled);
  const visibleRef = useRef(false);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      ctx.clearRect(0, 0, width, height);

      const nodes = nodesRef.current;
      const links = linksRef.current;
      const hovered = hoveredNode;
      const selected = selectedSkill;

      const activeNeighbors = new Set<string>();
      if (hovered) {
        activeNeighbors.add(hovered);
        links.forEach((l) => {
          const sId = typeof l.source === "object" ? l.source.id : l.source;
          const tId = typeof l.target === "object" ? l.target.id : l.target;
          if (sId === hovered) activeNeighbors.add(tId);
          if (tId === hovered) activeNeighbors.add(sId);
        });
      }

      links.forEach((link) => {
        const source = link.source as GraphNode;
        const target = link.target as GraphNode;
        if (
          source.x == null ||
          source.y == null ||
          target.x == null ||
          target.y == null
        )
          return;

        const isConnectedToHovered =
          hovered && (source.id === hovered || target.id === hovered);
        const isConnectedToSelected =
          selected &&
          (source.skillGroup === selected || target.skillGroup === selected);

        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(target.x, target.y);

        if (isConnectedToHovered || isConnectedToSelected) {
          ctx.strokeStyle = "#0A1128";
          ctx.lineWidth = 2.4;
        } else {
          ctx.strokeStyle = hovered
            ? "rgba(10, 17, 40, 0.06)"
            : "rgba(10, 17, 40, 0.15)";
          ctx.lineWidth = 1.2;
        }
        ctx.stroke();
      });

      nodes.forEach((node) => {
        if (node.x == null || node.y == null) return;

        const isHovered = node.id === hovered;
        const isNeighbor = activeNeighbors.has(node.id);
        const isSelected =
          selected && (node.skillGroup === selected || node.id === selected);
        const isDimmed =
          (hovered && !isNeighbor) ||
          (selected && !isSelected && node.type !== "student");

        ctx.save();
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, 2 * Math.PI);

        if (node.type === "student") {
          ctx.fillStyle = "#0A1128";
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2.5;
        } else if (node.type === "skill") {
          ctx.fillStyle = isSelected || isHovered ? "#0A1128" : "#ffffff";
          ctx.strokeStyle = isSelected || isHovered ? "#ffffff" : "#0A1128";
          ctx.lineWidth = 1.8;
        } else {
          ctx.fillStyle = isSelected || isHovered ? "#1e293b" : "#FBF1D6";
          ctx.strokeStyle = isSelected || isHovered ? "#0A1128" : "#94a3b8";
          ctx.lineWidth = 1.2;
        }

        if (isDimmed) {
          ctx.globalAlpha = 0.2;
        }

        ctx.fill();
        ctx.stroke();

        ctx.font =
          node.type === "student"
            ? '700 13px "Manrope Variable", sans-serif'
            : node.type === "skill"
              ? '600 12px "Manrope Variable", sans-serif'
              : "500 10px ui-monospace, monospace";

        ctx.fillStyle =
          node.type === "student"
            ? "#ffffff"
            : node.type === "skill" && (isSelected || isHovered)
              ? "#ffffff"
              : node.type === "skill"
                ? "#0A1128"
                : isSelected || isHovered
                  ? "#ffffff"
                  : "#334155";

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        if (node.type === "evidence") {
          ctx.fillStyle = isDimmed
            ? "#94a3b8"
            : isSelected || isHovered
              ? "#ffffff"
              : "#334155";
          ctx.fillText(
            node.label.length > 25 ? `${node.label.slice(0, 23)}…` : node.label,
            node.x,
            node.y + node.radius + 12,
          );
        } else {
          ctx.fillText(node.label, node.x, node.y);
        }

        ctx.restore();
      });
    },
    [hoveredNode, selectedSkill],
  );

  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
    paintRef.current?.();
  }, [draw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio, 1.5);
    let width = canvas.parentElement?.clientWidth || 900;
    let height = graphHeight(width);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.scale(dpr, dpr);

    const nodes = nodesRef.current;
    const links = linksRef.current;

    const studentNode = nodes.find((n) => n.id === "student");
    if (studentNode) {
      studentNode.fx = width / 2;
      studentNode.fy = height / 2;
    }

    const sim = d3
      .forceSimulation<GraphNode>(nodes)
      .force("x", d3.forceX<GraphNode>(width / 2).strength(0.045))
      .force("y", d3.forceY<GraphNode>(height / 2).strength(0.07))
      .force(
        "link",
        d3
          .forceLink<GraphNode, GraphLink>(links)
          .id((d) => d.id)
          .distance((d) => {
            const target = d.target as GraphNode;
            return (
              (target.type === "evidence" ? 65 : 125) * Math.min(1, width / 700)
            );
          })
          .strength(0.85),
      )
      .force(
        "charge",
        d3.forceManyBody().strength((d) => {
          const n = d as GraphNode;
          return (
            (n.type === "student" ? -300 : n.type === "skill" ? -180 : -80) *
            Math.min(1, width / 800)
          );
        }),
      )
      .force(
        "collide",
        d3
          .forceCollide<GraphNode>()
          .radius((d) => d.radius + (width < 600 ? 8 : 18))
          .iterations(3),
      )
      .force("center", d3.forceCenter(width / 2, height / 2))
      .alphaDecay(0.028);

    const paint = () => {
      nodes.forEach((node) => {
        if (node.x != null)
          node.x = Math.max(
            node.radius + 24,
            Math.min(width - node.radius - 24, node.x),
          );
        if (node.y != null)
          node.y = Math.max(
            node.radius + 12,
            Math.min(height - node.radius - 32, node.y),
          );
      });
      drawRef.current(ctx, width, height);
    };
    paintRef.current = paint;
    sim.stop();
    sim.tick(160);
    paint();
    sim.on("tick", paint);

    simulationRef.current = sim;

    const handleResize = () => {
      if (!canvas || !canvas.parentElement) return;
      width = canvas.parentElement.clientWidth;
      height = graphHeight(width);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      // Resizing the backing store resets nothing on the context, so the
      // previous scale has to be cleared or every resize compounds it.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);

      if (studentNode) {
        studentNode.fx = width / 2;
        studentNode.fy = height / 2;
      }
      sim.force("center", d3.forceCenter(width / 2, height / 2));
      sim.force("x", d3.forceX<GraphNode>(width / 2).strength(0.045));
      sim.force("y", d3.forceY<GraphNode>(height / 2).strength(0.07));
      sim.alpha(0.3).stop().tick(120);
      paint();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvas.parentElement!);
    const intersection = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
      if (entry.isIntersecting && enabledRef.current) sim.alpha(0.3).restart();
      else sim.stop();
    });
    intersection.observe(canvas);

    return () => {
      sim.stop();
      resizeObserver.disconnect();
      intersection.disconnect();
      paintRef.current = null;
    };
  }, []);

  useEffect(() => {
    enabledRef.current = motionEnabled;
    if (simulationRef.current && motionEnabled && visibleRef.current)
      simulationRef.current.alpha(0.2).restart();
    else simulationRef.current?.stop();
  }, [motionEnabled]);

  const findNodeAt = (clientX: number, clientY: number): GraphNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const nodes = nodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.x != null && n.y != null) {
        const dist = Math.hypot(n.x - x, n.y - y);
        if (dist <= n.radius + 6) {
          return n;
        }
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const node = findNodeAt(e.clientX, e.clientY);
    if (node) {
      e.currentTarget.setPointerCapture(e.pointerId);
      draggedNodeRef.current = node;
      node.fx = node.x;
      node.fy = node.y;
      if (simulationRef.current && enabledRef.current)
        simulationRef.current.alphaTarget(0.3).restart();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const node = findNodeAt(e.clientX, e.clientY);
    setHoveredNode(node ? node.id : null);

    const dragged = draggedNodeRef.current;
    if (dragged) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      dragged.fx = e.clientX - rect.left;
      dragged.fy = e.clientY - rect.top;
      if (!enabledRef.current) {
        dragged.x = dragged.fx;
        dragged.y = dragged.fy;
        paintRef.current?.();
      }
    }
  };

  const handlePointerUp = () => {
    const dragged = draggedNodeRef.current;
    if (dragged && dragged.id !== "student") {
      dragged.fx = null;
      dragged.fy = null;
    }
    draggedNodeRef.current = null;
    if (simulationRef.current) simulationRef.current.alphaTarget(0);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const node = findNodeAt(e.clientX, e.clientY);
    if (node && (node.type === "skill" || node.skillGroup)) {
      setSelectedSkill((prev) =>
        prev === (node.skillGroup || node.label)
          ? null
          : node.skillGroup || node.label,
      );
    } else if (!node) {
      setSelectedSkill(null);
    }
  };

  const filteredProvenance = selectedSkill
    ? allProvenance.filter((p) => p.skill === selectedSkill)
    : allProvenance;

  return (
    <div className="force-graph-wrapper">
      <div className="graph-toolbar">
        <div className="force-graph-instructions">
          <span>
            Select a skill to explore its sources · Drag nodes to follow the
            connections
          </span>
          {selectedSkill && (
            <button
              type="button"
              className="filter-reset-btn"
              onClick={() => setSelectedSkill(null)}
            >
              Clear filter ({selectedSkill}) &times;
            </button>
          )}
        </div>

        <div
          className="graph-skill-filters"
          aria-label="Filter graph evidence by skill"
        >
          {["TypeScript", "React", "SQL", "Node.js", "Git"].map((skill) => (
            <button
              key={skill}
              type="button"
              aria-pressed={selectedSkill === skill}
              onClick={() =>
                setSelectedSkill((previous) =>
                  previous === skill ? null : skill,
                )
              }
            >
              {skill}
            </button>
          ))}
        </div>
      </div>

      <div className="force-canvas-zone">
        <canvas
          ref={canvasRef}
          className="force-graph-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          onPointerLeave={() => {
            handlePointerUp();
            setHoveredNode(null);
          }}
          onClick={handleClick}
          aria-label="Interactive force-directed student evidence graph. Click a skill node to filter provenance rows."
        />
      </div>

      <div className="evidence-rows-list">
        <div className="evidence-header-row">
          <span>Skill</span>
          <span>Verified Activity &amp; Excerpt</span>
          <span>Source &amp; Date</span>
        </div>
        {filteredProvenance.map((item) => (
          <div key={item.id} className="evidence-row-item">
            <span className="ev-skill">{item.skill}</span>
            <span className="ev-desc">{item.evidence}</span>
            <span className="ev-time">
              {item.source} &middot; {item.date}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
