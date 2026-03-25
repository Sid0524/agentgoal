import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "../context/TranslationContext";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import { SUPPORTED_LANGUAGES } from "../lib/languages";
import LanguageSelector from "./LanguageSelector";

const DEMO_PROMPT = "Validate my AI startup idea";

export default function GoalInput({ onRun, loading }) {
  const [goal, setGoal] = useState(DEMO_PROMPT);
  const { currentLanguage, setLanguage } = useTranslation();
  const [languageOpen, setLanguageOpen] = useState(false);

  const lang = currentLanguage || SUPPORTED_LANGUAGES.find((l) => l.code === "en");

  const { status, interimTranscript, errorMessage, start, stop, clearError } = useSpeechRecognition({
    langCode: lang?.code || "en",
    onResult: (text, isFinal) => {
      setGoal(text);
      if (isFinal) stop();
    },
  });

  const micLabel = useMemo(() => {
    if (status === "listening") return "Listening...";
    if (status === "processing") return "Processing...";
    return "Voice";
  }, [status]);

  useEffect(() => {
    if (!errorMessage) return;
    const t = setTimeout(() => clearError(), 3500);
    return () => clearTimeout(t);
  }, [errorMessage, clearError]);

  return (
    <section className="rounded-2xl bg-surface p-6 shadow-soft animate-rise">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-heading text-xl text-ink">Goal Intake</h2>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setLanguageOpen((v) => !v)}
              className="rounded-md border border-ink/20 bg-white px-3 py-1 text-sm text-ink hover:bg-mist"
              title="Answer language (also used for voice + speech)"
            >
              {(lang?.native || "English") + " (" + (lang?.name || "English") + ")"}
            </button>
            {languageOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-xl border border-ink/10 bg-white p-3 shadow-soft">
                <p className="mb-2 text-xs font-medium text-ink/70">
                  Search in English (e.g., Hindi, Telugu, French)
                </p>
                <LanguageSelector
                  value={lang}
                  onChange={async (next) => {
                    await setLanguage(next);
                    setLanguageOpen(false);
                  }}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setGoal(DEMO_PROMPT)}
            className="rounded-md border border-ink/20 px-3 py-1 text-sm text-ink hover:bg-mist"
          >
            Use demo
          </button>
        </div>
      </div>

      <textarea
        value={goal}
        onChange={(event) => setGoal(event.target.value)}
        placeholder="Describe your high-level goal..."
        rows={5}
        className="w-full resize-none rounded-xl border border-ink/20 bg-white p-4 text-base text-ink outline-none transition focus:border-ocean focus:ring-2 focus:ring-ocean/20"
      />

      {status !== "idle" && (
        <p className="mt-2 text-xs text-ink/60">
          Voice: {status}
          {interimTranscript ? ` — “${interimTranscript.slice(0, 80)}${interimTranscript.length > 80 ? "…" : ""}”` : ""}
        </p>
      )}
      {errorMessage && <p className="mt-2 text-xs text-red-600">{errorMessage}</p>}

      <div className="mt-4 flex items-center justify-between">
        <p className="text-sm text-ink/70">Example: Analyze my startup idea</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (status === "listening" || status === "processing" ? stop() : start())}
            disabled={loading}
            className="rounded-xl border border-ink/15 bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-mist disabled:cursor-not-allowed disabled:opacity-60"
            title="Voice input in selected language"
          >
            {status === "listening" || status === "processing" ? "Stop" : micLabel}
          </button>
          <button
            type="button"
            onClick={() => onRun(goal, lang)}
            disabled={loading || !goal.trim()}
            className="rounded-xl bg-ocean px-5 py-2.5 font-medium text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Agent running..." : "Run Agent"}
          </button>
        </div>
      </div>
    </section>
  );
}
