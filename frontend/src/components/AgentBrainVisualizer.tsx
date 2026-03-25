import { useEffect, useMemo, useRef, useState } from "react";

export interface TraceEvent {
  timestamp: string;
  phase: string;
  task_id: number;
  task: string;
  agent: string;
  tool: string;
  message: string;
  raw_output: string;
  refined_output: string;
}

export interface Task {
  id: number;
  task: string;
  depends_on: number[];
  agent: "research" | "finance" | "strategy" | "writer";
}

export interface AgentBrainVisualizerProps {
  tasks: Task[];
  traceEvents: TraceEvent[];
  isRunning: boolean;
  onNodeClick?: (task: Task | null, events: TraceEvent[]) => void;
}

type NodeState = "pending" | "running" | "done" | "failed";

type AgentKey = Task["agent"];

interface TooltipState {
  visible: boolean;
  taskId: number | null;
  x: number;
  y: number;
}

function truncateText(input: string, maxChars: number) {
  const s = String(input ?? "");
  if (s.length <= maxChars) return s;
  return `${s.slice(0, maxChars)}...`;
}

function safeString(value: unknown) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function agentColor(agent: AgentKey) {
  if (agent === "research") return "#7c3aed";
  if (agent === "finance") return "#0891b2";
  if (agent === "strategy") return "#d97706";
  return "#059669";
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
) {
  const r = Math.min(rx, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function parseIsoTimestamp(ts: string) {
  const d = new Date(ts);
  const t = d.getTime();
  return Number.isFinite(t) ? t : 0;
}

function drawArrowhead(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 7;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle - 0.4), y2 - size * Math.sin(angle - 0.4));
  ctx.lineTo(x2 - size * Math.cos(angle + 0.4), y2 - size * Math.sin(angle + 0.4));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function dotGrid(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const spacing = 28;
  const r = 0.8;
  ctx.fillStyle = "rgba(255,255,255,0.015)";
  for (let x = 0; x <= width; x += spacing) {
    for (let y = 0; y <= height; y += spacing) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

type BrainNodeType = "goal" | "task" | "tool";
type BrainEdgeType = "goal-task" | "task-task" | "task-tool";

type BrainNodeId = string;
type BrainEdgeId = string;

interface BrainNode {
  id: BrainNodeId;
  type: BrainNodeType;
  x: number;
  y: number;
  taskId?: number;
  toolName?: string;
}

interface BrainEdge {
  id: BrainEdgeId;
  type: BrainEdgeType;
  from: BrainNodeId;
  to: BrainNodeId;
  color: string;
  dashed?: boolean;
  opacity?: number;
}

export default function AgentBrainVisualizer({
  tasks,
  traceEvents,
  isRunning,
  onNodeClick,
}: AgentBrainVisualizerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const rafRef = useRef<number | null>(null);
  const rafPendingRef = useRef<boolean>(false);
  const tickRef = useRef<number>(0);
  const ambientLoopRef = useRef<number | null>(null);
  const ambientActiveRef = useRef<boolean>(false);

  const nodesRef = useRef<BrainNode[]>([]);
  const edgesRef = useRef<BrainEdge[]>([]);
  const nodeByIdRef = useRef<Map<string, BrainNode>>(new Map());

  type BurstParticle = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ttlMs: number;
    bornAt: number;
    color: string;
    size: number;
  };
  const particlesRef = useRef<BurstParticle[]>([]);
  const lastProcessedTraceLenRef = useRef<number>(0);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isFullscreenRef = useRef<boolean>(false);
  const isRunningRef = useRef<boolean>(isRunning);
  useEffect(() => {
    isRunningRef.current = isRunning;
    if (!isRunning) {
      setElapsedSeconds(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - start) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [isRunning]);

  const [tooltip, setTooltip] = useState<TooltipState>({ visible: false, taskId: null, x: 0, y: 0 });
  const hoveredNodeIdRef = useRef<string | null>(null);

  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 800,
    height: 380,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
  });

  const tasksRef = useRef<Task[]>(tasks);
  const traceRef = useRef<TraceEvent[]>(traceEvents);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);
  useEffect(() => {
    traceRef.current = traceEvents;
  }, [traceEvents]);

  const dedupedTraceEvents = useMemo(() => {
    const seen = new Set<string>();
    const ordered = [...traceEvents].sort((a, b) => parseIsoTimestamp(a.timestamp) - parseIsoTimestamp(b.timestamp));
    const out: TraceEvent[] = [];
    for (const e of ordered) {
      const key = e.timestamp; // deduplicate by timestamp as requested
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    }
    return out;
  }, [traceEvents]);

  const dedupedTraceRef = useRef<TraceEvent[]>(dedupedTraceEvents);
  useEffect(() => {
    dedupedTraceRef.current = dedupedTraceEvents;
  }, [dedupedTraceEvents]);

  const getNodeState = (taskId: number, trace: TraceEvent[]): NodeState => {
    const failed = trace.some((e) => e.task_id === taskId && e.phase === "error");
    if (failed) return "failed";

    const toolCalling = trace.some((e) => e.task_id === taskId && e.phase === "tool_call");
    const donePhase = trace.some((e) => e.task_id === taskId && e.phase === "task_complete");
    const doneMsg = trace.some((e) => e.task_id === taskId && typeof e.message === "string" && e.message.includes("completed"));
    const done = donePhase || doneMsg;
    if (done) return "done";
    if (toolCalling && !done) return "running";
    return "pending";
  };

  const getToolState = (toolName: string, trace: TraceEvent[]): NodeState => {
    const toolEvents = trace.filter((e) => e.tool === toolName);
    if (toolEvents.length === 0) return "pending";

    const done = toolEvents.some(
      (e) => typeof e.message === "string" && e.message.includes("Tool execution completed"),
    );
    if (done) return "done";

    const ordered = [...toolEvents].sort((a, b) => parseIsoTimestamp(a.timestamp) - parseIsoTimestamp(b.timestamp));
    const last = ordered[ordered.length - 1];
    if (!last) return "pending";
    const lastHasCompleted = typeof last.message === "string" && last.message.includes("completed");
    if (!lastHasCompleted) return "running";
    return "done";
  };

  const deriveNodeStates = (allTasks: Task[], allTrace: TraceEvent[]) => {
    const states = new Map<string, NodeState>();
    states.set("goal", "done");

    for (const t of allTasks) {
      states.set(`task:${t.id}`, getNodeState(t.id, allTrace));
    }

    const toolNames = new Set<string>();
    for (const e of allTrace) {
      if (e.tool && String(e.tool).trim()) toolNames.add(String(e.tool));
    }
    for (const toolName of toolNames) {
      states.set(`tool:${toolName}`, getToolState(toolName, allTrace));
    }

    return states;
  };

  const syncCanvasSize = () => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const TOP_BAR_PX = 40;
    const LEGEND_PX = 32;
    const FULLSCREEN_PADDING = 0;

    let width: number;
    let height: number;

    if (isFullscreenRef.current) {
      width = Math.max(320, Math.floor(window.innerWidth - FULLSCREEN_PADDING));
      height = Math.max(260, Math.floor(window.innerHeight - TOP_BAR_PX - LEGEND_PX));
    } else {
      const rect = container.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect.width));
      height = Math.max(260, Math.floor(rect.height));
    }

    const dpr = window.devicePixelRatio || 1;
    sizeRef.current.width = width;
    sizeRef.current.height = height;
    sizeRef.current.dpr = dpr;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  };

  const buildStaticLayout = (width: number, height: number) => {
    // Layout tuned to match the provided reference screenshot.
    const nodes: BrainNode[] = [];
    const edges: BrainEdge[] = [];

    const goal: BrainNode = { id: "goal", type: "goal", x: width * 0.78, y: height * 0.20 };
    nodes.push(goal);

    const tasksSorted = [...tasksRef.current].sort((a, b) => a.id - b.id);

    const positions: Array<{ x: number; y: number }> = [
      { x: width * 0.18, y: height * 0.40 }, // task 1
      { x: width * 0.42, y: height * 0.48 }, // task 2
      { x: width * 0.24, y: height * 0.70 }, // task 3
      { x: width * 0.55, y: height * 0.66 }, // task 4
      { x: width * 0.82, y: height * 0.82 }, // task 5
    ];

    for (let i = 0; i < tasksSorted.length; i += 1) {
      const t = tasksSorted[i];
      const pos = positions[i] ?? {
        x: width * (0.22 + 0.56 * ((i % 4) / 3)),
        y: height * (0.34 + 0.46 * (Math.floor(i / 4) / 2)),
      };
      nodes.push({ id: `task:${t.id}`, type: "task", taskId: t.id, x: pos.x, y: pos.y });
    }

    const toolNames = Array.from(
      new Set(
        dedupedTraceRef.current
          .map((e) => String(e.tool || "").trim())
          .filter(Boolean),
      ),
    ).sort();

    const toolY = height * 0.55;
    for (let i = 0; i < toolNames.length; i += 1) {
      const slot = toolNames.length <= 1 ? 0.5 : i / (toolNames.length - 1);
      const x = width * (0.18 + 0.60 * slot);
      nodes.push({ id: `tool:${toolNames[i]}`, type: "tool", toolName: toolNames[i], x, y: toolY });
    }

    const nodeById = new Map<string, BrainNode>();
    for (const n of nodes) nodeById.set(n.id, n);

    // Structural edges
    for (const t of tasksSorted) {
      const tid = `task:${t.id}`;
      if (!t.depends_on || t.depends_on.length === 0) {
        edges.push({
          id: `e:goal->${tid}`,
          type: "goal-task",
          from: "goal",
          to: tid,
          color: "#7c3aed",
          opacity: 0.9,
        });
      } else {
        for (const dep of t.depends_on) {
          edges.push({
            id: `e:task:${dep}->${tid}`,
            type: "task-task",
            from: `task:${dep}`,
            to: tid,
            color: "#7c3aed",
            opacity: 0.9,
          });
        }
      }
    }

    // Tool edges (task -> tool) derived from trace
    const toolEdgeSet = new Set<string>();
    for (const e of dedupedTraceRef.current) {
      const tool = String(e.tool || "").trim();
      if (!tool) continue;
      const from = `task:${e.task_id}`;
      const to = `tool:${tool}`;
      if (!nodeById.has(from) || !nodeById.has(to)) continue;
      const key = `${from}=>${to}`;
      if (toolEdgeSet.has(key)) continue;
      toolEdgeSet.add(key);
      edges.push({
        id: `e:${from}->${to}`,
        type: "task-tool",
        from,
        to,
        color: "#d97706",
        dashed: true,
        opacity: 0.9,
      });
    }

    return { nodes, edges };
  };

  const buildEdgeSequence = (edges: BrainEdge[]) => {
    // Animate edges "one by one" in a consistent, judge-friendly order.
    // 1) All goal/task structural edges
    // 2) dependency edges
    // 3) tool edges in the order they appear in trace
    const structural = edges.filter((e) => e.type === "goal-task" || e.type === "task-task");

    const toolOrder: string[] = [];
    const seen = new Set<string>();
    for (const ev of dedupedTraceRef.current) {
      const tool = String(ev.tool || "").trim();
      if (!tool) continue;
      const id = `e:task:${ev.task_id}->tool:${tool}`;
      if (seen.has(id)) continue;
      seen.add(id);
      toolOrder.push(id);
    }

    const tools = edges
      .filter((e) => e.type === "task-tool")
      .sort((a, b) => toolOrder.indexOf(a.id) - toolOrder.indexOf(b.id));

    const ordered = [...structural, ...tools];
    return ordered.map((e) => e.id);
  };

  const animRef = useRef<{ startedAt: number; edgeIndex: number; edgeProgress: number; sequenceKey: string }>({
    startedAt: 0,
    edgeIndex: 0,
    edgeProgress: 0,
    sequenceKey: "",
  });
  const seqLenRef = useRef<number>(0);
  const edgeAnimLoopRef = useRef<number | null>(null);

  const hash01 = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967295;
  };

  const spawnBurst = (x: number, y: number, color: string, strength = 1) => {
    const now = performance.now();
    const count = Math.floor(10 + 18 * strength);
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const speed = (0.18 + Math.random() * 0.65) * (strength * 1.1);
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        ttlMs: 850 + Math.random() * 750,
        bornAt: now,
        color,
        size: 1.2 + Math.random() * 2.2,
      });
    }

    // cap for perf
    if (particlesRef.current.length > 1200) {
      particlesRef.current.splice(0, particlesRef.current.length - 900);
    }
  };

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    tickRef.current += 1;
    const { width, height, dpr } = sizeRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    dotGrid(ctx, width, height);

    const allTrace = dedupedTraceRef.current;
    const nodeStates = deriveNodeStates(tasksRef.current, allTrace);
    const { nodes, edges } = buildStaticLayout(width, height);
    const nodeById = new Map<string, BrainNode>();
    for (const n of nodes) nodeById.set(n.id, n);

    nodesRef.current = nodes;
    edgesRef.current = edges;
    nodeByIdRef.current = nodeById;

    const seq = buildEdgeSequence(edges);
    const seqKey = `${tasksRef.current.length}:${dedupedTraceRef.current.length}:${seq.join("|")}`;
    seqLenRef.current = seq.length;
    if (animRef.current.sequenceKey !== seqKey) {
      animRef.current = { startedAt: performance.now(), edgeIndex: 0, edgeProgress: 0, sequenceKey: seqKey };
    }

    // advance animation
    const EDGE_DURATION_MS = 260;
    const now = performance.now();
    const elapsed = now - animRef.current.startedAt;
    const targetIndex = Math.min(seq.length, Math.floor(elapsed / EDGE_DURATION_MS));
    const localT = (elapsed % EDGE_DURATION_MS) / EDGE_DURATION_MS;
    animRef.current.edgeIndex = targetIndex;
    animRef.current.edgeProgress = localT;

    const visibleEdges = new Set<string>();
    for (let i = 0; i < targetIndex; i += 1) visibleEdges.add(seq[i]);
    const activeEdgeId = targetIndex < seq.length ? seq[targetIndex] : null;

    const ambientActive = ambientActiveRef.current;
    const tNow = performance.now();
    const tSec = tNow / 1000;

    // Draw edges (partial for current active)
    for (const e of edges) {
      if (!visibleEdges.has(e.id) && e.id !== activeEdgeId) continue;
      const from = nodeById.get(e.from);
      const to = nodeById.get(e.to);
      if (!from || !to) continue;

      const x1 = from.x;
      const y1 = from.y;
      const x2 = to.x;
      const y2 = to.y;

      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const shorten = 18;
      const endX = x2 - (dx / len) * shorten;
      const endY = y2 - (dy / len) * shorten;

      const isActive = e.id === activeEdgeId;
      const t = isActive ? animRef.current.edgeProgress : 1;
      const midX = x1 + (endX - x1) * t;
      const midY = y1 + (endY - y1) * t;

      ctx.save();
      ctx.globalAlpha = e.opacity ?? 1;
      ctx.strokeStyle = e.color;
      const baseW = e.type === "task-tool" ? 1.6 : 1.4;
      ctx.lineWidth = ambientActive ? baseW + 0.3 : baseW;
      if (e.dashed) ctx.setLineDash([6, 5]);
      if (ambientActive) {
        const glow = 7 + 6 * (0.5 + 0.5 * Math.sin(tSec * 2.1 + hash01(e.id) * 12));
        ctx.shadowColor = e.color;
        ctx.shadowBlur = glow;
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(midX, midY);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!isActive) {
        drawArrowhead(ctx, x1, y1, endX, endY, e.color);
      }
      ctx.restore();
    }

    // Draw nodes (static, reference-like)
    for (const n of nodes) {
      if (n.type === "goal") {
        const pulse = ambientActive ? 1 + 0.05 * Math.sin(tSec * 2.6 + hash01(n.id) * 20) : 1;
        const r = 18 * pulse;
        if (ambientActive) {
          ctx.save();
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 7, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(16,185,129,0.25)";
          ctx.lineWidth = 2;
          ctx.shadowColor = "#10b981";
          ctx.shadowBlur = 12;
          ctx.stroke();
          ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = "#052e2b";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#10b981";
        ctx.stroke();
        ctx.font = "12px sans-serif";
        ctx.fillStyle = "#6ee7b7";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText("Goal intake", n.x, n.y + 18);
        continue;
      }

      if (n.type === "tool" && n.toolName) {
        const w = 56;
        const h = 20;
        drawRoundedRect(ctx, n.x - w / 2, n.y - h / 2, w, h, 5);
        ctx.fillStyle = "#7c4a02";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#f59e0b";
        ctx.stroke();
        ctx.font = "11px sans-serif";
        ctx.fillStyle = "#fde68a";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(truncateText(n.toolName, 12), n.x, n.y);
        continue;
      }

      if (n.type === "task" && n.taskId !== undefined) {
        const state = nodeStates.get(n.id) ?? "pending";
        const t = tasksRef.current.find((x) => x.id === n.taskId);
        const label = t ? truncateText(t.task, 14) : `Task ${n.taskId}`;
        const baseRadius = 18;
        const activity = state === "running" ? 1 : state === "done" ? 0.55 : 0.25;
        const pulse = ambientActive ? 1 + (0.08 + 0.06 * activity) * Math.sin(tSec * (2.4 + 0.8 * activity) + hash01(n.id) * 18) : 1;
        const radius = baseRadius * pulse;

        if (ambientActive) {
          ctx.save();
          const glowColor = state === "done" ? "rgba(16,185,129,0.28)" : state === "running" ? "rgba(124,58,237,0.32)" : "rgba(148,163,184,0.12)";
          ctx.globalAlpha = 0.95;
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius + 10, 0, Math.PI * 2);
          ctx.strokeStyle = glowColor;
          ctx.lineWidth = 2;
          ctx.shadowColor = state === "done" ? "#10b981" : state === "running" ? "#7c3aed" : "#94a3b8";
          ctx.shadowBlur = 14;
          ctx.stroke();
          ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = state === "done" ? "#052e2b" : state === "running" ? "#1e0a3c" : "#0b1020";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = state === "done" ? "#10b981" : state === "running" ? "#7c3aed" : "#334155";
        ctx.stroke();

        ctx.font = "12px sans-serif";
        ctx.fillStyle = state === "done" ? "#6ee7b7" : state === "running" ? "#c4b5fd" : "#94a3b8";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(label, n.x, n.y + 18);
      }
    }

    if (ambientActive) {
      // update + draw burst particles
      const next: BurstParticle[] = [];
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of particlesRef.current) {
        const age = tNow - p.bornAt;
        if (age >= p.ttlMs) continue;
        const k = age / p.ttlMs;
        const fade = 1 - k;
        const x = p.x + p.vx * age;
        const y = p.y + p.vy * age;
        next.push(p);

        ctx.globalAlpha = 0.22 + 0.55 * fade;
        ctx.beginPath();
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 18 * fade;
        ctx.arc(x, y, p.size * (0.9 + 0.7 * fade), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      particlesRef.current = next;
    }
  };

  const scheduleRender = () => {
    if (rafPendingRef.current) return;
    rafPendingRef.current = true;
    rafRef.current = requestAnimationFrame(() => {
      rafPendingRef.current = false;
      renderCanvas();
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    syncCanvasSize();
    scheduleRender();

    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!cr) return;
      syncCanvasSize();
      const { width: newWidth, height: currentHeight } = sizeRef.current;

      void newWidth;
      void currentHeight;
      scheduleRender();
    });

    ro.observe(container);

    return () => {
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      rafPendingRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // When graph inputs change, re-render; animation resets via sequence key.
    scheduleRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks.length, dedupedTraceEvents.length]);

  useEffect(() => {
    // Ambient TV: spawn bursts when new tool calls/events arrive, especially when multiple tasks fire together.
    const layout = nodeByIdRef.current;
    const trace = dedupedTraceEvents;
    const startAt = lastProcessedTraceLenRef.current;
    if (startAt >= trace.length) return;

    const fresh = trace.slice(startAt);
    lastProcessedTraceLenRef.current = trace.length;

    let burstStrength = 0.8;
    const toolCalls = fresh.filter((e) => e.phase === "tool_call");
    if (toolCalls.length >= 2) burstStrength = 1.6;
    else if (toolCalls.length === 1) burstStrength = 1.1;

    for (const ev of fresh) {
      if (!ev?.task_id) continue;
      const node = layout.get(`task:${ev.task_id}`);
      if (!node) continue;

      const color =
        ev.phase === "error"
          ? "#ef4444"
          : ev.phase === "tool_call"
            ? "#f59e0b"
            : ev.phase === "task_complete"
              ? "#10b981"
              : "#7c3aed";

      const strength = ev.phase === "tool_call" ? burstStrength : 0.75;
      spawnBurst(node.x, node.y, color, strength);
    }
  }, [dedupedTraceEvents]);

  useEffect(() => {
    const shouldAmbient = isFullscreen;
    ambientActiveRef.current = shouldAmbient;

    if (!shouldAmbient) {
      if (ambientLoopRef.current) cancelAnimationFrame(ambientLoopRef.current);
      ambientLoopRef.current = null;
      scheduleRender();
      return;
    }

    const loop = () => {
      renderCanvas();
      ambientLoopRef.current = requestAnimationFrame(loop);
    };

    loop();

    return () => {
      if (ambientLoopRef.current) cancelAnimationFrame(ambientLoopRef.current);
      ambientLoopRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullscreen]);

  useEffect(() => {
    // Ensure edge animation actually progresses in non-fullscreen mode.
    // (In fullscreen we already have a continuous ambient loop.)
    if (isFullscreen) {
      if (edgeAnimLoopRef.current) cancelAnimationFrame(edgeAnimLoopRef.current);
      edgeAnimLoopRef.current = null;
      return;
    }

    const loop = () => {
      renderCanvas();
      const done = animRef.current.edgeIndex >= (seqLenRef.current || 0);
      if (done) {
        edgeAnimLoopRef.current = null;
        return;
      }
      edgeAnimLoopRef.current = requestAnimationFrame(loop);
    };

    // Start a short-lived loop whenever inputs change.
    if (edgeAnimLoopRef.current) cancelAnimationFrame(edgeAnimLoopRef.current);
    edgeAnimLoopRef.current = requestAnimationFrame(loop);

    return () => {
      if (edgeAnimLoopRef.current) cancelAnimationFrame(edgeAnimLoopRef.current);
      edgeAnimLoopRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullscreen, tasks.length, dedupedTraceEvents.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const getHovered = (mx: number, my: number) => {
      const nodeById = new Map<string, BrainNode>();
      for (const n of nodesRef.current) nodeById.set(n.id, n);

      // tasks first so they win hover over tools if overlapping
      const allNodes = [...nodesRef.current].sort((a, b) => {
        const rank = (t: BrainNodeType) => (t === "task" ? 0 : t === "tool" ? 1 : 2);
        return rank(a.type) - rank(b.type);
      });

      for (const n of allNodes) {
        const cx = n.x ?? sizeRef.current.width / 2;
        const cy = n.y ?? sizeRef.current.height / 2;
        if (n.type === "goal") {
          const r = 22;
          const dx = mx - cx;
          const dy = my - cy;
          if (dx * dx + dy * dy <= r * r) return n;
        } else if (n.type === "task") {
          const w = 100;
          const h = 44;
          if (mx >= cx - w / 2 && mx <= cx + w / 2 && my >= cy - h / 2 && my <= cy + h / 2) return n;
        } else if (n.type === "tool") {
          const w = 70;
          const h = 26;
          if (mx >= cx - w / 2 && mx <= cx + w / 2 && my >= cy - h / 2 && my <= cy + h / 2) return n;
        }
      }

      return null;
    };

    const onMouseMove = (ev: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;

      const hovered = getHovered(mx, my);
      const hoveredId = hovered?.id ?? null;
      if (hoveredId === hoveredNodeIdRef.current) {
        // Still update tooltip position if visible
        if (tooltip.visible && hoveredId) {
          setTooltip((prev) => ({ ...prev, x: mx + 12, y: my + 12 }));
        }
        return;
      }

      hoveredNodeIdRef.current = hoveredId;
      if (!hovered || hovered.type !== "task" || hovered.taskId === undefined) {
        setTooltip((prev) => ({ ...prev, visible: false, taskId: null }));
        return;
      }

      setTooltip({
        visible: true,
        taskId: hovered.taskId,
        x: mx + 12,
        y: my + 12,
      });
    };

    const onClick = () => {
      const hoveredId = hoveredNodeIdRef.current;
      if (!hoveredId) {
        onNodeClick?.(null, traceEvents);
        return;
      }
      const node = nodesRef.current.find((n) => n.id === hoveredId);
      if (!node || node.type !== "task" || node.taskId === undefined) {
        onNodeClick?.(null, traceEvents);
        return;
      }
      const task = tasksRef.current.find((t) => t.id === node.taskId) ?? null;
      onNodeClick?.(task, traceEvents);
    };

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("click", onClick);

    return () => {
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("click", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onNodeClick, traceEvents, tasks]);

  const hoveredTask = useMemo(() => {
    if (!tooltip.visible || tooltip.taskId === null) return null;
    return tasks.find((t) => t.id === tooltip.taskId) ?? null;
  }, [tooltip.visible, tooltip.taskId, tasks]);

  const hoveredTaskToolAndPreview = useMemo(() => {
    if (!hoveredTask) return { toolUsed: "", status: "pending" as NodeState, rawPreview: "" };
    const trace = dedupedTraceEvents;
    const status = getNodeState(hoveredTask.id, trace);

    const eventsForTask = trace.filter((e) => e.task_id === hoveredTask.id);
    const lastWithTool = [...eventsForTask].sort((a, b) => parseIsoTimestamp(a.timestamp) - parseIsoTimestamp(b.timestamp)).reverse().find((e) => e.tool && String(e.tool).trim());
    const toolUsed = lastWithTool?.tool ? String(lastWithTool.tool) : "";

    const lastWithRaw = [...eventsForTask].sort((a, b) => parseIsoTimestamp(a.timestamp) - parseIsoTimestamp(b.timestamp)).reverse().find((e) => e.raw_output && String(e.raw_output).trim());
    const rawPreview = lastWithRaw?.raw_output ? safeString(lastWithRaw.raw_output).slice(0, 120) : "";
    return { toolUsed, status, rawPreview };
  }, [hoveredTask, dedupedTraceEvents]);

  const doneCount = tasks.filter((t) => {
    const state = getNodeState(t.id, dedupedTraceEvents);
    return state === "done";
  }).length;

  const toolCallCount = dedupedTraceEvents.filter((e) => e.phase === "tool_call").length;

  const LegendDot = ({ color, label, pulse }: { color: string; label: string; pulse?: boolean }) => (
    <span className="flex items-center gap-2">
      <span
        className={`w-2 h-2 rounded-full ${pulse ? "animate-pulse" : ""}`}
        style={{ background: color }}
      />
      <span>{label}</span>
    </span>
  );

  const LegendSquare = ({ color, label }: { color: string; label: string }) => (
    <span className="flex items-center gap-2">
      <span
        className="w-3 h-3 rounded-sm"
        style={{ background: color }}
      />
      <span>{label}</span>
    </span>
  );

  useEffect(() => {
    const onFullscreenChange = () => {
      const fsElement = document.fullscreenElement;
      const active = fsElement === rootRef.current;
      isFullscreenRef.current = active;
      setIsFullscreen(active);

      requestAnimationFrame(() => {
        syncCanvasSize();
        scheduleRender();
      });
      // Some browsers update fullscreen layout slightly later.
      window.setTimeout(() => {
        syncCanvasSize();
        scheduleRender();
      }, 120);
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleFullscreen = async () => {
    if (!rootRef.current) return;
    if (document.fullscreenElement === rootRef.current) {
      await document.exitFullscreen();
      return;
    }
    await rootRef.current.requestFullscreen();
  };

  return (
    <div
      ref={rootRef}
      className="relative rounded-xl overflow-hidden"
      style={{
        background: "#0a0a12",
        border: "1px solid rgba(255,255,255,0.06)",
        boxShadow: "0 12px 40px rgba(0,0,0,0.45)",
        width: isFullscreen ? "100vw" : "100%",
        height: isFullscreen ? "100vh" : "auto",
        borderRadius: isFullscreen ? 0 : undefined,
      }}
    >
      <button
        type="button"
        onClick={toggleFullscreen}
        className="absolute right-3 top-3 z-30 text-xs px-3 py-1 rounded-md border border-white/20 bg-black/70 text-white hover:bg-black/85 transition shadow"
        title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
      >
        {isFullscreen ? "Exit Full Screen" : "Full Screen"}
      </button>

      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-white/5 bg-black/15">
        <div className="w-2 h-2 rounded-full bg-violet-500 shadow-[0_0_0_4px_rgba(124,58,237,0.25)] animate-pulse" />
        <span className="text-xs text-violet-200 font-semibold">{isFullscreen ? "Ambient TV" : "Agent brain"}</span>
        <span className="text-xs text-sky-300">{isFullscreen ? "— 60fps" : "— live"}</span>

        <span
          className={`ml-2 text-xs px-2 py-0.5 rounded-full border ${
            isRunning
              ? "bg-violet-950 text-violet-300 border-violet-800 animate-pulse"
              : "bg-emerald-950 text-emerald-300 border-emerald-800"
          }`}
        >
          {isRunning ? "running" : "complete"}
        </span>

        <div className="ml-auto flex gap-4 text-xs text-slate-300/70">
          <span>
            {doneCount}/{tasks.length} tasks
          </span>
          <span>{toolCallCount} tool calls</span>
          <span>{elapsedSeconds}s</span>
        </div>
      </div>

      {/* Canvas area */}
      <div
        ref={containerRef}
        className="relative w-full"
        style={{ height: isFullscreen ? "calc(100vh - 72px)" : 380 }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: isFullscreen ? "calc(100vh - 72px)" : 380, display: "block" }}
        />

        {/* Tooltip (HTML div, not canvas-drawn) */}
        {tooltip.visible && hoveredTask && (
          <div
            ref={tooltipRef}
            className="absolute z-20 rounded-lg border border-white/10 bg-black/70 px-3 py-2 text-white shadow-lg backdrop-blur"
            style={{
              left: tooltip.x,
              top: tooltip.y,
              width: 260,
              pointerEvents: "none",
            }}
          >
            <div className="text-xs text-gray-300 font-semibold mb-2">Task</div>
            <div className="text-xs text-white/90 leading-relaxed break-words whitespace-normal">
              {hoveredTask.task}
            </div>

            <div className="mt-2 flex items-center gap-2">
              <span
                className="text-[11px] px-2 py-0.5 rounded-full border"
                style={{
                  background: `${agentColor(hoveredTask.agent)}22`,
                  borderColor: `${agentColor(hoveredTask.agent)}55`,
                  color: agentColor(hoveredTask.agent),
                }}
              >
                {hoveredTask.agent}
              </span>
              {hoveredTaskToolAndPreview.toolUsed && (
                <span className="text-[11px] text-gray-300">
                  tool:{" "}
                  <span className="text-gray-100">
                    {hoveredTaskToolAndPreview.toolUsed}
                  </span>
                </span>
              )}
            </div>

            <div className="mt-2 text-[11px] text-gray-300">
              status:{" "}
              <span className="text-gray-100">{hoveredTaskToolAndPreview.status}</span>
            </div>

            {hoveredTaskToolAndPreview.rawPreview && (
              <div className="mt-2 text-[11px] text-gray-400 whitespace-pre-wrap">
                {hoveredTaskToolAndPreview.rawPreview}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex gap-4 px-4 py-2 text-xs text-gray-500 bg-transparent">
        <LegendDot color="#3b3b5c" label="pending" />
        <LegendDot color="#7c3aed" label="running" pulse />
        <LegendDot color="#059669" label="done" />
        <LegendDot color="#dc2626" label="failed" />
        <LegendSquare color="#d97706" label="tool" />
      </div>
    </div>
  );
}

