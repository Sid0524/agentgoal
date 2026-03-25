import Home from "./pages/Home";
import { TranslationProvider } from "./context/TranslationContext";
import GoogleTranslateWidget from "./components/GoogleTranslateWidget";
import { ThemeProvider } from "./context/ThemeContext";

export default function App() {
  return (
    <ThemeProvider>
      <TranslationProvider>
        <GoogleTranslateWidget />
        <Home />
      </TranslationProvider>
    </ThemeProvider>
  );
}
