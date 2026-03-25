const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8001";

export async function runAgent(goal, { language, themeId } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 130000);

  try {
    const response = await fetch(`${API_BASE}/run-agent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        goal,
        language_code: language?.code,
        language_name: language?.name,
        theme_id: themeId,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text();
      let detail = text;
      try {
        const parsed = JSON.parse(text);
        detail = parsed?.detail || text;
      } catch {
        // Keep raw text when response is not JSON.
      }
      throw new Error(detail || "Failed to run agent");
    }

    try {
      return await response.json();
    } catch {
      throw new Error("Invalid response format from backend");
    }
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Request timed out. Try a shorter goal.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function runAgentStream(goal, { onEvent, language, themeId } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 190000);

  const response = await fetch(`${API_BASE}/run-agent-stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      goal,
      language_code: language?.code,
      language_name: language?.name,
      theme_id: themeId,
    }),
    signal: controller.signal,
  });

  if (!response.ok || !response.body) {
    const text = await response.text();
    let detail = text;
    try {
      const parsed = JSON.parse(text);
      detail = parsed?.detail || text;
    } catch {
      // Keep raw text when response is not JSON.
    }
    throw new Error(detail || "Failed to start agent stream");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";

      for (const chunk of chunks) {
        const dataLine = chunk
          .split("\n")
          .find((line) => line.startsWith("data: "));

        if (!dataLine) continue;

        let payload;
        try {
          payload = JSON.parse(dataLine.slice(6));
        } catch {
          continue;
        }

        onEvent?.(payload);

        if (payload.type === "result") {
          finalResult = payload.data;
        }
        if (payload.type === "error") {
          throw new Error(payload.message || "Agent execution failed");
        }
      }
    }
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Streaming request timed out. Try a shorter goal.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    reader.releaseLock();
  }

  if (!finalResult) {
    throw new Error("Stream ended before final result was received");
  }

  return finalResult;
}

export async function chatWithReport({ report, messages, question, language, themeId }) {
  const response = await fetch(`${API_BASE}/chat-with-report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      report,
      messages: [
        ...(messages || []),
        ...(question ? [{ role: "user", content: String(question) }] : []),
      ],
      language_code: language?.code,
      language_name: language?.name,
      theme_id: themeId,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Follow-up chat failed");
  }

  const data = await response.json();
  return data;
}
