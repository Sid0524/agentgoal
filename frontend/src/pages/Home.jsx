import { useEffect, useMemo, useState } from "react";
import GoalInput from "../components/GoalInput";
import OutputPanel from "../components/OutputPanel";
import TracePanel from "../components/TracePanel";
import AgentBrainVisualizer from "../components/AgentBrainVisualizer";
import { runAgentStream } from "../lib/api";
import GlobalLanguageSelector from "../components/GlobalLanguageSelector";
import { useTranslation } from "../context/TranslationContext";
import { useTextToSpeech } from "../hooks/useTextToSpeech";
import ThemeSwitcher from "../components/ThemeSwitcher";
import { useTheme } from "../context/ThemeContext";
import ChatWithReport from "../components/ChatWithReport";

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [trace, setTrace] = useState([]);
  const [output, setOutput] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showBrain, setShowBrain] = useState(false);
  const { currentLanguage } = useTranslation();
  const { speak, stop, isSpeaking } = useTextToSpeech();
  const [autoSpeak, setAutoSpeak] = useState(true);
  const { theme } = useTheme();

  useEffect(() => {
    if (!loading) {
      setElapsedSeconds(0);
      return;
    }

    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [loading]);

  const stepSummary = useMemo(() => {
    if (!trace.length) return "No execution yet.";
    const latest = trace[trace.length - 1];
    return `Step ${trace.length}: ${latest.phase}`;
  }, [trace]);

  const phaseSummary = useMemo(() => {
    const buckets = {
      goal_intake: 0,
      task_decomposition: 0,
      tool_selection: 0,
      tool_call: 0,
      execution: 0,
      final_output: 0,
    };

    for (const item of trace) {
      if (buckets[item.phase] !== undefined) {
        buckets[item.phase] += 1;
      }
    }

    const latestPhase = trace.length ? trace[trace.length - 1].phase : "idle";
    return { buckets, latestPhase };
  }, [trace]);

  const formatPhase = (phase) =>
    phase
      .split("_")
      .map((word) => word[0]?.toUpperCase() + word.slice(1))
      .join(" ");

  const handleRunAgent = async (goal, language) => {
    setLoading(true);
    setError("");
    setTrace([]);
    setOutput(null);
    setTasks([]);
    setShowBrain(true);
    stop();

    try {
      const result = await runAgentStream(goal, {
        language: language || currentLanguage,
        themeId: theme,
        onEvent: (event) => {
          if (event.type === "trace" && event.data) {
            setTrace((prev) => [...prev, event.data]);

            if (
              event.data.phase === "task_decomposition" &&
              Array.isArray(event.data.raw_output)
            ) {
              setTasks(event.data.raw_output);
            }

            if (
              event.data.phase === "final_output" &&
              event.data.refined_output &&
              typeof event.data.refined_output === "object"
            ) {
              setOutput(event.data.refined_output);
            }
          }
        },
      });

      setTrace(result.trace || []);
      setOutput(result.final_output || null);
      setTasks(result.tasks || []);

      const lang = language || currentLanguage;
      if (autoSpeak && result?.final_output) {
        const summary = result.final_output?.summary;
        const recommendation = result.final_output?.sections?.Recommendation;
        const speakText = [summary, recommendation].filter(Boolean).join("\n\n");
        if (speakText.trim()) speak(speakText, lang?.code || "en");
      }
    } catch (err) {
      setError(err.message || "Agent execution failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="min-h-screen pb-10"
      style={{
        background: `linear-gradient(135deg, var(--gm-bg-from), var(--gm-bg-via), var(--gm-bg-to))`,
      }}
    >
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
        <header
          className="mb-6 rounded-3xl px-6 py-8 shadow-soft"
          style={{ background: "var(--gm-header-bg)", color: "var(--gm-header-fg)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-mist/70">Agentic AI Dashboard</p>
              <h1 className="mt-2 font-heading text-4xl sm:text-5xl">GoalMind</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                  setError("");
                  setTrace([]);
                  setOutput(null);
                  setTasks([]);
                  setShowBrain(false);
                }}
                className="rounded-xl border border-white/25 bg-black/30 px-3 py-1.5 text-sm font-medium text-white hover:bg-black/40"
                title="Home"
                aria-label="Home"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="text-base leading-none">⌂</span>
                  <span className="hidden sm:inline">Home</span>
                </span>
              </button>
              <ThemeSwitcher />
              <GlobalLanguageSelector />
            </div>
          </div>
          <p className="mt-3 max-w-3xl text-sm text-mist/85 sm:text-base">
            Autonomous AI that thinks, plans, executes tasks with tool selection, and returns a full reasoning trace.
          </p>
        </header>

        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>}

        <div
          className="mb-4 space-y-3 rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: "color-mix(in srgb, var(--gm-accent) 25%, transparent)", background: "var(--gm-panel)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            {loading && (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold tracking-wide text-rose-700">
                <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                LIVE
              </span>
            )}
            <span>
              {loading ? `Agent is executing tasks... ${elapsedSeconds}s elapsed` : stepSummary}
            </span>
            <span className="rounded bg-mist px-2 py-0.5 text-xs text-ink/80">
              Phase: {formatPhase(phaseSummary.latestPhase)}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(phaseSummary.buckets).map(([phase, count]) => (
              <span key={phase} className="rounded-full border border-ink/10 bg-white px-2.5 py-1 text-ink/80">
                {formatPhase(phase)}: {count}
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-1">
            <GoalInput onRun={handleRunAgent} loading={loading} />
            <section className="rounded-2xl bg-surface p-6 shadow-soft">
              <h2 className="font-heading text-xl text-ink">Task Graph</h2>
              {!tasks.length && <p className="mt-3 text-ink/70">Tasks appear after decomposition.</p>}
              {!!tasks.length && (
                <ul className="mt-3 space-y-2 text-sm text-ink/90">
                  {tasks.map((task) => (
                    <li key={task.id} className="rounded-lg border border-ink/10 p-3">
                      <p className="font-medium">{task.id}. {task.task}</p>
                      <p className="text-xs text-ink/70">
                        Agent: {task.agent} | Depends on: {task.depends_on?.length ? task.depends_on.join(", ") : "None"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="space-y-6 xl:col-span-2">
            {(tasks.length > 0 || trace.length > 0) && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowBrain((v) => !v)}
                  className="rounded-xl bg-ink px-4 py-2 text-sm font-medium text-white/90 hover:bg-black/30 border border-white/10"
                >
                  {showBrain ? "Hide Live Brain Agent" : "Show Live Brain Agent"}
                </button>
              </div>
            )}
            {showBrain && (
              <AgentBrainVisualizer
                tasks={tasks}
                traceEvents={trace}
                isRunning={loading}
              />
            )}
            <OutputPanel
              output={output}
              tts={{
                isSpeaking,
                autoSpeak,
                setAutoSpeak,
                onSpeak: () => {
                  const summary = output?.summary;
                  const recommendation = output?.sections?.Recommendation;
                  const speakText = [summary, recommendation].filter(Boolean).join("\n\n");
                  if (speakText?.trim()) speak(speakText, currentLanguage?.code || "en");
                },
                onStop: stop,
              }}
            />
            <ChatWithReport report={output} language={currentLanguage} themeId={theme} />
            <TracePanel trace={trace} loading={loading} />
          </div>
        </div>
      </div>
    </main>
  );
}
