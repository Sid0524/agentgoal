function formatPhase(phase) {
  return phase
    .split("_")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

export default function TracePanel({ trace, loading }) {
  return (
    <section className="rounded-2xl bg-surface p-6 shadow-soft animate-rise">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-heading text-xl text-ink">Agent Trace Timeline</h2>
        {loading && <span className="text-sm text-ocean">Running...</span>}
      </div>

      {!trace?.length && <p className="text-ink/70">No trace yet.</p>}

      {!!trace?.length && (
        <ol className="relative border-l border-ink/15 pl-5">
          {trace.map((item, index) => (
            <li key={`${item.timestamp}-${index}`} className="mb-5 ml-1">
              <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-ocean" />
              <div className="rounded-lg border border-ink/10 p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wide text-ink/60">
                  <span>{formatPhase(item.phase)}</span>
                  {item.tool && <span className="rounded bg-mist px-2 py-0.5">{item.tool}</span>}
                  {item.agent && <span className="rounded bg-green-50 px-2 py-0.5">{item.agent}</span>}
                  {item.task_id && <span>Task {item.task_id}</span>}
                </div>
                <p className="mt-1 text-sm text-ink">{item.message}</p>
                {item.task && <p className="mt-1 text-sm text-ink/70">{item.task}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
