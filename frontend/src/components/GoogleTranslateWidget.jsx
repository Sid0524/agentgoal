import { useEffect } from "react";

/**
 * Injects Google Translate widget (hidden select) so TranslationContext can trigger translations.
 * This translates the whole page DOM into the selected language.
 */
export default function GoogleTranslateWidget() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    // Avoid double-inject
    if (document.getElementById("google-translate-script")) return;

    // Create init callback
    window.googleTranslateElementInit = () => {
      // eslint-disable-next-line no-undef
      new window.google.translate.TranslateElement(
        { pageLanguage: "en", autoDisplay: false },
        "google_translate_element",
      );
    };

    const script = document.createElement("script");
    script.id = "google-translate-script";
    script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
    script.async = true;
    document.body.appendChild(script);
  }, []);

  // Hidden container where Google injects its select (.goog-te-combo)
  return (
    <div className="fixed -left-[9999px] -top-[9999px] h-0 w-0 overflow-hidden">
      <div id="google_translate_element" />
    </div>
  );
}

