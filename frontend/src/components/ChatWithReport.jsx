import { useEffect, useMemo, useRef, useState } from "react";
import { chatWithReport } from "../lib/api";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import { useTextToSpeech } from "../hooks/useTextToSpeech";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

export default function ChatWithReport({ report, language, themeId }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const bottomRef = useRef(null);
  const { speak, stop: stopTts, isSpeaking } = useTextToSpeech();

  const hasReport = !!report && typeof report === "object";

  const { status, interimTranscript, errorMessage, start, stop, clearError } = useSpeechRecognition({
    langCode: language?.code || "en",
    onResult: (text, isFinal) => {
      setQuestion(text);
      if (isFinal) stop();
    },
  });

  useEffect(() => {
    if (!errorMessage) return;
    const t = setTimeout(() => clearError(), 3500);
    return () => clearTimeout(t);
  }, [errorMessage, clearError]);

  const suggested = useMemo(
    () => [
      "What would you recommend for a ₹50K budget?",
      "What are the top 3 next steps for the next 7 days?",
      "What are the biggest risks and how do I reduce them?",
    ],
    [],
  );

  const ask = async (q) => {
    const trimmed = String(q || "").trim();
    if (!trimmed || !hasReport || loading) return;

    setLoading(true);
    setError("");
    stopTts();

    const nextMessages = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setQuestion("");

    try {
      const res = await chatWithReport({
        report,
        messages,
        question: trimmed,
        language,
        themeId,
      });
      const answer = String(res?.answer || "").trim();
      const finalAnswer = answer || "No answer returned.";
      setMessages((prev) => [...prev, { role: "assistant", content: finalAnswer }]);
      if (autoSpeak && finalAnswer.trim()) speak(finalAnswer, language?.code || "en");
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
    } catch (e) {
      setError(e?.message || "Follow-up chat failed");
      setMessages((prev) => prev.slice(0, Math.max(0, prev.length - 1)));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl bg-surface p-6 shadow-soft animate-rise">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-xl text-ink">Chat with your report</h2>
          <p className="mt-1 text-sm text-ink/70">
            Ask follow-up questions. Answers use the generated report as context.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            className="rounded-md border border-ink/20 bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-mist"
            title="Auto speak answers"
          >
            Auto speak: {autoSpeak ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => (isSpeaking ? stopTts() : speak(messages.slice().reverse().find((m) => m.role === "assistant")?.content || "", language?.code || "en"))}
            className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            disabled={!messages.some((m) => m.role === "assistant")}
            title="Speak/Stop last answer"
          >
            {isSpeaking ? "Stop" : "Speak"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError("");
              setQuestion("");
              stopTts();
              stop();
            }}
            className="rounded-md border border-ink/20 bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-mist"
            disabled={loading || messages.length === 0}
          >
            Clear chat
          </button>
        </div>
      </div>

      {!hasReport && <p className="text-ink/70">Run the agent first to generate a report.</p>}

      {hasReport && (
        <>
          {messages.length === 0 && (
            <div className="mb-4 rounded-xl bg-mist p-4">
              <p className="text-sm font-medium text-ink">Try a follow-up:</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {suggested.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="rounded-full border border-ink/15 bg-white px-3 py-1.5 text-sm text-ink hover:bg-white/70"
                    disabled={loading}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mb-4 max-h-[280px] overflow-auto rounded-xl border border-ink/10 bg-white/60 p-3">
            {messages.length === 0 && (
              <p className="text-sm text-ink/70">
                No follow-up yet. Ask something like: “What would you recommend for a ₹50K budget?”
              </p>
            )}
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={cx(
                  "mb-3 flex",
                  m.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                <div
                  className={cx(
                    "max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap",
                    m.role === "user"
                      ? "bg-ocean text-white"
                      : "bg-surface border border-ink/10 text-ink",
                  )}
                >
                  {m.content}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-700">{error}</div>}

          <div className="flex items-end gap-2">
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a follow-up question…"
              rows={2}
              className="flex-1 resize-none rounded-xl border border-ink/20 bg-white p-3 text-sm text-ink outline-none transition focus:border-ocean focus:ring-2 focus:ring-ocean/20"
              disabled={loading}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask(question);
                }
              }}
            />
            <button
              type="button"
              onClick={() => (status === "listening" || status === "processing" ? stop() : start())}
              disabled={loading}
              className="rounded-xl border border-ink/15 bg-white px-4 py-3 text-sm font-medium text-ink hover:bg-mist disabled:cursor-not-allowed disabled:opacity-60"
              title="Voice input in selected language"
            >
              {status === "listening" || status === "processing" ? "Stop" : "Voice"}
            </button>
            <button
              type="button"
              onClick={() => ask(question)}
              disabled={loading || !question.trim()}
              className="rounded-xl bg-ocean px-5 py-3 text-sm font-medium text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Asking..." : "Ask"}
            </button>
          </div>

          {(status !== "idle" || errorMessage) && (
            <div className="mt-2 text-xs">
              {status !== "idle" && (
                <p className="text-ink/70">
                  Voice: {status}
                  {interimTranscript
                    ? ` — “${interimTranscript.slice(0, 80)}${interimTranscript.length > 80 ? "…" : ""}”`
                    : ""}
                </p>
              )}
              {errorMessage && <p className="text-red-600">{errorMessage}</p>}
            </div>
          )}
        </>
      )}
    </section>

  );
}

