import { useMemo, useState } from "react";
import { SUPPORTED_LANGUAGES } from "../lib/languages";

export default function LanguageSelector({ value, onChange }) {
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.code.toLowerCase().includes(s) ||
        l.name.toLowerCase().includes(s) ||
        l.native.toLowerCase().includes(s),
    );
  }, [q]);

  return (
    <div className="flex flex-col gap-2">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search language..."
        className="w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-ocean focus:ring-2 focus:ring-ocean/15"
      />
      <select
        value={value?.code || "en"}
        onChange={(e) => {
          const lang = SUPPORTED_LANGUAGES.find((l) => l.code === e.target.value);
          if (lang) onChange(lang);
        }}
        className="w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-ocean focus:ring-2 focus:ring-ocean/15"
      >
        {filtered.map((l) => (
          <option key={l.code} value={l.code}>
            {l.native} — {l.name} ({l.code})
          </option>
        ))}
      </select>
    </div>
  );
}

