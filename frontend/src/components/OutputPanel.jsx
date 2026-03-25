export default function OutputPanel({ output, tts }) {
  const sections = output?.sections || {};

  const handleExportPdf = () => {
    window.print();
  };

  const renderValue = (value) => {
    if (typeof value === "string") {
      return <p className="mt-2 whitespace-pre-wrap text-sm text-ink/90">{value}</p>;
    }

    if (Array.isArray(value)) {
      return (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink/90">
          {value.map((item, index) => (
            <li key={index}>{typeof item === "string" ? item : JSON.stringify(item)}</li>
          ))}
        </ul>
      );
    }

    if (value && typeof value === "object") {
      if (typeof value.summary === "string" && value.summary.trim()) {
        return (
          <div className="mt-2 text-sm text-ink/90">
            <p className="whitespace-pre-wrap">{value.summary}</p>
            {Array.isArray(value.sources) && value.sources.length > 0 && (
              <p className="mt-2 text-xs text-ink/70">Sources used: {value.sources.length}</p>
            )}
          </div>
        );
      }

      if (typeof value.message === "string" && value.message.trim()) {
        return <p className="mt-2 whitespace-pre-wrap text-sm text-ink/90">{value.message}</p>;
      }

      return (
        <div className="mt-2 space-y-2 text-sm text-ink/90">
          {Object.entries(value).map(([key, item]) => (
            <div key={key}>
              <p className="font-medium capitalize text-ink">{key.replaceAll("_", " ")}</p>
              {Array.isArray(item) ? (
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {item.map((point, idx) => (
                    <li key={idx}>{String(point)}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 whitespace-pre-wrap">{String(item)}</p>
              )}
            </div>
          ))}
        </div>
      );
    }

    return <p className="mt-2 text-sm text-ink/70">{String(value)}</p>;
  };

  return (
    <section className="rounded-2xl bg-surface p-6 shadow-soft animate-rise">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-heading text-xl text-ink">Structured Output</h2>
        <div className="flex items-center gap-2">
          {tts && (
            <>
              <button
                type="button"
                onClick={() => tts.setAutoSpeak?.((v) => !v)}
                className="rounded-md border border-ink/20 bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-mist"
                title="Auto speak after agent completes"
              >
                Auto speak: {tts.autoSpeak ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={() => (tts.isSpeaking ? tts.onStop?.() : tts.onSpeak?.())}
                disabled={!output}
                className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                title="Text-to-speech (speaks in selected language if browser voice exists)"
              >
                {tts.isSpeaking ? "Stop" : "Speak"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!output}
            className="rounded-md bg-coral px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            Export PDF
          </button>
        </div>
      </div>

      {!output && <p className="text-ink/70">Run the agent to generate output.</p>}

      {output && (
        <div className="space-y-4">
          <div className="rounded-xl bg-mist p-4">
            <h3 className="font-heading text-lg text-ink">Summary</h3>
            <p className="mt-2 text-ink/90">{output.summary}</p>
          </div>

          {Object.entries(sections).map(([title, value]) => (
            <div key={title} className="rounded-xl border border-ink/10 p-4">
              <h4 className="font-heading text-base text-ink">{title}</h4>
              {renderValue(value)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
