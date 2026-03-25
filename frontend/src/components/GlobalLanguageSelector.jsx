import { useState } from "react";
import LanguageSelector from "./LanguageSelector";
import { useTranslation } from "../context/TranslationContext";

export default function GlobalLanguageSelector() {
  const { currentLanguage, setLanguage } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-xl border border-white/25 bg-black/30 px-3 py-1.5 text-sm font-medium text-white hover:bg-black/40"
      >
        {currentLanguage?.native || "English"} ({currentLanguage?.code || "en"})
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-xl border border-ink/10 bg-white p-3 shadow-soft z-50">
          <p className="mb-2 text-xs font-medium text-ink/70">Translate website</p>
          <LanguageSelector
            value={currentLanguage}
            onChange={async (lang) => {
              await setLanguage(lang);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

