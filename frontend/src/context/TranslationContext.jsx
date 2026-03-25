import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { SUPPORTED_LANGUAGES, getDefaultLanguage } from "../lib/languages";

const TranslationContext = createContext(null);
const LANG_STORAGE_KEY = "goalmind_language";

const TO_GOOGLE_CODE = {
  zh: "zh-CN",
  en: "en",
};

function getGoogleLangCode(code) {
  return TO_GOOGLE_CODE[code] || code;
}

function getStoredLanguage() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const found = SUPPORTED_LANGUAGES.find((l) => l.code === parsed.code);
      if (found) return found;
    }
  } catch {
    // ignore
  }
  return getDefaultLanguage();
}

function resetGoogleTranslateToEnglish() {
  if (typeof document === "undefined") return;
  document.cookie = "googtrans=/en/en; path=/; max-age=86400";
}

function triggerGoogleTranslate(langCode) {
  if (typeof document === "undefined") return false;

  if (langCode === "en") {
    resetGoogleTranslateToEnglish();
    window.location.reload();
    return true;
  }

  const select = document.querySelector(".goog-te-combo");
  if (!select) return false;

  const googleCode = getGoogleLangCode(langCode);
  const option = Array.from(select.options).find(
    (o) =>
      o.value === googleCode ||
      o.value === langCode ||
      o.value.endsWith(langCode) ||
      o.value.startsWith(langCode + "|"),
  );
  select.value = option ? option.value : googleCode;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function whenGoogleTranslateReady(fn, maxWait = 8000) {
  if (typeof document === "undefined") return;
  if (document.querySelector(".goog-te-combo")) {
    fn();
    return;
  }
  const start = Date.now();
  const id = setInterval(() => {
    if (document.querySelector(".goog-te-combo")) {
      clearInterval(id);
      fn();
    } else if (Date.now() - start > maxWait) {
      clearInterval(id);
    }
  }, 200);
}

export function TranslationProvider({ children }) {
  const [currentLanguage, setCurrentLanguageState] = useState(getStoredLanguage);
  const readyRef = useRef(false);

  const setLanguage = useCallback(async (lang) => {
    if (!lang || lang.code === currentLanguage.code) return;
    localStorage.setItem(
      LANG_STORAGE_KEY,
      JSON.stringify({ code: lang.code, name: lang.name, native: lang.native }),
    );
    setCurrentLanguageState(lang);
    whenGoogleTranslateReady(() => triggerGoogleTranslate(lang.code));
  }, [currentLanguage.code]);

  const reapplyTranslation = useCallback(() => {
    if (currentLanguage.code === "en") return;
    whenGoogleTranslateReady(() => {
      setTimeout(() => triggerGoogleTranslate(currentLanguage.code), 150);
    });
  }, [currentLanguage.code]);

  useEffect(() => {
    const lang = getStoredLanguage();
    if (lang.code === "en") return;
    whenGoogleTranslateReady(() => {
      if (!readyRef.current) {
        readyRef.current = true;
        triggerGoogleTranslate(lang.code);
      }
    });
  }, []);

  useEffect(() => {
    const dir = ["ar", "he", "ur", "fa", "ps"].includes(currentLanguage.code) ? "rtl" : "ltr";
    if (typeof document !== "undefined") {
      document.documentElement.dir = dir;
      document.documentElement.lang = currentLanguage.code;
    }
  }, [currentLanguage]);

  return (
    <TranslationContext.Provider
      value={{
        currentLanguage,
        setLanguage,
        reapplyTranslation,
      }}
    >
      {children}
    </TranslationContext.Provider>
  );
}

export function useTranslation() {
  const ctx = useContext(TranslationContext);
  if (!ctx) throw new Error("useTranslation must be used within TranslationProvider");
  return ctx;
}

