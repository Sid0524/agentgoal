import { useTheme } from "../context/ThemeContext";

export default function ThemeSwitcher() {
  const { theme, setTheme, themes } = useTheme();

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-mist/80">Theme</span>
      <select
        value={theme}
        onChange={(e) => setTheme(e.target.value)}
        className="min-w-[140px] rounded-xl border border-white/25 bg-black/30 px-3 py-1.5 text-sm font-medium text-white hover:bg-black/40 outline-none"
        title="Theme + agent personality tone"
      >
        {themes.map((t) => (
          <option key={t.id} value={t.id} className="text-ink">
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}

